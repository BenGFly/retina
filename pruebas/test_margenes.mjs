// node --test pruebas/test_margenes.mjs   (sin GPU, sin FFmpeg)
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { continuidad } from '../herramientas/continuidad.mjs'
import { analizaPistas } from '../herramientas/movimiento.mjs'

const ruta = nombre => fileURLToPath(new URL('../herramientas/' + nombre, import.meta.url))
const centro = [500, 250, 40]
const pistas = (lista, { width = 1000, height = 500, inicio = 0, paso = 1, nombre = 'a', extra = {} } = {}) => ({
  width, height, fps: 24, ...extra, frames: lista.map((v, i) => ({
    frame: inicio + i * paso, subjects: { base: [width / 2 + i, height / 2, 40], ...(v === undefined ? {} : { [nombre]: v }) }
  }))
})
const terna = pt => pistas([centro, pt, centro])
const busca = (r, s) => r.motion.find(m => m.subject === s)
const bordes = r => r.findings.filter(h => h.kind === 'frame_edge')
function cli(args) {
  const r = spawnSync(process.execPath, [ruta('retina.mjs'), ...args], { encoding: 'utf8', windowsHide: true })
  assert.deepEqual([r.stderr, r.stdout.trim().split('\n').length], ['', 1])
  return [r.status, JSON.parse(r.stdout)]
}
function mcp(mensajes) {
  const r = spawnSync(process.execPath, [ruta('mcp.mjs')], {
    input: mensajes.map(m => JSON.stringify({ jsonrpc: '2.0', ...m })).join('\n') + '\n', encoding: 'utf8', windowsHide: true })
  assert.equal(r.stderr, '')
  return new Map(r.stdout.trim().split('\n').map(l => { const o = JSON.parse(l); return [o.id, o] }))
}

test('Sin opción no emite nada extra; con opción mide centro, ignora diámetro y acepta igualdad positiva', () => {
  const sin = analizaPistas(pistas([[-20, 250, 40], [-10, 250, 40], [-5, 250, 40]]), {})
  assert.deepEqual([Object.hasOwn(busca(sin, 'a'), 'minMargin'), bordes(sin)], [false, []])

  const r = analizaPistas(pistas([[60, 250, 500], [40, 250, 500], [70, 250, 500]]), { margins: [['a', 40]] })
  assert.deepEqual(busca(r, 'a').minMargin, { frame: 1, value: 40, side: 'left', threshold: 40, unit: 'px', samples: 3 })
  assert.deepEqual([Object.hasOwn(busca(r, 'base'), 'minMargin'), r.findings], [false, []])

  for (const [pt, side] of [[[50, 250, 300], 'left'], [[500, 50, 300], 'top'], [[950, 250, 300], 'right'], [[500, 450, 300], 'bottom']]) {
    const ok = analizaPistas(terna(pt), { margins: [['a', 50]] })
    assert.deepEqual(busca(ok, 'a').minMargin, { frame: 1, value: 50, side, threshold: 50, unit: 'px', samples: 3 })
    assert.deepEqual(bordes(ok), [])
  }
  const tope = analizaPistas(terna(centro), { margins: [['a', 250]] })
  assert.deepEqual([busca(tope, 'a').minMargin.value, bordes(tope)], [250, []])
})

test('La igualdad decimal a derecha y abajo separa dos salidas sin ocultar las de tamaño subpíxel', () => {
  for (const [t, x, y, lado] of [[128.11, 1791.89, 540, 'right'], [64.18, 960, 1015.82, 'bottom']]) {
    const medir = deltas => analizaPistas(pistas(deltas.map(d => [
      x + (lado === 'right' ? d : 0), y + (lado === 'bottom' ? d : 0), 40
    ]), { width: 1920, height: 1080 }), { margins: [['a', t]] })
    const igual = medir([-1, 0, -1])
    assert.deepEqual(bordes(igual), [])
    assert.deepEqual(busca(igual, 'a').minMargin, { frame: 1, value: t, side: lado, threshold: t, unit: 'px', samples: 3 })
    assert.deepEqual(bordes(medir([1e-8, 0, 1e-8])).map(b => [b.from, b.to]), [[0, 0], [2, 2]])
  }
})

test('Un margen positivo diminuto no admite ninguna de las cuatro fronteras', () => {
  for (const p of [[0, 250, 40], [1000, 250, 40], [500, 0, 40], [500, 500, 40]]) {
    const r = analizaPistas(terna(p), { margins: [['a', 1e-16]] })
    assert.deepEqual(bordes(r).map(b => [b.from, b.value]), [[1, 0]])
  }
})

