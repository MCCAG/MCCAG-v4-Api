import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import manifest from './package.json' with { type: 'json' }
import { catalog } from './parameters.js'
import { generate } from './lib/generate.js'
import { renderLimits } from './lib/limits.js'
import { generationRoute, generationRequest } from './lib/request.js'
import { ApiError } from './lib/validation.js'
export { generate }

function requestURL(target) {
  try {
    return new URL(target, 'http://localhost')
  } catch {
    throw new ApiError('Invalid request URL')
  }
}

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

export function api({ token = process.env.MCCAG_API_TOKEN, begin = renderLimits() } = {}) {
  // Keep at most two inputs alive. A slow upload/lookup does not occupy the canvas.
  // Serialize encoding so two large animations never allocate frame buffers together.
  let active = 0
  let idle = Promise.resolve()
  function schedule(render) {
    const result = idle.then(render)
    idle = result.then(() => {}, () => {})
    return result
  }
  const limits = { requestTimeout: 15000, headersTimeout: 10000, connectionsCheckingInterval: 1000 }
  return createServer(limits, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      const { pathname, searchParams } = requestURL(req.url)
      if (req.method === 'GET' && pathname === '/health')
        return json(res, 200, { ok: true, version: manifest.version })
      if (token && req.headers.authorization !== 'Bearer ' + token) throw new ApiError('Unauthorized', 401)
      if (req.method === 'GET' && pathname === '/api/models') return sendModels(req, res)
      const route = generationRoute(req, pathname)
      if (active >= 2) throw new ApiError('Renderer busy, retry later', 503)
      const admit = begin(req)
      const controller = new AbortController()
      const cancel = () => controller.abort()
      res.once('close', cancel)
      active++
      try {
        const input = await generationRequest(req, searchParams, route)
        if (req.aborted || res.destroyed) return
        const { data, type, code } = await generate(input, { signal: controller.signal, schedule, admit })
        if (res.destroyed) return
        res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length, 'X-MCCAG-Code': code })
        res.end(data)
      } finally {
        res.off('close', cancel)
        active--
      }
    } catch (error) {
      req.resume()
      if (res.destroyed || res.writableEnded) return
      if (error instanceof ApiError && error.status === 405) res.setHeader('Allow', 'GET, POST')
      if (error instanceof ApiError && [429, 503].includes(error.status))
        res.setHeader('Retry-After', String(error.retryAfter ?? 2))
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
