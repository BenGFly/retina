// Dominio temporal en números de fotograma de la fuente, incluidos los subfotogramas.
// Las distancias de imagen se expresan en píxeles. Nunca interpolamos una oclusión.
const norma = a => Math.hypot(a[0], a[1])
const resta = (a, b) => [a[0] - b[0], a[1] - b[1]]
const producto = (a, b) => a[0] * b[0] + a[1] * b[1]
// Restar dos posiciones o tiempos cercanos amplifica el error de redondeo.
// Una milmillonésima en la unidad de medida cubre también las entradas fraccionarias.
const supera = (x, y, error = 0) => x > y && x - y > error + 1e-9 * Math.max(1, x)
const maximo = (m, valor, frame) => { if (valor > m.value) Object.assign(m, { value: valor, frame }) }

export function exige(bien, en, es) {
  if (!bien) throw Object.assign(new Error(en), { es })
}

// Una parte por millón incluye, por ejemplo, 23.976 frente a 24000/1001.
export const mismaCadencia = (a, b) => Math.abs(a - b) <= (1e-6 + 2 * Number.EPSILON) * Math.max(a, b)

const margen = paso => Math.min(1e-7, paso * 1e-4)
function coincide(a, b, tol) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false
  const delta = Math.abs(a - b)
  const error = Number.EPSILON * (Math.abs(a) + Math.abs(b))
  if (Math.abs(delta - tol) > error) return delta <= tol
  // Sólo hace falta alinear decimales junto al límite en pistas largas.
  return Math.abs(restaDecimal(a, b)) <= tol + Math.min(error, tol * .001)
}

// Sólo para seleccionar imágenes enteras. Medir siempre con los tiempos originales.
export function tiempoTira(f, { start, end, samples }) {
  const tol = margen(samples > 1 ? (end - start) / (samples - 1) : 1)
  return coincide(f, Math.round(f), tol) ? Math.round(f) : f
}

// Los límites del agente marcan el primer fotograma de la nueva toma. Las pausas son inclusivas.
export function marcas({ cuts = [], holds = [], cues = [] }, primero, ultimo, medir) {
  const dentro = f => Number.isFinite(f) && f >= primero && f <= ultimo
  exige(Array.isArray(cuts) && cuts.every((c, i) => dentro(c) && (!i || c > cuts[i - 1])),
    'Expected sorted, unique cuts within the range', 'Los cortes deben estar ordenados, sin repetir y dentro del intervalo')
  exige(Array.isArray(holds) && holds.every(p => Array.isArray(p) && p.length === 2 && p.every(dentro) && p[0] <= p[1]),
    'Expected holds [[first,last],...] within the range', 'Las pausas son [[inicio,fin],...] dentro del intervalo')
  exige(Array.isArray(cues) && cues.every(p => Array.isArray(p) && p.length === 4 && typeof p[0] === 'string' &&
    p[0].trim() && dentro(p[2]) && ((medir && p[1] === null) || (dentro(p[1]) && p[1] <= p[2])) &&
    Number.isFinite(p[3]) && p[3] > 0),
    'Expected cues [[name,visible,impact,minimumFrames],...]', 'Los avisos son [[nombre,visible,impacto,mínimoEnFotogramas],...]')
  const incidencias = [], leads = [], cortes = new Set(cuts)
  for (const [subject, inicio, frame, threshold] of cues) {
    const from = inicio === null ? medir(subject, frame, cortes) : inicio
    const medida = { subject, from, frame, value: frame - from, threshold, unit: 'frames' }
    if (inicio === null) leads.push(medida)
    if (supera(threshold, medida.value)) incidencias.push({ kind: 'short_lead', ...medida })
  }
  return { cortes, pausa: (a, b) => holds.some(([x, y]) => a >= x && b <= y), incidencias, leads }
}

