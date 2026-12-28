import { ApiError, check } from './lib/validation.js'
export { ApiError, check } from './lib/validation.js'
import { models, defaults } from './renderer/render.js'
import { readCode, makeCode, sizes } from './renderer/share.js'
import {
  armorSlots,
  expressions,
  faceRanges,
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
  faceRanges,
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
    const item = Number(raw)
    check(Number.isInteger(item) && item >= firstItem && item <= lastItem, k)
    return item
  }
  if (Object.hasOwn(armorSlots, k)) check(armorSlots[k].includes(raw), k)
  if (k === 'expression') check(expressions.includes(raw), k)
  if (typeof example === 'number') {
    const value = Number(raw)
    if (Object.hasOwn(faceRanges, k)) {
      const [min, max] = faceRanges[k]
      check(Number.isInteger(value) && value >= min && value <= max, k)
    }
    if (itemAngles.includes(k)) check(Number.isInteger(value) && Math.abs(value) <= 180, k)
    if (partScales.includes(k)) check(Number.isInteger(value) && value >= 25 && value <= 200, k)
    check(
      (typeof raw === 'string' || typeof raw === 'number') &&
        (typeof raw !== 'string' || raw.trim() !== '') &&
        Number.isFinite(value) &&
        Math.abs(value) < 10000,
      k,
    )
    return value
  }
  if (typeof example === 'boolean') {
    check([true, false, 'true', 'false', '1', '0'].includes(raw), k)
    return raw === true || raw === 'true' || raw === '1'
  }
  check(typeof raw === 'string' && raw.length <= 96, k)
  if (['color', 'ink', 'lightColor', 'ambientColor', 'floorColor', 'faceColor'].includes(k))
    check(/^#[a-f\d]{6}$/i.test(raw), k)
  if (k === 'caption') check(raw.length <= 24, k)
  return k === 'type' && raw === 'half' ? 'big-head' : raw
}

export function parameters(input) {
  try {
    const shared = input.code ? readCode(input.code) : null
    const model = shared?.model ?? input.modelType ?? input.model ?? 'minimal'
    check(models.includes(model), 'model')
    const size = Number(input.size ?? shared?.size ?? (model === 'chibi' ? 256 : 512))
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
      const index = Number(overrides.view)
      check(Number.isInteger(index) && index >= 0 && index < presets.length, 'view')
      setView(options, index)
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
    const format = String(
      input.format ?? shared?.format ?? (model === 'chibi' && options.animate ? 'GIF' : 'PNG'),
    ).toUpperCase()
    check(
      format === 'PNG' || (model === 'chibi' && options.animate && ['GIF', 'APNG'].includes(format)),
      'format',
    )
    const phase = Number(input.phase ?? shared?.phase ?? 0)
    check(Number.isFinite(phase) && phase >= 0 && phase < 1, 'phase')
    const method =
      input.method ??
      (input.skin
        ? 'upload'
        : input.skinUrl
          ? 'url'
          : input.username
            ? input.website
              ? 'website'
              : 'mojang'
            : (shared?.identity?.method ?? 'default'))
    check(['default', 'mojang', 'website', 'upload', 'url'].includes(method), 'method')
    const identity = ['mojang', 'website'].includes(method)
      ? {
          method,
          name: input.username ?? shared?.identity?.name,
          host:
            method === 'website' ? String(input.website ?? shared?.identity?.host ?? '').toLowerCase() : '',
        }
      : null
    if (identity)
      check(
        typeof identity.name === 'string' && identity.name.length <= 48 && identity.host.length <= 253,
        'username or website',
      )
    // The browser decoder applies the same range and enum checks as the editor.
    const parsed = readCode(makeCode({ model, size, format, options, identity, phase }))
    return { ...parsed, method }
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError('Invalid share code or rendering options')
  }
}
