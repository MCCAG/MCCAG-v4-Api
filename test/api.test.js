import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { api } from '../server.js'
import { readCode } from '../renderer/share.js'

test('render endpoints and share codes', async (t) => {
  const server = api({ token: '' }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  const get = (path, opts) => fetch(origin + path, opts)
  const post = (body) =>
    get('/api/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  assert.equal((await get('/health')).status, 200)
  const { models } = await (await get('/api/models')).json()
  assert.equal(models.length, 6)
  for (const model of models) {
    const res = await get('/api/generate/' + model + '?size=128&format=PNG')
    assert.equal(res.status, 200, model)
    const code = res.headers.get('x-mccag-code')
    assert.equal(readCode(code).model, model)
    const png = Buffer.from(await res.arrayBuffer())
    assert.equal(png.readUInt32BE(16), 128)
    const fromCode = await post({ code })
    assert.deepEqual(Buffer.from(await fromCode.arrayBuffer()), png)
  }
  for (const format of ['GIF', 'APNG']) {
    const response = await post({
      model: 'chibi',
      format,
      size: 64,
      options: { caption: 'Hi', captionTop: true },
    })
    const data = Buffer.from(await response.arrayBuffer())
    assert.equal(response.status, 200)
    assert.ok(format === 'GIF' ? data.toString('ascii', 0, 3) === 'GIF' : data.includes('acTL'))
  }
  const form = new FormData()
  form.append(
    'skin',
    new Blob([await readFile(new URL('../renderer/Default.png', import.meta.url))]),
    'skin.png',
  )
  form.append('modelType', 'rig')
  form.append('generateOptions', JSON.stringify({ view: 5, voxelLayer: true, laItem: 742 }))
  form.append('size', '128')
  const upload = await get('/api/generate', { method: 'POST', body: form })
  assert.equal(upload.status, 200)
  assert.equal(readCode(upload.headers.get('x-mccag-code')).options.voxelLayer, true)
  for (const input of [
    { size: 120 },
    { model: 'bad' },
    { skin: 'bad PNG' },
    { code: 'MC10000' },
    { model: 'rig', view: 9 },
    { method: 'url', skinUrl: 'https://example.invalid/a.png' },
  ])
    assert.equal((await post(input)).status, 400)
})
