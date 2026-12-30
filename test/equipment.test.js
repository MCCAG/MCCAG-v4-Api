import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { api, generate } from '../server.js'
import { parameters } from '../parameters.js'
import { expandShare } from '../lib/share.js'
import { armorSlots, hats, outfits } from '../renderer/rig-options.js'
import { readCode } from '../renderer/share.js'
import { readPose, writePose } from '../renderer/rig-params.js'

test('retain old equipment values and validate the new pieces by slot', () => {
  const classic = ['none', 'leather', 'chainmail', 'iron', 'copper', 'gold', 'diamond', 'netherite']
  for (const [part, values] of Object.entries(armorSlots)) {
    assert.deepEqual(values.slice(0, 8), classic)
    for (const material of values) {
      const { code, options } = parameters({ model: 'rig', options: { [part]: material } })
      assert.equal(readCode(code).options[part], material)
      assert.equal(readPose(writePose(options))[part], material)
    }
  }
  assert.equal(armorSlots.helmet[8], 'turtle')
  for (const material of ['turtle', ...hats]) {
    assert.throws(() => parameters({ model: 'rig', boots: material }), { status: 400 })
  }
})

test('mix hats, shirts and boots, and render the same still image from a code', async () => {
  const clean = await generate({ model: 'rig', size: 128 })
  for (const helmet of [...outfits, ...hats, 'diamond']) {
    const request = {
      model: 'rig',
      size: 128,
      options: { view: 4, helmet, chestplate: 'fortune', leggings: 'iron', boots: 'space' },
    }
    const result = await generate(request)
    assert.equal(result.type, 'image/png')
    assert.ok(!result.data.equals(clean.data))
    const copy = await generate({ code: result.code })
    assert.equal(readCode(copy.code).options.helmet, helmet)
    assert.ok(copy.data.equals(result.data), helmet)
  }
  assert.ok(clean.data.equals((await generate({ model: 'rig', size: 128 })).data))
})

test('only short codes use the resolver, with a bounded response and useful errors', async (t) => {
  const local = parameters({ model: 'rig', helmet: 'fortune' }).code
  const request = { code: '5VPWN7VZ', size: 64 }
  const mock = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(new URL(url).hostname, 'proxy.mccag.cn')
    assert.equal(init.redirect, 'error')
    assert.equal(JSON.parse(init.body).token, request.code)
    return Response.json({ code: local })
  })
  assert.deepEqual(await expandShare({ code: local }), { code: local })
  assert.equal(mock.mock.calls.length, 0)
  assert.deepEqual(await expandShare(request), { ...request, code: local })
  const uuid = 'a'.repeat(32)
  mock.mock.mockImplementation(async () => Response.json({ code: local, uuid }))
  assert.deepEqual(await expandShare(request), { ...request, code: local, username: uuid })
  for (const source of [{ method: 'default' }, { username: 'Alex' }, { skin: 'sample' }, { skinUrl: 'sample' }]) {
    const override = { ...request, ...source }
    assert.deepEqual(await expandShare(override), { ...override, code: local })
  }
  for (const [response, status] of [
    [new Response('', { status: 403 }), 403],
    [new Response('', { status: 404 }), 404],
    [new Response('x'.repeat(5000)), 503],
    [Response.json({ code: 'invalid' }), 503],
    [new Response('', { status: 429 }), 503],
  ]) {
    mock.mock.mockImplementationOnce(async () => response)
    await assert.rejects(() => expandShare(request), { status })
  }
})

test('request paths override query and body, malformed data never starts a render', async (t) => {
  const server = api({ token: 'test-only' }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  const run = (method, body, type = 'application/json') =>
    fetch(origin + '/api/generate/rig?modelType=side', {
      method,
      headers: { authorization: 'Bearer test-only', 'content-type': type },
      body,
    })
  assert.equal((await fetch(origin + '/api/models')).status, 401)
  assert.equal((await run('PUT', '{}')).status, 405)
  assert.equal((await run('POST', '[]')).status, 400)
  assert.equal((await run('POST', '{}', 'text/plain')).status, 415)
  const ok = await run('POST', 'modelType=minimal&helmet=santa&size=64', 'application/x-www-form-urlencoded')
  assert.equal(ok.status, 200)
  const settings = readCode(ok.headers.get('x-mccag-code'))
  assert.equal(settings.model, 'rig')
  assert.equal(settings.options.helmet, 'santa')
  await ok.arrayBuffer()
})
