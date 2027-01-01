// node --test pruebas/test_empalmes.mjs   (sin GPU, sin FFmpeg)
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analizaPistas } from '../herramientas/movimiento.mjs'

const pistas = (filas, { width = 1000, height = 500, inicio = 0, paso = 1, extra = {} } = {}) => ({
  width, height, fps: 24, ...extra, frames: filas.map((sujetos, i) => ({
    frame: inicio + i * paso,
    subjects: { base: [width / 2 + i, height / 2, 40], ...sujetos }
  }))
})

const hallazgosEmpalme = r => r.findings.filter(h => h.kind === 'cut_offset' || h.kind === 'cut_scale')

function enlace(antes, despues, limites, origen = 0, error = 0) {
  const corte = origen + 1
  const p = pistas([{ ala: antes }, { ala: antes }, { ala: despues }], { inicio: origen, paso: (1 + error) / 2 })
  return analizaPistas(p, { cuts: [corte], matches: [['ala', corte, ...limites]] })
}

test('El margen de un empalme se comprueba sobre tiempos absolutos, también en el origen', () => {
  for (const inicio of [0, 0.125, 1, 7, 30, 63, 70, 2000, 10456]) {
    for (const signo of [-1, 1]) {
      const corte = e => enlace([100, 200, 40], [103, 204, 50], [5, 25], inicio, signo * e)
      const r = corte(1e-7)
      assert.equal(r.matches[0].from, inicio)
      assert.equal(r.matches[0].frame, inicio + (1 + signo * 1e-7))
      assert.deepEqual(r.findings, [])
      assert.throws(() => corte(1.01e-7))
    }
  }
})

test('Un empalme micrométrico conserva la igualdad decimal tras restar coordenadas cercanas', () => {
  const a = [1920, 200, 1250], b = [1920.000001, 200, 1250.000001]
  for (const [primero, segundo] of [[a, b], [b, a]]) {
    const r = enlace(primero, segundo, [1e-6, 8e-8])
    assert.deepEqual(r.findings, [])
    assert.equal(r.matches[0].value, 1e-6)
    assert.equal(r.matches[0].scaleChange, 8e-8)
    const exceso = enlace(primero, segundo, [9.99e-7, 7.99e-8])
    assert.deepEqual(hallazgosEmpalme(exceso).map(h => h.kind), ['cut_offset', 'cut_scale'])
  }
})

test('Los empalmes con valores enteros grandes conservan excesos de una unidad', () => {
  const a = [5e15, 200, 1], b = [5e15 - 1e7, 200, 3e13 + 1]
  const r = enlace(a, b, [1e7 - 1, 3e15 - 1])
  assert.deepEqual(hallazgosEmpalme(r).map(h => [h.kind, h.value]), [['cut_offset', 1e7], ['cut_scale', 3e15]])
  assert.deepEqual(enlace(b, a, [1e7, 3e15]).findings, [])
})

test('Un corte exactamente al límite de tiempo se acepta también en una pista larga', () => {
  for (const inicio of [0, 30, 2 ** 21, 10_000_000]) {
    const p = pistas([{ a: [0, 0, 10] }, { a: [1, 0, 10] }, { a: [2, 0, 10] }], { inicio, paso: .50000005 })
    for (const corte of [p.frames[2].frame, inicio + 1]) {
      const r = analizaPistas(p, { cuts: [corte], matches: [['a', corte, 2]] })
      assert.equal(r.matches[0].from, inicio)
    }
  }
})

test('Unidades de distancia y escala al final del intervalo de enteros seguros', () => {
  const a = [0, 0, 100]
  for (const [b, limite, pct] of [
    [[2520000000000000, 8640000000000000, 8000000000000101], 9000000000000000, 8000000000000001],
    [[3461538461538460, 8307692307692304, 8000000000000107], 8999999999999996, 8000000000000007]
  ]) {
    for (const [u, v] of [[a, b], [b, a]]) {
      const igual = enlace(u, v, [limite, pct])
      assert.deepEqual(igual.findings, [])
      assert.deepEqual([igual.matches[0].value, igual.matches[0].scaleChange], [limite, pct])
      const r = enlace(u, v, [limite - 1, pct - 1])
      assert.deepEqual(hallazgosEmpalme(r).map(h => h.value), [limite, pct])
      assert.deepEqual(enlace(u, v, [0]).matches.map(m => [m.value, m.scaleChange]), [[limite, pct]])
    }
  }
})