// Cada valor se anota ANTES de comprobar su muestra. El propio impacto puede tapar el objetivo.
// Una sola pasada por sujeto aunque haya varias marcas sobre el mismo punto.
function anticipacion(frames, fs, sujetos, ancho, alto) {
  const tablas = new Map()
  return (nombre, impacto, cortes) => {
    exige(sujetos.has(nombre), 'Unknown cue subject ' + nombre, 'Sujeto de aviso desconocido ' + nombre)
    if (!tablas.has(nombre)) {
      let inicio = null
      const tabla = new Map()
      for (const [i, { subjects }] of frames.entries()) {
        const frame = fs[i]
        if (cortes.has(frame)) inicio = null
        tabla.set(frame, inicio ?? frame)
        const dentro = enCuadro(subjects, nombre, ancho, alto)
        inicio = dentro ? inicio ?? frame : null
      }
      tablas.set(nombre, tabla)
    }
    const tabla = tablas.get(nombre)
    exige(tabla.has(impacto), 'Impact must match a sample', 'El impacto debe coincidir con una muestra')
    return tabla.get(impacto)
  }
}

// Un alto entre dos pasos. Las repeticiones regulares de animación a doses no son tropiezos.
export function paradas(pasos, avisar) {
  for (let i = 1; i < pasos.length - 1; i++) {
    if (pasos[i] !== 0 || !(pasos[i - 1] > 0)) continue
    let j = i + 1
    while (pasos[j] === 0) j++
    if (pasos[j] > 0) {
      const periodo = j - i + 1
      const igual = k => k >= 0 && pasos[k - 1] !== 0 && pasos[k + periodo - 1] > 0 &&
        pasos.slice(k, k + periodo - 1).every(d => d === 0)
      const izq = igual(i - periodo), der = igual(i + periodo)
      // Dos poses extensas pueden tener igual duración por casualidad.
      const regular = periodo <= 3 ? izq || der : (izq && der) ||
        (izq && igual(i - 2 * periodo)) || (der && igual(i + 2 * periodo))
      if (!regular) avisar(i, j)
    }
    i = j
  }
}

// El exportador puede integrar por índices, restar marcas en fotogramas o restar
// tiempos absolutos en segundos. Son equivalentes salvo redondeo del origen.
function aceleracion(v, puntos, fs, ancho, fps, i) {
  const a = v[i], b = v[i + 1]
  if (!a || !b) return null
  const t = fs[i] - fs[i - 1], u = fs[i + 1] - fs[i], paso = (t + u) / 2
  const mide = (p, q) => a.d.map((d, k) =>
    (b.d[k] / ancho * fps / q - d / ancho * fps / p) * (fps / ((p + q) / 2)))
  const error = 4 * Number.EPSILON * fs[i + 1]
  const real = mide(t, u)
  const segundos = (antes, centro, despues) => {
    const x = (centro - antes) * fps, y = (despues - centro) * fps
    return (x === t && y === u) || !(x > 0 && y > 0) ? real : mide(x, y)
  }
  const dt = 1 / fps
  const uniforme = t === u ? real : Math.abs(t - u) <= error ? mide(paso, paso) : null
  const relojes = [real, uniforme, segundos(fs[i - 1] / fps, fs[i] / fps, fs[i + 1] / fps),
    segundos(fs[i - 1] * dt, fs[i] * dt, fs[i + 1] * dt)]
  // La doble diferencia amplifica el redondeo de la posición y de la duración.
  const escala = Math.max(ancho, norma(puntos[i - 1]), norma(puntos[i]), norma(puntos[i + 1])) / ancho
  const valor = norma(real)
  const margen = 8 * Number.EPSILON * escala * (fps / paso) ** 2 + error / paso * valor
  exige(Number.isFinite(margen) && relojes.every(r => !r || Number.isFinite(norma(r))),
    'Acceleration out of range at ' + fs[i], 'Aceleración fuera de rango en ' + fs[i])
  return { relojes, margen }
}

