import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { api } from '../server.js'
import { catalog } from '../parameters.js'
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
