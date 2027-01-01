// node --test pruebas/test_anticipacion.mjs   (sin GPU ni FFmpeg)
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { continuidad } from '../herramientas/continuidad.mjs'
import { analizaPistas } from '../herramientas/movimiento.mjs'
import { analizaVideo } from '../herramientas/planos.mjs'

const centro = [500, 250, 40]
const aviso = (f = 8, minimo = 4, nombre = 'meta') => [nombre, null, f, minimo]
function pistas(pos = () => centro, paso = 1, inicio = 0, nombre = 'meta', extra = {}) {
  const frames = Array.from({ length: 12 }, (_, i) => {
    const subjects = { actor: [100 + 4 * i, 200, 60] }
    const p = pos(i)
    if (p !== undefined) subjects[nombre] = p
    return { frame: inicio + i * paso, subjects }
  })
  return { width: 1000, height: 500, fps: 24, frames, ...extra }
}
const analiza = (p, cues = [aviso()], cuts = []) => analizaPistas(p, { cues, cuts })
const mide = (p, ...args) => analiza(p, ...args).leads[0].value
function ejemplo(t, datos) {
  const dir = mkdtempSync(join(tmpdir(), 'retina-meta-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const ruta = join(dir, 'meta.json')
  writeFileSync(ruta, JSON.stringify(datos))
  return ruta
}

test('Devuelve la medición también si alcanza el objetivo', () => {
  const p = pistas(i => i >= 5 ? centro : null)
  for (const threshold of [3, 4]) {
    const r = analiza(p, [aviso(8, threshold)])
    const medida = { subject: 'meta', frame: 8, from: 5, value: 3, threshold, unit: 'frames' }
    assert.deepEqual(r.leads, [medida])
    assert.deepEqual(r.findings, threshold > 3 ? [{ kind: 'short_lead', ...medida }] : [])
  }
})

test('El propio impacto puede ocultar la meta', () => {
  for (const alChocar of [null, undefined, [-1, 200, 40]]) {
    assert.equal(mide(pistas(i => i === 8 ? alChocar : i >= 4 ? centro : null)), 4)
  }
  for (const t of [aviso(0), aviso(8)]) {
    const { leads: [m] } = analiza(pistas(() => null), [t])
    assert.equal(m.value, 0)
    assert.equal(m.from, m.frame)
  }
  assert.equal(mide(pistas(i => i < 8 ? null : centro)), 0)
})

test('Un corte inicia otra racha e incluye la primera muestra del nuevo plano', () => {
  for (const [cut, valor] of [[0, 8], [5, 3], [8, 0], [9, 8]]) {
    assert.equal(mide(pistas(), [aviso()], [cut]), valor)
  }
})

test('Sólo cuenta el centro y se interrumpe al perderlo', () => {
  for (const v of [null, undefined, [-.001, 0, 1000], [30, -.001, 9], [1000, 40, 12], [80, 500, 40]])
    assert.equal(mide(pistas(i => i === 4 ? v : centro)), 3)
  for (const v of [[0, 0, 1], [999.999, 499.999, 1]]) assert.equal(mide(pistas(() => v)), 8)
})

test('Mide subfotogramas y respeta el límite decimal sin alertas espurias', () => {
  for (const paso of [.5, .25, .2]) {
    const p = pistas(undefined, paso, 10)
    const r = analiza(p, [aviso(10 + 7 * paso, 4 * paso)], [10 + 3 * paso])
    assert.ok(Math.abs(r.leads[0].value - 4 * paso) < 1e-10)
    assert.equal(r.findings.length, 0)
  }
})

test('En español conserva las etiquetas de usuario y permite sustituir las marcas', async t => {
  for (const n of ['nieve fría', 'frames']) {
    const ruta = ejemplo(t, pistas(undefined, 1, 0, n, { cues: [aviso(7, 4, n)] }))
    const r = await continuidad({ pistas: ruta, cortes: [4] }, false)
    assert.deepEqual(r.anticipaciones, [{ sujeto: n, n: 7, desde: 4, valor: 3, umbral: 4, unidad: 'fotogramas' }])
    assert.equal(r.hallazgos[0].tipo, 'poca_anticipacion')
    assert.equal(r.hallazgos[0].sujeto, n)
    assert.ok(r.hallazgos[0].sugerencia)
    assert.equal((await continuidad({ pistas: ruta, avisos: [] }, false)).anticipaciones, undefined)
  }
})

test('Las marcas manuales admiten tiempos libres y se ordenan con las automáticas', async t => {
  const tracks = ejemplo(t, pistas())
  const manual = ['editorial', 4.5, 5, 6]
  assert.equal((await continuidad({ tracks, cues: [manual] })).leads, undefined)
  const r = await continuidad({ tracks, cues: [aviso(2), manual, aviso(9)], limit: 1 })
  assert.equal(r.total, 2)
  assert.equal(r.findings[0].subject, 'editorial')
  assert.deepEqual(r.leads.map(m => m.value), [2, 9])
})

test('Compara dos montajes con impactos en muestras diferentes o una referencia común', async t => {
  const a = ejemplo(t, pistas(i => i < 7 ? null : centro, 1, 0, 'meta', { cues: [aviso()] }))
  const b = ejemplo(t, pistas(undefined, 1, 0, 'meta', { cues: [aviso(10)] }))
  const r = await continuidad({ tracks: b, before: a })
  assert.deepEqual([r.leads[0].value, r.before.leads[0].value, r.total, r.before.total], [10, 1, 0, 1])
  const s = await continuidad({ pistas: b, antes: a, avisos: [aviso(9)] }, false)
  assert.deepEqual([s.anticipaciones[0].valor, s.antes.anticipaciones[0].valor], [9, 2])
})

test('La pérdida de otro sujeto no acorta la anticipación', () => {
  const p = pistas()
  p.frames[7].subjects.actor = null
  assert.deepEqual(analiza(p, [aviso()], [1, 9]).findings, [])
})

test('Rechaza nombres desconocidos, instantes sin muestra y marcas incompletas', async t => {
  const ruta = ejemplo(t, pistas())
  for (const cue of [aviso(5, 2, 'fantasma'), aviso(5, 2, 'toString'), aviso(5, 2, '  '),
    aviso(5.5), aviso(12), aviso(-1), aviso(NaN), aviso(5, 0), aviso(5, -3), aviso(5, NaN),
    ['meta', undefined, 5, 2], ['meta', null, 5]]) {
    for (const r of [await continuidad({ tracks: ruta, cues: [cue] }), await continuidad({ pistas: ruta, avisos: [cue] }, false)])
      assert.ok(!r.ok && r.error)
  }
  assert.throws(() => analiza(pistas(undefined, .5, 10), [aviso(11.25)]))
})

test('El vídeo sólo acepta tiempos explícitos. El aviso incompatible falla antes de abrirlo', async () => {
  const imagenes = Array.from({ length: 6 }, (_, i) => Buffer.alloc(160 * 90, 20 + i * 2))
  const v = { inicio: 0, ancho: 1920, alto: 1080, fps: 24, imagenes }
  const cues = [aviso(4)]
  assert.throws(() => analizaVideo(v, { cues }))
  const { findings } = analizaVideo(v, { cues: [['meta', 2, 4, 5]] })
  assert.deepEqual(findings.map(h => [h.kind, h.subject, h.from, h.frame, h.value]), [['short_lead', 'meta', 2, 4, 2]])
  assert.match((await continuidad({ video: 'v.mp4', cues })).error, /requires tracks/)
  assert.match((await continuidad({ video: 'v.mp4', avisos: cues }, false)).error, /requieren pistas/)
})

test('La coincidencia de las marcas nunca cambia la velocidad ni el tiempo de la pista', () => {
  for (const [inicio, paso, total] of [[.50000006, .5, 3], [0, 1/6, 240], [1.2, 1, 3]]) {
    let f = inicio
    const frames = Array.from({ length: total }, (_, i) =>
      ({ frame: i ? f += paso : inicio, subjects: { p: [2 + i * paso, 1, 1] } }))
    const r = analizaPistas({ width: 24, height: 12, fps: 24, frames },
      { maxSpeed: 1, cues: [['p', null, inicio + paso, paso]] })
    assert.deepEqual(r.findings, [])
    assert.ok(Math.abs(r.motion[0].maxSpeed.value - 1) < 1e-10)
    assert.equal(r.leads[0].frame, frames[1].frame)
  }
  assert.throws(() => analizaPistas(pistas(undefined, 1.0001), {}))
})

test('Ambos bordes del margen de coincidencia son inclusivos y los subpasos siguen separados', () => {
  for (const [paso, margen] of [[.5, 1e-7], [.00001, 1e-9]]) {
    const p = pistas(undefined, paso, 1 - paso)
    for (const signo of [-1, 1]) {
      const t = 1 + signo * margen
      assert.equal(mide(p, [aviso(t)], [t]), 0)
      assert.throws(() => analiza(p, [aviso(1 + signo * 1.01 * margen)]))
    }
  }
})

test('Series con paso 0.2 aceptan 0.6 en cortes y avisos y rechazan puntos fuera de la malla', () => {
  const p = pistas(undefined, .2, 0)
  assert.notEqual(p.frames[3].frame, .6)
  const sinCorte = analiza(p, [aviso(.6, .6)])
  assert.ok(Math.abs(sinCorte.leads[0].value - .6) < 1e-10)
  assert.deepEqual(sinCorte.findings, [])
  const conCorte02 = analiza(p, [aviso(.6, .4)], [.2])
  assert.ok(Math.abs(conCorte02.leads[0].value - .4) < 1e-10)
  assert.deepEqual(conCorte02.findings, [])
  const salto = pistas(undefined, .2, 0)
  for (let i = 3; i < salto.frames.length; i++) salto.frames[i].subjects.actor[0] += 300
  const comb = analiza(salto, [aviso(.2, .2), aviso(.6, .2), ['manual', .2, .6, .4], aviso(1, .4)], [.6])
  assert.ok(Math.abs(comb.leads[0].value - .2) < 1e-10)
  assert.ok(comb.leads[1].value >= 0 && comb.leads[1].value < 1e-10)
  assert.ok(Math.abs(comb.leads[2].value - .4) < 1e-10)
  assert.deepEqual(comb.findings.map(h => h.kind), ['short_lead'])
  assert.ok(Math.abs(comb.findings[0].frame - .6) < 1e-10)
  for (const fuera of [.3, .599, .601]) {
    assert.throws(() => analiza(p, [aviso(fuera, .2)]))
    assert.throws(() => analiza(p, [], [fuera]))
  }
})

test('La acumulación de sextos acepta un aviso en el último fotograma entero 4', () => {
  const frames = []
  for (let i = 0, f = 0; i <= 24; i++, f += 1 / 6)
    frames.push({ frame: f, subjects: { actor: [100 + 4 * i, 200, 60], meta: centro } })
  assert.ok(frames.at(-1).frame < 4)
  const p = { width: 1000, height: 500, fps: 24, frames }
  const r = analiza(p, [aviso(4, 4)])
  assert.ok(Math.abs(r.leads[0].value - 4) < 1e-10)
  assert.deepEqual(r.findings, [])
  const c = analiza(p, [aviso(4, 3)], [1])
  assert.ok(Math.abs(c.leads[0].value - 3) < 1e-10)
  assert.deepEqual(c.findings, [])
  for (const fuera of [3.9, 4.01]) assert.throws(() => analiza(p, [aviso(fuera, 1)]))
})
