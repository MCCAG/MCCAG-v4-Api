// Rebuild the vendored renderer from a sibling checkout of the V4 web editor.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'

const verify = process.argv.includes('--check')
const source = resolve(
  import.meta.dirname,
  process.argv.slice(2).find((arg) => arg !== '--check') || '../MCCAG-v4',
)
const differences = []
const target = join(import.meta.dirname, 'renderer')
const modules = [
  'armor',
  'chibi',
  'chibi-frames',
  'export',
  'expression-art',
  'expressions',
  'formats',
  'gifenc',
  'headwear',
  'held-items',
  'items',
  'legacy',
  'outline',
  'patterns',
  'render',
  'rig',
  'rig-options',
  'rig-params',
  'share',
  'skin',
  'skin-profile',
  'sprite',
  'wardrobe',
  'wardrobe-hats',
]
async function sync(name, data) {
  const file = join(target, name)
  const expected = Buffer.from(data)
  const current = await readFile(file).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
  if (current?.equals(expected)) return
  if (verify) differences.push(name)
  else await writeFile(file, expected)
}
if (!verify) await mkdir(target, { recursive: true })
for (const name of modules) {
  let code = await readFile(join(source, 'studio', name + '.js'), 'utf8')
  code = code.replaceAll('\r\n', '\n')
  if (name === 'skin') {
    code =
      "import { createCanvas } from '@napi-rs/canvas'\n" +
      code.replace(/document\.createElement\(['"]canvas['"]\)/g, 'createCanvas(1, 1)')
  }
  if (name === 'export') code = code.split('export function saveFile(')[0]
  if (/\bdocument\./.test(code)) throw Error('Browser dependency in ' + name)
  await sync(name + '.js', code)
}
await sync(
  'gifenc.LICENSE.txt',
  (await readFile(join(source, 'studio/gifenc.LICENSE.txt'), 'utf8')).replaceAll('\r\n', '\n'),
)
for (const file of ['Default.png', 'Items.png', 'Equipment.png', 'Equipment-NOTICE.txt']) {
  const data = await readFile(join(source, 'Resources', file))
  await sync(file, file.endsWith('.txt') ? data.toString().replaceAll('\r\n', '\n') : data)
}
if (differences.length) throw Error('Run npm run sync to update: ' + differences.join(', '))
