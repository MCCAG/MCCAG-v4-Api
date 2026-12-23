// Run with Node.js 22+. Pass a model ID to render only that example.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const examples = JSON.parse(await readFile(new URL('./requests.json', import.meta.url), 'utf8'))
const [model, skinPath] = process.argv.slice(2)
const api = new URL('/api/generate', process.env.MCCAG_API_URL || 'http://127.0.0.1:3000')
const token = process.env.MCCAG_API_TOKEN
if (model && !Object.hasOwn(examples, model)) throw Error('Choose ' + Object.keys(examples).join(', '))
const skin = skinPath ? await readFile(skinPath, 'base64') : null
await mkdir('mccag-output', { recursive: true })
const extensions = { 'image/png': 'png', 'image/gif': 'gif', 'image/apng': 'apng' }

// A single instance renders one request at a time.
for (const id of model ? [model] : Object.keys(examples)) {
  const payload = examples[id]
  if (skin) Object.assign(payload, { method: 'upload', skin })
  const response = await fetch(api, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(payload),
  })
  if (!response.ok) throw Error(id + ' HTTP ' + response.status + ' ' + (await response.text()))
  const format = extensions[response.headers.get('content-type')?.split(';')[0]]
  if (!format) throw Error('Expected a PNG, GIF or APNG image')
  const path = join('mccag-output', id + '.' + format)
  await writeFile(path, Buffer.from(await response.arrayBuffer()))
  console.log(path, response.headers.get('x-mccag-code'))
}
