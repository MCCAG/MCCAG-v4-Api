import { ApiError, check } from './lib/validation.js'
import { models, defaults } from './renderer/render.js'
import { readCode, makeCode, sizes } from './renderer/share.js'
import {
  armorSlots,
  expressions,
  faceColors,
  faceRanges,
  outlineRange,
  stripeRange,
  itemAngles,
  outfits,
  partScales,
  viewGroups,
} from './renderer/rig-options.js'
import { presets, setView, joints } from './renderer/rig.js'
import { readPose } from './renderer/rig-params.js'
import { firstItem, lastItem } from './renderer/items.js'
import { moves, stills } from './renderer/chibi.js'
import { spritePoses } from './renderer/sprite.js'
import { patterns } from './renderer/patterns.js'

export const catalog = {
  models,
  sizes,
  moves,
  stills,
  spritePoses,
  patterns,
  firstItem,
  lastItem,
  armorSlots,
  outfits,
  expressions,
  faceColors,
  faceRanges,
  outlineRange,
  stripeRange,
  itemAngles,
  partScales,
  views: presets.length,
  viewGroups,
}
function object(value) {
  if (value == null) return {}
  if (typeof value === 'string') value = JSON.parse(value)
  check(value && typeof value === 'object' && !Array.isArray(value), 'options')
  return value
}

// Query/form values arrive as strings. JSON values must be scalars before coercion.
function numeric(raw, key) {
  check(typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== ''), key)
  const number = Number(raw)
  check(Number.isFinite(number), key)
  return number
}

