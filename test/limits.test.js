import assert from 'node:assert/strict'
import test from 'node:test'
import { ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { renderCost, renderLimits } from '../lib/limits.js'
import { parameters } from '../parameters.js'
import { api } from '../server.js'

const peer = (ip, forwarded) => ({ socket: { remoteAddress: ip }, headers: { 'x-forwarded-for': forwarded } })
const a = peer('192.0.2.1'), b = peer('192.0.2.2')

test('default per-client and process budgets match the published one-minute allowances', async () => {
  const fresh = () => renderLimits({ env: {}, now: () => 0 })
  const requests = fresh()
  for (const [ip, count] of [[a, 90], [b, 90], [peer('192.0.2.3'), 60]]) {
    for (let i = 0; i < count; i++) requests(ip)
    if (count === 90) assert.throws(() => requests(ip), { status: 429, retryAfter: 1 })
  }
  assert.throws(() => requests(peer('192.0.2.4')), { status: 503, retryAfter: 1 })

  const work = fresh()
  const animation = parameters({ model: 'chibi', size: 512, format: 'GIF' })
  const single = parameters({ size: 1024 })
  assert.equal(renderCost(animation), 16)
  assert.equal(renderCost(single), 4)
  for (const ip of [a, b]) {
    for (let i = 0; i < 11; i++) await work(ip)(animation)
    await work(ip)(single)
    await assert.rejects(work(ip)(animation), { status: 429, retryAfter: 6 })
  }
  const c = peer('192.0.2.3')
  for (let i = 0; i < 7; i++) await work(c)(animation)
  await work(c)(single)
  await work(c)(single)
  await assert.rejects(work(c)(animation), { status: 503, retryAfter: 2 })
})

test('requests use the socket by default and only traverse explicitly trusted proxies', () => {
  const env = { MCCAG_CLIENT_RPM: '1' }
  const direct = renderLimits({ env, now: () => 0 })
  direct(peer('::ffff:127.0.0.1', '192.0.2.1'))
  assert.throws(() => direct(peer('127.0.0.1', '192.0.2.2')), { status: 429, retryAfter: 60 })
  const proxy = renderLimits({ env: { ...env, MCCAG_TRUSTED_PROXIES: '127.0.0.1, ::1' }, now: () => 0 })
  proxy(peer('127.0.0.1', '192.0.2.1, ::1'))
  proxy(peer('127.0.0.1', '192.0.2.2, ::1'))
  assert.throws(() => proxy(peer('127.0.0.1', '192.0.2.3, 192.0.2.1, ::1')), { status: 429 })
  proxy(peer('127.0.0.1', '192.0.2.4, invalid'))
  assert.throws(() => proxy(peer('127.0.0.1')), { status: 429 })
})

test('cost uses final size, supersampling and frame count and allows the largest legal outputs', async () => {
  const begin = () => renderLimits({ env: {}, now: () => 0 })(a)
  const large = parameters({ model: 'rig', size: 2048, quality: 2 })
  assert.equal(renderCost(large), 36)
  await begin()(large)
  for (const format of ['GIF', 'APNG']) {
    const max = parameters({ model: 'chibi', size: 2048, motion: 'turn', pixelated: false, format })
    assert.equal(renderCost(max), 512)
    assert.equal(renderCost(parameters({ code: max.code, size: 512, pixelated: true })), 16)
    assert.equal(renderCost(parameters({ code: max.code, size: 512, format: 'PNG' })), 1)
    await begin()(max) // Admission only. Do not allocate the full animation.
  }
})

test('work budgets refill continuously and rejected requests leave the other budget intact', async () => {
  let ms = 0
  const env = { MCCAG_CLIENT_RENDER_UNITS: '4', MCCAG_GLOBAL_RENDER_UNITS: '6' }
  const begin = renderLimits({ env, now: () => ms })
  const small = parameters({ size: 64 }), large = parameters({ size: 1024 })
  await begin(a)(large)
  await assert.rejects(begin(a)(small), { status: 429, retryAfter: 15 })
  await begin(b)(small)
  await assert.rejects(begin(b)(large), { status: 503, retryAfter: 30 })
  await begin(b)(small)
  ms = 14_999
  await assert.rejects(begin(a)(small), { status: 429, retryAfter: 1 })
  ms++
  await begin(a)(small)
})

// Dispatch through the actual HTTP handler without binding a port or opening a connection.
function request(server, url, source = a, token = 'test') {
  const req = Object.assign(Readable.from([]), { method: 'GET' }, source, { url,
    headers: { ...source.headers, authorization: 'Bearer ' + token } })
  const res = new ServerResponse(req)
  return new Promise(resolve => {
    res.end = () => resolve([res.statusCode, res.getHeader('Retry-After')])
    server.emit('request', req, res)
  })
}

test('HTTP rejects excess attempts before validation and leaves auth, health and catalog intact', async () => {
  let ms = 0
  const env = { MCCAG_CLIENT_RPM: '1', MCCAG_GLOBAL_RPM: '2' }
  const server = api({ token: 'test', begin: renderLimits({ env, now: () => ms }) })
  const bad = '/api/generate?size=bad'
  assert.deepEqual(await request(server, bad, a, 'wrong'), [401, undefined])
  assert.deepEqual(await request(server, bad), [400, undefined])
  assert.deepEqual(await request(server, bad), [429, '60'])
  assert.deepEqual(await request(server, bad, b), [400, undefined])
  assert.deepEqual(await request(server, bad, peer('192.0.2.3')), [503, '30'])
  assert.deepEqual(await request(server, '/health', a, ''), [200, undefined])
  assert.deepEqual(await request(server, '/api/models'), [200, undefined])
  ms = 60_000
  assert.deepEqual(await request(server, bad), [400, undefined])
})

test('pressure pauses heavy requests before skin decoding and automatically expires', async () => {
  let ms = 10_500, marker = '{"until":13}'
  const env = { MCCAG_PRESSURE_FILE: 'local.json' }
  const begin = renderLimits({ env, now: () => ms, read: async () => marker })
  const server = api({ token: 'test', begin })
  const code = parameters({ model: 'chibi', format: 'APNG', size: 64 }).code
  const url = '/api/generate?skin=bad&code=' + code
  assert.deepEqual(await request(server, url), [503, '3'])
  assert.deepEqual(await request(server, '/api/generate?size=1024&skin=bad'), [503, '3'])
  assert.deepEqual(await request(server, '/api/generate?size=64'), [200, undefined])
  ms = 13_000
  assert.deepEqual(await request(server, url), [400, undefined])
  marker = '{'
  await begin(b)(parameters({ model: 'chibi', format: 'GIF' }))
})

test('upload cap and two input slots still apply while admission is pending', async () => {
  const pending = Promise.withResolvers()
  const env = { MCCAG_PRESSURE_FILE: 'local.json' }
  const begin = renderLimits({ env, now: () => 0, read: () => pending.promise })
  const server = api({ token: 'test', begin })
  const url = '/api/generate?size=1024&skin=bad'
  const headers = { 'content-type': 'image/png', 'content-length': String(3 * 1024 * 1024 + 1) }
  assert.deepEqual(await request(server, url, { ...a, method: 'POST', headers }), [413, undefined])
  const first = request(server, url), second = request(server, url)
  assert.deepEqual(await request(server, url), [503, '2'])
  pending.resolve('{"until":9}')
  assert.deepEqual(await Promise.all([first, second]), [[503, '9'], [503, '9']])
  assert.deepEqual(await request(server, '/api/generate?size=bad'), [400, undefined])
})
