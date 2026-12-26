import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { readSkin } from '../renderer/skin.js'
import { legacyAvatar } from '../renderer/legacy.js'
import { sprite } from '../renderer/sprite.js'
import { defaults, render } from '../renderer/render.js'

function fixture(scale, kind, old = false) {
  const image = createCanvas(64 * scale, (old ? 32 : 64) * scale)
  const g = image.getContext('2d')
  g.scale(scale, scale)
  g.fillStyle = '#ffd5a0'
  g.fillRect(0, 8, 32, 8)
  g.fillStyle = '#182340'
  if (['cap', 'hood', 'oneSide', 'glasses'].includes(kind)) {
    g.fillRect(32, 8, 6, 8)
    if (kind !== 'oneSide') g.fillRect(50, 8, 6, 8)
  }
  if (kind === 'hood') g.fillRect(40, 8, 8, 2)
  if (kind === 'tufts') {
    g.fillRect(32, 8, 2, 2)
    g.fillRect(37, 8, 2, 2)
  }
  if (kind === 'ears') {
    g.fillRect(39, 8, 3, 2)
    g.fillRect(46, 8, 3, 2)
  }
  if (kind === 'fringe') g.fillRect(40, 8, 5, 3)
  if (kind === 'glasses') {
    g.fillStyle = 'rgba(0,60,200,0.5)'
    g.fillRect(40, 12, 8, 2)
  }
  if (kind === 'cap') {
    g.fillStyle = '#c12856'
    g.fillRect(38, 10, 12, 1)
  }
  return readSkin(image)
}
const pixel = (c, x, y) => [...c.getContext('2d').getImageData(x, y, 1, 1).data]
const small = (parts, facing) =>
  sprite(parts, { ...defaults('sprite'), texture: false, border: 0, shadow: 0, facing })
const large = (skin, parts, mirror) =>
  legacyAvatar(skin.image, 'side', { ...defaults('side'), texture: false, type: 'head', mirror }, parts)

test('Both profiles keep the peak and align the crown in either direction', () => {
  for (const scale of [1, 2, 4, 8, 16]) {
    for (const old of [false, true]) {
      const skin = fixture(scale, 'cap', old)
      const parts = skin.parts()
      for (const mirror of [false, true]) {
        const big = large(skin, parts, mirror)
        const mini = small(parts, mirror ? 'left' : 'right')
        for (const x of [220, 580]) assert.equal(pixel(big, mirror ? 999 - x : x, 239)[3], 255)
        assert.deepEqual(pixel(big, mirror ? 139 : 860, 390), [193, 40, 86, 255])
        assert.equal(pixel(big, mirror ? 139 : 860, 510)[3], 0)
        for (const x of [12, 21]) {
          assert.equal(pixel(mini, x, 3)[3], 0)
          assert.equal(pixel(mini, x, 4)[3], 255)
        }
        assert.deepEqual(pixel(mini, mirror ? 8 : 31, 8), [193, 40, 86, 255])
        assert.equal(pixel(mini, mirror ? 8 : 31, 10)[3], 0)
      }
    }
  }
})

test('Keep separate accessories and the original layer choices', () => {
  for (const kind of ['hood', 'ears', 'tufts', 'fringe', 'bare']) {
    const parts = fixture(1, kind).parts()
    assert.equal(parts.head.right.alignTop, false, kind)
    if (kind !== 'bare') {
      const c = small(parts, 'right')
      assert.ok(Array.from({ length: 40 }, (_, x) => pixel(c, x, 3)[3]).some(Boolean), kind)
    }
  }
  const one = fixture(1, 'oneSide').parts()
  assert.equal(one.head.right.alignTop, true)
  assert.equal(one.head.left.alignTop, false)
  const translucent = small(fixture(1, 'glasses').parts(), 'right')
  const alpha = pixel(translucent, 31, 12)[3]
  assert.ok(alpha > 110 && alpha < 145)
  for (const layer of ['off', 'flat']) {
    const parts = fixture(2, 'cap').parts('auto', layer)
    assert.equal(parts.head.front.outer, null)
    assert.equal(pixel(small(parts, 'right'), 31, 8)[3], 0)
  }
})

test('Center the whole caption group and keep text steady during motion', () => {
  const skin = fixture(1, 'cap')
  const n = 256
  for (const animate of [false, true]) {
    for (const captionTop of [false, true]) {
      for (const captionGap of [0, 25, 50]) {
        const o = { ...defaults('chibi'), animate, captionTop, captionGap, caption: 'Hi', scale: 68 }
        let top = n, bottom = 0
        const edges = new Set()
        for (let frame = 0; frame < (animate ? 16 : 1); frame++) {
          const c = render(skin, 'chibi', o, n, { phase: frame / 16, transparent: true })
          const pixels = c.getContext('2d').getImageData(0, 0, n, n).data
          let a = n, b = 0
          for (let i = 3; i < pixels.length; i += 4) {
            if (pixels[i] < 9) continue
            const y = Math.floor(i / (n * 4))
            a = Math.min(a, y)
            b = Math.max(b, y + 1)
          }
          edges.add(captionTop ? a : b)
          top = Math.min(a, top)
          bottom = Math.max(b, bottom)
        }
        assert.equal(edges.size, 1)
        assert.ok(top > 0 && bottom < n && top < bottom)
        assert.ok(Math.abs(top + bottom - n) <= 2, JSON.stringify({ animate, captionTop, captionGap, top, bottom }))
      }
    }
  }
})

test('Feet-up pose and head retain an integer outline at every skin resolution', () => {
  for (const factor of [1, 2, 4]) {
    const im = createCanvas(64 * factor, 64 * factor)
    const g = im.getContext('2d')
    g.scale(factor, factor)
    g.fillStyle = '#ffb741'
    g.fillRect(0, 8, 32, 8)
    g.fillStyle = '#2859ff'
    g.fillRect(16, 16, 40, 16)
    g.fillRect(32, 48, 16, 16)
    g.fillStyle = '#e75856'
    g.fillRect(0, 16, 16, 16)
    g.fillRect(16, 48, 16, 16)
    const parts = readSkin(im).parts('wide', 'off', false)
    for (const facing of ['left', 'right']) {
      for (const border of [0, 1, 2]) {
        const opts = { ...defaults('sprite'), facing, border, texture: false, ink: '#000000' }
        const head = sprite(parts, { ...opts, pose: 'head' })
        assert.equal(head.width, 22 + 2 * border)
        for (let x = 0; x < head.width; x++) {
          const outline = x < border || x >= head.width - border
          assert.deepEqual(pixel(head, x, head.height / 2), outline ? [0,0,0,255] : [255,183,65,255])
        }
        const raised = sprite(parts, { ...opts, pose: 'sit' })
        assert.equal(raised.width, 30 + 2 * border)
        const colors = (row, channel, value) => Array.from({ length: raised.width }, (_, x) =>
          pixel(raised, x, row + border)[channel]).filter((c) => c === value).length
        assert.equal(colors(18, 2, 255), 28)
        assert.equal(colors(27, 0, 231), 22)
      }
    }
  }
})