// Una cuarta muestra en el mismo plano puede confirmar qué reloj da
// aceleración constante. Si no basta, exigir acuerdo para dar un aviso.
function confirma(m, vecina) {
  const real = m.relojes[0]
  if (m.relojes.every(r => !r || r === real)) return { valor: norma(real), ruido: m.margen }
  const estables = vecina && m.relojes.filter((v, k) => v && vecina.relojes[k] &&
    norma(resta(v, vecina.relojes[k])) <= m.margen + vecina.margen)
  const candidatos = estables?.length ? estables : m.relojes.filter(Boolean)
  const valor = norma(candidatos[0])
  const minimo = Math.min(...candidatos.map(norma))
  return { valor, ruido: (valor - minimo) + m.margen }
}

// El punto puede ser el extremo de una pluma. El diámetro describe la escala
// del sujeto y no tiene por qué contener su silueta.
// Un punto oculto se marca como null en origen. Que un punto esté proyectado
// dentro del cuadro no basta para decidir qué objeto está delante de él.
function enCuadro(subjects, nombre, ancho, alto) {
  const p = Object.hasOwn(subjects, nombre) && subjects[nombre]
  return p && p[0] >= 0 && p[0] < ancho && p[1] >= 0 && p[1] < alto ? p : null
}

// Las coordenadas están acotadas por MAX_SAFE_INTEGER. La suma directa de
// cuadrados conserva empates enteros que el reescalado de hypot puede romper.
function separacion(a, b, umbral) {
  const x = Math.abs(a[0] - b[0]), y = Math.abs(a[1] - b[1])
  const d = Math.max(x, y) < 1e-150 ? Math.hypot(x, y) : Math.sqrt(x * x + y * y)
  if (d === 0) return { value: 0, error: 0 }
  // Proyectar el error de cada resta sobre la dirección medida. Un mismo
  // desplazamiento vertical de ambos puntos no afecta a un hueco horizontal.
  const escala = Math.max(Math.abs(a[0]), Math.abs(b[0])) * (x / d) + Math.max(Math.abs(a[1]), Math.abs(b[1])) * (y / d)
  const error = Math.min(d * 1e-7, Number.EPSILON * (escala + d))
  return { value: Math.abs(d - umbral) <= error ? umbral : d, error }
}

// Para los empalmes se comparan las cifras decimales de la pista exportada.
// Dos coordenadas grandes pueden diferir en micras. Una tolerancia proporcional
// al origen también borraría excesos enteros, por eso se alinea el punto decimal.
function restaDecimal(a, b) {
  if (a === b || a === 0 || b === 0 || (Number.isInteger(a) && Number.isInteger(b))) return a - b
  function partes(x) {
    const [coef, exponente = '0'] = String(x).split('e')
    const [entero, decimales = ''] = coef.split('.')
    return [BigInt(entero + decimales), Number(exponente) - decimales.length]
  }
  const [x, i] = partes(a), [y, j] = partes(b), n = Math.min(i, j)
  const dif = x * 10n ** BigInt(i - n) - y * 10n ** BigInt(j - n)
  return Number(dif + 'e' + n)
}

// En distancias enteras largas, el reescalado de hypot puede perder un
// píxel. Recuperar la raíz entera y el cociente antes del redondeo final.
function distanciaCorte(dx, dy) {
  const d = Math.hypot(dx, dy)
  if (d < 2 ** 48 || !Number.isSafeInteger(dx) || !Number.isSafeInteger(dy)) return d
  const cuadrado = BigInt(dx) ** 2n + BigInt(dy) ** 2n
  const n = Math.sqrt(Number(cuadrado))
  for (const k of [Math.floor(n), Math.ceil(n)]) if (BigInt(k) ** 2n === cuadrado) return k
  return n
}

