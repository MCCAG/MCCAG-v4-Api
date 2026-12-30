import test from 'node:test'
import assert from 'node:assert/strict'
import { canvas, readSkin } from '../renderer/skin.js'
import { defaults } from '../renderer/render.js'
import { renderRig, setView } from '../renderer/rig.js'

function skin(hd, legacy = false) {
  const image = canvas(64 * hd, (legacy ? 32 : 64) * hd)
  const g = image.getContext('2d')
  g.fillRect(8 * hd, 8 * hd, hd, hd) // Valid face, black so it won't count as a marker.
  function stripe(x, y, colors) {
    for (const color of colors) {
      g.fillStyle = { R: '#f00', G: '#0f0', B: '#00f' }[color]
      g.fillRect(x++, y, 1, 1)
    }
  }
  return { image, stripe }
}

// Read colored runs in screen order, independent of framing and lighting.
function markerRows(image, arms, pitch, coat = false) {
  const parts = readSkin(image).parts(arms, 'off', coat)
  const options = { ...setView(defaults('rig'), 3), model: [pitch, 0, 0],
    voxelLayer: true, shadows: false, floor: false }
  const size = 160
  const frame = renderRig(parts, options, size)
  const { data } = frame.getContext('2d').getImageData(0, 0, size, size)
  const rows = new Set()
  for (let y = 0; y < size; y++) {
    let row = '', previous = ''
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const color = data[i] ? 'R' : data[i + 1] ? 'G' : data[i + 2] ? 'B' : ''
      if (color !== previous) row += color
      previous = color
    }
    if (row) rows.add(row)
  }
  return [...rows]
}

for (const [arms, hd, legacy] of [['classic', 1, false], ['slim', 2, false], ['classic', 1, true]]) {
  test(`palms and soles keep the front edge and column order (${arms}, ${hd}x, legacy=${legacy})`, () => {
    const { image, stripe } = skin(hd, legacy)
    const width = arms === 'slim' ? 3 : 4
    const bottoms = [[44 + width, 16, 'RG'], [8, 16, 'RB']]
    if (!legacy) bottoms.push([24, 48, 'GR'], [36 + width, 48, 'BR'])
    for (const [x, y, colors] of bottoms) {
      stripe(x * hd, (y + 4) * hd - 1, colors)
      stripe(x * hd, y * hd, 'B')
    }
    // From below: right hand, right foot, left foot, left hand. The front is up.
    assert.deepEqual(markerRows(image, arms, 90), [legacy ? 'RGRBBRGR' : 'RGRBGRBR', 'BBBB'])
  })
}

test('raised sleeve and trouser cutout walls follow the colored texels', () => {
  const { image, stripe } = skin(1)
  stripe(48, 35, 'RG')
  stripe(8, 35, 'BR')
  assert.deepEqual(markerRows(image, 'classic', 90, true), ['RGBR'])
  // Edge-on, only the walls of the two half-width patches remain visible.
  assert.deepEqual(markerRows(image, 'classic', 0, true), ['RG', 'BR'])
})
