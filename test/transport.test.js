import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import { readFile } from 'node:fs/promises'
import { api, generate } from '../server.js'
import { catalog, parameters } from '../parameters.js'
import { generationRoute } from '../lib/request.js'
import { skinFor } from '../skins.js'

test('Model cache revalidates only for an authorized caller', async (t) => {
  const server = api({ token: 'local-test' })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/api/models'
  const headers = { Authorization: 'Bearer local-test' }
  const first = await fetch(url, { headers })
  assert.equal(first.status, 200)
  assert.equal(first.headers.get('vary'), 'Authorization')
  assert.equal(first.headers.get('cache-control'), 'private, no-cache')
  assert.deepEqual(await first.json(), JSON.parse(JSON.stringify(catalog)))
  const tag = first.headers.get('etag')
  assert.ok(tag)
  const conditional = { 'If-None-Match': '"old", W/' + tag }
  const hit = await fetch(url, { headers: { ...headers, ...conditional } })
  assert.equal(hit.status, 304)
  assert.equal(await hit.text(), '')
  const guest = await fetch(url, { headers: conditional })
  assert.equal(guest.status, 401)
  assert.equal(guest.headers.get('cache-control'), 'no-store')
  assert.equal(guest.headers.get('etag'), null)
  await guest.text()
})

test('Path fields decode once and stay inside their segment', () => {
  const route = (name) => generationRoute({ method: 'GET' }, '/api/generate/minimal/mojang/' + name)
  assert.equal(route('%41lex').username, 'Alex')
  assert.equal(route('%2541lex').username, '%41lex')
  for (const name of ['%2F','%5c','%00','%C0']) assert.throws(() => route(name), { status: 400 })
})

test('Numeric fields reject array/boolean coercion and still accept form strings', () => {
  const rig = { model: 'rig', size: '64', laItem: '639', phase: '0' }
  assert.equal(parameters(rig).options.laItem, 639)
  for (const invalid of [{ size: [64] }, { laItem: [639] }, { phase: false }, { format: ['PNG'] }])
    assert.throws(() => parameters({ ...rig, ...invalid }), { status: 400 })
  assert.throws(() => parameters({ code: [parameters(rig).code] }), { status: 400 })
  assert.throws(() => parameters({ ...rig, view: ['3'] }), { status: 400 })
})

test('Animation encoding yields and honors cancellation between frames', async () => {
  for (const format of ['APNG', 'GIF']) {
    const controller = new AbortController()
    const work = generate({ model: 'chibi', animate: true, size: 64, format }, {
      signal: controller.signal,
      schedule(start) {
        // Abort only after image preparation, while the frame loop is running.
        setImmediate(() => controller.abort())
        return start()
      },
    })
    await assert.rejects(work, { name: 'AbortError' })
  }
})

test('One partial upload leaves room for generation, two bound the work in flight', async (t) => {
  const app = api({ token: '' }).listen(0, '127.0.0.1')
  await once(app, 'listening')
  const origin = 'http://127.0.0.1:' + app.address().port
  const url = origin + '/api/generate'
  t.after(() => {
    app.close()
    app.closeAllConnections()
  })
  async function partial() {
    const started = once(app, 'request')
    const req = request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' } })
    const done = once(req, 'response')
    req.write('{"size":')
    await started
    return async (end) => {
      req.end(end)
      const [res] = await done
      res.resume()
      return res.statusCode
    }
  }
  const first = await partial()
  const local = await fetch(url + '?size=64')
  assert.equal(local.status, 200)
  await local.arrayBuffer()
  const second = await partial()
  const busy = await fetch(url)
  assert.equal(busy.status, 503)
  assert.equal(busy.headers.get('retry-after'), '2')
  await busy.text()
  const health = await fetch(origin + '/health')
  assert.equal((await health.json()).ok, true)
  assert.deepEqual(await Promise.all([first('64}'), second('bad}')]), [200, 400])
  const last = await fetch(url + '?size=64')
  assert.equal(last.status, 200)
  await last.arrayBuffer()
})

test('A disconnected client releases its upstream request', { timeout: 5000 }, async (t) => {
  const app = api({ token: '' }).listen(0, '127.0.0.1')
  await once(app, 'listening')
  t.after(() => app.close())
  const started = Promise.withResolvers()
  const stopped = Promise.withResolvers()
  t.mock.method(globalThis, 'fetch', (_, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => {
      stopped.resolve()
      reject(signal.reason)
    }, { once: true })
    started.resolve()
  }))
  const req = request('http://127.0.0.1:' + app.address().port + '/api/generate?username=Alex')
  req.on('error', () => {})
  req.end()
  await started.promise
  req.destroy()
  await stopped.promise
})

test('CSL texture strings and hash objects work, invalid keys never reach texture fetch', async (t) => {
  const png = await readFile(new URL('../renderer/Default.png', import.meta.url))
  const host = (process.env.MCCAG_SKIN_SITES ?? 'littleskin.cn').split(',')[0].trim().toLowerCase()
  if (!host) return t.skip('CSL disabled')
  let profile
  const paths = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    paths.push(new URL(url).pathname)
    return paths.length === 1 ? Response.json(profile) : new Response(png)
  })
  const load = () => skinFor({ method: 'website', identity: { host, name: 'Alex' } }, {})
  for (const entry of ['key-1', { hash: 'key-1' }]) {
    profile = { skins: { bad: null, default: entry } }
    paths.length = 0
    assert.ok((await load()).image)
    assert.deepEqual(paths, ['/csl/Alex.json', '/textures/key-1'])
  }
  for (const skins of ['invalid', {}, { a: '..' }, { b: { hash: 'a/b' } }]) {
    profile = { skins }
    paths.length = 0
    await assert.rejects(load, { status: 404 })
    assert.deepEqual(paths, ['/csl/Alex.json'])
  }
})
