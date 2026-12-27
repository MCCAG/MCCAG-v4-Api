import { readFile } from 'node:fs/promises'
import { loadImage } from '@napi-rs/canvas'
import { readSkin } from './renderer/skin.js'
import { ApiError, check, bounded } from './lib/validation.js'
export { bounded } from './lib/validation.js'

export const maxSkin = 2 * 1024 * 1024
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

async function download(url, max = maxSkin) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'error' })
    if (!res.ok || res.status === 204) {
      await res.body?.cancel()
      if ([204, 404, 410].includes(res.status)) throw new ApiError('Skin not found', 404)
      throw new ApiError('Skin source unavailable', 502)
    }
    const data = await bounded(res.body, max)
    if (!data.length) throw new ApiError('Skin not found', 404)
    return data
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError('Skin source unavailable', 502)
  }
}

async function minecraftSkin(name) {
  let uuid = name.replaceAll('-', '')
  try {
    if (!/^[0-9a-f]{32}$/i.test(uuid)) {
      check(/^\w{1,16}$/.test(name), 'username')
      const player = await download('https://api.mojang.com/users/profiles/minecraft/' + name, 16384)
      uuid = JSON.parse(player).id
      if (!/^[0-9a-f]{32}$/i.test(uuid)) throw new ApiError('Player not found', 404)
    }
    const data = await download('https://sessionserver.mojang.com/session/minecraft/profile/' + uuid, 131072)
    const profile = JSON.parse(data)
    const entry = profile.properties?.find((p) => p.name === 'textures')
    if (!entry || profile.id?.toLowerCase() !== uuid.toLowerCase())
      throw new ApiError('Player not found', 404)
    const url = JSON.parse(Buffer.from(entry.value, 'base64')).textures?.SKIN?.url
    if (!/^https?:\/\/textures\.minecraft\.net\/texture\/[0-9a-f]{32,64}$/i.test(url))
      throw new ApiError('Skin not found', 404)
    return download(url.replace(/^http:/i, 'https:'))
  } catch (err) {
    if (err instanceof ApiError) throw err
    throw new ApiError('Invalid skin source response', 502)
  }
}

async function bytes({ method, identity }, input) {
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
      return minecraftSkin(identity.name)
    case 'website': {
      const { host, name } = identity
      check(csl.has(host), 'skin site')
      const base = 'https://' + host
      const profile = await download(base + '/csl/' + encodeURIComponent(name) + '.json', 128 * 1024)
      let token
      try {
        const skins = JSON.parse(profile.toString())?.skins || {}
        token = Object.values(skins).find(
          (id) => typeof id === 'string' && /^[a-zA-Z0-9_.-]{1,160}$/.test(id),
        )
      } catch {
        throw new ApiError('Invalid skin source response', 502)
      }
      if (!token) throw new ApiError('Skin not found', 404)
      return download(base + '/textures/' + token)
    }
    case 'url': {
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
      return download(url)
    }
  }
}

// Only the bundled sample is retained. Never cache a visitor's uploaded skin or identity.
export function skinFor(params, input) {
  if (params.method !== 'default') return decodeSkin(params, input)
  return (sample ??= decodeSkin(params, input).catch((error) => {
    sample = undefined
    throw error
  }))
}
async function decodeSkin(params, input) {
  const data = await bytes(params, input)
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
