// node --test pruebas/test_separacion.mjs   (sin GPU, sin FFmpeg)
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analizaPistas } from '../herramientas/movimiento.mjs'

const pistas = (filas, { width = 1000, height = 500, inicio = 0, paso = 1, extra = {} } = {}) => ({
  width, height, fps: 24, ...extra, frames: filas.map((sujetos, i) => ({
    frame: inicio + i * paso,
    subjects: { base: [width / 2 + i, height / 2, 40], ...sujetos }
  }))
})
const brechas = r => r.findings.filter(h => h.kind === 'small_gap')

test('El primer mínimo se conserva al girar y trasladar una separación de 101 px', () => {
  const puntos = Array.from({ length: 11 }, (_, i) => ({
    a: [100, 100, 10], b: [100 + 2 * i, 201 - Number(i >= 8) - Number(i >= 10), 10]
  }))
  const p = pistas(puntos, { width: 864, height: 360 })
  const r = analizaPistas(p, { gaps: [['a', 'b', 103]] })
  assert.deepEqual([r.gaps[0].frame, brechas(r)[0].peakFrame, r.gaps[0].value], [0, 0, 101])
  const s = pistas([.12, 1791.89, 128.11].map((x, i) => ({
    a: [x, 7, 10], b: [[128.23, 1920, 256.22][i], 7, 10]
  })), { width: 2000 })
  const tie = analizaPistas(s, { gaps: [['a', 'b', 130]] })
  assert.deepEqual([tie.gaps[0].frame, brechas(tie)[0].peakFrame], [0, 0])
})

test('Se puede pedir la diagonal exacta de 864 × 360', () => {
  const p = pistas(Array(3).fill({ a: [1, 0, 1], b: [60, 75, 1] }), { width: 864, height: 360 })
  assert.equal(analizaPistas(p, { gaps: [['a', 'b', 936]] }).gaps[0].threshold, 936)
  assert.throws(() => analizaPistas(p, { gaps: [['a', 'b', 936.01]] }))
})

test('Una traslación perpendicular mantiene el mismo aviso al borde del umbral', () => {
  for (const eje of [0, 1]) {
    const xy = (x, y) => eje ? [y, x, 1] : [x, y, 1]
    const p = pistas([510, 512, 510].map(y => ({
      a: xy(10, y), b: xy(11 - 2 ** -43, y)
    })), { height: 1080 })
    const r = analizaPistas(p, { gaps: [['a', 'b', 1]] })
    assert.deepEqual(brechas(r).map(h => [h.from, h.to, h.value]), [[0, 2, 1 - 2 ** -43]])
  }
})

test('Sin petición o con [] no publica gaps ni alertas; mide centros euclídeos, ignora diámetros y respeta orden', () => {
  const juntas = pistas([0, 1, 2].map(() => ({ pico: [200, 200, 40], aro: [200, 200, 40] })))
  for (const [datos, ops] of [[juntas, {}], [juntas, { gaps: [] }], [{ ...juntas, gaps: [] }, {}]]) {
    const r = analizaPistas(datos, ops)
    assert.deepEqual([Object.hasOwn(r, 'gaps'), brechas(r), r.findings], [false, [], []])
  }

  const datos = pistas([
    { pico: [100, 200, 500], aro: [106, 208, 600], ref: [126, 208, 400] },
    { pico: [100, 200, 500], aro: [103, 204, 600], ref: [113, 204, 400] },
    { pico: [100, 200, 500], aro: [105, 200, 600], ref: [120, 200, 400] }
  ])
  const r = analizaPistas(datos, { gaps: [['aro', 'ref', 10], ['pico', 'aro', 5]] })
  assert.deepEqual(r.gaps, [
    { subject: 'aro', other: 'ref', threshold: 10, value: 10, unit: 'px', frame: 1, samples: 3 },
    { subject: 'pico', other: 'aro', threshold: 5, value: 5, unit: 'px', frame: 1, samples: 3 }
  ])
  assert.deepEqual(brechas(r), [])

  const diagonal = pistas([0, 1, 2].map(() => ({ pico: [0, 0, 40], aro: [0, 0, 40] })), { width: 600, height: 800 })
  const tope = analizaPistas(diagonal, { gaps: [['pico', 'aro', 1000]] })
  assert.deepEqual(tope.gaps, [{ subject: 'pico', other: 'aro', threshold: 1000, value: 0, unit: 'px', frame: 0, samples: 3 }])
  assert.deepEqual(brechas(tope), [{
    kind: 'small_gap', subject: 'pico', other: 'aro', from: 0, frame: 0, peakFrame: 0, to: 2, value: 0, threshold: 1000, unit: 'px'
  }])
})

