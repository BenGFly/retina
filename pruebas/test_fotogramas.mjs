// node --test pruebas/test_fotogramas.mjs
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { decodifica, tiraVideo } from '../herramientas/fotogramas.mjs'

const fila = [0, 1, 2, 3, 4]
const bilingue = (en, es) => e => {
  assert.ok(e instanceof Error)
  assert.match(e.message, en)
  assert.match(e.es, es)
  return true
}

test('rechaza rutas remotas, índices y filas inválidos antes de abrir el vídeo', async () => {
  for (const ruta of ['https://ejemplo.invalid/a.mp4', 'file:a.mp4', 'pipe:0', '//equipo/a.mp4', '', null])
    await assert.rejects(decodifica(ruta), bilingue(/local/i, /local/i))
  for (const inicio of [-1, 1.5, '2', NaN, 2 ** 53])
    await assert.rejects(decodifica('a.mp4', { inicio }), bilingue(/start/i, /inicio/i))
  for (const cuantos of [0, 2, 3.5, '5', 7201, null])
    await assert.rejects(decodifica('a.mp4', { cuantos }), bilingue(/7200/, /7200/))
  for (const filas of [[], [fila.slice(1)], [fila, [1, 2, 3, 3, 5]], [[0, 1, 2, 5, 4]],
    [[-1, 1, 2, 3, 4]], [[0, 1, 2, 3, 4.5]], [Array(5)], Array(6).fill(fila), null])
    await assert.rejects(tiraVideo('a.mp4', { filas, sale: 'a.png' }), bilingue(/row/i, /fila/i))
})

test('sin ffprobe avisa en ambos idiomas y el proceso termina', () => {
  const modulo = new URL('../herramientas/fotogramas.mjs', import.meta.url)
  const programa = `import assert from 'node:assert/strict'
    import { decodifica } from ${JSON.stringify(modulo.href)}
    process.env.PATH = ''
    await assert.rejects(decodifica(process.argv[1]), { message: /ffprobe/, es: /ffprobe/ })`
  const hijo = spawnSync(process.execPath, ['--input-type=module', '-e', programa, fileURLToPath(import.meta.url)],
    { windowsHide: true, timeout: 5000, encoding: 'utf8' })
  assert.ifError(hijo.error)
  assert.equal(hijo.status, 0, hijo.stderr)
})

const falta = ['ffmpeg', 'ffprobe'].find(p => spawnSync(p, ['-version'], { windowsHide: true }).error?.code === 'ENOENT')
const ffmpeg = (args, input) => execFileSync('ffmpeg', ['-nostdin', '-v', 'error', ...args],
  { input, windowsHide: true, maxBuffer: 4 * 1024 ** 2, timeout: 30000 })