const resumenHallazgo = h => [h.kind, h.subject, h.from, h.frame, h.to, h.value, h.threshold, h.unit]

test('Sin petición o con [] no publica matches ni alertas; mide dx, dy, distancia, escala y scaleLimit opcional', () => {
  const salto = pistas([
    { a: [100, 200, 40] },
    { a: [100, 200, 40] },
    { a: [400, 350, 160] },
    { a: [400, 350, 160] }
  ])
  for (const [datos, ops] of [
    [salto, { cuts: [2] }],
    [salto, { cuts: [2], matches: [] }],
    [{ ...salto, matches: [] }, { cuts: [2] }]
  ]) {
    const r = analizaPistas(datos, ops)
    assert.deepEqual([Object.hasOwn(r, 'matches'), hallazgosEmpalme(r), r.findings], [false, [], []])
  }

  // Tupla de 3: signos de dx/dy (entrante - saliente), sin scaleLimit ni cut_scale aunque cambie 200 %
  const tri = pistas([
    { a: [100, 200, 40] },
    { a: [100, 200, 40] },
    { a: [97, 204, 120] },
    { a: [97, 204, 120] }
  ])
  const sinLimiteEscala = analizaPistas(tri, { cuts: [2], matches: [['a', 2, 4]] })
  assert.deepEqual(sinLimiteEscala.matches, [{
    subject: 'a', from: 1, frame: 2, dx: -3, dy: 4, value: 5, threshold: 4, unit: 'px', scaleChange: 200
  }])
  assert.equal(Object.hasOwn(sinLimiteEscala.matches[0], 'scaleLimit'), false)
  assert.deepEqual(sinLimiteEscala.findings.map(resumenHallazgo), [
    ['cut_offset', 'a', 1, 2, 2, 5, 4, 'px']
  ])

  // Tupla de 4: scaleChange simétrico al crecer o encoger; ambos avisos si se exceden ambos límites
  const encoge = pistas([
    { a: [100, 200, 50] },
    { a: [100, 200, 50] },
    { a: [106, 192, 40] },
    { a: [106, 192, 40] }
  ])
  const ambos = analizaPistas(encoge, { cuts: [2], matches: [['a', 2, 8, 20]] })
  assert.deepEqual(ambos.matches, [{
    subject: 'a', from: 1, frame: 2, dx: 6, dy: -8, value: 10, threshold: 8, unit: 'px', scaleChange: 25, scaleLimit: 20
  }])
  assert.deepEqual(ambos.findings.map(resumenHallazgo), [
    ['cut_offset', 'a', 1, 2, 2, 10, 8, 'px'],
    ['cut_scale', 'a', 1, 2, 2, 25, 20, '%']
  ])

  const cumple = analizaPistas(encoge, { cuts: [2], matches: [['a', 2, 12, 30]] })
  assert.equal(cumple.matches[0].scaleLimit, 30)
  assert.deepEqual(cumple.findings, [])
})