test('La igualdad decimal flotante no dispara small_gap y separa infracciones reales cercanas al umbral', () => {
  const casos = [
    { width: 1920, height: 1080, a: 0, b: 1920 - 128.11, threshold: 1791.89 },
    { width: 1920, height: 1080, a: 1789.89, b: 1918, threshold: 128.11 },
    { width: 2000, height: 1080, a: 1791.89, b: 1920, threshold: 128.11 }
  ]
  for (const { width, height, a, b, threshold } of casos) {
    const medir = deltas => analizaPistas(pistas(
      deltas.map(d => ({ pico: [a, 540, 40], aro: [b + d, 540, 40] })), { width, height }
    ), { gaps: [['pico', 'aro', threshold]] })

    const igual = medir([1, 0, 1])
    assert.deepEqual(brechas(igual), [])
    assert.equal(igual.gaps.length, 1)
    assert.deepEqual([igual.gaps[0].subject, igual.gaps[0].other, igual.gaps[0].threshold, igual.gaps[0].unit, igual.gaps[0].frame, igual.gaps[0].samples],
      ['pico', 'aro', threshold, 'px', 1, 3])
    assert.ok(Math.abs(igual.gaps[0].value - threshold) <= 1e-12)

    assert.deepEqual(brechas(medir([-1e-4, 0, -1e-4])).map(h => [h.from, h.frame, h.peakFrame, h.to]),
      [[0, 0, 0, 0], [2, 2, 2, 2]])
  }
})

test('Agrupa rachas consecutivas con from, frame, primer peakFrame y to inclusivo en subfotogramas', () => {
  const datos = pistas([
    { pico: [200, 200, 40], aro: [220, 200, 40] },
    { pico: [200, 200, 40], aro: [210, 200, 40] },
    { pico: [200, 200, 40], aro: [203, 204, 40] },
    { pico: [200, 200, 40], aro: [205, 200, 40] },
    { pico: [200, 200, 40], aro: [209, 200, 40] },
    { pico: [200, 200, 40], aro: [212, 200, 40] }
  ], { inicio: 10, paso: 0.5 })
  const r = analizaPistas(datos, { gaps: [['pico', 'aro', 12]] })
  assert.deepEqual(r.gaps, [{ subject: 'pico', other: 'aro', threshold: 12, value: 5, unit: 'px', frame: 11, samples: 6 }])
  assert.deepEqual(brechas(r), [{
    kind: 'small_gap', subject: 'pico', other: 'aro', from: 10.5, frame: 10.5, peakFrame: 11, to: 12, value: 5, threshold: 12, unit: 'px'
  }])
})

test('Los cortes parten las rachas e incluyen el primer fotograma del nuevo plano', () => {
  const datos = pistas([
    { pico: [200, 200, 40], aro: [215, 200, 40] },
    { pico: [200, 200, 40], aro: [210, 200, 40] },
    { pico: [200, 200, 40], aro: [206, 200, 40] },
    { pico: [200, 200, 40], aro: [208, 200, 40] },
    { pico: [200, 200, 40], aro: [225, 200, 40] }
  ])
  const r = analizaPistas(datos, { cuts: [2], gaps: [['pico', 'aro', 20]] })
  assert.deepEqual(r.gaps, [{ subject: 'pico', other: 'aro', threshold: 20, value: 6, unit: 'px', frame: 2, samples: 5 }])
  assert.deepEqual(brechas(r), [
    { kind: 'small_gap', subject: 'pico', other: 'aro', from: 0, frame: 0, peakFrame: 1, to: 1, value: 10, threshold: 20, unit: 'px' },
    { kind: 'small_gap', subject: 'pico', other: 'aro', from: 2, frame: 2, peakFrame: 2, to: 3, value: 6, threshold: 20, unit: 'px' }
  ])

  const puntual = analizaPistas(pistas([
    { pico: [200, 200, 40], aro: [210, 200, 40] },
    { pico: [200, 200, 40], aro: [212, 200, 40] },
    { pico: [200, 200, 40], aro: [204, 200, 40] },
    { pico: [200, 200, 40], aro: [230, 200, 40] }
  ]), { cuts: [2], gaps: [['pico', 'aro', 20]] })
  assert.deepEqual(brechas(puntual).map(h => [h.from, h.frame, h.peakFrame, h.to, h.value]),
    [[0, 0, 0, 1, 10], [2, 2, 2, 2, 4]])
})

test('Exige ambos puntos dentro de [0,width)x[0,height) y presentes; offscreen, null y ausencias parten rachas', () => {
  const separadores = [
    { pico: null, aro: [202, 200, 40] },
    { pico: [200, 200, 40], aro: null },
    { aro: [202, 200, 40] },
    { pico: [200, 200, 40] },
    { pico: [-1, 250, 40], aro: [2, 250, 40] },
    { pico: [998, 250, 40], aro: [1000, 250, 40] },
    { pico: [500, -0.5, 40], aro: [500, 1, 40] },
    { pico: [500, 498, 40], aro: [500, 500, 40] }
  ]
  for (const sep of separadores) {
    const r = analizaPistas(pistas([
      { pico: [0, 0, 40], aro: [6, 8, 40] },
      sep,
      { pico: [995, 499, 40], aro: [999, 496, 40] }
    ]), { gaps: [['pico', 'aro', 15]] })
    assert.deepEqual(r.gaps, [{ subject: 'pico', other: 'aro', threshold: 15, value: 5, unit: 'px', frame: 2, samples: 2 }])
    assert.deepEqual(brechas(r).map(h => [h.from, h.frame, h.peakFrame, h.to, h.value]),
      [[0, 0, 0, 0, 10], [2, 2, 2, 2, 5]])
  }

  const unica = analizaPistas(pistas([
    { pico: null, aro: [100, 100, 40] },
    { pico: [100, 100, 40], aro: [106, 108, 40] },
    { pico: [100, 100, 40], aro: null }
  ]), { gaps: [['pico', 'aro', 12]] })
  assert.deepEqual(unica.gaps, [{ subject: 'pico', other: 'aro', threshold: 12, value: 10, unit: 'px', frame: 1, samples: 1 }])
  assert.equal(brechas(unica).length, 1)
})

