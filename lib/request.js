import { ApiError, check, bounded } from './validation.js'

const maxBody = 3 * 1024 * 1024
const route = /^\/api\/generate(?:\/([^/]+)(?:\/([^/]+)\/([^/]+))?)?\/?$/

function segment(value) {
  if (value === undefined) return
  let decoded
  try {
    decoded = decodeURIComponent(value)
  } catch {
    throw new ApiError('Invalid path encoding')
  }
  check(!/[/\\\u0000-\u001f]/.test(decoded), 'path segment')
  return decoded
}

export function generationRoute(req, pathname) {
  const match = route.exec(pathname)
  if (!match) throw new ApiError('Not found', 404)
  if (!['GET', 'POST'].includes(req.method)) throw new ApiError('Use GET or POST', 405)
  return { model: segment(match[1]), method: segment(match[2]), username: segment(match[3]) }
}

// Path parameters take precedence over body fields, then over query values.
export async function generationRequest(req, params, path) {
  const input = { ...Object.fromEntries(params), ...(req.method === 'POST' ? await body(req) : {}) }
  if (path.model) input.modelType = path.model
  if (path.method) {
    input.method = path.method
    input.username = path.username
  }
  return input
}

async function body(req) {
  if (Number(req.headers['content-length']) > maxBody) throw new ApiError('Payload too large', 413)
  const contentType = req.headers['content-type'] || ''
  const type = contentType.split(';', 1)[0].trim().toLowerCase()
  if (!['application/json', 'image/png', 'multipart/form-data', 'application/x-www-form-urlencoded'].includes(type))
    throw new ApiError('Use JSON, PNG or form data', 415)
  const data = await bounded(req.iterator({ destroyOnReturn: false }), maxBody)
  if (type === 'image/png') return { skin: new Blob([data]), method: 'upload' }
  try {
    if (type === 'application/json') {
      const obj = JSON.parse(data.toString('utf8'))
      check(obj && typeof obj === 'object' && !Array.isArray(obj), 'JSON body')
      return obj
    }
    const form = await new Response(data, { headers: { 'content-type': contentType } }).formData()
    return Object.fromEntries(form)
  } catch {
    throw new ApiError('Invalid request body')
  }
}