test('Admite límite cero y no emite hallazgos en igualdad exacta, incluida igualdad decimal flotante', () => {
  const quieto = pistas([
    { a: [200, 150, 40] },
    { a: [200, 150, 40] },
    { a: [200, 150, 40] },
    { a: [200, 150, 40] }
  ])
  const cero = analizaPistas(quieto, { cuts: [2], matches: [['a', 2, 0, 0]] })
  assert.deepEqual(cero.matches, [{
    subject: 'a', from: 1, frame: 2, dx: 0, dy: 0, value: 0, threshold: 0, unit: 'px', scaleChange: 0, scaleLimit: 0
  }])
  assert.deepEqual(cero.findings, [])

  const minimoPos = pistas([
    { a: [200, 150, 40] },
    { a: [200, 150, 40] },
    { a: [200.0001, 150, 40] },
    { a: [200.0001, 150, 40] }
  ])
  assert.deepEqual(hallazgosEmpalme(analizaPistas(minimoPos, { cuts: [2], matches: [['a', 2, 0, 0]] })).map(h => h.kind),
    ['cut_offset'])

  const minimoEscala = pistas([
    { a: [200, 150, 40] },
    { a: [200, 150, 40] },
    { a: [200, 150, 40.001] },
    { a: [200, 150, 40.001] }
  ])
  assert.deepEqual(hallazgosEmpalme(analizaPistas(minimoEscala, { cuts: [2], matches: [['a', 2, 0, 0]] })).map(h => h.kind),
    ['cut_scale'])

  // Igualdad exacta entera (5 px y 25 %)
  const exacto = pistas([
    { a: [100, 200, 40] },
    { a: [100, 200, 40] },
    { a: [103, 196, 50] },
    { a: [103, 196, 50] }
  ])
  const rExacto = analizaPistas(exacto, { cuts: [2], matches: [['a', 2, 5, 25]] })
  assert.deepEqual(rExacto.matches, [{
    subject: 'a', from: 1, frame: 2, dx: 3, dy: -4, value: 5, threshold: 5, unit: 'px', scaleChange: 25, scaleLimit: 25
  }])
  assert.deepEqual(rExacto.findings, [])

  // Igualdad decimal con redondeo IEEE-754 (1920 - 1791.89 > 128.11; 0.3/0.4 -> 0.5; 44.4/40 -> 11 %)
  const decimales = [
    { sal: [1791.89, 540, 40], ent: [1920, 540, 44.4], maxPx: 128.11, maxScale: 11, extraX: 1e-4, extraD: 1e-3 },
    { sal: [0.1, 0.2, 44.4], ent: [0.4, 0.6, 40], maxPx: 0.5, maxScale: 11, extraX: 1e-4, extraD: -1e-3 }
  ]
  for (const { sal, ent, maxPx, maxScale, extraX, extraD } of decimales) {
    const p = pistas([{ a: sal }, { a: sal }, { a: ent }, { a: ent }], { width: 2000, height: 1080 })
    const ok = analizaPistas(p, { cuts: [2], matches: [['a', 2, maxPx, maxScale]] })
    assert.deepEqual(ok.findings, [])
    assert.ok(Math.abs(ok.matches[0].value - maxPx) <= 1e-12)
    assert.ok(Math.abs(ok.matches[0].scaleChange - maxScale) <= 1e-12)

    const pDx = pistas([{ a: sal }, { a: sal }, { a: [ent[0] + extraX, ent[1], ent[2]] }, { a: ent }],
      { width: 2000, height: 1080 })
    assert.deepEqual(hallazgosEmpalme(analizaPistas(pDx, { cuts: [2], matches: [['a', 2, maxPx, maxScale]] })).map(h => h.kind),
      ['cut_offset'])

    const pSc = pistas([{ a: sal }, { a: sal }, { a: [ent[0], ent[1], ent[2] + extraD] }, { a: ent }],
      { width: 2000, height: 1080 })
    assert.deepEqual(hallazgosEmpalme(analizaPistas(pSc, { cuts: [2], matches: [['a', 2, maxPx, maxScale]] })).map(h => h.kind),
      ['cut_scale'])
  }
})

