// Diagnóstico en CPU. No abre escenas, ni modifica el montaje, ni inicia un turno de GPU.
import { readFile, stat } from 'node:fs/promises'
import { analizaPistas, exige, mismaCadencia, tiempoTira } from './movimiento.mjs'
import { analizaVideo } from './planos.mjs'

const opciones = {
  tracks: 'pistas', video: 'video', frame: 'n', count: 'cuantos', region: 'zona', cuts: 'cortes', holds: 'pausas',
  cues: 'avisos', margins: 'margenes', gaps: 'separaciones', matches: 'empalmes', maxSpeed: 'velocidadMaxima', maxAcceleration: 'aceleracionMaxima',
  before: 'antes', beforeRange: 'rangoAntes', limit: 'limite', out: 'sale',
  sheetVideo: 'videoTira', sheetStart: 'inicioTira', align: 'alinear'
}
const etiquetas = {
  cut_offset: 'desplazamiento_en_corte', cut_scale: 'escala_en_corte',
  pose_pop: 'salto_pose', axis_change: 'cambio_eje', short_lead: 'poca_anticipacion', flash: 'destello',
  position_jump: 'salto_posicion', scale_jump: 'salto_escala', possible_cut: 'posible_corte',
  freeze: 'congelacion', speed_spike: 'pico_velocidad', fast_motion: 'movimiento_rapido',
  abrupt_motion: 'movimiento_brusco', frame_edge: 'borde_de_cuadro', small_gap: 'poca_separacion'
}
const claves = {
  dx: 'dx', dy: 'dy', scaleChange: 'cambioDeEscala', scaleLimit: 'limiteDeEscala',
  lighting: 'iluminacion', delta: 'variacionMedia', correlation: 'correlacion', coverage: 'cobertura',
  ...opciones, width: 'ancho', height: 'alto', start: 'inicio', end: 'fin', samples: 'muestras', motion: 'movimiento',
  findings: 'hallazgos', kind: 'tipo', subject: 'sujeto', other: 'otro', unit: 'unidad', value: 'valor', threshold: 'umbral',
  from: 'desde', to: 'hasta', peakFrame: 'nPico', context: 'contexto', seconds: 'segundos', pairs: 'pares', maxStep: 'pasoMaximo',
  maxScale: 'cambioDeEscalaMaximo', byKind: 'porTipo', total: 'total', omitted: 'omitidos', hint: 'sugerencia',
  side: 'lado', minMargin: 'margenMinimo', leads: 'anticipaciones', sheet: 'tira', rows: 'filas', residual: 'residuo', candidateCuts: 'cortesPosibles', ...etiquetas
}
const consejos = {
  pose_pop: ['Check the middle pose and its neighbours, including any repeated padding.', 'Revisa la pose central y las contiguas, incluidas las repeticiones de guarda.'],
  cut_offset: ['Compare the last and first screen positions. Adjust the incoming camera or the timing of the cut.',
    'Compara la última posición en pantalla con la primera. Revisa la cámara entrante o el instante del corte.'],
  cut_scale: ['Compare the subject size on both sides of the cut. Review the camera distance and lens.',
    'Compara el tamaño del sujeto a ambos lados del corte. Revisa la distancia de cámara y la focal.'],
  axis_change: ['Check screen direction across the cut.', 'Comprueba la dirección del movimiento a ambos lados del corte.'],
  small_gap: ['Check both outlines in the image. The points can look close at different depths.',
    'Revisa ambas siluetas en la imagen. Los puntos pueden verse juntos a distinta profundidad.'],
  frame_edge: ['Review the framing of this point or mark the time it should be off screen with null.',
    'Revisa el encuadre de este punto o marca con null cuándo deba salir de cuadro.'],
  short_lead: ['Consider revealing the target earlier.', 'Prueba a mostrar antes el destino del movimiento.'],
  flash: ['Check for a single-frame insert or intentional flash.', 'Revisa si se coló un fotograma o si el destello es intencionado.'],
  position_jump: ['Check for a missing cut marker or large displacement.', 'Comprueba si falta marcar un corte o se desplazó el sujeto.'],
  scale_jump: ['Inspect framing, focal length and depth.', 'Comprueba el encuadre, la focal y la profundidad.'],
  lighting: ['The bright and dark areas still line up. Check the lights as well as the cut.',
    'Las zonas claras y oscuras siguen alineadas. Revisa la iluminación y el posible corte.'],
  possible_cut: ['Check the two shots or mark a deliberate cut.', 'Revisa ambos planos o marca el corte intencionado.'],
  freeze: ['Check duplicate frames. Mark deliberate holds.', 'Comprueba si hay fotogramas duplicados. Marca las pausas intencionadas.'],
  speed_spike: ['Inspect spacing and interpolation.', 'Revisa el espaciado y la interpolación.'],
  abrupt_motion: ['Check for an intended impact, a camera turn or a sudden stop.', 'Comprueba si hay un golpe intencionado, un giro de cámara o un frenazo.'],
  fast_motion: ['Review the action at playback speed.', 'Revisa la acción a velocidad normal.']
}

