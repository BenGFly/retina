// Lee por número de fotograma en orden de presentación. No busca por segundos ni ajusta la cadencia.
import { spawn } from 'node:child_process'
import { mismaCadencia, tiempoTira } from './movimiento.mjs'
import { once } from 'node:events'
import { open, realpath, stat, unlink } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'

const MAXIMO = 7200
const indice = n => Number.isSafeInteger(n) && n >= 0
function falla(en, es) { throw Object.assign(new Error(en), { es }) }

function local(ruta) {
  const nombre = typeof ruta === 'string' ? ruta : ''
  const sinUnidad = process.platform === 'win32' ? nombre.replace(/^[a-z]:[\\/]/i, '') : nombre
  if (!nombre.trim() || /^[\\/]{2}/.test(nombre) || /[:\0\r\n]/.test(sinUnidad))
    falla('Expected a local file path', 'Se esperaba la ruta de un archivo local')
  return resolve(ruta)
}

// Excluye listas de reproducción, secuencias de imágenes y protocolos de red, incluso dentro de un archivo local.
const entrada = ['-protocol_whitelist', 'file', '-format_whitelist',
  'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpegts,mpeg,flv,ogg,asf,mxf,nut,yuv4mpegpipe',
  '-threads', '2', '-max_pixels', '67108864']

// El tubo puede cortar un fotograma en cualquier punto. Rellena cada Buffer una vez, sin concatenar otros 100 MB al final.
async function lee(programa, args, bytes, cuantos) {
  // Los niveles y las marcas de los filtros deben llegar sin códigos de color aunque la consola los fuerce.
  const hijo = spawn(programa, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, AV_LOG_FORCE_NOCOLOR: '1' } })
  const datos = []
  let usados = 0, registro = '', codigo
  hijo.stdout.on('data', trozo => {
    for (let i = 0; i < trozo.length;) {
      if (!usados) {
        if (datos.length === cuantos) return hijo.kill()
        datos.push(Buffer.allocUnsafe(bytes))
      }
      const n = trozo.copy(datos.at(-1), usados, i)
      i += n
      usados = (usados + n) % bytes
    }
  })
  hijo.stderr.setEncoding('utf8').on('data', texto => {
    if (registro.length + texto.length > 262144) return hijo.kill()
    registro += texto
  })
  // Si el ejecutable no existe, spawn emite error sin llegar a emitir exit.
  const reloj = setTimeout(() => hijo.kill(), 600000)
  try { [codigo] = await once(hijo, 'close') } catch (e) {
    if (e.code === 'ENOENT') falla(`Video requires ${programa} on PATH`, `Para leer vídeo hace falta ${programa} en PATH`)
  } finally { clearTimeout(reloj) }
  if (hijo.killed) falla(`${programa} exceeded the video read limit`, `${programa} ha superado el límite de lectura del vídeo`)
  if (codigo !== 0) falla(`${programa} could not read the video`, `${programa} no ha podido leer el vídeo`)
  if (usados) datos[datos.length - 1] = datos.at(-1).subarray(0, usados)
  return { datos, registro }
}

function razon(texto) {
  const [a, b] = (texto ?? '').split('/').map(Number)
  return a > 0 && b > 0 ? a / b : 0
}

async function abre(video, zona) {
  const ruta = await realpath(local(video)).catch(() => null)
  if (!ruta || !(await stat(local(ruta)).catch(() => null))?.isFile())
    falla('Expected an existing local video file', 'Se esperaba un archivo de vídeo local existente')
  const { datos, registro } = await lee('ffprobe', ['-v', 'error', ...entrada, '-select_streams', 'V:0',
    '-show_entries', 'stream=width,height,avg_frame_rate,r_frame_rate,time_base', '-of', 'json', '-i', ruta], 65536, 1)
  let pista
  try { pista = JSON.parse(datos[0]).streams[0] } catch {}
  const { width: ancho, height: alto } = pista ?? {}
  const fps = razon(pista?.avg_frame_rate) || razon(pista?.r_frame_rate)
  if (registro || !ancho || !alto || !fps || !Number.isFinite(fps))
    falla('No readable video track with a known frame rate', 'No hay una pista de vídeo legible con cadencia conocida')
  let recorte = ''
  if (zona !== undefined) {
    const [x0, y0, x1, y1] = Array.isArray(zona) ? zona : []
    if (![x0, y0, x1, y1].every(indice) || zona.length !== 4 || x0 >= x1 || y0 >= y1 || x1 > ancho || y1 > alto)
      falla(`Invalid region for a ${ancho}x${alto} video`, `Zona no válida para un vídeo de ${ancho}x${alto}`)
    recorte = `crop=${x1 - x0}:${y1 - y0}:${x0}:${y0}:exact=1,`
  }
  return { ruta, ancho, alto, fps, recorte, periodo: 1 / (fps * razon(pista.time_base)) }
}