test('Subpasos: compara exactamente f-1 con f (no la muestra previa), admite corte anterior en f-1 y respeta tolerancia', () => {
  // paso 0.5: frames 10, 10.5, 11, 11.5, 12. En el corte 11.5 compara 10.5 con 11.5 (ignora 11)
  const medios = pistas([
    { a: [88, 200, 36] },   // 10.0
    { a: [100, 200, 40] },  // 10.5  <- f - 1
    { a: [112, 209, 44] },  // 11.0  <- muestra previa, NO f - 1
    { a: [103, 196, 50] },  // 11.5  <- corte f
    { a: [103, 196, 50] }   // 12.0
  ], { inicio: 10, paso: 0.5 })

  const r = analizaPistas(medios, { cuts: [11.5], matches: [['a', 11.5, 4, 20]] })
  assert.deepEqual(r.matches, [{
    subject: 'a', from: 10.5, frame: 11.5, dx: 3, dy: -4, value: 5, threshold: 4, unit: 'px', scaleChange: 25, scaleLimit: 20
  }])
  assert.deepEqual(r.findings.map(resumenHallazgo), [
    ['cut_offset', 'a', 10.5, 11.5, 11.5, 5, 4, 'px'],
    ['cut_scale', 'a', 10.5, 11.5, 11.5, 25, 20, '%']
  ])

  // Corte anterior coincidente exactamente con f - 1 sí es válido (en paso 1 y en subpasos)
  const encadenado = analizaPistas(medios, { cuts: [10.5, 11.5], matches: [['a', 11.5, 6, 30]] })
  assert.deepEqual([encadenado.matches[0].from, encadenado.matches[0].frame, encadenado.matches[0].value, encadenado.findings],
    [10.5, 11.5, 5, []])
  const enteros = pistas([
    { a: [50, 50, 20] }, { a: [100, 200, 40] }, { a: [103, 204, 40] }, { a: [103, 204, 40] }
  ])
  const contiguo = analizaPistas(enteros, { cuts: [1, 2], matches: [['a', 2, 5]] })
  assert.deepEqual([contiguo.matches[0].from, contiguo.matches[0].frame, contiguo.matches[0].value, contiguo.findings],
    [1, 2, 5, []])

  // Corte intermedio estricto en (f - 1, f) se rechaza, incluso si también hay corte en f - 1
  for (const cuts of [[11, 11.5], [10.5, 11, 11.5]]) {
    assert.throws(() => analizaPistas(medios, { cuts, matches: [['a', 11.5, 10]] }))
  }
  // f - 1 fuera de rango en subpasos (10.5 - 1 = 9.5 < 10)
  assert.throws(() => analizaPistas(medios, { cuts: [10.5], matches: [['a', 10.5, 10]] }))

  // paso 0.25: corte en 11.25 compara 10.25 con 11.25
  const cuartos = pistas([
    { a: [95, 200, 40] },   // 10.00
    { a: [100, 200, 40] },  // 10.25 <- f - 1
    { a: [105, 200, 40] },  // 10.50
    { a: [110, 200, 40] },  // 10.75
    { a: [115, 200, 40] },  // 11.00
    { a: [100, 206, 40] },  // 11.25 <- f
    { a: [100, 206, 40] }   // 11.50
  ], { inicio: 10, paso: 0.25 })
  const rCuartos = analizaPistas(cuartos, { cuts: [10.25, 11.25], matches: [['a', 11.25, 6]] })
  assert.deepEqual([rCuartos.matches[0].from, rCuartos.matches[0].frame, rCuartos.matches[0].dx, rCuartos.matches[0].dy, rCuartos.matches[0].value],
    [10.25, 11.25, 0, 6, 6])
  assert.throws(() => analizaPistas(cuartos, { cuts: [10.75, 11.25], matches: [['a', 11.25, 10]] }))

  // Subpaso 0.6: f - 1 no cae sobre ninguna muestra
  const seisDecimas = pistas(Array(5).fill({ a: [100, 200, 40] }), { inicio: 0, paso: 0.6 })
  assert.throws(() => analizaPistas(seisDecimas, { cuts: [1.2], matches: [['a', 1.2, 10]] }))

  // Acumulación de 0.2 y de 1/6: tolerancia habitual de coincidencia con la muestra
  const quintos = []
  for (let i = 0, f = 0; i < 10; i++, f += 0.2) {
    quintos.push({
      frame: f,
      subjects: { base: [500 + i, 250, 40], a: i < 8 ? [100 + 2 * i, 200, 40] : [109, 204, 40] }
    })
  }
  const rQuintos = analizaPistas({ width: 1000, height: 500, fps: 24, frames: quintos },
    { cuts: [1.6], matches: [['a', 1.6, 5]] })
  // i = 3 (~0.6): [106, 200, 40]; i = 8 (~1.6): [109, 204, 40] -> dx = 3, dy = 4, value = 5
  assert.deepEqual(rQuintos.matches, [{
    subject: 'a', from: quintos[3].frame, frame: quintos[8].frame, dx: 3, dy: 4, value: 5, threshold: 5, unit: 'px', scaleChange: 0
  }])
  assert.deepEqual(rQuintos.findings, [])

  const sextos = []
  for (let i = 0, f = 0; i <= 18; i++, f += 1 / 6) {
    sextos.push({
      frame: f,
      subjects: { base: [500 + i, 250, 40], a: i < 12 ? [100 + i, 200, 40] : [106, 208, 40] }
    })
  }
  const rSextos = analizaPistas({ width: 1000, height: 500, fps: 24, frames: sextos },
    { cuts: [1, 2], matches: [['a', 2, 8]] })
  // i = 6 (~1): [106, 200, 40]; i = 12 (~2): [106, 208, 40] -> dx = 0, dy = 8, value = 8
  assert.deepEqual([rSextos.matches[0].from, rSextos.matches[0].frame, rSextos.matches[0].value, rSextos.findings],
    [sextos[6].frame, sextos[12].frame, 8, []])

  // Borde de tolerancia (paso 0.5 -> margen 1e-7)
  const tol = 1e-7
  for (const signo of [-1, 1]) {
    const ok = analizaPistas(medios, { cuts: [11.5], matches: [['a', 11.5 + signo * tol, 10]] })
    assert.deepEqual([ok.matches[0].from, ok.matches[0].frame], [10.5, 11.5])
    assert.throws(() => analizaPistas(medios, { cuts: [11.5], matches: [['a', 11.5 + signo * 1.01 * tol, 10]] }))
  }
  const cruzado = analizaPistas(medios, { cuts: [11.5 + tol], matches: [['a', 11.5 - tol, 10]] })
  assert.deepEqual([cruzado.matches[0].from, cruzado.matches[0].frame], [10.5, 11.5])
})

