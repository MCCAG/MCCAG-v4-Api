import { loadImage } from '@napi-rs/canvas'
import { readFile } from 'node:fs/promises'
import { setItems } from '../renderer/items.js'
import { setArmor } from '../renderer/armor.js'
import { needsItemAtlas, needsArmorAtlas } from '../renderer/rig-options.js'
import { render } from '../renderer/render.js'
import { gif } from '../renderer/export.js'
import { apng } from '../renderer/formats.js'
import { parameters } from '../parameters.js'
import { skinFor } from '../skins.js'
import { expandShare } from './share.js'

function atlas(file, install) {
  let ready
  return () =>
    (ready ??= readFile(new URL('../renderer/' + file, import.meta.url))
      .then((data) => loadImage(data))
      .then(install)
      .catch((error) => {
        ready = undefined
        throw error
      }))
}
const gear = atlas('Equipment.png', setArmor)
const items = atlas('Items.png', setItems)
const png = (frame) => new Blob([frame.toBuffer('image/png')], { type: 'image/png' })

export async function generate(request) {
  const input = await expandShare(request)
  const params = parameters(input)
  const { model, options, size, phase, format, code } = params
  const [skin] = await Promise.all([
    skinFor(params, input),
    model === 'rig' && needsItemAtlas(options) && items(),
    model === 'rig' && needsArmorAtlas(options) && gear(),
  ])
  const transparent = options.shape === 'clear'
  if (format === 'PNG') {
    const canvas = render(skin, model, options, size, { transparent, phase })
    return { type: 'image/png', data: canvas.toBuffer('image/png'), code }
  }
  const encode = format === 'APNG' ? apng : gif
  const image = await encode(skin, options, size, transparent, () => {}, png)
  return { type: image.type, data: Buffer.from(await image.arrayBuffer()), code }
}
