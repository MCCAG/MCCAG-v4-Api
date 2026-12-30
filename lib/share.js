import { shortToken } from '../renderer/share.js'
import { ApiError, bounded } from './validation.js'

const endpoint = 'https://proxy.mccag.cn/?api=resolve'

// A local MC1 code is self-contained and must stay usable even when the resolver is down.
export async function expandShare(input, signal) {
  const token = typeof input?.code === 'string' && shortToken(input.code)
  if (!token) return input
  try {
    const timeout = AbortSignal.timeout(4500)
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Origin: 'https://mccag.cn', 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    if (!response.ok) {
      await response.body?.cancel()
      if (response.status === 403) throw new ApiError('Minecraft ID restricted',403)
      if (response.status === 404) throw new ApiError('Unknown share code', 404)
      throw Error()
    }
    const bytes = await bounded(response.body, 4096)
    const { code, uuid } = JSON.parse(bytes.toString('utf8'))
    if (typeof code !== 'string' || !/^MC1[0-9a-zA-Z]{4,860}$/.test(code)) throw Error()
    if (/^[a-f0-9]{32}$/.test(uuid) && !input.username && !input.method && !input.skin && !input.skinUrl)
      return { ...input, code, username: uuid }
    return { ...input, code }
  } catch (error) {
    signal?.throwIfAborted()
    if (error instanceof ApiError && [403, 404].includes(error.status)) throw error
    throw new ApiError('Share service unavailable', 503)
  }
}