test('Dos sujetos en varios cortes: respeta orden solicitado y aísla ausencias de otro sujeto', () => {
  const dos = pistas([
    { a: [100, 200, 40], b: [300, 100, 50] },  // 0
    { a: [100, 200, 40], b: [300, 100, 50] },  // 1 (saliente de corte 2)
    { a: [103, 204, 80], b: [294, 108, 60] },  // 2 (corte 2): a dx=3,dy=4,v=5,sc=100; b dx=-6,dy=8,v=10,sc=20
    { a: [103, 204, 80], b: [294, 108, 60] },  // 3 (saliente de corte 4)
    { a: [98, 204, 64], b: [304, 108, 60] },   // 4 (corte 4): a dx=-5,dy=0,v=5,sc=25; b dx=10,dy=0,v=10,sc=0
    { a: [98, 204, 64], b: [304, 108, 60] }    // 5
  ])
  const r = analizaPistas(dos, {
    cuts: [2, 4],
    matches: [['b', 4, 8, 20], ['a', 2, 5], ['a', 4, 10, 15], ['b', 2, 4, 10]]
  })
  assert.deepEqual(r.matches, [
    { subject: 'b', from: 3, frame: 4, dx: 10, dy: 0, value: 10, threshold: 8, unit: 'px', scaleChange: 0, scaleLimit: 20 },
    { subject: 'a', from: 1, frame: 2, dx: 3, dy: 4, value: 5, threshold: 5, unit: 'px', scaleChange: 100 },
    { subject: 'a', from: 3, frame: 4, dx: -5, dy: 0, value: 5, threshold: 10, unit: 'px', scaleChange: 25, scaleLimit: 15 },
    { subject: 'b', from: 1, frame: 2, dx: -6, dy: 8, value: 10, threshold: 4, unit: 'px', scaleChange: 20, scaleLimit: 10 }
  ])
  assert.equal(Object.hasOwn(r.matches[1], 'scaleLimit'), false)
  assert.deepEqual(r.findings.map(resumenHallazgo), [
    ['cut_offset', 'b', 3, 4, 4, 10, 8, 'px'],
    ['cut_scale', 'a', 3, 4, 4, 25, 15, '%'],
    ['cut_offset', 'b', 1, 2, 2, 10, 4, 'px'],
    ['cut_scale', 'b', 1, 2, 2, 20, 10, '%']
  ])

  // Dos sujetos en subpasos: un nulo en b no impide comprobar a, pero sí comprobar b
  const sub = pistas([
    { a: [100, 100, 40], b: [200, 200, 40] },  // 0.0
    { a: [105, 100, 40], b: null },            // 0.5 <- f - 1 para corte 1.5
    { a: [110, 100, 40], b: [210, 200, 40] },  // 1.0
    { a: [105, 104, 40], b: [215, 200, 40] },  // 1.5 <- corte
    { a: [105, 104, 40], b: [215, 200, 40] }   // 2.0
  ], { paso: 0.5 })
  const soloA = analizaPistas(sub, { cuts: [1.5], matches: [['a', 1.5, 4]] })
  assert.deepEqual(soloA.matches, [{
    subject: 'a', from: 0.5, frame: 1.5, dx: 0, dy: 4, value: 4, threshold: 4, unit: 'px', scaleChange: 0
  }])
  assert.throws(() => analizaPistas(sub, { cuts: [1.5], matches: [['a', 1.5, 4], ['b', 1.5, 10]] }))
})

