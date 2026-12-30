import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { outline } from '../renderer/outline.js'
import { generate } from '../server.js'
import { readCode } from '../renderer/share.js'

test('outline adds exactly the chosen margin, never painting the skin or enclosed holes', () => {
  const size = 32, center = 16
  const rgba = new Uint8ClampedArray(size * size * 4)
  const idx = (x, y) => 4 * (y * size + x)
  const fill = [5, 8, 9, 221]
  for (let y = 11; y <= 21; y++) {
    for (let x = 11; x <= 21; x++)
      if (x === 11 || x === 21 || y === 11 || y === 21) rgba.set(fill, idx(x, y))
  }
  for (const width of [0, 1, 3, 5]) {
    const data = rgba.slice()
    outline(data, size, width, '#1df39a')
    const at = (x, y) => Array.from(data.slice(idx(x, y), idx(x, y) + 4))
    for (const [x, y] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const pixel = (d) => at(center + d * x, center + d * y)
      for (let d = 0; d < 5; d++) assert.deepEqual(pixel(d), [0,0,0,0])
      assert.deepEqual(pixel(5), fill)
      for (let d = 1; d <= width; d++) assert.deepEqual(pixel(5 + d), [29,243,154,255])
      assert.deepEqual(pixel(6 + width), [0,0,0,0])
    }
    if (!width) assert.deepEqual(data, rgba)
  }
})

test('transparent 3D PNG outlines include clothes and tools and omit the ground shadow', async () => {
  const input = { model: 'rig', size: 256, view: 5, shape: 'clear', helmet: 'lion', laItem: 648,
    expression: 'classic', outlineColor: '#fe00db', count: 2 }
  async function pixels(extra) {
    const { data, code } = await generate({ ...input, ...extra })
    const { options } = readCode(code)
    assert.equal(options.outlineColor, input.outlineColor)
    assert.equal(options.count, 2)
    const image = await loadImage(data)
    const ctx = createCanvas(256, 256).getContext('2d')
    ctx.drawImage(image, 0, 0)
    return ctx.getImageData(0, 0, 256, 256).data
  }
  const clean = await pixels({ floor: false })
  assert.deepEqual(clean, await pixels({ floor: false, outlineWidth: 0 }))
  const edged = await pixels({ floor: false, outlineWidth: 20 })
  const shadow = await pixels({ floor: true, outlineWidth: 20 })
  let colored = 0, shadowed = 0
  for (let i = 0; i < clean.length; i += 4) {
    // The PNG encoder resamples the silhouette edges; opaque interiors stay exact.
    if (clean[i+3] === 255) {
      assert.deepEqual(edged.subarray(i, i+4), clean.subarray(i, i+4))
    } else if (!clean[i+3] && edged[i+3] === 255) {
      assert.deepEqual(Array.from(edged.subarray(i, i+3)), [254,0,219])
      colored++
    } else if (!edged[i+3] && shadow[i+3]) {
      assert.ok(shadow[i+3] <= 94)
      shadowed++
    }
  }
  assert.ok(colored > 500)
  assert.ok(shadowed > 20)
})

test('the widest outline fits the smallest transparent export at the default zoom', async () => {
  for (const view of [0, 3, 5, 15]) {
    const { data } = await generate({
      model: 'rig', size: 64, view, floor: false, shape: 'clear', outlineWidth: 50,
    })
    const g = createCanvas(64, 64).getContext('2d')
    g.drawImage(await loadImage(data), 0, 0)
    const rgba = g.getImageData(0, 0, 64, 64).data
    for (let i = 0; i < 64; i++)
      for (const p of [i, 63 * 64 + i, i * 64, i * 64 + 63]) assert.ok(rgba[4 * p + 3] < 128)
  }
})

test('a 32px design outline covers 1/32 of the canvas at every output size', async () => {
  for (const size of [64, 128, 256, 512, 1024]) {
    async function span(outlineWidth) {
      const { data, code } = await generate({
        model: 'rig', size, view: 0, shape: 'clear', floor: false, outlineWidth,
      })
      assert.equal(readCode(code).options.outlineWidth, outlineWidth)
      const g = createCanvas(size, size).getContext('2d')
      g.drawImage(await loadImage(data), 0, 0)
      const row = g.getImageData(0, size / 2, size, 1).data
      let left = 0, right = size - 1
      while (left < size && row[4 * left + 3] < 128) left++
      while (right >= 0 && row[4 * right + 3] < 128) right--
      assert.ok(right > left)
      return right - left + 1
    }
    const thickness = ((await span(32)) - (await span(0))) / 2
    assert.ok(Math.abs(thickness - size / 32) <= 0.5, `${size}px: ${thickness}`)
  }
})
