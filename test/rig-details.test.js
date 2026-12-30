import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { defaults } from '../renderer/render.js'
import { naturalColors, withExpression } from '../renderer/expressions.js'
import { heldItem } from '../renderer/held-items.js'
import { itemMesh, itemTile, setItems } from '../renderer/items.js'
import { needsItemAtlas, tridentId } from '../renderer/rig-options.js'
import { makeCode, readCode } from '../renderer/share.js'

test('choosing the trident uses its full shaft and three prongs without loading the item atlas', () => {
  const options = { ...defaults('rig'), onlyHead: false, laItem: tridentId }
  assert.equal(needsItemAtlas(options), false)
  assert.equal(needsItemAtlas({ ...options, raItem: 648 }), true)
  assert.equal(needsItemAtlas({ ...options, raItem: 648, raVisible: false }), false)
  assert.equal(needsItemAtlas({ ...options, raItem: 648, onlyHead: true }), false)
  const equipped = { ...options, raItem: 650, laItemScale: 130, laGrip: true, laItemY: 32 }
  const code = makeCode({ model: 'rig', size: 512, format: 'PNG', options: equipped })
  const restored = readCode(code).options
  for (const key of ['laItem', 'raItem', 'laItemScale', 'laGrip', 'laItemY'])
    assert.equal(restored[key], equipped[key], key)
  for (const side of [-1, 1]) {
    const normal = heldItem(tridentId, side, false)
    const upright = heldItem(tridentId, side, true)
    assert.equal(upright.image, normal.image)
    assert.deepEqual(normal.origin, upright.origin)
    const { image } = normal
    assert.equal(image.height, 31)
    const pixels = image.getContext('2d').getImageData(0, 0, 5, 31).data
    const row = (y) => Array.from({ length: 5 }, (_, x) => +(pixels[4 * (5 * y + x) + 3] > 0))
    assert.deepEqual(row(0), [0, 0, 1, 0, 0])
    assert.deepEqual(row(2), [1, 0, 1, 0, 1])
    assert.deepEqual(row(4), [1, 1, 1, 1, 1])
    for (let y = 6; y < 31; y++) assert.deepEqual(row(y), [0, 0, 1, 0, 0])
    for (const { position } of [normal, upright]) {
      assert.equal(Math.hypot(...position([0, -0.5, 0])), 0, 'grip stays centred')
      const tip = position([0, -15.5, 0])
      const tail = position([0, 15.5, 0])
      assert.ok(Math.abs(Math.hypot(...tip.map((v, i) => v - tail[i])) - 31) < 1e-8)
    }
    assert.ok(normal.position([0, -15.5, 0])[2] > 14)
    assert.ok(upright.position([0, -15.5, 0])[0] * side > 0, 'leans away from the face')
  }
})

test('tool, rod and inventory display frames stay independent, with no brightness-based bumps', async () => {
  const atlas = await loadImage(fileURLToPath(new URL('../renderer/Items.png', import.meta.url)))
  setItems(atlas)
  const trident = heldItem(1153, 1, false)
  assert.notEqual(itemTile(1153), trident.image)
  for (const id of [639, 648, 650, 678, 750, 801, 806, 813, 814, 816, 859, 954, 955, 958, 1128, 1137, 1153, 1157, 1226, 1259]) {
    for (const side of [-1, 1]) {
      for (const grip of [true, false]) {
        const { image, origin, position } = heldItem(id, side, grip, 3)
        const faces = itemMesh(image)
        assert.ok(faces.length > 0, String(id))
        let touchesHand = false
        for (const [a, b, c, uv] of faces) {
          for (const p of [a, b, c]) {
            assert.equal(Math.abs(p[2]), 0.5)
            assert.ok(position(p).every(Number.isFinite))
          }
          if (touchesHand || uv[2] === 0) continue
          // A visible texel on either face must reach even the slimmer hand.
          const from = Math.min(a[0], b[0]), to = Math.max(a[0], b[0])
          for (let x = from + 0.5; x < to; x++) {
            const [u, v, w] = position([x, a[1] + 0.5, a[2]])
            if (Math.abs(u + origin[0]) <= 1.5 && Math.abs(v + origin[1] - 4) <= 2 && Math.abs(w + origin[2]) <= 2)
              touchesHand = true
          }
        }
        assert.ok(touchesHand, `floating item #${id}, side ${side}, alternate ${grip}`)
      }
    }
  }
  const blade = heldItem(648, -1, false).position
  const rod = heldItem(750, -1, false).position
  assert.ok(blade([12, -12, 0])[2] > 12)
  assert.ok(Math.abs(blade([-10, 10, 0])[2]) < 0.5)
  assert.ok(rod([12, -12, 0])[1] < blade([12, -12, 0])[1])
  for (const id of [639, 806, 816]) {
    for (const grip of [false, true]) {
      const project = heldItem(id, 1, grip).position
      const a = project([0, 0, 0])
      const b = project([1, 0, 0])
      assert.ok(Math.abs(Math.hypot(...a.map((v, i) => v - b[i])) - (grip ? 0.32 : 0.44)) < 1e-8)
    }
  }
})