test('Usa metadato gaps de las pistas; la opción explícita prevalece y [] lo anula por completo', () => {
  const conMeta = pistas([
    { pico: [200, 200, 40], aro: [210, 200, 40], ref: [225, 200, 40] },
    { pico: [200, 200, 40], aro: [210, 200, 40], ref: [225, 200, 40] },
    { pico: [200, 200, 40], aro: [210, 200, 40], ref: [225, 200, 40] }
  ], { extra: { gaps: [['pico', 'aro', 20]] } })

  const meta = analizaPistas(conMeta, {})
  assert.deepEqual(meta.gaps, [{ subject: 'pico', other: 'aro', threshold: 20, value: 10, unit: 'px', frame: 0, samples: 3 }])
  assert.equal(brechas(meta).length, 1)

  const anulada = analizaPistas(conMeta, { gaps: [] })
  assert.deepEqual([Object.hasOwn(anulada, 'gaps'), brechas(anulada)], [false, []])

  const reemplazo = analizaPistas(conMeta, { gaps: [['aro', 'ref', 12]] })
  assert.deepEqual(reemplazo.gaps, [{ subject: 'aro', other: 'ref', threshold: 12, value: 15, unit: 'px', frame: 0, samples: 3 }])
  assert.deepEqual(brechas(reemplazo), [])

  const alerta = analizaPistas(conMeta, { gaps: [['aro', 'ref', 18]] })
  assert.deepEqual(brechas(alerta).map(h => [h.subject, h.other, h.value, h.threshold]), [['aro', 'ref', 15, 18]])
})

test('Rechaza entradas inválidas y pares sin muestras válidas incluso junto a otros pares válidos', () => {
  const base = pistas([0, 1, 2].map(i => ({ pico: [100 + i, 200, 40], aro: [130 + i, 200, 40] })))
  const limite = Math.hypot(1000, 500)
  for (const gaps of [
    [['pico', 'pico', 10]],
    [['pico', 'aro', 10], ['pico', 'aro', 20]],
    [['pico', 'aro', 10], ['aro', 'pico', 20]],
    [['pico', 'fantasma', 10]], [['fantasma', 'aro', 10]], [['', 'aro', 10]], [['  ', 'aro', 10]],
    [['toString', 'aro', 10]], [['pico', 'constructor', 10]],
    [['pico', 'aro', 0]], [['pico', 'aro', -1]], [['pico', 'aro', limite + 1e-3]],
    [['pico', 'aro', NaN]], [['pico', 'aro', Infinity]], [['pico', 'aro', -Infinity]],
    [['pico', 'aro', '10']], [['pico', 'aro', true]], [['pico', 'aro', null]],
    'pico', {}, [['pico', 'aro']], [['pico', 'aro', 10, 1]], [[1, 'aro', 10]], [null]
  ]) assert.throws(() => analizaPistas(base, { gaps }), Error)

  assert.throws(() => analizaPistas({ ...base, gaps: [['pico', 'fantasma', 10]] }, {}), Error)
  assert.equal(analizaPistas(base, { gaps: [['pico', 'aro', limite]] }).gaps[0].threshold, limite)

  const disjuntas = pistas([
    { pico: [100, 200, 40], aro: [120, 200, 40], sola: null },
    { pico: [100, 200, 40], aro: [120, 200, 40], sola: null },
    { pico: null, aro: [120, 200, 40], sola: [110, 200, 40] }
  ])
  assert.throws(() => analizaPistas(disjuntas, { gaps: [['pico', 'aro', 30], ['pico', 'sola', 30]] }), Error)

  const fuera = pistas([
    { pico: [995, 200, 40], aro: [980, 200, 40], borde: [1000, 200, 40] },
    { pico: [995, 200, 40], aro: [980, 200, 40], borde: [-2, 200, 40] },
    { pico: [995, 200, 40], aro: [980, 200, 40], borde: [500, 500, 40] }
  ])
  assert.throws(() => analizaPistas(fuera, { gaps: [['pico', 'aro', 30], ['pico', 'borde', 30]] }), Error)

  const oculta = pistas([0, 1, 2].map(() => ({ pico: [100, 200, 40], oculta: null })))
  assert.throws(() => analizaPistas(oculta, { gaps: [['pico', 'oculta', 20]] }), Error)
})