test('vídeo local sin GPU', { skip: falta && `Falta ${falta}` }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'retina fotogramas '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const video = join(dir, "[error] vídeo & '01'.mkv"), zona = [51, 23, 211, 113]
  const ancho = 320, alto = 180, total = 12
  const entrada = ['-f', 'rawvideo', '-s', `${ancho}x${alto}`, '-r', '30000/1001']
  // El borde exterior permite detectar si se redondeó el recorte a un píxel par.
  const grises = Buffer.alloc(total * ancho * alto)
  for (let n = 0; n < total; n++) for (let y = zona[1]; y < zona[3]; y++) {
    const i = (n * alto + y) * ancho
    grises.fill(20 + 10 * n, i + zona[0], i + zona[2])
  }
  ffmpeg([...entrada, '-pix_fmt', 'gray', '-i', 'pipe:0', '-c:v', 'ffv1', video], grises)

  await t.test('índice desde cero, dimensiones nativas y recorte exacto de extremo exclusivo', async () => {
    const r = await decodifica(video, { inicio: 3, cuantos: 5, zona })
    assert.deepEqual([r.ancho, r.alto, r.inicio, r.imagenes.length], [ancho, alto, 3, 5])
    assert.ok(Math.abs(r.fps - 30000 / 1001) < 1e-8)
    for (const [i, imagen] of r.imagenes.entries())
      assert.deepEqual(imagen, Buffer.alloc(160 * 90, 50 + 10 * i))
  })

  await t.test('sin cantidad lee hasta el final sin repetir ni rellenar', async () => {
    const r = await decodifica(video)
    assert.equal(r.inicio, 0)
    assert.equal(r.imagenes.length, total)
    assert.equal(r.imagenes[0].length, 160 * 90)
    assert.equal(r.imagenes[0][0], 0)
    assert.deepEqual(r.imagenes.map(b => b[45 * 160 + 80]), Array.from({ length: total }, (_, n) => 20 + 10 * n))
    assert.equal((await decodifica(video, { inicio: 9 })).imagenes.length, 3)
    await assert.rejects(decodifica(video, { inicio: 10 }), bilingue(/3/, /3/))
    await assert.rejects(decodifica(video, { inicio: 8, cuantos: 5 }), bilingue(/frame/i, /fotograma/i))
  })

  await t.test('un intervalo con fotogramas B respeta el orden de presentación del MP4', async () => {
    const mp4 = join(dir, 'orden.mp4')
    ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=s=160x90:r=24:d=1', '-c:v', 'mpeg4', '-bf', '2', '-g', '6', mp4])
    const todo = ffmpeg(['-i', mp4, '-fps_mode', 'passthrough', '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'])
    const { imagenes } = await decodifica(mp4, { inicio: 4, cuantos: 9 })
    assert.ok(Buffer.concat(imagenes).equals(todo.subarray(4 * 160 * 90, 13 * 160 * 90)))
  })

  await t.test('rechaza recortes vacíos, fraccionarios o fuera del original', async () => {
    for (const zona of [[0, 0, 0, 10], [0, 1, 2, 0], [1, 2.5, 5, 6], [-1, 0, 2, 2], [0, 0, 321, 180], [0, 0, 1], null])
      await assert.rejects(decodifica(video, { zona }), bilingue(/region/i, /zona/i))
    const r = await decodifica(video, { zona: [319, 179, 320, 180], cuantos: 3 })
    assert.deepEqual(r.imagenes[0], Buffer.alloc(160 * 90))
  })

  await t.test('rechaza los 25 fps anunciados si las marcas de presentación avanzan 80 ms', async () => {
    const lento = join(dir, 'lento.mkv'), sale = join(dir, 'lento.png')
    ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=s=64x36:r=25', '-frames:v', '12', '-vf', 'setpts=2*PTS',
      '-fps_mode', 'passthrough', '-c:v', 'ffv1', lento])
    const { streams, frames } = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'V:0',
      '-show_entries', 'stream=avg_frame_rate:frame=pts_time', '-of', 'json', lento], { windowsHide: true, timeout: 30000 }))
    assert.equal(streams[0].avg_frame_rate, '25/1')
    assert.deepEqual(frames.map(f => Number(f.pts_time)), Array.from({ length: 12 }, (_, n) => n * 80 / 1000))
    const discrepancia = bilingue(/frame rate.*25 fps.*timestamp/i, /cadencia.*25 fps.*marca/i)
    await assert.rejects(decodifica(lento, { inicio: 9, cuantos: 3 }), discrepancia)
    const color = process.env.AV_LOG_FORCE_COLOR
    try {
      process.env.AV_LOG_FORCE_COLOR = '1'
      await assert.rejects(tiraVideo(lento, { filas: [[0, 3, 5, 9, 11]], sale }), discrepancia)
    } finally {
      if (color === undefined) delete process.env.AV_LOG_FORCE_COLOR
      else process.env.AV_LOG_FORCE_COLOR = color
    }
    assert.ok(!existsSync(sale))
  })

  await t.test('compara la misma pista a 60000/1001 fps en MP4 y Matroska', async () => {
    const { continuidad } = await import('../herramientas/continuidad.mjs')
    const mp4 = join(dir,'reloj.mp4'), mkv = join(dir,'reloj.mkv')
    ffmpeg(['-f','lavfi','-i','color=s=64x64:r=60000/1001','-frames:v','12','-c:v','mpeg4','-threads','1',mp4])
    ffmpeg(['-i',mp4,'-c','copy',mkv])
    const r = await continuidad({video:mp4, before:mkv})
    assert.equal(r.ok,true,r.error)
    assert.equal(r.samples,r.before.samples)
    const distinto = await continuidad({video:mp4,before:video})
    assert.equal(distinto.ok,false)
    assert.match(distinto.error,/fps/)
  })

  await t.test('admite 60000/1001 fps redondeados a ms con origen desplazado e inicio tardío', async () => {
    const ntsc = join(dir, 'ntsc.mkv')
    // El primer PTS se redondea hacia abajo. FFprobe puede expresar la tasa como 19001/317.
    ffmpeg(['-f', 'lavfi', '-i', 'color=s=16x16:r=60000/1001', '-vf', 'setpts=PTS+49',
      '-fps_mode', 'passthrough', '-frames:v', '20003', '-c:v', 'ffv1', '-threads', '1', ntsc])
    const r = await decodifica(ntsc, { inicio: 20000, cuantos: 3 })
    assert.equal(r.imagenes.length, 3)
    assert.ok(Math.abs(r.fps / (60000 / 1001) - 1) < 1e-6)
  })

  await t.test('detecta el desfase acumulado de intervalos de 33 y 34 ms sin recorrer el resto del vídeo', async () => {
    const deriva = join(dir, 'deriva.mkv')
    // Los mismos extremos que a 30000/1001 fps, pero con más intervalos de 34 ms de los debidos.
    ffmpeg(['-f', 'lavfi', '-i', 'color=s=16x16:r=30000/1001',
      '-vf', "settb=1/1000,setpts='if(lt(N,300),PTS,10010+round((N-300)*33.5))'",
      '-enc_time_base', '1:1000', '-fps_mode', 'passthrough', '-frames:v', '355', '-c:v', 'ffv1', deriva])
    assert.equal((await decodifica(deriva, { cuantos: 3 })).imagenes.length, 3)
    await assert.rejects(decodifica(deriva, { inicio: 352, cuantos: 3 }),
      bilingue(/frame rate.*timestamp/i, /cadencia.*marca/i))
  })

  await t.test('rechaza cadencia variable incluso si la pista anuncia 25 fps', async () => {
    const variable = join(dir, 'variable.mkv')
    ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=s=64x36:r=25:d=0.4', '-vf', "setpts='if(lt(N,4),N,N+3)'",
      '-fps_mode', 'passthrough', '-c:v', 'ffv1', variable])
    await assert.rejects(decodifica(variable), bilingue(/variable/i, /variable/i))
    const sale = join(dir, 'variable.png')
    await assert.rejects(tiraVideo(variable, { filas: [[0, 2, 4, 6, 8]], sale }), bilingue(/variable/i, /variable/i))
    assert.ok(!existsSync(sale))
  })

  await t.test('rechaza un vídeo truncado aunque se puedan leer varios fotogramas', async () => {
    const roto = join(dir, 'truncado.mkv'), datos = readFileSync(video)
    writeFileSync(roto, datos.subarray(0, Math.floor(datos.length * 0.8)))
    await assert.rejects(decodifica(roto), bilingue(/video/i, /vídeo/i))
  })

  await t.test('comprueba el límite también cuando no hay recuento en la cabecera', async () => {
    const largo = join(dir, 'largo.mkv')
    ffmpeg(['-f', 'lavfi', '-i', 'color=s=16x16:r=24', '-frames:v', '7201', '-c:v', 'ffv1', largo])
    await assert.rejects(decodifica(largo), bilingue(/7200/, /7200/))
    assert.equal((await decodifica(largo, { inicio: 7198 })).imagenes.length, 3)
  })

  await t.test('PNG a color con filas solapadas en distinto orden y rótulos absolutos', async () => {
    const color = join(dir, 'color.mkv'), png = join(dir, 'tira con espacios.png')
    const rgb = Buffer.alloc(total * ancho * alto * 3, 255)
    const tono = n => [30 + 15 * n, 200 - 10 * n, 70]
    for (let n = 0; n < total; n++) for (let y = zona[1]; y < zona[3]; y++) {
      const i = (n * alto + y) * ancho
      rgb.fill(Buffer.from(tono(n)), 3 * (i + zona[0]), 3 * (i + zona[2]))
    }
    ffmpeg([...entrada, '-pix_fmt', 'rgb24', '-i', 'pipe:0', '-c:v', 'ffv1', '-pix_fmt', 'bgr0', color], rgb)
    const filas = [[2, 4, 6, 8, 11], [0, 1, 2, 10, 11]]
    const sale = relative(process.cwd(), png)
    assert.equal(await tiraVideo(color, { filas, sale, zona }), resolve(sale))
    const cabecera = readFileSync(png)
    assert.equal(cabecera.toString('hex', 0, 8), '89504e470d0a1a0a')
    assert.equal(cabecera.readUInt32BE(16), 1280)
    const altoFila = cabecera.readUInt32BE(20) / filas.length
    const pixeles = ffmpeg(['-i', png, '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'])
    const rotulos = new Map()
    for (const [y, fila] of filas.entries()) for (const [x, n] of fila.entries()) {
      const inicio = (y * altoFila * 1280 + x * 256) * 3
      const centro = inicio + (72 * 1280 + 128) * 3
      assert.deepEqual([...pixeles.subarray(centro, centro + 3)], tono(n))
      assert.deepEqual([...pixeles.subarray(inicio, inicio + 3)], tono(n))
      const banda = []
      for (let j = 144; j < altoFila; j++) {
        const i = inicio + j * 1280 * 3
        banda.push(pixeles.subarray(i, i + 256 * 3))
      }
      const rotulo = Buffer.concat(banda)
      assert.ok(rotulo.includes(255) && rotulo.includes(0))
      if (rotulos.has(n)) assert.deepEqual(rotulo, rotulos.get(n))
      else rotulos.set(n, rotulo)
    }
    assert.equal(new Set([...rotulos.values()].map(b => b.toString('base64'))).size, rotulos.size)
    // El fotograma 10 es el cuarto de la segunda fila. Se lee «10», independientemente de la posición.
    const diez = rotulos.get(10)
    const cifra = x => Array.from({ length: 7 }, (_, y) => Array.from({ length: 5 }, (_, i) =>
      diez[((5 + 2 * y) * 256 + x + 2 * i) * 3] ? '#' : '.').join(''))
    assert.deepEqual(cifra(117), ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'])
    assert.deepEqual(cifra(129), ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'])
  })

  await t.test('una zona de una sola columna o fila sigue siendo visible en la tira', async () => {
    const azul = join(dir, 'azul.mkv')
    ffmpeg(['-f', 'lavfi', '-i', 'color=blue:s=640x360:r=24', '-frames:v', '5', '-c:v', 'ffv1', azul])
    for (const zona of [[0, 0, 1, 360], [0, 0, 640, 1]]) {
      const sale = join(dir, `azul-${zona[2]}.png`)
      await tiraVideo(azul, { zona, filas: [fila], sale })
      const rgb = ffmpeg(['-i', sale, '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'])
      assert.equal(rgb[2], 0)
      assert.ok(rgb[(71 * 1280 + 127) * 3 + 2] > 220)
    }
  })

  await t.test('falla sin dejar tiras parciales ni pisar archivos', async () => {
    const sale = join(dir, 'salida.png')
    await assert.rejects(tiraVideo(video, { filas: [[0, 1, 2, 3, total]], sale }), bilingue(/frame/i, /fotograma/i))
    assert.ok(!existsSync(sale))
    writeFileSync(sale, 'conservar')
    await assert.rejects(tiraVideo(video, { filas: [fila], sale }), bilingue(/exist/i, /exist/i))
    assert.equal(readFileSync(sale, 'utf8'), 'conservar')
    await assert.rejects(tiraVideo(video, { filas: [fila], sale: 'https://ejemplo.invalid/a.png' }), bilingue(/local/i, /local/i))
    await assert.rejects(decodifica(dir), bilingue(/file/i, /archivo/i))
    await assert.rejects(decodifica(sale), bilingue(/video/i, /vídeo/i))
  })
})
