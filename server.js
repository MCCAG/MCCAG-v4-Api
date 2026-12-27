import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { loadImage } from '@napi-rs/canvas'
import { setItems } from './renderer/items.js'
import { render } from './renderer/render.js'
import { gif } from './renderer/export.js'
import { apng } from './renderer/formats.js'
import { parameters, catalog, ApiError, check } from './parameters.js'
import { skinFor, bounded } from './skins.js'
import { readFile } from 'node:fs/promises'

setItems(await loadImage(await readFile(new URL('./renderer/Items.png', import.meta.url))))
const png = (frame) => new Blob([frame.toBuffer('image/png')], { type: 'image/png' })
const maxBody = 3 * 1024 * 1024

export async function generate(input) {
  if (typeof input?.code === 'string') {
    const token = input.code.trim().split(/\r?\n/).pop().trim().toUpperCase().replace(/^(.{4})[- ](.{4})$/, '$1$2')
    if (/^[2-9A-HJ-NP-Z]{8}$/.test(token)) {
      try {
        const r = await fetch('https://proxy.mccag.cn/?api=resolve', {
          method: 'POST', headers: { Origin: 'https://mccag.cn' }, body: JSON.stringify({ token }),
          redirect: 'error', signal: AbortSignal.timeout(4500),
        })
        if (r.status === 404) throw new ApiError('Unknown share code', 404)
        if (!r.ok) throw Error()
        const { code } = await r.json()
        if (typeof code !== 'string' || !/^MC1[0-9a-zA-Z]{4,860}$/.test(code)) throw Error()
        input = { ...input, code }
      } catch (e) {
        if (e instanceof ApiError) throw e
        throw new ApiError('Share service unavailable', 503)
      }
    }
  }
  const params = parameters(input)
  const { model, options, size, phase, format, code } = params
  const skin = await skinFor(params, input)
  const transparent = options.shape === 'clear'
  const image =
    format === 'PNG'
      ? png(render(skin, model, options, size, { transparent, phase }))
      : await (format === 'APNG' ? apng : gif)(skin, options, size, transparent, () => {}, png)
  return { type: image.type, data: Buffer.from(await image.arrayBuffer()), code }
}

async function body(req) {
  if (Number(req.headers['content-length']) > maxBody) throw new ApiError('Payload too large', 413)
  const type = req.headers['content-type'] || ''
  const data = await bounded(req.iterator({ destroyOnReturn: false }), maxBody)
  try {
    if (/^application\/json\b/i.test(type)) {
      const obj = JSON.parse(data.toString('utf8'))
      check(obj && typeof obj === 'object' && !Array.isArray(obj), 'JSON body')
      return obj
    }
    if (/^(multipart\/form-data|application\/x-www-form-urlencoded)\b/i.test(type)) {
      const form = await new Response(data, { headers: { 'content-type': type } }).formData()
      return Object.fromEntries(form)
    }
    if (/^image\/png\b/i.test(type)) return { skin: new Blob([data]), method: 'upload' }
  } catch {
    throw new ApiError('Invalid request body')
  }
  throw new ApiError('Use JSON, PNG or form data', 415)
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
        return json(res, 200, { ok: true, version: '4.6.0' })
      if (token && req.headers.authorization !== 'Bearer ' + token) throw new ApiError('Unauthorized', 401)
      if (req.method === 'GET' && pathname === '/api/models') return json(res, 200, catalog)
      const match = /^\/api\/generate(?:\/([^/]+)(?:\/([^/]+)\/([^/]+))?)?\/?$/.exec(pathname)
      if (!match) throw new ApiError('Not found', 404)
      if (!['GET', 'POST'].includes(req.method)) throw new ApiError('Use GET or POST', 405)
      if (busy) throw new ApiError('Renderer busy, retry later', 503)
      busy = true
      try {
        const input = { ...Object.fromEntries(searchParams), ...(req.method === 'POST' ? await body(req) : {}) }
        if (match[1]) input.modelType = match[1]
        if (match[2]) {
          input.method = match[2]
          input.username = match[3]
        }
        const { data, type, code } = await generate(input)
        res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length, 'X-MCCAG-Code': code })
        res.end(data)
      } finally {
        busy = false
      }
    } catch (error) {
      req.resume()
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
