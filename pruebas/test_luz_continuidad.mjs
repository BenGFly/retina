// node --test pruebas/test_luz_continuidad.mjs   (sin GPU, sin FFmpeg)
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analizaVideo } from '../herramientas/planos.mjs'

const W = 160, H = 90
const clamp = v => Math.max(0, Math.min(255, Math.round(v)))

function escenaInterior(escala = 1, sesgo = 0) {
  const buf = Buffer.alloc(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 78
        + 18 * Math.sin(x * 0.085 + 0.4) * Math.cos(y * 0.11)
        + 11 * Math.cos(x * 0.17 - y * 0.13)
        + 6 * Math.sin(x * 0.43 + y * 0.37)
      if (x >= 18 && x < 58 && y >= 12 && y < 44) v += 58
      if (x >= 112 && x < 134 && y >= 8 && y < 82) v -= 34
      if (y >= 62) v += (x + y > 155 ? -28 : 14)
      buf[y * W + x] = clamp(v * escala + sesgo)
    }
  }
  return buf
}

function escenaExterior() {
  const buf = Buffer.alloc(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = y < 40
        ? 185 + 22 * Math.cos(x * 0.13 + y * 0.19)
        : 115 + 32 * Math.sin(x * 0.21 + 1.9) * Math.sin(y * 0.15 + 0.7)
      if (x >= 68 && x < 94 && y >= 18 && y < 78) v -= 65
      if (Math.abs((x - 20) - y * 1.4) < 14) v += 35
      buf[y * W + x] = clamp(v)
    }
  }
  return buf
}

function transformaLuz(base, ganancia, sesgo, gradX = 0) {
  const buf = Buffer.alloc(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = y * W + x
      buf[k] = clamp(base[k] * ganancia + sesgo + gradX * (x / W))
    }
  }
  return buf
}

function planoUniforme(valor) {
  return Buffer.alloc(W * H, valor)
}

function ondaBase(media, amp, mezclaOrtogonal = 0) {
  const buf = Buffer.alloc(W * H)
  const b = Math.sqrt(Math.max(0, 1 - mezclaOrtogonal * mezclaOrtogonal))
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = Math.sin(2 * Math.PI * 3 * x / W) * Math.cos(2 * Math.PI * 2 * y / H)
      const q = Math.cos(2 * Math.PI * 5 * x / W) * Math.sin(2 * Math.PI * 4 * y / H)
      buf[y * W + x] = clamp(media + amp * (b * p + mezclaOrtogonal * q))
    }
  }
  return buf
}

function desplazaPorFilas(base, filasCorte, deltaArriba, deltaAbajo) {
  const buf = Buffer.alloc(W * H)
  for (let y = 0; y < H; y++) {
    const d = y < filasCorte ? deltaArriba : deltaAbajo
    for (let x = 0; x < W; x++) {
      const k = y * W + x
      buf[k] = clamp(base[k] + d)
    }
  }
  return buf
}

function metricasLuz(a, b) {
  const n = a.length
  let sumA = 0, sumB = 0, sumDiff = 0, sumAbs = 0, cubiertas = 0
  for (let k = 0; k < n; k++) {
    const va = a[k], vb = b[k], d = vb - va, ad = Math.abs(d)
    sumA += va
    sumB += vb
    sumDiff += d
    sumAbs += ad
    if (ad >= 8) cubiertas++
  }
  const meanA = sumA / n, meanB = sumB / n
  let varA = 0, varB = 0, cov = 0
  for (let k = 0; k < n; k++) {
    const da = a[k] - meanA, db = b[k] - meanB
    varA += da * da
    varB += db * db
    cov += da * db
  }
  const stdA = Math.sqrt(varA / n)
  const stdB = Math.sqrt(varB / n)
  const correlation = stdA > 0 && stdB > 0 ? cov / (n * stdA * stdB) : 0
  return {
    delta: sumDiff / n,
    meanAbs: sumAbs / n,
    correlation,
    coverage: cubiertas / n,
    stdA,
    stdB,
  }
}