async function extrae({ ruta, recorte, fps, periodo }, seleccion, cuantos, escala, bytes) {
  // vfrdet no dice cuánto dura un intervalo si todos son iguales. Compara los PTS desde el primero,
  // antes de recortar o seleccionar. Admite un tick por redondeo de los extremos y una parte por
  // millón por la aproximación de la tasa (p. ej. Matroska puede indicar 19001/317 por 60000/1001).
  // La rama de control sólo escribe el primer desfase, incluso si se pide un intervalo muy tardío.
  const esperado = `n/(${fps}*TB)`
  const desfase = `gt(abs(pts-start_pts-${esperado}),1+${esperado}*1e-6)`
  // Un cambio de formato puede reiniciar trim y select, aunque el tamaño no cambie.
  // Cuenta los inicios reales del filtro, independientemente de los avisos de cada versión de FFmpeg.
  const filtro = `vfrdet,split=3[inicio][reloj][video];` +
    `[inicio]select='eq(n,0)',metadata=add:key=retina.inicio:value=1,metadata=print:key=retina.inicio,nullsink;` +
    `[reloj]select='isnan(prev_selected_n)*(isnan(pts)+${desfase})',` +
    `metadata=add:key=retina.pts:value=1,metadata=print:key=retina.pts,nullsink;[video]${seleccion},${recorte}${escala}`
  const { datos, registro } = await lee('ffmpeg', ['-nostdin', '-hide_banner', '-nostats', '-v', 'level+info',
    '-xerror', '-err_detect', 'explode', '-noautorotate', ...entrada, '-i', ruta, '-map', '0:V:0',
    '-filter_threads', '1', '-vf', filtro, '-frames:v', String(cuantos),
    '-fps_mode', 'passthrough', '-threads:v', '1', '-f', 'rawvideo', 'pipe:1'], bytes, cuantos)
  if (/^(?:\[[^\]\r\n]+\] )?\[(error|fatal|panic)\]/m.test(registro) || datos.some(b => b.length !== bytes))
    falla('Error decoding video frames', 'Error al decodificar fotogramas del vídeo')
  const inicios = registro.match(/^\[Parsed_metadata_.*?\] \[info\] retina\.inicio=1\s*$/gm)
  if (datos.length && inicios?.length !== 1)
    falla('Cannot verify frame numbers across video format changes', 'No se puede confirmar la numeración al cambiar el formato del vídeo')
  // En Matroska, por ejemplo, 24 fps puede alternar entre 41 y 42 milisegundos por redondeo.
  for (const [, a, b] of registro.matchAll(/^\[Parsed_vfrdet_.*?\] \[info\] VFR:.*?min:\s*(-?\d+) max:\s*(-?\d+)/gm)) {
    const min = Number(a), max = Number(b)
    const redondeo = min === Math.floor(periodo) && max === Math.ceil(periodo)
    if (min <= 0 || (!redondeo && max - min > min * 0.02))
      falla('Variable frame rate video is not supported', 'No se admite vídeo de cadencia variable')
  }
  if (/^\[Parsed_metadata_.*?\] \[info\] retina\.pts=/m.test(registro))
    falla(`The reported frame rate (${fps} fps) does not match the video presentation timestamps`,
      `La cadencia anunciada (${fps} fps) no coincide con las marcas de presentación del vídeo`)
  return datos
}

