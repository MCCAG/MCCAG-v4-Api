import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import holidays from '../examples/holidays.json' with { type: 'json' }
import { api, generate } from '../server.js'
import { parameters } from '../parameters.js'
import { readCode } from '../renderer/share.js'
import { readPose, writePose } from '../renderer/rig-params.js'
import { expressions, faceFields, outfits, tailored } from '../renderer/rig-options.js'

test('HTTP catalog, query parameters and preset bounds match the 3D editor', async (t) => {
  const server = api({ token: '' }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  const catalog = await (await fetch(base + '/api/models')).json()
  assert.equal(catalog.views, 24)
  assert.deepEqual(catalog.viewGroups, [[0, 9], [9, 15], [15, 21], [21, 24]])
  assert.deepEqual(catalog.expressions, expressions)
  assert.equal(catalog.expressions.length, 24) // Original face and 23 expressions
  assert.deepEqual(catalog.faceRanges, { faceX: [-100, 100], faceY: [-100, 100], faceScale: [55, 125] })
  assert.deepEqual(catalog.outlineRange, [0, 50])
  assert.deepEqual(catalog.stripeRange, [2, 26])
  assert.deepEqual(catalog.faceColors, ['browColor', 'scleraColor', 'pupilColor'])
  assert.deepEqual(catalog.outfits, outfits)
  assert.equal(outfits.length, 20)
  const url = base + '/api/generate/rig?size=128&'
  const response = await fetch(url + 'view=23&expression=wink&faceX=-100&faceY=100&faceScale=125&faceColor=%23edbc93')
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'image/png')
  const { options } = readCode(response.headers.get('x-mccag-code'))
  assert.equal(options.view, 23)
  assert.equal(options.portrait, true)
  assert.equal(options.onlyHead, false)
  assert.equal(options.expression, 'wink')
  assert.deepEqual([options.faceX, options.faceY, options.faceScale], [-100, 100, 125])
  assert.equal(options.faceColor, '#edbc93')
  assert.equal(options.faceManual, true)
  assert.equal(Buffer.from(await response.arrayBuffer()).readUInt32BE(16), 128)
  for (const invalid of [
    'view=24', 'view=2.5', 'expression=unknown', 'faceX=101', 'faceY=-101',
    'faceX=3.5', 'faceY=', 'faceScale=54', 'faceScale=126', 'faceManual=maybe',
    'portrait=bad', 'faceColor=fff', 'faceColor=%23abcdeg', 'chestplate=straw',
    'outlineWidth=-1', 'outlineWidth=51', 'outlineWidth=1.5', 'outlineColor=blue',
    'count=1', 'stripes=27', 'browColor=red', 'scleraColor=%23fff', 'pupilColor=%23aa55xx',
  ]) {
    const error = await fetch(url + invalid)
    assert.equal(error.status, 400, invalid)
    assert.match((await error.json()).error, /^Invalid /)
  }
})

test('all views retain the correct framing, face settings and equipment through MC1 and pose JSON', () => {
  for (let view = 0; view < 24; view++) {
    const outfit = tailored[view % tailored.length]
    const input = {
      view,
      expression: expressions[view],
      faceX: -70 + view, faceY: 55 - view, faceScale: 55 + view,
      faceManual: !!(view % 2), faceCover: !!(view % 3), faceColor: '#dfb08c',
      browColor: '#281914', scleraColor: view % 2 ? '#e2efff' : '', pupilColor: '#2253a7',
      outlineWidth: view % 2 ? 50 : view, outlineColor: '#fbad78', count: 2,
      helmet: outfit, chestplate: outfit, leggings: 'diamond', boots: 'pilot',
    }
    const result = parameters({ model: 'rig', options: input })
    const poseJson = writePose(result.options)
    for (const o of [readCode(result.code).options, readPose(poseJson), parameters({ model: 'rig', poseJson }).options]) {
      assert.equal(o.portrait, view >= 21)
      assert.equal(o.onlyHead, view < 3)
      for (const key of Object.keys(input)) assert.equal(o[key], input[key], key + ' view ' + view)
    }
    const swapped = parameters({ code: result.code, view: 5, boots: 'iron' }).options
    assert.equal(swapped.portrait, false)
    assert.equal(swapped.boots, 'iron')
    assert.equal(swapped.helmet, outfit)
    for (const key of faceFields) assert.equal(swapped[key], input[key])
  }
})

test('the original face and each expression produce distinct, repeatable renders', async () => {
  const seen = new Set()
  const request = { model: 'rig', size: 128, view: 0 }
  const original = await generate(request)
  for (const expression of expressions) {
    const { data } = await generate({ ...request, expression })
    seen.add(data.toString('base64'))
  }
  assert.equal(seen.size, expressions.length)
  assert.deepEqual((await generate({ ...request, expression: 'none' })).data, original.data)
})

test('all 12 portable web presets render without a resolver or a player account', async (t) => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected network request'))
  const examples = Object.values(holidays)
  assert.equal(examples.length, 12)
  const seen = new Set()
  for (const { code } of examples) {
    const source = readCode(code)
    assert.equal(source.identity, null)
    assert.equal(source.model, 'rig')
    assert.equal(parameters({ code }).code, code)
    const result = await generate({ code, size: 128 })
    assert.equal(result.type, 'image/png')
    assert.equal(result.data.readUInt32BE(16), 128)
    assert.deepEqual(readCode(result.code).options, source.options)
    seen.add(result.data.toString('base64'))
  }
  assert.equal(seen.size, examples.length)
})

test('short-code instructions resolve to the same look as the complete holiday code', async (t) => {
  const { code } = holidays.christmas
  const complete = await generate({ code, size: 128 })
  const resolver = t.mock.method(globalThis, 'fetch', async (_, options) => {
    assert.equal(JSON.parse(options.body).token, '5VPWN7VZ')
    return Response.json({ code })
  })
  const result = await generate({ code: '第一步：复制如下参数：5VPWN7VZ\n第二步：打开 mccag.cn', size: 128 })
  assert.equal(resolver.mock.calls.length, 1)
  assert.equal(result.code, complete.code)
  assert.deepEqual(result.data, complete.data)
})
