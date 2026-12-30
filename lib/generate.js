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
// Yield to the HTTP event loop while the native encoder handles each PNG.
const png = async (frame) => new Blob([await frame.encode('png')], { type: 'image/png' })

export async function generate(request, { signal, schedule = (run) => run(), admit } = {}) {
  signal?.throwIfAborted()
  const input = await expandShare(request, signal)
  signal?.throwIfAborted()
  const params = parameters(input)
  if (admit) {
    await admit(params)
    signal?.throwIfAborted()
  }
  const { model, options } = params
  const [skin] = await Promise.all([
    skinFor(params, input, signal),
    model === 'rig' && needsItemAtlas(options) && items(),
    model === 'rig' && needsArmorAtlas(options) && gear(),
  ])
  return schedule(() => {
    signal?.throwIfAborted()
    return encodeImage(skin, params, signal)
  })
}

async function encodeImage(skin, { model, options, size, phase, format, code }, signal) {
  const transparent = options.shape === 'clear'
  if (format === 'PNG') {
    const canvas = render(skin, model, options, size, { transparent, phase })
    const data = await canvas.encode('png')
    signal?.throwIfAborted()
    return { type: 'image/png', data, code }
  }
  const encode = format === 'APNG' ? apng : gif
  const checkFrame = () => signal?.throwIfAborted()
  const image = await encode(skin, options, size, transparent, checkFrame, png)
  checkFrame()
  return { type: image.type, data: Buffer.from(await image.arrayBuffer()), code }
}
