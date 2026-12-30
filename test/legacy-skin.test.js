import test from 'node:test'
import assert from 'node:assert/strict'
import { canvas, readSkin } from '../renderer/skin.js'

test('classic and 3D previews agree on unpainted legacy hat filler', () => {
  for (const scale of [1, 2]) {
    const image = canvas(64 * scale, 32 * scale)
    const g = image.getContext('2d')
    g.fillStyle = 'black'
    g.fillRect(0, 0, image.width, image.height)
    const source = readSkin(image)
    const alpha = input => input.getContext('2d').getImageData(40 * scale, 8 * scale, 1, 1).data[3]
    assert.equal(alpha(source.image), 0)
    assert.equal(source.parts().head.front.outer, null)
    assert.equal(alpha(image), 255)
    g.clearRect(32 * scale, 0, scale, scale)
    const withHat = readSkin(image)
    assert.equal(alpha(withHat.image), 255)
    assert.ok(withHat.parts().head.front.outer)
  }
})