const analiza = (imagenes, { inicio = 0, fps = 24, opciones = {} } = {}) =>
  analizaVideo({ inicio, ancho: 1920, alto: 1080, fps, imagenes }, opciones)

function unicoCorte(resultado, frameEsperado) {
  assert.deepEqual(resultado.candidateCuts, [frameEsperado])
  const cortes = resultado.findings.filter(h => h.kind === 'possible_cut')
  assert.equal(cortes.length, 1)
  const corte = cortes[0]
  assert.equal(corte.kind, 'possible_cut')
  assert.equal(corte.frame, frameEsperado)
  assert.equal(corte.from, frameEsperado - 1)
  assert.equal(corte.to, frameEsperado)
  assert.equal(corte.unit, 'luma/255')
  assert.ok(corte.value >= corte.threshold)
  return corte
}

function verificaLighting(corte, esperado) {
  assert.ok(corte.lighting && typeof corte.lighting === 'object', 'se esperaba pista lighting en possible_cut')
  assert.deepEqual(Object.keys(corte.lighting).sort(), ['correlation', 'coverage', 'delta'])
  for (const clave of ['delta', 'correlation', 'coverage']) {
    assert.equal(typeof corte.lighting[clave], 'number', `lighting.${clave} debe ser número`)
    assert.ok(Number.isFinite(corte.lighting[clave]), `lighting.${clave} debe ser finito`)
  }
  assert.ok(Math.abs(corte.lighting.delta - esperado.delta) <= 0.06,
    `delta esperado ~${esperado.delta.toFixed(3)}, recibido ${corte.lighting.delta}`)
  assert.ok(Math.abs(corte.lighting.correlation - esperado.correlation) <= 0.01,
    `correlation esperada ~${esperado.correlation.toFixed(4)}, recibida ${corte.lighting.correlation}`)
  assert.ok(Math.abs(corte.lighting.coverage - esperado.coverage) <= 0.01,
    `coverage esperado ~${esperado.coverage.toFixed(4)}, recibido ${corte.lighting.coverage}`)
}

const interiorOscuro = escenaInterior(1, 0)
const interiorEncendido = transformaLuz(interiorOscuro, 1.35, 52, 8)
const interiorIluminado = escenaInterior(1.25, 42)
const interiorApagado = transformaLuz(interiorIluminado, 0.52, -26, -10)

// Divisores del ancho y del paso de muestreo exponen pérdidas por aliasing.
const patron = fn => Buffer.alloc(W * H).map((_, i) => fn(i % W, Math.floor(i / W), i))

test('Un patrón de periodo tres no convierte un corte ni una subida de luz en panorámica', () => {
  for (let fase = 0; fase < 3; fase++) {
    const bandas = v => patron(x => v[(x + fase) % 3])
    const a = bandas([30, 60, 90])
    for (const [v, luz] of [[[200, 90, 120], false], [[60, 90, 120], true]]) {
      const b = bandas(v)
      const h = unicoCorte(analiza([a, a, b, b]), 2)
      assert.equal(!!h.lighting, luz)
    }
  }
})

test('Un salto igual a tres veces la mediana sigue siendo candidato', () => {
  const a = patron((x, y) => y % 2 ? 72 : 120)
  const b = a.map((v, i) => v + (i % 5 >= 3 ? 15 : 16))
  const c = b.map((v, i) => v + (i % 5 === 0 ? 6 : 5))
  const h = unicoCorte(analiza([a, b, c]), 1)
  assert.equal(h.value, 15.6)
  assert.equal(h.threshold, h.value)
})

test('El retorno de un destello ha de ser estrictamente inferior al 32 %', () => {
  const a = patron((x, y) => y % 2 ? 72 : 120)
  const b = a.map(v => v + 35)
  const c = a.map((v, i) => v - (i % 5 === 0 ? 12 : 11))
  const evento = () => analiza([a, a, b, c, c]).findings.some(j => j.kind === 'flash')
  assert.equal(evento(), false)
  c[0]++
  assert.equal(evento(), true)
})

