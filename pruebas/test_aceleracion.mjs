// node --test pruebas/test_aceleracion.mjs   (sin GPU, sin FFmpeg)
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { analizaPistas } from '../herramientas/movimiento.mjs'

const ruta = nombre => fileURLToPath(new URL('../herramientas/' + nombre, import.meta.url))
const cerca = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)
const pistas = (lista, { inicio = 0, paso = 1, width = 1000, fps = 24 } = {}) => ({
  width, height: 500, fps,
  frames: lista.map((v, i) => ({
    frame: inicio + i * paso,
    subjects: v === undefined ? {} : { rueda: v === null ? null : typeof v === 'number' ? [v, 200, 100] : [v[0], v[1], 100] }
  }))
})
const parabola = (paso, inicio = 0, fin = 4) => pistas(Array.from({ length: Math.round((fin - inicio) / paso) + 1 }, (_, i) => {
  const f = inicio + i * paso
  return 100 + 20 * f + 2.5 * f * f
}), { inicio, paso, fps: 20 })
function cli(args) {
  const r = spawnSync(process.execPath, [ruta('retina.mjs'), ...args], { encoding: 'utf8', windowsHide: true })
  assert.equal(r.stderr, '')
  assert.equal(r.stdout.trim().split('\n').length, 1)
  return [r.status, JSON.parse(r.stdout)]
}
function mcp(mensajes) {
  const r = spawnSync(process.execPath, [ruta('mcp.mjs')], {
    input: mensajes.map(m => JSON.stringify({ jsonrpc: '2.0', ...m })).join('\n') + '\n',
    encoding: 'utf8', windowsHide: true
  })
  assert.equal(r.stderr, '')
  return new Map(r.stdout.trim().split('\n').map(l => { const o = JSON.parse(l); return [o.id, o] }))
}

test('Sin opción no informa ni alerta; sin aceleración devuelve 0 y null', () => {
  for (const p of [pistas([0, 10, 20, 30]), pistas([[100, 200], [120, 200], [120, 220], [120, 240]], { fps: 20 })]) {
    const r = analizaPistas(p, {})
    assert.equal(Object.hasOwn(r.motion[0], 'maxAcceleration'), false)
    assert.equal(r.findings.some(h => h.kind === 'abrupt_motion'), false)
  }
  const r = analizaPistas(pistas([0, 10, 20, 30]), { maxAcceleration: 1 })
  assert.deepEqual(r.motion[0].maxAcceleration, { value: 0, frame: null })
  assert.deepEqual(r.findings, [])
})

test('Giro a rapidez constante mide la aceleración vectorial', () => {
  const p = pistas([[100, 200], [120, 200], [140, 200], [140, 220], [140, 240]], { inicio: 10, fps: 20 })
  const r = analizaPistas(p, { maxSpeed: .4, maxAcceleration: 10 })
  cerca(r.motion[0].maxAcceleration.value, 8 * Math.SQRT2)
  assert.equal(r.motion[0].maxAcceleration.frame, 12)
  assert.equal(r.findings.length, 1)
  const [h] = r.findings
  assert.deepEqual([h.kind, h.subject, h.from, h.frame, h.peakFrame, h.to, h.threshold, h.unit],
    ['abrupt_motion', 'rueda', 11, 12, 12, 13, 10, 'widths/s²'])
  cerca(h.value, 8 * Math.SQRT2)
})

test('Parábola con paso 1 y 0.5, y agrupación contigua con pico interior', () => {
  for (const paso of [1, .5]) {
    const r = analizaPistas(parabola(paso), { maxAcceleration: 1.5 })
    cerca(r.motion[0].maxAcceleration.value, 2)
    assert.equal(r.findings.length, 1)
    assert.deepEqual([r.findings[0].from, r.findings[0].frame, r.findings[0].to], [0, paso, 4])
  }
  const r = analizaPistas(pistas([0, 10, 20, 50, 110, 190, 270], { inicio: 50, fps: 10 }), { maxAcceleration: 1.5 })
  cerca(r.motion[0].maxAcceleration.value, 3)
  assert.equal(r.motion[0].maxAcceleration.frame, 53)
  assert.deepEqual([r.findings.length, r.findings[0].kind, r.findings[0].from, r.findings[0].frame, r.findings[0].peakFrame, r.findings[0].to],
    [1, 'abrupt_motion', 51, 52, 53, 55])
  cerca(r.findings[0].value, 3)
})

test('Cortes, nulos y ausencias omiten la terna y separan rachas', () => {
  const quiebro = pistas([0, 10, 20, 80, 140], { fps: 10 })
  for (const cuts of [[2], [3]]) {
    const r = analizaPistas(quiebro, { cuts, maxAcceleration: 1 })
    assert.deepEqual(r.motion[0].maxAcceleration, { value: 0, frame: null })
    assert.deepEqual(r.findings, [])
  }
  assert.equal(analizaPistas(quiebro, { cuts: [1], maxAcceleration: 1 }).findings[0].frame, 2)
  for (const hueco of [null, undefined]) {
    const r = analizaPistas(pistas([0, 10, hueco, 80, 140], { fps: 10 }), { maxAcceleration: 1 })
    assert.deepEqual(r.motion[0].maxAcceleration, { value: 0, frame: null })
    assert.deepEqual(r.findings, [])
  }
  const dos = analizaPistas(pistas([0, 10, 50, null, 50, 60, 100], { fps: 10 }), { maxAcceleration: 1 })
  assert.deepEqual(dos.findings.map(h => [h.kind, h.frame]), [['abrupt_motion', 1], ['abrupt_motion', 5]])
})