function escalaCorte(a, b) {
  const d = Math.abs(restaDecimal(a, b)), base = Math.min(a, b)
  const pct = d / base * 100
  if (pct < 2 ** 48 || !Number.isInteger(d) || !Number.isInteger(base)) return pct
  const n = BigInt(d) * 100n, m = BigInt(base)
  return Number(n / m) + Number(n % m) / base
}

// El redondeo de la raíz o de la razón no puede absorber una unidad entera.
const ajustaUmbral = (v, limite) => limite > 0 && Math.abs(v - limite) <=
  Math.min(.25, 2 * Number.EPSILON * v) ? limite : v

// Un corte marcado sigue admitiendo cambios de cámara. Sólo contrastamos las
// poses para las que se ha pedido enlazar el mismo punto de un plano al otro.
function empalmes(lista, sujetos, indices, { cortes, incidencias }, ajusta) {
  exige(Array.isArray(lista) && lista.length <= sujetos.size * cortes.size,
    'Expected matches for distinct subject/cut pairs', 'Se esperan empalmes de sujeto y corte sin repetir')
  if (!lista.length) return []
  const previos = new Map(), vistos = new Set()
  let anterior = -1
  for (const f of cortes) { previos.set(f, anterior); anterior = f }
  return lista.map(p => {
    exige(Array.isArray(p) && (p.length === 3 || p.length === 4) && sujetos.has(p[0]) &&
      p.slice(1).every(n => Number.isFinite(n) && n >= 0),
    'Use [name,cut,maxPixels] with optional fourth maxScalePercent',
    'Usa [nombre,corte,máximoEnPíxeles] con un cuarto límite opcional de escala en porcentaje')
    const [subject, corte, threshold, scaleLimit] = p
    const frame = ajusta(corte)
    exige(cortes.has(frame), 'Mark the requested match in cuts', 'Declara el empalme en cortes')
    const id = JSON.stringify([subject, frame])
    exige(!vistos.has(id), 'Repeated match', 'Empalme repetido')
    vistos.add(id)
    // Con varias muestras por fotograma, f−0,5 no es la imagen anterior en pantalla.
    const from = ajusta(frame, 1)
    exige(from < frame && indices.has(from) && previos.get(frame) <= from,
      'A match requires a sample one frame earlier with no intervening cut',
      'El empalme requiere una muestra un fotograma antes y sin otro corte entre las dos')
    const valor = f => {
      const datos = indices.get(f).subjects
      return Object.hasOwn(datos, subject) ? datos[subject] : null
    }
    const a = valor(from), b = valor(frame)
    exige(a && b, 'Both match positions are required', 'Se necesitan las dos posiciones del empalme')
    const dx = restaDecimal(b[0], a[0]), dy = restaDecimal(b[1], a[1])
    const value = ajustaUmbral(distanciaCorte(dx, dy), threshold)
    const pct = escalaCorte(a[2], b[2])
    exige(Number.isFinite(pct), 'Scale ratio is too large', 'La razón de escala es demasiado grande')
    const scaleChange = ajustaUmbral(pct, scaleLimit)
    const par = { subject, from, frame }
    if (value > threshold)
      incidencias.push({ ...par, to: frame, kind: 'cut_offset', value, threshold, unit: 'px' })
    if (scaleLimit !== undefined && scaleChange > scaleLimit)
      incidencias.push({ ...par, to: frame, kind: 'cut_scale', value: scaleChange, threshold: scaleLimit, unit: '%' })
    return { ...par, dx, dy, value, threshold, unit: 'px', scaleChange,
      ...(scaleLimit !== undefined ? { scaleLimit } : {}) }
  })
}