test('eye repair respects hair, differently coloured pupils and explicit colours', () => {
  const base = createCanvas(8, 8)
  const g = base.getContext('2d')
  const colors = {
    h: '#704331', s: '#e5aa7a', b: '#422d2b', i: '#4d63b1',
    j: '#318366', w: '#fefcf9', m: '#ac4b49',
  }
  const rows = ['hhhhhhhh','hhhhhhhh','sbbssbbs','swissjws','ssssssss','ssssssss','sssmmsss','ssssssss']
  rows.forEach((row, y) => [...row].forEach((v, x) => {
    g.fillStyle = colors[v]
    g.fillRect(x, y, 1, 1)
  }))
  const original = base.toBuffer('image/png')
  const front = { base }
  const draw = (overrides) => withExpression(front, { ...defaults('rig'), ...overrides }).base
  function at(image, x, y) {
    const unit = image.width / 8
    const pixel = image.getContext('2d').getImageData(Math.floor(x * unit), Math.floor(y * unit), 1, 1)
    return '#' + Buffer.from(pixel.data.subarray(0, 3)).toString('hex')
  }
  assert.equal(draw({ expression: 'none' }), base)
  const bright = draw({ expression: 'bright' })
  assert.deepEqual(naturalColors(front, 'bright'), {
    browColor: colors.b, scleraColor: colors.w, pupilColor: colors.i,
  })
  assert.equal(at(bright, 1.5, 4.25), colors.b)
  assert.equal(at(bright, 1.5, 5.5), colors.w)
  assert.equal(at(bright, 2.5, 5.5), colors.i)
  assert.equal(at(bright, 5.5, 5.5), colors.j)
  const custom = { browColor: '#73552a', scleraColor: '#caeeff', pupilColor: '#107988' }
  const changed = draw({ expression: 'bright', ...custom })
  assert.equal(at(changed, 1.5, 4.25), custom.browColor)
  assert.equal(at(changed, 1.5, 5.5), custom.scleraColor)
  assert.equal(at(changed, 5.5, 5.5), custom.pupilColor)
  const auto = draw({ expression: 'bright', browColor: '', scleraColor: '', pupilColor: '' })
  assert.deepEqual(auto.toBuffer('image/png'), bright.toBuffer('image/png'))
  // V4.7 has a two-pixel grin. Recolouring the eyes must not tint the teeth or lips.
  const grin = draw({ expression: 'grin', ...custom })
  assert.equal(at(grin, 3.75, 6.75), '#fffdf5')
  assert.equal(at(grin, 3.25, 6.75), at(draw({ expression: 'grin' }), 3.25, 6.75))
  for (const expression of ['cool', 'stars', 'love']) {
    const original = draw({ expression })
    assert.deepEqual(draw({ expression, ...custom }).toBuffer('image/png'), original.toBuffer('image/png'))
  }
  const classic = draw({
    expression: 'classic', browColor: '#7e5134', pupilColor: '#434567', scleraColor: '#cdefff',
  })
  assert.equal(at(classic, 1.5, 4.25), '#7e5134')
  assert.equal(at(classic, 1.5, 5.5), '#cdefff')
  assert.equal(at(classic, 2.5, 5.5), '#434567')
  const moved = draw({ expression: 'classic', faceX: 0, faceY: -100, faceScale: 55,
    faceCover: true, faceManual: true, faceColor: '#c0ffee' })
  for (const [x,y] of [[1,2],[2,3],[5,3],[6,2],[3,6],[4,6]]) assert.equal(at(moved,x+.25,y+.25),'#c0ffee')
  assert.equal(at(moved, .5, .5), colors.h)
  assert.deepEqual(base.toBuffer('image/png'), original)
})