test('Tiempos decimales y umbral justo', () => {
  const dec = parabola(.2, .1, 1.1)
  const justo = analizaPistas(dec, { maxAcceleration: 2 })
  cerca(justo.motion[0].maxAcceleration.value, 2)
  assert.deepEqual(justo.findings, [])
  const [h] = analizaPistas(dec, { maxAcceleration: 1.999999 }).findings
  assert.deepEqual([h.from, h.frame, h.to], [dec.frames[0].frame, dec.frames[1].frame, dec.frames.at(-1).frame])
  const hd = pistas([0, 10, 30, 50], { width: 1920, fps: 24 })
  assert.deepEqual(analizaPistas(hd, { maxAcceleration: 3 }).findings, [])
  hd.frames[2].subjects.rueda[0] = 30.001
  assert.equal(analizaPistas(hd, { maxAcceleration: 3 }).findings[0].kind, 'abrupt_motion')
})

test('El mismo movimiento lejos del origen conserva la aceleración con pasos de 1/24', () => {
  for (const inicio of [0, 2200, 12000, 500000]) {
    const paso = 1 / 24, fps = 60, width = 1920
    const curva = a => pistas(Array.from({ length: 48 }, (_, i) => {
      const t = i * paso / fps
      return 108.51 + 153.346 * t + width * a * t * t / 2
    }), { inicio, paso, fps, width })
    const leer = a => analizaPistas(curva(a), { maxAcceleration: 2 })
    assert.deepEqual(leer(0).motion[0].maxAcceleration, { value: 0, frame: null })
    assert.deepEqual(leer(2).findings, [])
    const salto = leer(2.00001)
    assert.equal(salto.findings.length, 1)
    assert.equal(salto.findings[0].kind, 'abrupt_motion')
    assert.equal(salto.findings[0].frame, inicio + paso)
  }
})

test('El redondeo de la posición y del tiempo absoluto no divide un giro continuo en avisos sueltos', () => {
  for (const [inicio, x, divisor, v, limite] of [[2200, 100, 24, 960, 2], [0, 1500, 64, 20, 1]]) {
    for (const n of [3, 5 * divisor + 1]) {
      function avisos(a) {
        const serie = pistas(Array.from({ length: n }, (_, i) => {
          const t = (inicio + i / divisor - inicio) / 60
          return x + t * (v + 960 * a * t)
        }), { inicio, paso: 1 / divisor, width: 1920, fps: 60 })
        return analizaPistas(serie, { maxAcceleration: limite }).findings.filter(h => h.kind === 'abrupt_motion')
      }
      assert.equal(avisos(limite).length, 0)
      const avisosReales = avisos(limite + 1e-5)
      assert.equal(avisosReales.length, 1)
      assert.deepEqual([avisosReales[0].from, avisosReales[0].to], [inicio, inicio + (n - 1) / divisor])
    }
  }
})

test('Un reloj absoluto en segundos y una rejilla lejana conservan los intervalos en el límite', () => {
  for (const [inicio, divisor, primerIndice, n] of [
    [2200, 24, 23, 3], [2200, 64, 1, 3], [2200, 64, 0, 321], [500000, 48, 2, 3], [500000, 48, 0, 241]
  ]) {
    for (const segundos of [false, true]) {
      function avisos(a) {
        const frames = Array.from({ length: n }, (_, j) => {
          const i = primerIndice + j, frame = inicio + i / divisor
          const t = segundos ? frame / 60 - inicio / 60 : i / divisor / 60
          return { frame, subjects: { rueda: [100 + t * (960 + 960 * a * t), 80, 40] } }
        })
        const r = analizaPistas({ width: 1920, height: 1080, fps: 60, frames }, { maxAcceleration: 2 })
        return r.findings.filter(h => h.kind === 'abrupt_motion').map(h => [h.from, h.to])
      }
      const caso = JSON.stringify({ inicio, divisor, primerIndice, n, segundos })
      assert.deepEqual(avisos(2), [], caso)
      assert.deepEqual(avisos(2.00001), [[inicio + primerIndice / divisor, inicio + (primerIndice + n - 1) / divisor]], caso)
    }
  }
})