function separaciones(lista, frames, sujetos, ancho, alto, cortes, incidencias) {
  exige(Array.isArray(lista) && lista.length * frames.length <= 1_000_000,
    'Expected gaps [[first,second,pixels],...] with up to a million pair samples',
    'Se esperan separaciones [[primero,segundo,píxeles],...] y hasta un millón de muestras entre pares')
  const vistos = new Set()
  const diagonal = Math.sqrt(ancho * ancho + alto * alto)
  return lista.map(p => {
    exige(Array.isArray(p) && p.length === 3 && sujetos.has(p[0]) && sujetos.has(p[1]) && p[0] !== p[1] &&
      Number.isFinite(p[2]) && p[2] > 0 && p[2] <= diagonal,
    'Use two different tracks and a positive gap up to the image diagonal',
    'Usa dos pistas distintas y una separación positiva que no supere la diagonal')
    const [subject, other, threshold] = p
    const id = JSON.stringify([subject, other].sort())
    exige(!vistos.has(id), 'Repeated gap pair', 'Par de separación repetido')
    vistos.add(id)
    const par = { subject, other, threshold, unit: 'px' }
    let minimo, tramo, errorMin = 0, errorPico = 0, samples = 0
    for (const { frame, subjects } of frames) {
      const a = enCuadro(subjects, subject, ancho, alto), b = enCuadro(subjects, other, ancho, alto)
      if (!a || !b || cortes.has(frame)) tramo = null
      if (!a || !b) continue
      samples++
      const { value, error } = separacion(a, b, threshold)
      if (!minimo || minimo.value - value > errorMin + error || (minimo.value >= threshold && value < threshold)) {
        minimo = { ...par, frame, value }
        errorMin = error
      }
      if (value >= threshold) {
        tramo = null
        continue
      }
      if (!tramo) {
        tramo = { ...par, kind: 'small_gap', frame, from: frame, peakFrame: frame, value }
        incidencias.push(tramo)
        errorPico = error
      } else if (tramo.value - value > errorPico + error) {
        Object.assign(tramo, { peakFrame: frame, value })
        errorPico = error
      }
      tramo.to = frame
    }
    exige(minimo, 'No shared in-frame sample for ' + subject + ' and ' + other,
      'No hay muestras en cuadro a la vez para ' + subject + ' y ' + other)
    return { ...minimo, samples }
  })
}

function margenes(lista, sujetos, ancho, alto) {
  const tablas = new Map()
  exige(Array.isArray(lista), 'Expected margins [[name,pixels],...]', 'Se esperan márgenes [[nombre,píxeles],...]')
  for (const p of lista) {
    exige(Array.isArray(p) && p.length === 2 && sujetos.has(p[0]) && Number.isFinite(p[1]) &&
      p[1] >= 0 && p[1] <= Math.min(ancho, alto) / 2 && !tablas.has(p[0]),
    'Use a distinct track and a margin from zero to half the short side',
    'Usa una pista distinta y un margen entre cero y la mitad del lado corto')
    tablas.set(...p)
  }
  return tablas
}

function encuadre(puntos, fs, ancho, alto, cortes, subject, threshold, incidencias) {
  // Al restar dos coordenadas grandes, la igualdad en décimas o centésimas
  // puede desviarse en el último bit. Mantener el cero y las salidas exactos.
  const restante = (dimension, pos) => {
    const d = dimension - pos
    return d > 0 && threshold > 0 && Math.abs(d - threshold) <= Number.EPSILON * dimension ? threshold : d
  }
  let minimo, tramo, samples = 0
  for (const [i, punto] of puntos.entries()) {
    const frame = fs[i]
    if (!punto || cortes.has(frame)) tramo = null
    if (!punto) continue
    samples++
    const [x, y] = punto, derecha = restante(ancho, x), abajo = restante(alto, y)
    const value = Math.min(x, y, derecha, abajo)
    // El lienzo incluye los límites izquierdo y superior. En la esquina opuesta
    // un punto con margen cero ya queda fuera de la imagen.
    const side = value === derecha ? 'right' : value === abajo ? 'bottom' : value === x ? 'left' : 'top'
    const fuera = x < 0 || y < 0 || x >= ancho || y >= alto
    const peor = m => !m || value < m.value || (value === 0 && m.value === 0 && fuera &&
      (m.side === 'left' || m.side === 'top'))
    if (peor(minimo)) minimo = { frame, value, side, threshold, unit: 'px' }
    if (!fuera && value >= threshold) {
      tramo = null
      continue
    }
    if (!tramo) {
      tramo = { subject, kind: 'frame_edge', frame, from: frame, threshold, unit: 'px' }
      incidencias.push(tramo)
    }
    if (tramo.value === undefined || peor(tramo)) Object.assign(tramo, { peakFrame: frame, value, side })
    tramo.to = frame
  }
  exige(minimo, 'No position to check for ' + subject, 'No hay posiciones para comprobar ' + subject)
  return { ...minimo, samples }
}