export async function decodifica(video, { inicio = 0, cuantos, zona } = {}) {
  if (!indice(inicio)) falla('Start must be a non-negative integer', 'El inicio debe ser un entero no negativo')
  if (cuantos !== undefined && (!indice(cuantos) || cuantos < 3 || cuantos > MAXIMO))
    falla('Request 3 to 7200 frames', 'Pide entre 3 y 7200 fotogramas')
  const pista = await abre(video, zona)
  const imagenes = await extrae(pista, `trim=start_frame=${inicio}`, cuantos ?? MAXIMO + 1,
    'scale=160:90:flags=area,format=gray', 160 * 90)
  if (imagenes.length > MAXIMO) falla('More than 7200 frames, specify a range', 'Hay más de 7200 fotogramas, indica un intervalo')
  if (cuantos !== undefined && imagenes.length !== cuantos)
    falla(`Requested ${cuantos} frames, found ${imagenes.length}`, `Se pidieron ${cuantos} fotogramas y hay ${imagenes.length}`)
  if (imagenes.length < 3) falla('At least 3 frames are required', 'Hacen falta al menos 3 fotogramas')
  const { ancho, alto, fps } = pista
  return { ancho, alto, fps, inicio, imagenes }
}

// Cinco miniaturas por fila y una banda para los números, sin ocultar píxeles ni depender de fuentes del sistema.
const ANCHO = 1280, CELDA = ANCHO / 5, ALTO = 144, FILA = ALTO + 24, PASO = 1 + 3 * ANCHO
const cifras = [
  [14, 17, 19, 21, 25, 17, 14], [4, 12, 4, 4, 4, 4, 14],
  [14, 17, 1, 2, 4, 8, 31], [30, 1, 1, 14, 1, 1, 30],
  [2, 6, 10, 18, 31, 2, 2], [31, 16, 16, 30, 1, 1, 30],
  [14, 16, 16, 30, 17, 17, 14], [31, 1, 2, 4, 8, 8, 8],
  [14, 17, 17, 14, 17, 17, 14], [14, 17, 17, 15, 1, 1, 14]
]

const letras = { A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30] }
function rotula(datos, inicio, texto, x = (CELDA - 12 * texto.length + 2) / 2) {
  for (const cifra of texto) {
    for (const [y, bits] of (cifras[cifra] ?? letras[cifra]).entries()) for (let i = 0; i < 5; i++) {
      if (!(bits & (16 >> i))) continue
      const p = inicio + (5 + 2 * y) * PASO + 3 * (x + 2 * i)
      datos.fill(255, p, p + 6)
      datos.fill(255, p + PASO, p + PASO + 6)
    }
    x += 12
  }
}

function bloque(tipo, datos) {
  const b = Buffer.alloc(12 + datos.length)
  b.writeUInt32BE(datos.length)
  b.write(tipo, 4, 'ascii')
  datos.copy(b, 8)
  b.writeUInt32BE(crc32(b.subarray(4, -4)), b.length - 4)
  return b
}

function png(filas) {
  const alto = filas.length * FILA, cabecera = Buffer.alloc(13)
  cabecera.writeUInt32BE(ANCHO)
  cabecera.writeUInt32BE(alto, 4)
  cabecera[8] = 8
  cabecera[9] = 2 // RGB, ocho bits por canal. Cada línea empieza con filtro 0.
  const datos = Buffer.alloc(PASO * alto)
  for (const [f, { fila, imagenes, letra }] of filas.entries()) for (const [c, n] of fila.entries()) {
    const inicio = 1 + f * FILA * PASO + c * CELDA * 3, imagen = imagenes.get(n)
    for (let y = 0; y < ALTO; y++)
      imagen.copy(datos, inicio + y * PASO, y * CELDA * 3, (y + 1) * CELDA * 3)
    const banda = inicio + ALTO * PASO
    rotula(datos, banda, String(n))
    if (letra && c === 0) rotula(datos, banda, letra, 12)
    if (letra && c === 2) {
      const color = letra === 'A' ? [244, 179, 98] : [124, 208, 244]
      for (let y = 21; y <= 23; y++) datos.fill(Buffer.from(color), banda + y * PASO, banda + y * PASO + CELDA * 3)
    }
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), bloque('IHDR', cabecera),
    bloque('IDAT', deflateSync(datos)), bloque('IEND', Buffer.alloc(0))])
}