test('Un exportador que multiplica por segundos por fotograma, y un giro con cancelación', () => {
  for (const [inicio, divisor, n] of [[2201, 24, 3], [2201, 24, 65], [500013, 1, 3], [500010, 64, 65]]) {
    for (const a of [1.99999, 2, 2.00001]) {
      const dt = 1 / 60
      const x = Array.from({ length: n }, (_, i) => {
        const t = (inicio + i / divisor) * dt - inicio * dt
        return 100 + t * (960 + 960 * a * t)
      })
      const serie = pistas(x, { inicio, paso: 1 / divisor, width: 1920, fps: 60 })
      const h = analizaPistas(serie, { maxAcceleration: 2 }).findings.filter(h => h.kind === 'abrupt_motion')
      const esperado = a <= 2 ? [] : [[inicio, inicio + (n - 1) / divisor]]
      assert.deepEqual(h.map(h => [h.from, h.to]), esperado, JSON.stringify({ inicio, n, a }))
    }
  }
  const fps = 60000 / 1001
  const x = Array.from({ length: 257 }, (_, i) => {
    const t = (42 + i / 64) / fps
    return 1180 + t * (-2880 + 1920 * t)
  })
  const serie = pistas(x, { inicio: 42, paso: 1 / 64, width: 1920, fps })
  assert.deepEqual(analizaPistas(serie, { maxAcceleration: 2 }).findings, [])
  const [aviso] = analizaPistas(serie, { maxAcceleration: 1.99999 }).findings
  assert.deepEqual([aviso.from, aviso.to], [42, 46])
})

test('CLI bilingüe, before, esquema MCP y validación pública', t => {
  const dir = mkdtempSync(join(tmpdir(), 'retina-acel-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const antes = join(dir, 'antes.json'), despues = join(dir, 'despues.json')
  writeFileSync(antes, JSON.stringify(pistas([0, 10, 20, 50, 110, 190, 270], { fps: 10 })))
  writeFileSync(despues, JSON.stringify(pistas([0, 10, 20, 30, 40, 50, 60], { fps: 10 })))

  const [cEn, en] = cli(['continuity', 'tracks=' + despues, 'before=' + antes, 'maxAcceleration=1.5'])
  assert.deepEqual([cEn, en.ok, en.total, en.before.byKind.abrupt_motion, en.before.findings[0].unit], [0, true, 0, 1, 'widths/s²'])
  assert.deepEqual(en.motion[0].maxAcceleration, { value: 0, frame: null })

  const [cEs, es] = cli(['continuidad', 'pistas=' + antes, 'antes=' + despues, 'aceleracionMaxima=1.5'])
  assert.deepEqual([cEs, es.ok, es.porTipo.movimiento_brusco, es.movimiento[0].aceleracionMaxima.n], [0, true, 1, 3])
  cerca(es.movimiento[0].aceleracionMaxima.valor, 3)
  assert.deepEqual([es.hallazgos[0].tipo, es.hallazgos[0].desde, es.hallazgos[0].n, es.hallazgos[0].nPico, es.hallazgos[0].hasta, es.hallazgos[0].unidad],
    ['movimiento_brusco', 1, 2, 3, 5, 'anchos/s²'])
  assert.deepEqual(es.antes.movimiento[0].aceleracionMaxima, { valor: 0, n: null })

  const r = mcp([
    { id: 1, method: 'tools/list' },
    { id: 2, method: 'tools/call', params: { name: 'continuity', arguments: { tracks: antes, before: despues, maxAcceleration: 1.5 } } },
    ...[{ video: 'v.mp4', maxAcceleration: 2 }, { tracks: antes, maxAcceleration: 0 }, { tracks: antes, maxAcceleration: -1 },
      { tracks: antes, maxAcceleration: true }, { tracks: antes, maxAcceleration: false }]
      .map((args, i) => ({ id: 3 + i, method: 'tools/call', params: { name: 'continuity', arguments: args } }))
  ])
  const esquema = r.get(1).result.tools.find(u => u.name === 'continuity').inputSchema
  assert.deepEqual([esquema.properties.maxAcceleration?.type, esquema.properties.maxAcceleration?.exclusiveMinimum], ['number', 0])
  assert.equal(esquema.oneOf.find(x => x.required?.includes('video')).properties.maxAcceleration, false)
  assert.equal(r.get(2).result.isError, false)
  assert.equal(JSON.parse(r.get(2).result.content[0].text).findings[0].kind, 'abrupt_motion')
  for (let id = 3; id <= 7; id++)
    assert.ok(r.get(id).error || (r.get(id).result?.isError && !JSON.parse(r.get(id).result.content[0].text).ok))

  for (const args of [
    ['continuity', 'video=v.mp4', 'maxAcceleration=2'], ['continuidad', 'video=v.mp4', 'aceleracionMaxima=2'],
    ['continuity', 'tracks=' + antes, 'maxAcceleration=0'], ['continuity', 'tracks=' + antes, 'maxAcceleration=-1'],
    ['continuity', 'tracks=' + antes, 'maxAcceleration=true'], ['continuidad', 'pistas=' + antes, 'aceleracionMaxima=false'],
    ['continuidad', 'pistas=' + antes, 'aceleracionMaxima=0'], ['continuidad', 'pistas=' + antes, 'aceleracionMaxima=-2']
  ]) {
    const [estado, fallo] = cli(args)
    assert.deepEqual([estado, fallo.ok, Boolean(fallo.error)], [1, false, true])
  }
})