function tramo(puntos, fs, ancho, fps, marcas, opciones, subject, incidencias) {
  const pico = () => ({ value: 0, frame: null })
  const m = { subject, pairs: 0, maxStep: pico(), maxScale: pico(), maxSpeed: pico() }
  const avisar = (i, kind, value, threshold, unit, a = i - 1, b = i) =>
    incidencias.push({ subject, kind, frame: fs[i], from: fs[a], to: fs[b], value, threshold, unit })
  const v = puntos.map((p, i) => {
    const a = puntos[i - 1]
    if (!p || !a || marcas.cortes.has(fs[i])) return null
    const dt = fs[i] - fs[i - 1], d = resta(p, a), paso = norma(d)
    const escala = (Math.max(p[2], a[2]) / Math.min(p[2], a[2]) - 1) * 100
    const rapidez = paso / ancho * fps / dt
    exige(Number.isFinite(escala) && Number.isFinite(rapidez),
      'Projection out of numeric range at ' + fs[i], 'Proyección fuera del rango numérico en ' + fs[i])
    m.pairs++
    maximo(m.maxStep, paso, fs[i])
    maximo(m.maxScale, escala, fs[i])
    maximo(m.maxSpeed, rapidez, fs[i])
    return { d, paso, escala, rapidez, quieto: paso <= ancho * .000001 * dt && escala <= .001 * dt }
  })
  // Cambio de la velocidad vectorial entre los puntos medios de dos pasos.
  // El centro compartido sitúa el giro o frenazo, también con medias poses.
  if (opciones.maxAcceleration !== undefined) {
    m.maxAcceleration = pico()
    const medir = i => aceleracion(v, puntos, fs, ancho, fps, i)
    let previa = null, actual = medir(1)
    for (let i = 1; i + 1 < v.length; i++) {
      const siguiente = medir(i + 1)
      if (actual) {
        const a = v[i]
        const { valor, ruido } = confirma(actual, previa ?? siguiente)
        a.ruido = ruido
        a.cambio = supera(valor, 0, ruido) ? valor : 0
        maximo(m.maxAcceleration, a.cambio, fs[i])
      }
      previa = actual
      actual = siguiente
    }
  }
  paradas(v.map(x => x ? Number(!x.quieto) : null), (i, j) => {
    if (!marcas.pausa(fs[i - 1], fs[j - 1])) avisar(i, 'freeze', fs[j - 1] - fs[i - 1], 0, 'frames', i - 1, j - 1)
  })
  // Un intervalo continuo por umbral. La ventana empieza en el primer paso y
  // el valor corresponde al ejemplo más evidente, aunque esté en mitad del plano.
  function intervalo(i, prop, kind, threshold, unit, despues = 0) {
    const alto = p => supera(p?.[prop], threshold, prop === 'cambio' ? p?.ruido : 0)
    if (!alto(v[i]) || alto(v[i - 1])) return
    let j = i, pico = i
    while (alto(v[j + 1])) {
      j++
      if (v[j][prop] > v[pico][prop]) pico = j
    }
    incidencias.push({ subject, kind, from: fs[i - 1], frame: fs[i], peakFrame: fs[pico], to: fs[j + despues],
      value: v[pico][prop], threshold, unit })
  }
  for (let i = 1; i < puntos.length; i++) {
    const a = v[i - 1], b = v[i], c = v[i + 1]
    if (!b) {
      // En un corte anunciado se permite cambiar de escala y lugar. Revisar sólo
      // una inversión de movimiento al encadenar dos encuadres casi iguales.
      if (a && c && marcas.cortes.has(fs[i]) && Math.min(a.paso, c.paso) > .01 * ancho) {
        const p = puntos[i], q = puntos[i - 1], cos = producto(a.d, c.d) / (a.paso * c.paso)
        if (norma(resta(p, q)) < .12 * ancho && Math.abs(Math.log(p[2] / q[2])) < .18 && cos < -.7)
          avisar(i, 'axis_change', Math.acos(Math.max(-1, cos)) * 180 / Math.PI, 134, 'degrees', i - 2, i + 1)
      }
      continue
    }
    intervalo(i, 'rapidez', 'fast_motion', opciones.maxSpeed ?? Infinity, 'widths/s')
    if (b.cambio !== undefined) intervalo(i, 'cambio', 'abrupt_motion', opciones.maxAcceleration, 'widths/s²', 1)
    intervalo(i, 'escala', 'scale_jump', 15, '%')
    const salto = ancho * .1
    intervalo(i, 'paso', 'position_jump', salto, 'px')
    if (!c || b.quieto || !(a || v[i + 2])) continue
    // Un retroceso aislado que vuelve a la trayectoria en la muestra siguiente.
    // En el extremo de la toma usa sólo el paso de referencia del lado visible.
    const izq = a ?? v[i + 2], der = v[i + 2] ?? a
    const u = resta(b.d, izq.d), w = resta(der.d, c.d)
    const desvio = norma(resta(b.d, c.d)) / 2
    const umbral = Math.max(.004 * ancho, Math.min(izq.paso, der.paso) * 1.15)
    if (!c.quieto && desvio > umbral && norma(resta(u, w)) < .65 * desvio && norma(resta(izq.d, der.d)) < desvio)
      avisar(i, 'pose_pop', desvio, umbral, 'px', i - 1, i + 1)
    else if (a && (!a.quieto || !c.quieto) && !supera(b.paso, salto) && b.paso > 3.2 * Math.max(a.paso, c.paso, .003 * ancho))
      avisar(i, 'speed_spike', b.paso, 3.2 * Math.max(a.paso, c.paso, .003 * ancho), 'px', i - 2, i + 1)
  }
  return m
}

