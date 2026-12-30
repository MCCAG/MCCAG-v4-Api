import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { defaults } from '../renderer/render.js'
import { withExpression } from '../renderer/expressions.js'
import { itemAnchor } from '../renderer/items.js'

test('both grips stay on a padded shaft and follow mirrored tools', () => {
  for (const tilt of [-1, 0, 1]) {
    const img = createCanvas(32, 32)
    const g = img.getContext('2d')
    g.fillStyle = 'rgba(30,60,120,.08)'
    g.fillRect(0, 0, 32, 32)
    g.fillStyle = '#216e64'
    for (let dy = 0; dy < 20; dy++) g.fillRect(18 + tilt * (dy - 10), 2 + dy, 2, 1)
    const point = itemAnchor(img, false)
    assert.deepEqual(itemAnchor(img, true), point)
    const [x, y] = point.map((v) => Math.floor(v + 16))
    assert.equal(g.getImageData(x, y, 1, 1).data[3], 255)
    assert.ok(y >= 15 && y <= 19)
    assert.equal(Math.sign(x - 18), tilt)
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
  assert.equal(at(bright, 2.5, 5.5), colors.i)
  assert.equal(at(bright, 5.5, 5.5), colors.j)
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