function traduce(v, clave) {
  if (Array.isArray(v)) return v.map(t => traduce(t))
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [claves[k] ?? k, traduce(x, k)]))
  if (clave === 'side') return ({ left: 'izquierda', right: 'derecha', top: 'arriba', bottom: 'abajo' })[v]
  if (clave === 'kind') return etiquetas[v]
  if (clave === 'unit') return ({ frames: 'fotogramas', degrees: 'grados', 'widths/s': 'anchos/s', 'widths/s²': 'anchos/s²' })[v] ?? v
  return v
}

async function leePistas(ruta) {
  try {
    const info = await stat(ruta)
    if (!info.isFile() || info.size > 32 * 1024 ** 2) throw new Error()
    const o = JSON.parse((await readFile(ruta, 'utf8')).replace(/^\uFEFF/, ''))
    if (o && Array.isArray(o.frames)) return o
  } catch {}
  exige(false, 'Expected a local JSON file with frames (up to 32 MiB)', 'Se esperaba un JSON local con frames de hasta 32 MiB')
}

function prepara(entrada, ingles) {
  const o = {}
  for (const [k, v] of Object.entries(entrada)) {
    const clave = Object.keys(opciones).find(c => (ingles ? c : opciones[c]) === k)
    exige(clave, 'Unknown option ' + k, 'Opción desconocida ' + k)
    o[clave] = v
  }
  exige(('tracks' in o) !== ('video' in o), 'Give either tracks or video', 'Indica pistas o vídeo, sólo uno')
  for (const k of ['tracks', 'video', 'before', 'out', 'sheetVideo']) if (k in o)
    exige(typeof o[k] === 'string' && o[k].trim() && !/^(?:[\\/]{2}|[a-z][\w+.-]*:\/\/)/i.test(o[k]),
      'Use local file paths', 'Utiliza rutas de archivos locales')
  exige(!('limit' in o) || Number.isInteger(o.limit) && o.limit >= 1 && o.limit <= 100, 'limit must be 1..100', 'El límite es de 1 a 100')
  if ('align' in o) {
    exige(o.video && o.before && o.out, 'align needs video, before and a sheet', 'alinear requiere video, antes y una tira')
    exige(Array.isArray(o.align) && o.align.length >= 1 && o.align.length <= 3 &&
      o.align.every(p => Array.isArray(p) && p.length === 2 && p.every(n => Number.isSafeInteger(n) && n >= 0)),
    'Expected 1..3 [before,current] frame pairs', 'Indica de 1 a 3 pares de fotogramas [antes,actual]')
  }
  if ('beforeRange' in o) {
    const p = o.beforeRange
    exige(o.before && o.video && Array.isArray(p) && p.length === 2 && p.every(Number.isSafeInteger) &&
      p[0] >= 0 && p[1] >= p[0] + 2 && p[1] - p[0] < 7200,
    'beforeRange needs video, before and [first,last] with 3..7200 frames',
    'rangoAntes requiere video, antes e [inicio,fin] con 3 a 7200 fotogramas')
  }
  if (o.align) {
    // Comprobar los bordes conocidos antes de recorrer dos películas largas.
    const start = o.frame ?? 0, end = o.count === undefined ? Number.MAX_SAFE_INTEGER : start + o.count - 1
    const [primero, ultimo] = o.beforeRange ?? [start, end]
    alineadas(o.align, 0, { start: primero, end: ultimo })
    alineadas(o.align, 1, { start, end })
  }
  exige(!o.out || /\.png$/i.test(o.out), 'Expected a PNG output', 'La salida debe ser PNG')
  exige(!o.sheetVideo || (o.tracks && o.out),
    'sheetVideo requires tracks and a sheet', 'videoTira requiere pistas y una tira')
  exige(!('sheetStart' in o) || (o.sheetVideo && Number.isSafeInteger(o.sheetStart) && o.sheetStart >= 0),
    'sheetStart needs sheetVideo and a non-negative integer', 'inicioTira necesita videoTira y un entero no negativo')
  if (o.tracks) {
    exige(!['region', 'frame', 'count'].some(k => k in o),
      'region, frame and count require video', 'zona, n y cuantos requieren vídeo')
    exige(!o.out || o.sheetVideo, 'Use sheetVideo with tracks and out', 'Indica videoTira con pistas y sale')
    exige(!('maxAcceleration' in o) || Number.isFinite(o.maxAcceleration) && o.maxAcceleration > 0,
      'Use positive widths/s²', 'Indica anchos/s² positivos')
    exige(!('maxSpeed' in o) || Number.isFinite(o.maxSpeed) && o.maxSpeed > 0, 'Use positive widths/s', 'Indica anchos/s positivos')
  } else {
    exige(!('matches' in o), 'matches requires tracks', 'empalmes requiere pistas')
    exige(!('gaps' in o), 'gaps requires tracks', 'separaciones requiere pistas')
    exige(!('margins' in o), 'margins requires tracks', 'margenes requiere pistas')
    exige(!('maxAcceleration' in o), 'maxAcceleration requires tracks', 'aceleracionMaxima requiere pistas')
    exige(!('maxSpeed' in o), 'maxSpeed requires tracks', 'velocidadMaxima requiere pistas')
    exige(!Array.isArray(o.cues) || !o.cues.some(c => c?.[1] === null),
      'Automatic cue timing requires tracks', 'Los avisos automáticos requieren pistas')
    exige(!Array.isArray(o.cuts) || o.cuts.every(Number.isSafeInteger), 'Use integer video cuts', 'Usa cortes enteros en vídeo')
  }
  return o
}

