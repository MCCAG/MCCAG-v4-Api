import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import manifest from '../package.json' with { type: 'json' }
import { api } from '../server.js'
import { readCode, shortToken } from '../renderer/share.js'
import { skinFor } from '../skins.js'

test('accept localized sharing instructions and distinguish legacy codes', () => {
  const steps = '第一步：复制如下参数：5VPWN7VZ\n第二步：打开 mccag.cn 我的世界头像生成器网站。\n第三步：点击「分享参数」-「粘贴参数」会自动读取剪贴板并加载。'
  assert.equal(shortToken(steps), '5VPWN7VZ')
  assert.equal(shortToken('Step 1: 5vpwn7vz\r\nStep 2: Open mccag.cn.'), '5VPWN7VZ')
  assert.equal(shortToken('5VPW-N7VZ'), '5VPWN7VZ')
  assert.equal(shortToken('MC1QmRy6ZTk6o'), '')
  assert.equal(shortToken('mccag.cn'), '')
})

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
  assert.deepEqual(await (await get('/health')).json(), { ok: true, version: manifest.version })
  const hand = await post({ model: 'rig', options: { laItemX: -180, raItemZ: 93 } })
  assert.equal(hand.status, 200)
  const handOptions = readCode(hand.headers.get('x-mccag-code')).options
  assert.equal(handOptions.laItemX, -180)
  assert.equal(handOptions.raItemZ, 93)
  assert.equal((await post({ model: 'rig', options: { raItemY: 181 } })).status, 400)
  const { models } = await (await get('/api/models')).json()
  assert.equal(models.length, 6)
  for (const model of models) {
    const res = await get('/api/generate/' + model + '?size=128&format=PNG')
    assert.equal(res.status, 200, model)
    const code = res.headers.get('x-mccag-code')
    const decoded = readCode(code)
    assert.equal(decoded.model, model)
    if (model === 'minimal') {
      assert.equal(decoded.options.layer, 'raised')
      assert.equal(decoded.options.coatLayer, 'raised')
    }
    if (model === 'side') assert.equal(decoded.options.originalModel, false)
    if (model === 'rig') assert.equal(decoded.options.voxelLayer, true)
    if (model === 'chibi') assert.equal(decoded.options.pixelated, true)
    const png = Buffer.from(await res.arrayBuffer())
    assert.equal(png.readUInt32BE(16), 128)
    const fromCode = await post({ code })
    assert.deepEqual(Buffer.from(await fromCode.arrayBuffer()), png)
  }
  for (const facing of ['left','right']) {
    const res = await post({ model:'side', facing, size:128 })
    assert.equal(res.status,200)
    assert.equal(readCode(res.headers.get('x-mccag-code')).options.facing, facing)
    await res.arrayBuffer()
  }
  assert.equal(readCode('MC13sjU3CU7G').options.mirror, true)
  for (const view of [6, 7, 8]) {
    const options = {
      view, helmet: 'turtle', chestplate: 'diamond', leggings: 'gold', boots: 'netherite',
      laScale: 25, rlScale: 200, ambientColor: '#ccedff', lightColor: '#ffc665', connectedJoints: view !== 7,
    }
    const res = await post({ model: 'rig', size: 128, options })
    assert.equal(res.status, 200)
    const decoded = readCode(res.headers.get('x-mccag-code')).options
    for (const [key, value] of Object.entries(options)) assert.equal(decoded[key], value)
    assert.ok((await res.arrayBuffer()).byteLength > 320)
  }
  for (const options of [{ boots: 'turtle' }, { helmet: 'invalid' }, { bodyScale: 24 }, { raScale: 201 }, { ambientColor: '#zzz' }, { view: 24 }])
    assert.equal((await post({ model: 'rig', options })).status, 400)
  assert.equal(readCode('MC1WsKTbm').options.connectedJoints, false)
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
  for (const captionTop of [true, false]) {
    for (const captionGap of [0, 25, 50]) {
      const res = await post({ model: 'chibi', size: 128, format: 'PNG', caption: 'Hi', captionTop, captionGap })
      assert.equal(res.status, 200)
      const decoded = readCode(res.headers.get('x-mccag-code')).options
      assert.equal(decoded.captionTop, captionTop)
      assert.equal(decoded.captionGap, captionGap)
      await res.arrayBuffer()
    }
  }
  for (const captionY of [-50, 0, 50, 100, 150]) {
    const result = await post({model: 'chibi', size: 64, format: 'PNG', caption: 'Hi', captionY})
    assert.equal(result.status, 200)
    assert.equal(readCode(result.headers.get('x-mccag-code')).options.captionY, captionY)
    await result.arrayBuffer()
  }
  const classic = await post({ model: 'chibi', size: 64, format: 'APNG', pixelated: false, motion: 'wave' })
  assert.equal(readCode(classic.headers.get('x-mccag-code')).options.pixelated, false)
  const animation = Buffer.from(await classic.arrayBuffer())
  assert.equal(animation.readUInt32BE(animation.indexOf('acTL') + 4), 2)
  const side = await post({ model: 'side', size: 64, layer: 'flat', coat: false })
  const { options } = readCode(side.headers.get('x-mccag-code'))
  assert.equal(options.layer, 'flat')
  assert.equal(options.coat, false)
  const original = await post({ model: 'side', size: 64, originalModel: true, mirror: true })
  assert.equal(readCode(original.headers.get('x-mccag-code')).options.originalModel, true)
  const totem = await post({ model: 'minimal', size: 64, layer: 'flat', coatLayer: 'off' })
  const layers = readCode(totem.headers.get('x-mccag-code')).options
  assert.equal(layers.layer, 'flat')
  assert.equal(layers.coatLayer, 'off')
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
    { model: 'rig', view: -1 },
    { method: 'url', skinUrl: 'https://example.invalid/a.png' },
  ])
    assert.equal((await post(input)).status, 400)
})