test('Cuatro bordes, salidas negativas y frontera a cero', () => {
  for (const [pt, side, value, threshold, falla] of [
    [[20, 250, 40], 'left', 20, 40, 1], [[500, 15, 40], 'top', 15, 40, 1], [[975, 250, 40], 'right', 25, 40, 1], [[500, 490, 40], 'bottom', 10, 40, 1],
    [[-12, 250, 40], 'left', -12, 40, 1], [[500, -7, 40], 'top', -7, 40, 1], [[1008, 250, 40], 'right', -8, 40, 1], [[500, 506, 40], 'bottom', -6, 40, 1],
    [[0, 250, 40], 'left', 0, 0, 0], [[500, 0, 40], 'top', 0, 0, 0], [[999.5, 250, 40], 'right', .5, 0, 0], [[500, 499.5, 40], 'bottom', .5, 0, 0],
    [[1000, 250, 40], 'right', 0, 0, 1], [[500, 500, 40], 'bottom', 0, 0, 1], [[-3, 250, 40], 'left', -3, 0, 1]
  ]) {
    const r = analizaPistas(terna(pt), { margins: [['a', threshold]] })
    assert.deepEqual(busca(r, 'a').minMargin, { frame: 1, value, side, threshold, unit: 'px', samples: 3 })
    assert.deepEqual(bordes(r), falla ? [{ subject: 'a', kind: 'frame_edge', from: 1, frame: 1, peakFrame: 1, to: 1, value, side, threshold, unit: 'px' }] : [])
  }
})

test('Agrupa consecutivos al cambiar de lado y parte en recuperación, nulo, ausencia y corte', () => {
  const r = analizaPistas(pistas([[80, 80, 40], [30, 45, 40], [35, -8, 40], [40, 20, 40], [80, 80, 40]], { inicio: 10, paso: .5 }), { margins: [['a', 50]] })
  assert.deepEqual(busca(r, 'a').minMargin, { frame: 11, value: -8, side: 'top', threshold: 50, unit: 'px', samples: 5 })
  assert.deepEqual(bordes(r), [{ subject: 'a', kind: 'frame_edge', from: 10.5, frame: 10.5, peakFrame: 11, to: 11.5, value: -8, side: 'top', threshold: 50, unit: 'px' }])

  for (const sep of [[80, 80, 40], null, undefined]) {
    const s = analizaPistas(pistas([[20, 250, 40], sep, [985, 250, 40]]), { margins: [['a', 40]] })
    assert.equal(busca(s, 'a').minMargin.samples, sep ? 3 : 2)
    assert.deepEqual(bordes(s).map(h => [h.from, h.frame, h.peakFrame, h.to, h.side, h.value]), [[0, 0, 0, 0, 'left', 20], [2, 2, 2, 2, 'right', 15]])
  }
  const corte = analizaPistas(pistas([[30, 250, 40], [20, 250, 40], [10, 250, 40], [80, 250, 40]]), { cuts: [2], margins: [['a', 40]] })
  assert.deepEqual(bordes(corte).map(h => [h.from, h.frame, h.peakFrame, h.to, h.value]), [[0, 0, 1, 1, 20], [2, 2, 2, 2, 10]])

  const una = analizaPistas(pistas([null, [15, 250, 40], null]), { margins: [['a', 30]] })
  assert.deepEqual(busca(una, 'a').minMargin, { frame: 1, value: 15, side: 'left', threshold: 30, unit: 'px', samples: 1 })
  assert.equal(bordes(una).length, 1)
})