function fieldValue(k, raw, example) {
  if (k === 'colors') {
    const colors = typeof raw === 'string' ? JSON.parse(raw) : raw
    check(Array.isArray(colors) && [1, 2].includes(colors.length), k)
    return colors.map((c) => fieldValue('color', c, ''))
  }
  if (joints.includes(k)) {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw
    check(
      Array.isArray(v) &&
        v.length === example.length &&
        v.every((n) => Number.isInteger(n) && Math.abs(n) <= 180),
      k,
    )
    return v
  }
  if (k === 'laItem' || k === 'raItem') {
    if (raw === 'none') return raw
    const item = numeric(raw, k)
    check(Number.isInteger(item) && item >= firstItem && item <= lastItem, k)
    return item
  }
  if (Object.hasOwn(armorSlots, k)) check(armorSlots[k].includes(raw), k)
  if (k === 'expression') check(expressions.includes(raw), k)
  if (typeof example === 'number') {
    const value = numeric(raw, k)
    const range = k === 'outlineWidth' ? outlineRange : k === 'count' ? stripeRange : faceRanges[k]
    if (range) {
      const [min, max] = range
      check(Number.isInteger(value) && value >= min && value <= max, k)
    }
    if (itemAngles.includes(k)) check(Number.isInteger(value) && Math.abs(value) <= 180, k)
    if (partScales.includes(k)) check(Number.isInteger(value) && value >= 25 && value <= 200, k)
    check(Math.abs(value) < 10000, k)
    return value
  }
  if (typeof example === 'boolean') {
    check([true, false, 'true', 'false', '1', '0'].includes(raw), k)
    return raw === true || raw === 'true' || raw === '1'
  }
  check(typeof raw === 'string' && raw.length <= 96, k)
  if (faceColors.includes(k) && raw === '') return ''
  if (['color', 'ink', 'lightColor', 'ambientColor', 'floorColor', 'faceColor', 'outlineColor', ...faceColors].includes(k))
    check(/^#[a-f\d]{6}$/i.test(raw), k)
  if (k === 'caption') check(raw.length <= 24, k)
  return k === 'type' && raw === 'half' ? 'big-head' : raw
}

function skinSource(input, shared) {
  let method = input.method
  if (method == null) {
    if (input.skin) method = 'upload'
    else if (input.skinUrl) method = 'url'
    else if (input.username) method = input.website ? 'website' : 'mojang'
    else method = shared?.identity?.method ?? 'default'
  }
  check(['default', 'mojang', 'website', 'upload', 'url'].includes(method), 'method')
  if (method !== 'mojang' && method !== 'website') return { method, identity: null }
  const name = input.username ?? shared?.identity?.name
  const host = method === 'website' ? input.website ?? shared?.identity?.host ?? '' : ''
  check(typeof name === 'string' && name.length <= 48, 'username')
  check(typeof host === 'string' && host.length <= 253, 'website')
  return { method, identity: { method, name, host: host.toLowerCase() } }
}

export function parameters(input) {
  try {
    check(input.code == null || typeof input.code === 'string', 'code')
    const shared = input.code ? readCode(input.code) : null
    const model = shared?.model ?? input.modelType ?? input.model ?? 'minimal'
    check(models.includes(model), 'model')
    const size = numeric(input.size ?? shared?.size ?? (model === 'chibi' ? 256 : 512), 'size')
    check(sizes.includes(size), 'size')
    let options = shared?.options ?? defaults(model)
    if (input.poseJson != null) {
      check(model === 'rig', 'poseJson')
      options = readPose(typeof input.poseJson === 'string' ? input.poseJson : JSON.stringify(input.poseJson))
    }
    const overrides = {
      ...object(input.generateOptions),
      ...object(input.backgroundOptions),
      ...object(input.options),
    }
    for (const k of Object.keys(options)) {
      if (k !== 'model' && Object.hasOwn(input, k)) overrides[k] = input[k]
    }
    if (input.stripes != null || overrides.stripes != null) {
      overrides.count = input.stripes ?? overrides.stripes
      delete overrides.stripes
    }
    if (model === 'rig' && Object.hasOwn(overrides, 'view')) {
      const index = numeric(overrides.view, 'view')
      check(Number.isInteger(index) && index >= 0 && index < presets.length, 'view')
      setView(options, index)
      delete overrides.view
    }
    for (const [key, value] of Object.entries(overrides)) {
      check(
        Object.hasOwn(options, key) &&
          !['image', 'imageAngle', 'waitText', 'legacyCaption', 'percentCaption'].includes(key),
        'option ' + key,
      )
      options[key] = fieldValue(key, value, options[key])
    }
    if (model === 'side' && Object.hasOwn(overrides, 'facing')) options.mirror = false
    // Picking a colour in the editor enables manual cover colour. Respect an explicit opt-out.
    if (model === 'rig' && Object.hasOwn(overrides, 'faceColor') && !Object.hasOwn(overrides, 'faceManual'))
      options.faceManual = true
    if (model === 'chibi') {
      if ('captionGap' in overrides || 'captionTop' in overrides) {
        check(
          Number.isInteger(options.captionGap) && options.captionGap >= 0 && options.captionGap <= 50,
          'captionGap',
        )
        delete options.legacyCaption
        delete options.percentCaption
        options.captionY = 0
      } else if (Object.hasOwn(overrides, 'captionY')) {
        check(
          Number.isInteger(options.captionY) && options.captionY >= -50 && options.captionY <= 150,
          'captionY',
        )
        options.captionTop = false
        delete options.legacyCaption
        options.percentCaption = true
      }
    }
    if (overrides.colors && !overrides.bgStyle) {
      options.bgStyle = options.colors.length === 1 ? 'solid' : model === 'vintage' ? 'radial' : 'gradient'
    }
    if (options.bgStyle === 'solid') options.colors = options.colors.slice(0, 1)
    if (['radial', 'gradient'].includes(options.bgStyle) && options.colors.length === 1)
      options.colors.push('#ffffff')
    const requested = input.format ?? shared?.format ?? (model === 'chibi' && options.animate ? 'GIF' : 'PNG')
    check(typeof requested === 'string', 'format')
    const format = requested.toUpperCase()
    check(
      format === 'PNG' || (model === 'chibi' && options.animate && ['GIF', 'APNG'].includes(format)),
      'format',
    )
    const phase = numeric(input.phase ?? shared?.phase ?? 0, 'phase')
    check(phase >= 0 && phase < 1, 'phase')
    const { method, identity } = skinSource(input, shared)
    // The browser decoder applies the same range and enum checks as the editor.
    const parsed = readCode(makeCode({ model, size, format, options, identity, phase }))
    return { ...parsed, method }
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError('Invalid share code or rendering options')
  }
}