// La misma marca puede llegar como 0.6 o como 3 * 0.2. Usar la muestra existente,
// sin interpolar ni desplazar una marca a otro fotograma por aproximación.
function alinea({ cuts, holds, cues }, fs, tolerancia) {
  // Para f−1 se suma un fotograma al candidato. Conservar el tiempo
  // absoluto en ambos lados evita perder la tolerancia al cambiar de origen.
  function ajusta(t, adelanto = 0) {
    if (!Number.isFinite(t) || t < 0) return t
    let a = 0, b = fs.length
    while (a < b) {
      const m = (a + b) >>> 1
      if (fs[m] + adelanto < t) a = m + 1
      else b = m
    }
    for (const i of [a, a - 1]) if (coincide(t, fs[i] + adelanto, tolerancia)) return fs[i]
    return t
  }
  const aplica = (v, fn) => Array.isArray(v) ? v.map(fn) : v
  return {
    ajusta,
    cuts: aplica(cuts, t => ajusta(t)),
    holds: aplica(holds, p => aplica(p, t => ajusta(t))),
    cues: aplica(cues, p => aplica(p, (t, i) => i === 1 || i === 2 ? ajusta(t) : t))
  }
}

export function analizaPistas({ width, height, fps, frames, ...etiquetas }, opciones) {
  exige(Object.keys(etiquetas).every(k => ['cuts', 'holds', 'cues', 'margins', 'gaps', 'matches'].includes(k)),
    'Unknown field in track data', 'Campo desconocido en los datos de pistas')
  exige([width, height].every(x => Number.isSafeInteger(x) && x > 0) && Number.isFinite(fps) && fps > 0 && Number.isFinite(1 / fps),
    'Tracks need positive width, height and fps', 'Indica ancho, alto y fps positivos en las pistas')
  exige(Array.isArray(frames) && frames.length >= 3, 'Need at least three samples', 'Se necesitan al menos tres muestras')
  const fs = frames.map(v => v?.frame), dt = fs[1] - fs[0], sujetos = new Set()
  const tolerancia = margen(dt)
  exige(dt > 0 && fs.every((f, i) => {
    if (!Number.isFinite(f) || f < 0 || !Number.isFinite(f / fps)) return false
    if (!i) return true
    const paso = f - fs[i - 1]
    return paso > 0 && !supera(paso, 1) && Math.abs(paso - dt) < Math.min(1e-6, dt * 1e-4)
  }),
    'Samples must be evenly spaced, at most one frame apart', 'Muestras equidistantes con un paso de un fotograma como máximo')
  for (const { frame, subjects } of frames) {
    exige(subjects && typeof subjects === 'object' && !Array.isArray(subjects), 'Missing subjects at ' + frame, 'Faltan sujetos en ' + frame)
    for (const [nombre, v] of Object.entries(subjects)) {
      exige(nombre.trim() && (v === null || (Array.isArray(v) && v.length === 3 && v.every(n => Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER) && v[2] > 0)),
        'Invalid [x,y,diameter] at frame ' + frame, 'Datos [x,y,diámetro] incorrectos en ' + frame)
      sujetos.add(nombre)
    }
  }
  exige(sujetos.size * frames.length <= 1_000_000,
    'Over a million subject samples, split the shot', 'Más de un millón de muestras de sujeto, divide el plano')
  const limites = alinea({ ...etiquetas, ...opciones }, fs, tolerancia)
  const marcasPlano = marcas(limites, fs[0], fs.at(-1), anticipacion(frames, fs, sujetos, width, height))
  const indices = new Map()
  for (const sample of frames) indices.set(sample.frame, sample)
  exige([...marcasPlano.cortes].every(f => indices.has(f)), 'Cuts must fall on a sample', 'Cada corte debe coincidir con una muestra')
  const { incidencias, leads } = marcasPlano
  const solicitud = { margins: [], gaps: [], matches: [], ...etiquetas, ...opciones }
  const matches = empalmes(solicitud.matches, sujetos, indices, marcasPlano, limites.ajusta)
  const limitesBorde = margenes(solicitud.margins, sujetos, width, height)
  const gaps = separaciones(solicitud.gaps, frames, sujetos, width, height, marcasPlano.cortes, incidencias)
  const motion = Array.from(sujetos, nombre => {
    const puntos = frames.map(f => Object.hasOwn(f.subjects, nombre) ? f.subjects[nombre] : null)
    const m = tramo(puntos, fs, width, fps, marcasPlano, opciones, nombre, incidencias)
    if (limitesBorde.has(nombre)) m.minMargin = encuadre(puntos, fs, width, height, marcasPlano.cortes,
      nombre, limitesBorde.get(nombre), incidencias)
    return m
  })
  exige(motion.some(s => s.pairs > 0), 'No visible pair in a shot', 'No hay dos muestras visibles consecutivas en un mismo plano')
  return { width, height, fps, start: fs[0], end: fs.at(-1), samples: fs.length, motion, findings: incidencias,
    ...(leads.length ? { leads } : {}), ...(gaps.length ? { gaps } : {}), ...(matches.length ? { matches } : {}) }
}