test('La iluminación admite la igualdad exacta en desviación, correlación y signo', () => {
  const a = patron((x, y) => y % 2 ? 88 : 104)
  const b = a.map((v, i) => v + 64 + (i % 2 ? 6 : -6))
  for (const [u, v] of [[a, b], [b, a]]) {
    const h = unicoCorte(analiza([u, v]), 1)
    assert.equal(h.lighting.correlation, .8)
  }
  const c = patron((x, y) => y % 2 ? 72 : 120)
  const d = c.map((v, i) => v + (i < 360 ? -1 : 1) * (32 + Number(i % 3 === 0)))
  assert.ok(unicoCorte(analiza([c, d]), 1).lighting)
  d[0]--
  assert.equal(unicoCorte(analiza([c, d]), 1).lighting, undefined)
})

test('El barrido en las cuatro esquinas admite bordes nuevos y luminosos', () => {
  const a = patron((x, y) => (17 * x + 5 * y * y + x * y) % 147)
  for (const dx of [-25, 25]) for (const dy of [-15, 15]) {
    const b = patron((x, y) => {
      const i = x - dx, j = y - dy
      return i < 0 || j < 0 || i >= W || j >= H ? 252 : a[j * W + i]
    })
    assert.deepEqual(analiza([a, b]).findings, [])
    assert.deepEqual(analiza([b, a]).findings, [])
  }
})

test('Al iluminar una escena texturizada (con clipping en altas luces) conserva possible_cut y añade lighting positivo', () => {
  const m = metricasLuz(interiorOscuro, interiorEncendido)
  assert.ok(interiorEncendido.includes(255), 'la muestra debe incluir clipping en altas luces')
  assert.ok(m.delta > 40 && m.stdA >= 8 && m.stdB >= 8 && m.correlation >= 0.8 && m.coverage >= 0.5)

  const r = analiza([interiorOscuro, interiorOscuro, interiorEncendido, interiorEncendido])
  const corte = unicoCorte(r, 2)
  assert.ok(Math.abs(corte.value - m.meanAbs) < 1e-6)
  verificaLighting(corte, m)
  assert.ok(corte.lighting.delta > 0)
})

test('Al apagar una escena texturizada (con sombras y clipping en negro) añade lighting negativo', () => {
  const m = metricasLuz(interiorIluminado, interiorApagado)
  assert.ok(interiorApagado.includes(0), 'la muestra debe incluir clipping en sombras')
  assert.ok(m.delta < -40 && m.stdA >= 8 && m.stdB >= 8 && m.correlation >= 0.8 && m.coverage >= 0.5)

  const r = analiza([interiorIluminado, interiorIluminado, interiorApagado, interiorApagado])
  const corte = unicoCorte(r, 2)
  verificaLighting(corte, m)
  assert.ok(corte.lighting.delta < 0)
})

test('Cambiar completamente de plano aunque suba la luz global mantiene possible_cut sin lighting', () => {
  const exterior = escenaExterior()
  const m = metricasLuz(interiorOscuro, exterior)
  assert.ok(m.delta > 40 && m.stdA >= 8 && m.stdB >= 8 && m.coverage >= 0.5 && m.correlation < 0.8)

  const r = analiza([interiorOscuro, interiorOscuro, exterior, exterior])
  const corte = unicoCorte(r, 2)
  assert.equal(corte.lighting, undefined)
})

test('Negro↔blanco planos y sobreexposición sin contraste suficiente no añaden lighting', () => {
  const negro = planoUniforme(12)
  const blanco = planoUniforme(230)

  const rSubida = analiza([negro, negro, blanco, blanco])
  assert.equal(unicoCorte(rSubida, 2).lighting, undefined)

  const rBajada = analiza([blanco, blanco, negro, negro])
  assert.equal(unicoCorte(rBajada, 2).lighting, undefined)

  const quemado = transformaLuz(interiorOscuro, 0.14, 232)
  const m = metricasLuz(interiorOscuro, quemado)
  assert.ok(m.stdA >= 8 && m.stdB < 8 && m.correlation >= 0.8 && m.coverage >= 0.5)
  assert.equal(unicoCorte(analiza([interiorOscuro, interiorOscuro, quemado, quemado]), 2).lighting, undefined)
  assert.equal(unicoCorte(analiza([quemado, quemado, interiorOscuro, interiorOscuro]), 2).lighting, undefined)
})