test('Usa matches de las pistas; opciones.matches prevalece y [] los anula', () => {
  const conMeta = pistas([
    { a: [100, 200, 40], b: [300, 200, 40] },
    { a: [100, 200, 40], b: [300, 200, 40] },
    { a: [110, 200, 40], b: [303, 204, 40] },
    { a: [110, 200, 40], b: [303, 204, 40] }
  ], { extra: { cuts: [2], matches: [['a', 2, 5]] } })

  const desdePistas = analizaPistas(conMeta, {})
  assert.deepEqual(desdePistas.matches, [{
    subject: 'a', from: 1, frame: 2, dx: 10, dy: 0, value: 10, threshold: 5, unit: 'px', scaleChange: 0
  }])
  assert.deepEqual(desdePistas.findings.map(resumenHallazgo), [['cut_offset', 'a', 1, 2, 2, 10, 5, 'px']])

  const anulado = analizaPistas(conMeta, { matches: [] })
  assert.deepEqual([Object.hasOwn(anulado, 'matches'), anulado.findings], [false, []])

  const reemplazo = analizaPistas(conMeta, { matches: [['b', 2, 6]] })
  assert.deepEqual(reemplazo.matches, [{
    subject: 'b', from: 1, frame: 2, dx: 3, dy: 4, value: 5, threshold: 6, unit: 'px', scaleChange: 0
  }])
  assert.deepEqual(reemplazo.findings, [])

  // Si opciones elimina el corte, el match heredado deja de apuntar a un corte declarado
  assert.throws(() => analizaPistas(conMeta, { cuts: [] }))
})

test('Avisos voluntarios sin alterar los hallazgos normales ni motion', () => {
  // Corte en 2 con cambio de eje normal (axis_change) + salto de posición en frame 4 (position_jump)
  const p = pistas([
    { a: [440, 250, 200] },  // 0
    { a: [480, 250, 200] },  // 1 (paso +40)
    { a: [500, 250, 220] },  // 2 (corte: dx=+20 < 120, |ln(220/200)|<0.18, scaleChange=10 %)
    { a: [460, 250, 220] },  // 3 (paso -40 -> cos=-1 -> axis_change en 2)
    { a: [620, 250, 220] },  // 4 (salto +160 > 100 -> position_jump en 4)
    { a: [620, 250, 220] }   // 5
  ])
  const sin = analizaPistas(p, { cuts: [2] })
  assert.equal(Object.hasOwn(sin, 'matches'), false)
  assert.deepEqual(sin.findings.map(h => [h.kind, h.frame]), [['axis_change', 2], ['position_jump', 4]])

  const con = analizaPistas(p, { cuts: [2], matches: [['a', 2, 10, 5]] })
  assert.deepEqual(con.motion, sin.motion)
  assert.deepEqual(con.findings.filter(h => h.kind !== 'cut_offset' && h.kind !== 'cut_scale'), sin.findings)
  assert.deepEqual(hallazgosEmpalme(con).map(resumenHallazgo), [
    ['cut_offset', 'a', 1, 2, 2, 20, 10, 'px'],
    ['cut_scale', 'a', 1, 2, 2, 10, 5, '%']
  ])
})

