// node --test pruebas/test_cadencia.mjs   (sin GPU, sin FFmpeg)
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analizaVideo } from '../herramientas/planos.mjs'

const W = 160, H = 90
function textura(base, a, b, c) {
  const buf = Buffer.alloc(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    buf[y * W + x] = base + (x * x * a + y * y * b + x * c) % 65
  return buf
}
const fondoOscuro = textura(15, 3, 5, 11)
const fondoClaro = textura(175, 5, 3, 13)

function dibujo(fondo, x, tono) {
  const b = Buffer.from(fondo)
  for (let y = 4; y < H - 4; y++) b.fill(tono, y * W + x, y * W + x + 50)
  return b
}

const dibujos = Array.from({ length: 14 }, (_, k) => dibujo(fondoOscuro, 3 + k * 8, 250))
const repite = (lista, n) => lista.flatMap(d => Array(n).fill(d))
const analiza = (imagenes, fps = 24, opciones = {}) =>
  analizaVideo({ inicio: 0, ancho: 1920, alto: 1080, fps, imagenes }, opciones)

test('14 dibujos a 12 fps dan 0 cortes y duplicados a doses a 24 fps también deben dar 0', () => {
  const aUnos = analiza(dibujos, 12)
  assert.deepEqual(aUnos.candidateCuts, [])
  assert.deepEqual(aUnos.findings, [])

  const aDoses = analiza(repite(dibujos, 2), 24)
  assert.deepEqual(aDoses.candidateCuts, [])
  assert.deepEqual(aDoses.findings, [])
})

test('Movimiento uniforme a treses a 24 fps da 0 cortes y 0 congelaciones', () => {
  const r = analiza(repite(dibujos, 3), 24)
  assert.deepEqual(r.candidateCuts, [])
  assert.deepEqual(r.findings, [])
})

test('Un corte real entre dos movimientos a doses con fondo muy diferente no desaparece', () => {
  const planoA = repite(dibujos.slice(0, 7), 2)
  const planoB = repite(Array.from({ length: 7 }, (_, k) => dibujo(fondoClaro, 107 - k * 8, 10)), 2)
  const secuencia = [...planoA, ...planoB]

  const r = analiza(secuencia, 24)
  assert.deepEqual(r.candidateCuts, [14])
  assert.deepEqual(r.findings.map(h => [h.kind, h.frame]), [['possible_cut', 14]])
  assert.deepEqual(analiza(secuencia, 24, { cuts: [14] }).findings, [])
})

test('Una pausa imprevista dentro de un tramo a doses avisa congelación sin cortes falsos', () => {
  const secuencia = [...repite(dibujos.slice(0, 4), 2), ...Array(4).fill(dibujos[4]), ...repite(dibujos.slice(5, 9), 2)]

  const r = analiza(secuencia, 24)
  assert.deepEqual(r.candidateCuts, [])
  assert.deepEqual(r.findings.map(h => [h.kind, h.frame, h.from, h.to]), [['freeze', 9, 8, 11]])
  assert.deepEqual(analiza(secuencia, 24, { holds: [[8, 11]] }).findings, [])
})

test('Una secuencia rota a doses que salta varios dibujos conserva el posible corte', () => {
  const secuencia = [...repite(dibujos.slice(0, 4), 2), ...repite(dibujos.slice(10, 14), 2)]

  const r = analiza(secuencia, 24)
  assert.deepEqual(r.candidateCuts, [8])
  assert.deepEqual(r.findings.map(h => [h.kind, h.frame]), [['possible_cut', 8]])
})