test('Cambio local fuerte y colores contrarios mantienen possible_cut sin lighting', () => {
  const focoLocal = Buffer.from(interiorOscuro)
  for (let y = 15; y < 60; y++) {
    for (let x = 20; x < 100; x++) {
      focoLocal[y * W + x] = clamp(focoLocal[y * W + x] + 95)
    }
  }
  const mLocal = metricasLuz(interiorOscuro, focoLocal)
  assert.ok(mLocal.meanAbs >= 15 && mLocal.coverage < 0.5)
  assert.equal(unicoCorte(analiza([interiorOscuro, interiorOscuro, focoLocal, focoLocal]), 2).lighting, undefined)

  const baseContraste = ondaBase(68, 50)
  const invertido = Buffer.alloc(baseContraste.length)
  for (let k = 0; k < invertido.length; k++) invertido[k] = clamp(260 - baseContraste[k])
  const mInv = metricasLuz(baseContraste, invertido)
  assert.ok(mInv.stdA >= 8 && mInv.stdB >= 8 && mInv.coverage === 1 && Math.abs(mInv.delta) >= 0.95 * mInv.meanAbs)
  assert.ok(mInv.correlation < -0.9)
  assert.equal(unicoCorte(analiza([baseContraste, baseContraste, invertido, invertido]), 2).lighting, undefined)
})

test('Un flash de un solo cuadro sigue siendo flash sin candidateCuts ni lighting', () => {
  const r = analiza([interiorOscuro, interiorOscuro, interiorEncendido, interiorOscuro, interiorOscuro])
  assert.deepEqual(r.candidateCuts, [])
  assert.deepEqual(r.findings.map(h => [h.kind, h.frame, h.from, h.to]), [['flash', 2, 1, 3]])
  assert.equal(r.findings[0].lighting, undefined)
})

test('Origen distinto de cero y extremos de secuencia conservan índices y lighting', () => {
  const m = metricasLuz(interiorOscuro, interiorEncendido)

  const rMin = analiza([interiorOscuro, interiorEncendido], { inicio: 120 })
  assert.equal(rMin.start, 120)
  assert.equal(rMin.end, 121)
  verificaLighting(unicoCorte(rMin, 121), m)

  const rFin = analiza([interiorOscuro, interiorOscuro, interiorOscuro, interiorEncendido], { inicio: 45 })
  assert.equal(rFin.start, 45)
  assert.equal(rFin.end, 48)
  verificaLighting(unicoCorte(rFin, 48), m)
})

test('Un corte marcado con cuts sigue ignorándose incluso en un cambio global de luz', () => {
  const rCero = analiza([interiorOscuro, interiorOscuro, interiorEncendido, interiorEncendido], {
    opciones: { cuts: [2] },
  })
  assert.deepEqual(rCero.candidateCuts, [])
  assert.deepEqual(rCero.findings, [])

  const rOrigen = analiza([interiorOscuro, interiorOscuro, interiorOscuro, interiorEncendido], {
    inicio: 45,
    opciones: { cuts: [48] },
  })
  assert.deepEqual(rOrigen.candidateCuts, [])
  assert.deepEqual(rOrigen.findings, [])
})