test('Fichero, sustitución completa, traducción al español, CLI bilingüe, before y MCP', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'retina-marg-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const par = (izq, aro) => ({ width: 1000, height: 500, fps: 24, margins: [['left', 40]],
    frames: izq.map((p, i) => ({ frame: i, subjects: { left: p, aro: aro[i] } })) })
  const antes = join(dir, 'antes.json'), despues = join(dir, 'despues.json'), cuatro = join(dir, 'cuatro.json')
  writeFileSync(antes, JSON.stringify(par([[60, 250, 40], [15, 250, 40], [60, 250, 40]], [centro, centro, centro])))
  writeFileSync(despues, JSON.stringify(par([[60, 250, 40], [50, 250, 40], [60, 250, 40]], [[500, 440, 40], [500, 470, 40], [500, 445, 40]])))
  writeFileSync(cuatro, JSON.stringify({ width: 1000, height: 500, fps: 24, frames: [0, 1, 2].map(f => ({ frame: f, subjects: {
    left: [20 + f, 250, 40], arriba: [500, 20 + f, 40], derecha: [980 - f, 250, 40], abajo: [500, 480 - f, 40] } })) }))

  const [cEn, en] = cli(['continuity', 'tracks=' + despues, 'before=' + antes])
  assert.deepEqual([cEn, en.ok, en.total, en.before.byKind.frame_edge, Object.hasOwn(busca(en, 'aro'), 'minMargin')], [0, true, 0, 1, false])
  assert.deepEqual(busca(en, 'left').minMargin, { frame: 1, value: 50, side: 'left', threshold: 40, unit: 'px', samples: 3 })

  for (const args of [['continuity', 'tracks=' + antes, 'margins=[]'], ['continuidad', 'pistas=' + antes, 'margenes=[]']]) {
    const [c, o] = cli(args)
    assert.deepEqual([c, o.ok, o.total, (o.motion ?? o.movimiento).some(m => Object.hasOwn(m, 'minMargin') || Object.hasOwn(m, 'margenMinimo'))],
      [0, true, 0, false])
  }

  const [cEs, es] = cli(['continuidad', 'pistas=' + despues, 'antes=' + antes, 'margenes=[["aro",50]]'])
  const mAro = es.movimiento.find(m => m.sujeto === 'aro'), mIzq = es.movimiento.find(m => m.sujeto === 'left'), [h] = es.hallazgos
  assert.deepEqual([cEs, es.ok, es.porTipo.borde_de_cuadro, Object.hasOwn(mIzq, 'margenMinimo')], [0, true, 1, false])
  assert.deepEqual(mAro.margenMinimo, { n: 1, valor: 30, lado: 'abajo', umbral: 50, unidad: 'px', muestras: 3 })
  assert.deepEqual([h.tipo, h.sujeto, h.desde, h.n, h.nPico, h.hasta, h.valor, h.lado, h.umbral, h.unidad, Boolean(h.sugerencia)],
    ['borde_de_cuadro', 'aro', 1, 1, 1, 1, 30, 'abajo', 50, 'px', true])
  assert.equal(es.antes.movimiento.find(m => m.sujeto === 'aro').margenMinimo.valor, 250)

  const lados = await continuidad({ pistas: cuatro, margenes: [['left', 40], ['arriba', 40], ['derecha', 40], ['abajo', 40]] }, false)
  assert.deepEqual(lados.movimiento.map(m => [m.sujeto, m.margenMinimo.lado]),
    [['left', 'izquierda'], ['arriba', 'arriba'], ['derecha', 'derecha'], ['abajo', 'abajo']])

  const r = mcp([
    { id: 1, method: 'tools/list' },
    { id: 2, method: 'tools/call', params: { name: 'continuity', arguments: { tracks: antes, margins: [['left', 40]] } } },
    { id: 3, method: 'tools/call', params: { name: 'continuity', arguments: { tracks: antes, margins: [] } } },
    ...[{ video: 'v.mp4', margins: [['left', 10]] }, { tracks: antes, margins: [['left', -1]] },
      { tracks: antes, margins: [['left', 10], ['left', 20]] }, { tracks: antes, margins: 'mal' }]
      .map((args, i) => ({ id: 4 + i, method: 'tools/call', params: { name: 'continuity', arguments: args } }))
  ])
  const esquema = r.get(1).result.tools.find(u => u.name === 'continuity').inputSchema
  assert.deepEqual([esquema.properties.margins?.type, esquema.oneOf.find(x => x.required?.includes('video')).properties.margins], ['array', false])
  assert.deepEqual([r.get(2).result.isError, JSON.parse(r.get(2).result.content[0].text).findings[0].kind], [false, 'frame_edge'])
  assert.deepEqual([r.get(3).result.isError, JSON.parse(r.get(3).result.content[0].text).total], [false, 0])
  for (let id = 4; id <= 7; id++)
    assert.ok(r.get(id).error || (r.get(id).result?.isError && !JSON.parse(r.get(id).result.content[0].text).ok))
})

test('Rechaza nombres, pistas vacías, umbrales fuera de rango y vídeo', t => {
  const base = pistas([centro, [501, 250, 40], [502, 250, 40]])
  for (const margins of [[['a', 10], ['a', 20]], [['', 10]], [['  ', 10]], [['fantasma', 10]], [['toString', 10]],
    [['a', -1]], [['a', 250.01]], [['a', NaN]], [['a', Infinity]], [['a', '10']], [['a', true]], 'a', {}, [['a']], [['a', 10, 1]], [[1, 10]]])
    assert.throws(() => analizaPistas(base, { margins }))
  assert.throws(() => analizaPistas({ ...base, margins: [['fantasma', 10]] }, {}))
  assert.throws(() => analizaPistas(pistas([null, null, null], { nombre: 'oculta' }), { margins: [['oculta', 10]] }))
  const vertical = pistas([[200, 500, 40], [200, 500, 40], [200, 500, 40]], { width: 400, height: 1000 })
  assert.equal(busca(analizaPistas(vertical, { margins: [['a', 200]] }), 'a').minMargin.value, 200)
  assert.throws(() => analizaPistas(vertical, { margins: [['a', 200.5]] }))

  const dir = mkdtempSync(join(tmpdir(), 'retina-marg-err-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const f = join(dir, 'p.json')
  writeFileSync(f, JSON.stringify(base))
  for (const args of [
    ['continuity', 'video=v.mp4', 'margins=[["a",10]]'], ['continuidad', 'video=v.mp4', 'margenes=[["a",10]]'],
    ['continuity', 'tracks=' + f, 'margins=[["a",-1]]'], ['continuidad', 'pistas=' + f, 'margenes=[["a",251]]'],
    ['continuity', 'tracks=' + f, 'margins=[["a",10],["a",20]]'], ['continuidad', 'pistas=' + f, 'margenes=[["fantasma",10]]']
  ]) assert.deepEqual(cli(args).map((v, i) => i ? [v.ok, Boolean(v.error)] : v), [1, [false, true]])
})