async function guarda(sale, datos) {
  let archivo, ruta
  try {
    ruta = join(local(await realpath(dirname(sale))), basename(sale))
    archivo = await open(ruta, 'wx')
    try { await archivo.writeFile(datos) } finally { await archivo.close() }
    return ruta
  } catch (e) {
    if (archivo) await unlink(ruta).catch(() => {})
    if (e.code === 'EEXIST') falla('Output file already exists', 'El archivo de salida ya existe')
    falla('Cannot write the PNG file', 'No se ha podido escribir el archivo PNG')
  }
}

async function miniaturas(video, filas, zona, pistas) {
  if (!Array.isArray(filas) || filas.length < 1 || filas.length > 5)
    falla('Expected 1 to 5 rows', 'Se esperan entre 1 y 5 filas')
  for (const fila of filas) {
    if (!Array.isArray(fila) || fila.length !== 5 || [...fila].some((n, i) => !indice(n) || (i && n <= fila[i - 1])))
      falla('Each row needs 5 increasing frame indices', 'Cada fila necesita 5 índices de fotograma crecientes')
  }
  const numeros = [...new Set(filas.flat())].sort((a, b) => a - b)
  const pista = await abre(video, zona)
  const origen = pistas?.sheetStart ?? 0
  if (pistas) {
    const { width, height, fps, start, end } = pistas
    if (!indice(origen) || origen > Math.ceil(tiempoTira(start, pistas)) || numeros[0] < origen)
      falla('Video starts after the track range', 'La copia empieza después del inicio de las pistas')
    if (BigInt(width) * BigInt(pista.alto) !== BigInt(height) * BigInt(pista.ancho) ||
        !mismaCadencia(pista.fps, fps))
      falla('The sheet video must match the track aspect ratio and fps', 'La copia debe tener la misma proporción y fps que las pistas')
    // Al extraer la última imagen se comprueba que la copia cubre la toma entera, incluso si sólo se rotula el principio.
    const ultimo = Math.floor(tiempoTira(end, pistas))
    if (numeros.at(-1) < ultimo) numeros.push(ultimo)
  }
  const seleccion = `select='${numeros.map(n => `eq(n,${n - origen})`).join('+')}'`
  // Conserva la proporción. Una zona muy estrecha puede redondearse a cero al reducirla.
  const ancho = zona ? zona[2] - zona[0] : pista.ancho, alto = zona ? zona[3] - zona[1] : pista.alto
  const factor = Math.min(CELDA / ancho, ALTO / alto), ajusta = n => Math.max(1, Math.round(n * factor))
  const escala = `scale=${ajusta(ancho)}:${ajusta(alto)}:flags=area,format=rgb24,pad=${CELDA}:${ALTO}:(ow-iw)/2:(oh-ih)/2`
  const imagenes = await extrae(pista, seleccion, numeros.length, escala, CELDA * ALTO * 3)
  if (imagenes.length !== numeros.length)
    falla('Missing requested video frames', 'Faltan fotogramas solicitados del vídeo')
  const mapa = new Map(numeros.map((n, i) => [n, imagenes[i]]))
  return filas.map(fila => ({ fila, imagenes: mapa }))
}

export async function tiraVideo(video, { filas, sale, zona, pistas, anterior } = {}) {
  const destino = local(sale)
  const actual = await miniaturas(video, filas, zona, pistas)
  if (!anterior) return guarda(destino, png(actual))
  // Las dos ediciones pueden asignar el mismo número a imágenes distintas.
  const antes = await miniaturas(anterior.video, anterior.filas, zona)
  const parejas = actual.flatMap((fila, i) => [{ ...antes[i], letra: 'A' }, { ...fila, letra: 'B' }])
  return guarda(destino, png(parejas))
}
