import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import manifest from './package.json' with { type: 'json' }
import { catalog } from './parameters.js'
import { generate } from './lib/generate.js'
import { generationRoute, generationRequest } from './lib/request.js'
import { ApiError } from './lib/validation.js'
export { generate }

// The catalog is immutable for the lifetime of this process. Revalidate after access checks.
const models = Buffer.from(JSON.stringify(catalog))
const modelsTag = '"' + createHash('sha256').update(models).digest('hex').slice(0, 24) + '"'
function sendModels(req, res) {
  res.setHeader('Cache-Control', 'private, no-cache')
  res.setHeader('Vary', 'Authorization')
  res.setHeader('ETag', modelsTag)
  const tags = req.headers['if-none-match']?.split(',').map((t) => t.trim().replace(/^W\//, ''))
  if (tags?.includes(modelsTag) || tags?.includes('*')) {
    res.writeHead(304)
    return res.end()
  }
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': models.length })
  res.end(models)
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}

export function api({ token = process.env.MCCAG_API_TOKEN } = {}) {
  let busy = false
  return createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      const { pathname, searchParams } = new URL(req.url, 'http://localhost')
      if (req.method === 'GET' && pathname === '/health')
        return json(res, 200, { ok: true, version: manifest.version })
      if (token && req.headers.authorization !== 'Bearer ' + token) throw new ApiError('Unauthorized', 401)
      if (req.method === 'GET' && pathname === '/api/models') return sendModels(req, res)
      const route = generationRoute(req, pathname)
      if (busy) throw new ApiError('Renderer busy, retry later', 503)
      busy = true
      try {
        const input = await generationRequest(req, searchParams, route)
        if (req.aborted || res.destroyed) return
        const { data, type, code } = await generate(input)
        res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length, 'X-MCCAG-Code': code })
        res.end(data)
      } finally {
        busy = false
      }
    } catch (error) {
      req.resume()
      if (res.destroyed || res.writableEnded) return
      if (error instanceof ApiError && error.status === 405) res.setHeader('Allow', 'GET, POST')
      if (error instanceof ApiError && error.status === 503) res.setHeader('Retry-After', '2')
      if (error instanceof ApiError) return json(res, error.status, { error: error.message })
      console.error('Render failed:', error.name)
      json(res, 500, { error: 'Render failed' })
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000)
  const host = process.env.HOST || '127.0.0.1'
  api().listen(port, host, () => console.log('MCCAG v4 API listening on ' + host + ':' + port))
}