function resumen(datos, limite, ingles) {
  const { findings, ...base } = datos
  const byKind = {}
  for (const { kind } of findings) byKind[kind] = (byKind[kind] ?? 0) + 1
  const prioridades = ['pose_pop', 'freeze', 'axis_change', 'cut_offset', 'cut_scale', 'short_lead', 'frame_edge', 'small_gap', 'flash', 'position_jump', 'scale_jump', 'possible_cut', 'speed_spike', 'abrupt_motion', 'fast_motion']
  const gravedad = x => ['short_lead', 'frame_edge', 'small_gap'].includes(x.kind) ? x.threshold - x.value : x.value
  findings.sort((a, b) => prioridades.indexOf(a.kind) - prioridades.indexOf(b.kind) || gravedad(b) - gravedad(a) || a.frame - b.frame)
  const lista = findings.slice(0, limite).map(x => ({
    ...x, seconds: x.frame / datos.fps, context: [Math.max(base.start, (x.peakFrame ?? x.frame) - 3), Math.min(base.end, (x.peakFrame ?? x.frame) + 3)],
    hint: consejos[x.lighting ? 'lighting' : x.kind][ingles ? 0 : 1]
  }))
  return { ...base, total: findings.length, byKind, omitted: findings.length - lista.length, findings: lista }
}

function alineadas(pares, columna, { start, end }) {
  return pares.map(par => {
    const n = par[columna]
    exige(n >= start + 2 && n <= end - 2,
      'Need two frames on both sides of frame ' + n, 'Hacen falta dos fotogramas a cada lado de ' + n)
    return [n - 2, n - 1, n, n + 1, n + 2]
  })
}

