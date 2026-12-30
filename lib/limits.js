import { readFile } from 'node:fs/promises'
import { isIP, SocketAddress } from 'node:net'
import { framePlan } from '../renderer/chibi.js'
import { ApiError } from './validation.js'

const minute = 60_000
const maxClients = 2048

function address(value) {
  if (isIP(value) === 4) return value
  if (isIP(value) !== 6) return ''
  return new SocketAddress({ address: value, family: 'ipv6' }).address.replace(/^::ffff:(?=\d+\.)/, '')
}

function clientAddress(req, trusted) {
  const peer = address(req.socket.remoteAddress) || 'unknown'
  const chain = req.headers['x-forwarded-for']
  if (!trusted.has(peer) || !chain) return peer
  // Each configured proxy must append its peer or overwrite the header.
  for (const raw of chain.split(',').reverse()) {
    const ip = address(raw.trim())
    if (!ip) return peer
    if (!trusted.has(ip)) return ip
  }
  return peer
}

function rate(value, fallback) {
  const n = Number(value)
  return Number.isSafeInteger(n) && n > 0 ? n : fallback
}

function bucket(limit) {
  return { limit, remaining: limit, at: 0 }
}

function wait(bucket, cost, now) {
  const elapsed = Math.max(0, now - bucket.at)
  bucket.remaining = Math.min(bucket.limit, bucket.remaining + elapsed * bucket.limit / minute)
  bucket.at = now
  // A full bucket admits even the largest legal animation, then needs to refill.
  const deficit = Math.min(cost, bucket.limit) - bucket.remaining
  return Math.ceil(60 * deficit / bucket.limit)
}

function charge(client, global, cost, now) {
  const localWait = wait(client, cost, now)
  const globalWait = wait(global, cost, now)
  const delay = Math.max(localWait, globalWait)
  if (delay > 0) {
    if (globalWait > 0) throw new ApiError('Renderer busy, retry later', 503, delay)
    throw new ApiError('Generation rate exceeded, retry later', 429, delay)
  }
  // A rejected client must not consume the shared allowance.
  client.remaining = Math.max(0, client.remaining - cost)
  global.remaining = Math.max(0, global.remaining - cost)
}

// One unit per 512² pixels. Small frames still have per-frame encoding costs.
export function renderCost({ model, size, format, options }) {
  const frames = format === 'PNG' ? 1 : framePlan(options).length
  const high = model === 'rig' && options.quality === 2
  const side = high ? Math.min(3072, Math.ceil(size * 1.65)) : size
  return Math.ceil(frames * (Math.max(256, side) / 512) ** 2)
}

export function renderLimits({ env = process.env, now = Date.now, read = readFile } = {}) {
  const clientRPM = rate(env.MCCAG_CLIENT_RPM, 90)
  const clientUnits = rate(env.MCCAG_CLIENT_RENDER_UNITS, 180)
  const requests = bucket(rate(env.MCCAG_GLOBAL_RPM, 240))
  const work = bucket(rate(env.MCCAG_GLOBAL_RENDER_UNITS, 480))
  const trusted = new Set((env.MCCAG_TRUSTED_PROXIES || '').split(',').map(s => address(s.trim())).filter(Boolean))
  const pressure = env.MCCAG_PRESSURE_FILE
  const clients = new Map()

  async function checkPressure() {
    let until
    try {
      until = JSON.parse((await read(pressure, 'utf8')).trim()).until
    } catch {
      return // Optional, local signal. Missing or incomplete markers do not block rendering.
    }
    const seconds = now() / 1000
    if (Number.isSafeInteger(until) && until > seconds)
      throw new ApiError('Heavy rendering temporarily paused', 503, Math.ceil(until - seconds))
  }

  // Count attempts before parsing uploads or resolving short codes. Only charge
  // pixels after parsing the final options, before fetching or decoding the skin.
  return function begin(req) {
    const time = now()
    const key = clientAddress(req, trusted)
    const client = clients.get(key) ?? { requests: bucket(clientRPM), work: bucket(clientUnits) }
    charge(client.requests, requests, 1, time)
    clients.delete(key)
    client.seen = time
    clients.set(key, client)
    for (const [ip, entry] of clients) {
      if (clients.size <= maxClients && time - Math.max(entry.seen, entry.work.at) < minute) break
      clients.delete(ip)
    }
    return async params => {
      if (pressure && (params.format !== 'PNG' || params.size >= 1024)) await checkPressure()
      charge(client.work, work, renderCost(params), now())
    }
  }
}
