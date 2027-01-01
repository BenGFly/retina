// Miniaturas de luminancia. Localiza ventanas que merecen verse, sin imponer un montaje.
import { marcas, paradas } from './movimiento.mjs'

const ancho = 160, alto = 90, area = ancho * alto
// Calcular las comparaciones de umbral en sumas enteras, aun en el límite.
const quieto = 35 * area / 100

function diferencia(a, b) {
  let total = 0
  for (let k = 0; k < a.length; k++) total += Math.abs(a[k] - b[k])
  return total
}

// Conservamos el corte como candidato. Una exposición distinta también puede
// mantener la textura del plano, incluso si hay un corte en el mismo instante.
function luz(a, b, suma) {
  const n = a.length
  let x = 0, y = 0, xx = 0, yy = 0, xy = 0, cambiados = 0
  for (let i = 0; i < n; i++) {
    const u = a[i], v = b[i]
    x += u
    y += v
    xx += u * u
    yy += v * v
    xy += u * v
    if (Math.abs(v - u) >= 8) cambiados++
  }
  if (cambiados * 2 < n || Math.abs(y - x) * 100 < suma * 95) return {}
  const vx = n * xx - x * x, vy = n * yy - y * y
  if (Math.min(vx, vy) < 64 * n * n) return {}
  const correlation = Math.min(1, (n * xy - x * y) / Math.sqrt(vx * vy))
  if (correlation < .8) return {}
  return { lighting: { delta: (y - x) / n, correlation, coverage: cambiados / n } }
}

// Sólo para candidatos fuertes. Comparar el mismo interior antes y después de
// trasladarlo impide "mejorar" el ajuste descartando los márgenes distintos.
function panoramica(a, b) {
  const interior = (alto - 32) * (ancho - 52)
  function residual(desfase, limite) {
    // Comprobar cada píxel evita confundir una textura periódica con un barrido.
    // Una vez rebasado el límite, las filas que faltan sólo pueden sumar.
    let suma = 0
    for (let y = 16; y < alto - 16; y++) {
      const fin = (y + 1) * ancho - 26
      for (let i = y * ancho + 26; i < fin; i++) suma += Math.abs(a[i] - b[i + desfase])
      if (suma >= limite) break
    }
    return suma
  }
  const bruto = residual(0, Infinity)
  if (bruto < 8 * interior) return false
  const limite = Math.min(9 * interior, bruto * 28 / 100)
  // |suma(a) - suma(b)| acota por debajo la suma de diferencias absolutas.
  // Una imagen integral permite descartar ventanas enteras con cuatro lecturas.
  const paso = ancho + 1, tabla = new Int32Array((alto + 1) * paso)
  let centro = 0
  for (let y = 0; y < alto; y++) {
    let fila = 0
    for (let x = 0; x < ancho; x++) {
      fila += b[y * ancho + x]
      const k = y * paso + x + 1
      tabla[k + paso] = tabla[k] + fila
    }
    if (y >= 16 && y < alto - 16)
      for (let x = 26; x < ancho - 26; x++) centro += a[y * ancho + x]
  }
  for (let dy = -15; dy <= 15; dy++) {
    for (let dx = -25; dx <= 25; dx++) {
      const i = (16 + dy) * paso + 26 + dx, j = i + (alto - 32) * paso
      const w = ancho - 52
      const suma = tabla[j + w] - tabla[j] - tabla[i + w] + tabla[i]
      if (Math.abs(suma - centro) >= limite) continue
      if (residual(dy * ancho + dx, limite) < limite) return true
    }
  }
  return false
}

// Para dibujos a doses o treses, compara los cambios de dibujo entre sí.
// Requiere dos pasos más con el mismo espaciado, sin cruzar un corte declarado.
function umbralLocal(cambios, i) {
  function lado(dir, paso) {
    const lista = []
    for (let j = 1; j <= 3 * paso; j++) {
      const d = cambios[i + j * dir]
      if (d == null) break
      if (j % paso) {
        if (d > quieto) break
      } else {
        if (paso > 1 && d <= quieto) break
        lista.push(d)
      }
    }
    return lista
  }
  for (const paso of [2, 3, 1]) {
    if (paso > 1 && (cambios[i - 1] > quieto || cambios[i + 1] > quieto)) continue
    const izq = lado(-1, paso), der = lado(1, paso), vecinos = izq.concat(der).sort((a, b) => a - b)
    if (paso > 1 && vecinos.length < 2) continue
    // En una carrera, el cambio puede ser alto todo el plano. Revisa también
    // un pico que sobresale por encima de ambos pasos adyacentes.
    const cerca = izq.length && der.length ? 10 * area + Math.max(izq[0], der[0]) : Infinity
    const base = vecinos.length ? (vecinos[(vecinos.length - 1) >> 1] + vecinos[vecinos.length >> 1]) / 2 : 0
    return Math.max(15 * area, Math.min(3 * base, cerca))
  }
}

export function analizaVideo({ inicio, ancho, alto, fps, imagenes }, opciones) {
  const end = inicio + imagenes.length - 1
  const { cortes, pausa, incidencias } = marcas(opciones, inicio, end)
  const cambios = imagenes.map((p, i) => i && !cortes.has(i + inicio) ? diferencia(imagenes[i - 1], p) : null)
  const cambiosFuertes = []
  for (let i = 1; i < cambios.length; i++) {
    if (cambios[i] < 15 * area) continue
    const frame = i + inicio, suma = cambios[i], value = suma / area
    if (cambios[i + 1] >= 15 * area) {
      const retorno = diferencia(imagenes[i - 1], imagenes[i + 1])
      if (retorno * 100 < Math.min(suma, cambios[i + 1]) * 32) {
        incidencias.push({ kind: 'flash', frame, from: frame - 1, to: frame + 1, value, threshold: 15, unit: 'luma/255', residual: retorno / area })
        i++
        continue
      }
    }
    const umbral = umbralLocal(cambios, i)
    if (suma >= umbral && !panoramica(imagenes[i - 1], imagenes[i])) {
      cambiosFuertes.push(frame)
      incidencias.push({ kind: 'possible_cut', frame, from: frame - 1, to: frame, value, threshold: umbral / area, unit: 'luma/255',
        ...luz(imagenes[i - 1], imagenes[i], suma) })
    }
  }
  // La codificación con pérdidas puede variar un poco el valor de un píxel congelado.
  paradas(cambios.map(x => x == null ? null : x <= quieto ? 0 : x < 1.5 * area ? null : x), (i, j) => {
    const from = inicio + i - 1, to = inicio + j - 1
    if (!pausa(from, to)) incidencias.push({ kind: 'freeze', frame: from + 1, from, to, value: to - from, threshold: 0, unit: 'frames' })
  })
  return { width: ancho, height: alto, fps, start: inicio, end, samples: imagenes.length, findings: incidencias,
    candidateCuts: cambiosFuertes }
}