function ventanas(informe) {
  const { findings, leads } = informe
  // El cierre del obturador puede caer entre dos imágenes. La copia sólo tiene fotogramas enteros.
  const start = Math.ceil(tiempoTira(informe.start, informe))
  const end = Math.floor(tiempoTira(informe.end, informe))
  exige(Number.isSafeInteger(end) && end - start >= 4, 'A sheet needs at least five frames', 'Una tira necesita cinco fotogramas como mínimo')
  const filas = []
  const marcas = findings.length ? findings : [...(leads ?? []), ...(informe.gaps ?? []), ...(informe.matches ?? []), ...(informe.motion ?? []).flatMap(m => m.minMargin ?? [])]
  if (!marcas.length) marcas.push({ frame: start + (end - start) / 2 })
  for (const { frame, peakFrame, kind, from, scaleChange } of marcas) {
    const centro = Math.max(start, Math.min(end, tiempoTira(peakFrame ?? frame, informe)))
    const a = Math.max(start, Math.min(end - 4, Math.floor(centro) - 2))
    // Una incidencia fraccionaria necesita las imágenes de ambos lados y los extremos se recortan.
    // Una fila que empieza en el corte no enseña la última pose del plano saliente.
    const empalme = kind === 'cut_offset' || kind === 'cut_scale' || scaleChange !== undefined
    const izq = empalme ? Math.max(start, tiempoTira(from, informe)) : centro
    if (!filas.some(fila => fila[0] <= izq && centro <= fila[4])) filas.push([a, a + 1, a + 2, a + 3, a + 4])
    if (filas.length === 5) break
  }
  return filas
}

export async function continuidad(entrada, ingles = true) {
  try {
    const o = prepara(entrada, ingles)
    const analizar = async (ruta, rango) => {
      if (o.tracks) return analizaPistas(await leePistas(ruta), o)
      const { decodifica } = await import('./fotogramas.mjs')
      const inicio = rango ? rango[0] : o.frame
      const cuantos = rango ? rango[1] - rango[0] + 1 : o.count
      return analizaVideo(await decodifica(ruta, { inicio, cuantos, zona: o.region }), rango ? {} : o)
    }
    const informe = resumen(await analizar(o.tracks ?? o.video), o.limit ?? 12, ingles)
    if (o.region) informe.region = o.region
    if (o.before) {
      const anterior = resumen(await analizar(o.before, o.beforeRange), o.limit ?? 12, ingles)
      // Dos contenedores pueden redondear de forma distinta la tasa de la misma pista.
      const mismaTasa = mismaCadencia(anterior.fps, informe.fps)
      exige(mismaTasa && anterior.width === informe.width && anterior.height === informe.height,
        'For comparison use matching resolution and fps', 'Para comparar usa la misma resolución y cadencia')
      informe.before = anterior
    }
    if (o.out) {
      const { tiraVideo } = await import('./fotogramas.mjs')
      let anterior
      if (o.align) {
        informe.before.rows = alineadas(o.align, 0, informe.before)
        informe.rows = alineadas(o.align, 1, informe)
        anterior = { video: o.before, filas: informe.before.rows }
      } else informe.rows = ventanas(informe)
      if (o.sheetVideo) informe.sheetStart = o.sheetStart ?? 0
      informe.sheet = await tiraVideo(o.video ?? o.sheetVideo, {
        filas: informe.rows, sale: o.out, zona: o.region, anterior, pistas: o.sheetVideo ? informe : undefined
      })
    }
    return { ok: true, ...(ingles ? informe : traduce(informe)) }
  } catch (e) {
    return { ok: false, error: (ingles ? e.message : e.es) || (ingles ? 'Cannot analyse input' : 'No se pudo analizar la entrada') }
  }
}

export async function ordenContinuidad(nombre, datos, resto, valor) {
  const ingles = nombre === 'continuity'
  for (const par of resto) {
    const j = par.indexOf('='), k = par.slice(0, j)
    if (j < 1 || Object.hasOwn(datos, k) || k === '__proto__')
      return { ok: false, error: ingles ? 'Expected unique key=value arguments' : 'Indica argumentos clave=valor sin repetir' }
    datos[k] = valor(par.slice(j + 1))
  }
  return continuidad(datos, ingles)
}
