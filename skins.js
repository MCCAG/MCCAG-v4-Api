import { readFile } from 'node:fs/promises'
import { loadImage } from '@napi-rs/canvas'
import { readSkin } from './renderer/skin.js'
import { textureId, validPlayer } from './renderer/skin-profile.js'
import { ApiError, check, bounded } from './lib/validation.js'

const maxSkin = 2 * 1024 * 1024
let sample
const signature = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const hosts = (value) =>
  new Set(
    value
      .split(',')
      .map((name) => name.trim().toLowerCase())
      .filter(Boolean),
  )
const csl = hosts(process.env.MCCAG_SKIN_SITES ?? 'littleskin.cn')
const urls = hosts(process.env.MCCAG_IMAGE_HOSTS ?? 'textures.minecraft.net,minotar.net')

async function download(url, signal, max = maxSkin, options = {}) {
  try {
    const timeout = AbortSignal.timeout(8000)
    const res = await fetch(url, {
      ...options,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      redirect: 'error',
    })
    if (!res.ok || res.status === 204) {
      await res.body?.cancel()
      if (res.status === 403 && options.method === 'POST') throw new ApiError('Minecraft ID restricted', 403)
      if ([204, 404, 410].includes(res.status)) throw new ApiError('Skin not found', 404)
      throw new ApiError('Skin source unavailable', 502)
    }
    const data = await bounded(res.body, max)
    if (!data.length) throw new ApiError('Skin not found', 404)
    return data
  } catch (error) {
    signal?.throwIfAborted()
    if (error instanceof ApiError) throw error
    throw new ApiError('Skin source unavailable', 502)
  }
}

async function profileJSON(url, signal, max, options) {
  const data = await download(url, signal, max, options)
  try {
    return JSON.parse(data.toString('utf8'))
  } catch {
    throw new ApiError('Invalid skin source response', 502)
  }
}

async function minecraftSkin(name, signal) {
  check(validPlayer(name), 'username')
  // Use the same verified binding and restriction policy as the editor. Never forward uploads or API credentials.
  const profile = await profileJSON('https://proxy.mccag.cn/?api=skin', signal, 2048, {
    method: 'POST', headers: { Origin: 'https://mccag.cn', 'Content-Type': 'application/json' },
    body: JSON.stringify({ player: name }),
  })
  const key = name.toLowerCase().replaceAll('-', '')
  if (!/^[a-f0-9]{32}$/.test(profile?.uuid) || !/^\w{1,16}$/.test(profile?.player) ||
      !/^[a-f0-9]{32,64}$/.test(profile?.texture) ||
      (key.length === 32 ? key !== profile.uuid : key !== profile.player.toLowerCase()))
    throw new ApiError('Invalid skin source response', 502)
  return download('https://textures.minecraft.net/texture/' + profile.texture, signal)
}

async function bytes({ method, identity }, input, signal) {
  switch (method) {
    case 'default':
      return readFile(new URL('./renderer/Default.png', import.meta.url))
    case 'upload':
      if (typeof input.skin?.arrayBuffer === 'function') {
        check(input.skin.size <= maxSkin, 'skin size')
        return Buffer.from(await input.skin.arrayBuffer())
      }
      check(typeof input.skin === 'string', 'skin')
      return Buffer.from(input.skin.replace(/^data:image\/png;base64,/i, ''), 'base64')
    case 'mojang':
      return minecraftSkin(identity.name, signal)
    case 'website': {
      const { host, name } = identity
      check(csl.has(host), 'skin site')
      const base = 'https://' + host
      const url = base + '/csl/' + encodeURIComponent(name) + '.json'
      const token = textureId(await profileJSON(url, signal, 128 * 1024))
      if (!token) throw new ApiError('Skin not found', 404)
      return download(base + '/textures/' + token, signal)
    }
    case 'url': {
      check(typeof input.skinUrl === 'string', 'skinUrl')
      let url
      try {
        url = new URL(input.skinUrl)
      } catch {
        throw new ApiError('Invalid skinUrl')
      }
      check(
        url.protocol === 'https:' && !url.port && !url.username && !url.password && urls.has(url.hostname),
        'skinUrl',
      )
      return download(url, signal)
    }
  }
}

// Only the bundled sample is retained. Never cache a visitor's uploaded skin or identity.
export function skinFor(params, input, signal) {
  if (params.method !== 'default') return decodeSkin(params, input, signal)
  return (sample ??= decodeSkin(params, input).catch((error) => {
    sample = undefined
    throw error
  }))
}
async function decodeSkin(params, input, signal) {
  const data = await bytes(params, input, signal)
  check(data.length >= 33 && data.length <= maxSkin && data.subarray(0, 16).equals(signature), 'PNG')
  const w = data.readUInt32BE(16),
    h = data.readUInt32BE(20)
  check(w >= 64 && w <= 1024 && w % 64 === 0 && (w === h || w === 2 * h), 'skin dimensions')
  try {
    return readSkin(await loadImage(data))
  } catch {
    throw new ApiError('Invalid skin')
  }
}