test('Rechaza duplicados, tuplas inválidas, cortes no declarados, puntos ausentes o nulos y límites inválidos', () => {
  const base = pistas([
    { a: [100, 200, 40] },
    { a: [100, 200, 40] },
    { a: [103, 204, 40] },
    { a: [103, 204, 40] }
  ])

  for (const matches of [
    'a', {}, null, 123, true,
    [null], [[]], [['a']], [['a', 2]], [['a', 2, 10, 20, 1]],
    [[1, 2, 10]], [[null, 2, 10]], [['', 2, 10]], [['  ', 2, 10]],
    [['fantasma', 2, 10]], [['toString', 2, 10]], [['constructor', 2, 10]],
    [['a', 1, 10]], [['a', 3, 10]], [['a', 99, 10]], [['a', 1.5, 10]],
    [['a', NaN, 10]], [['a', Infinity, 10]], [['a', '2', 10]], [['a', null, 10]],
    [['a', 2, -0.01]], [['a', 2, -1]], [['a', 2, NaN]], [['a', 2, Infinity]], [['a', 2, -Infinity]],
    [['a', 2, '10']], [['a', 2, true]], [['a', 2, null]], [['a', 2, undefined]],
    [['a', 2, 10, -0.01]], [['a', 2, 10, -1]], [['a', 2, 10, NaN]], [['a', 2, 10, Infinity]], [['a', 2, 10, -Infinity]],
    [['a', 2, 10, '5']], [['a', 2, 10, true]], [['a', 2, 10, null]], [['a', 2, 10, undefined]],
    [['a', 2, 10], ['a', 2, 10]],
    [['a', 2, 10], ['a', 2, 20, 5]]
  ]) assert.throws(() => analizaPistas(base, { cuts: [2], matches }), Error)

  // Sin cortes declarados o corte en el primer fotograma (no existe f - 1)
  assert.throws(() => analizaPistas(base, { matches: [['a', 2, 10]] }), Error)
  assert.throws(() => analizaPistas(base, { cuts: [0], matches: [['a', 0, 10]] }), Error)

  // Duplicado tras alinear con tolerancia de muestra
  const sub = pistas(Array(6).fill({ a: [100, 200, 40] }), { paso: 0.5 })
  assert.throws(() => analizaPistas(sub, { cuts: [2], matches: [['a', 2 - 1e-7, 10], ['a', 2 + 1e-7, 10]] }), Error)

  // Metadato inválido en pistas
  assert.throws(() => analizaPistas({ ...base, cuts: [2], matches: [['fantasma', 2, 10]] }, {}), Error)

  // Punto nulo o ausente en f - 1 o en f
  const incompletas = [
    [{ a: [100, 200, 40] }, { a: null }, { a: [103, 204, 40] }, { a: [103, 204, 40] }],
    [{ a: [100, 200, 40] }, { a: [100, 200, 40] }, { a: null }, { a: [103, 204, 40] }],
    [{ a: [100, 200, 40] }, {}, { a: [103, 204, 40] }, { a: [103, 204, 40] }],
    [{ a: [100, 200, 40] }, { a: [100, 200, 40] }, {}, { a: [103, 204, 40] }]
  ]
  for (const filas of incompletas) {
    assert.throws(() => analizaPistas(pistas(filas), { cuts: [2], matches: [['a', 2, 10]] }), Error)
  }
})