test('Límites de los cuatro umbrales: std>=8, coverage>=0.5 (salto>=8), correlation>=0.80 y |delta|>=0.95*mediaAbs', () => {
  // 1) Desviación estándar poblacional justo debajo vs justo encima de 8
  const bajaStdA = ondaBase(90, 14.5)
  const bajaStdB = transformaLuz(bajaStdA, 1, 30)
  const mBajaStd = metricasLuz(bajaStdA, bajaStdB)
  assert.ok(mBajaStd.stdA < 8 && mBajaStd.stdB < 8 && mBajaStd.coverage === 1 && mBajaStd.correlation > 0.99)
  assert.equal(unicoCorte(analiza([bajaStdA, bajaStdB]), 1).lighting, undefined)

  const altaStdA = ondaBase(90, 17.5)
  const altaStdB = transformaLuz(altaStdA, 1, 30)
  const mAltaStd = metricasLuz(altaStdA, altaStdB)
  assert.ok(mAltaStd.stdA >= 8 && mAltaStd.stdB >= 8)
  verificaLighting(unicoCorte(analiza([altaStdA, altaStdB]), 1), mAltaStd)

  // 2) Cobertura <0.5 (cambios de 7 niveles no cuentan) vs >=0.5 (cambio de 8 y cobertura exacta 0.5)
  const ondaAlta = ondaBase(95, 76)
  const covBaja = desplazaPorFilas(ondaAlta, 42, 36, 7)
  const mCovBaja = metricasLuz(ondaAlta, covBaja)
  assert.ok(mCovBaja.meanAbs >= 15 && mCovBaja.coverage < 0.5 && mCovBaja.correlation >= 0.8 && mCovBaja.stdA >= 8 && mCovBaja.stdB >= 8)
  assert.equal(unicoCorte(analiza([ondaAlta, covBaja]), 1).lighting, undefined)

  const covOcho = desplazaPorFilas(ondaAlta, 42, 36, 8)
  const mCovOcho = metricasLuz(ondaAlta, covOcho)
  assert.equal(mCovOcho.coverage, 1)
  verificaLighting(unicoCorte(analiza([ondaAlta, covOcho]), 1), mCovOcho)

  const covMitad = desplazaPorFilas(ondaAlta, 45, 36, 0)
  const mCovMitad = metricasLuz(ondaAlta, covMitad)
  assert.equal(mCovMitad.coverage, 0.5)
  assert.ok(mCovMitad.correlation >= 0.8)
  verificaLighting(unicoCorte(analiza([ondaAlta, covMitad]), 1), mCovMitad)

  // 3) Correlación de Pearson justo debajo vs encima de 0.80 (resto de umbrales holgados)
  const corrBase = ondaBase(50, 36, 0)
  const corrBaja = ondaBase(160, 36, 0.66) // cos ≈ 0.751
  const mCorrBaja = metricasLuz(corrBase, corrBaja)
  assert.ok(mCorrBaja.stdA >= 8 && mCorrBaja.stdB >= 8 && mCorrBaja.coverage === 1 && mCorrBaja.correlation < 0.8 && mCorrBaja.correlation > 0.7)
  assert.equal(unicoCorte(analiza([corrBase, corrBaja]), 1).lighting, undefined)

  const corrAlta = ondaBase(160, 36, 0.52) // cos ≈ 0.854
  const mCorrAlta = metricasLuz(corrBase, corrAlta)
  assert.ok(mCorrAlta.stdA >= 8 && mCorrAlta.stdB >= 8 && mCorrAlta.coverage === 1 && mCorrAlta.correlation >= 0.8)
  verificaLighting(unicoCorte(analiza([corrBase, corrAlta]), 1), mCorrAlta)

  // 4) Coherencia de signo |delta| < 0.95*mediaAbs vs >= 0.95*mediaAbs
  const signoBase = ondaBase(110, 70)
  const signoMixto = desplazaPorFilas(signoBase, 75, 30, -10)
  const mMixto = metricasLuz(signoBase, signoMixto)
  assert.ok(mMixto.stdA >= 8 && mMixto.stdB >= 8 && mMixto.coverage === 1 && mMixto.correlation >= 0.8)
  assert.ok(Math.abs(mMixto.delta) < 0.95 * mMixto.meanAbs)
  assert.equal(unicoCorte(analiza([signoBase, signoMixto]), 1).lighting, undefined)

  const signoCoherente = desplazaPorFilas(signoBase, 86, 30, -10)
  const mCoh = metricasLuz(signoBase, signoCoherente)
  assert.ok(mCoh.stdA >= 8 && mCoh.stdB >= 8 && mCoh.coverage === 1 && mCoh.correlation >= 0.8)
  assert.ok(Math.abs(mCoh.delta) >= 0.95 * mCoh.meanAbs)
  verificaLighting(unicoCorte(analiza([signoBase, signoCoherente]), 1), mCoh)
})