test('missing Mojang player cannot silently become a mirror placeholder', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }))
  await assert.rejects(skinFor({ method: 'mojang', identity: { name: 'Not_A_Player' } }, {}), { status: 404 })
  assert.equal(upstream.mock.calls.length, 1)
})

test('official names and UUIDs resolve to the verified texture without forwarding other inputs', async (t) => {
  const png = await readFile(new URL('../renderer/Default.png', import.meta.url))
  const profile = { uuid: 'a'.repeat(32), player: 'Alex', texture: 'b'.repeat(64) }
  let expected
  const upstream = t.mock.method(globalThis, 'fetch', async (url, request) => {
    assert.equal(request.redirect, 'error')
    if (url === 'https://proxy.mccag.cn/?api=skin') {
      assert.equal(request.method, 'POST')
      assert.deepEqual(JSON.parse(request.body), { player: expected })
      return Response.json(profile)
    }
    assert.equal(url, 'https://textures.minecraft.net/texture/' + profile.texture)
    assert.equal(request.body, undefined)
    return new Response(png)
  })
  for (const name of ['aLeX', 'AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA']) {
    expected = name
    const skin = await skinFor({ method: 'mojang', identity: { name } }, { skin: 'ignored' })
    assert.ok(skin.image.width >= 64)
  }
  assert.equal(upstream.mock.calls.length, 4)
  expected = 'Other'
  await assert.rejects(skinFor({ method: 'mojang', identity: { name: expected } }, {}), { status: 502 })
  assert.equal(upstream.mock.calls.length, 5)
})

test('missing texture and unavailable service have different errors', async (t) => {
  const player = { method: 'mojang', identity: { name: 'a'.repeat(32) } }
  let status = 404
  t.mock.method(globalThis, 'fetch', async (url) =>
    url === 'https://proxy.mccag.cn/?api=skin'
      ? Response.json({ uuid:player.identity.name, player:'Test', texture:'b'.repeat(64) })
      : new Response(null, { status }),
  )
  await assert.rejects(skinFor(player, {}), { status: 404 })
  status = 503
  await assert.rejects(skinFor(player, {}), { status: 502 })
})

test('official generation stops before fetching a restricted texture', async t => {
  const api = t.mock.method(globalThis, 'fetch', async (url, request) => {
    assert.equal(url, 'https://proxy.mccag.cn/?api=skin')
    assert.deepEqual(JSON.parse(request.body), { player:'Player' })
    return new Response(null,{ status:403 })
  })
  await assert.rejects(skinFor({method:'mojang',identity:{name:'Player'}},{}),{status:403})
  assert.equal(api.mock.calls.length,1)
})
