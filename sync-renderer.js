// Rebuild the vendored renderer from a sibling checkout of the V4 web editor.
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'

const source = resolve(import.meta.dirname, process.argv[2] || '../MCCAG-v4')
const target = join(import.meta.dirname, 'renderer')
const modules = [
  'chibi',
  'chibi-frames',
  'export',
  'formats',
  'gifenc',
  'items',
  'legacy',
  'patterns',
  'render',
  'rig',
  'rig-params',
  'share',
  'skin',
  'sprite',
]
await mkdir(target, { recursive: true })
for (const name of modules) {
  let code = await readFile(join(source, 'studio', name + '.js'), 'utf8')
  if (name === 'skin' || name === 'legacy') {
    code =
      "import { createCanvas } from '@napi-rs/canvas'\n" +
      code.replace(/document\.createElement\(['"]canvas['"]\)/g, 'createCanvas(1, 1)')
  }
  if (name === 'export') code = code.split('export function saveFile(')[0]
  if (/\bdocument\./.test(code)) throw Error('Browser dependency in ' + name)
  await writeFile(join(target, name + '.js'), code)
}
await copyFile(join(source, 'studio/gifenc.LICENSE.txt'), join(target, 'gifenc.LICENSE.txt'))
for (const file of ['Default.png', 'Items.png']) {
  await copyFile(join(source, 'Resources', file), join(target, file))
}
