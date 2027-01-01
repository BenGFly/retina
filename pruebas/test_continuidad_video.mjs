// node --test pruebas/test_continuidad_video.mjs  (CPU, Node, FFmpeg y ffprobe)
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const falta = ['ffmpeg', 'ffprobe'].find(p => spawnSync(p, ['-version'], { windowsHide: true }).error?.code === 'ENOENT')
const proceso = { windowsHide: true, timeout: 30000, maxBuffer: 4 * 1024 ** 2 }
const ffmpeg = (args, input) => execFileSync('ffmpeg', ['-nostdin', '-v', 'error', ...args], { ...proceso, input })
const region = [128, 0, 256, 72]

// A la izquierda parpadea otro plano. Sólo la mitad derecha contiene el montaje que queremos revisar.
function pelicula(ruta, niveles) {
  const area = 256 * 72
  const imagenes = niveles.map((nivel, n) => {
    const b = Buffer.alloc(area * 3 / 2, nivel)
    for (let y = 0; y < 72; y++) b.fill(n % 2 ? 70 : 160, y * 256, y * 256 + 128)
    // Dos bandas de color con la misma luminancia distinguen una miniatura real de su color medio.
    for (let y = 0; y < 36; y++) {
      const u = area + y * 128, v = u + area / 4
      b.fill(112, u, u + 96).fill(148, u + 96, u + 128)
      b.fill(148, v, v + 96).fill(112, v + 96, v + 128)
    }
    return b
  })
  ffmpeg(['-f', 'rawvideo', '-s', '256x72', '-pix_fmt', 'yuv420p', '-r', '24000/1001', '-i', 'pipe:0',
    '-c:v', 'mpeg4', '-threads', '1', '-bf', '2', '-g', '12', '-q:v', '2', ruta], Buffer.concat(imagenes))
  return readFileSync(ruta)
}

// Referencia independiente en orden de presentación, sin buscar, recortar ni seleccionar fotogramas.
function compruebaTira(png, video, filas, { zona, inicio = 0 } = {}) {
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a')
  const ancho = png.readUInt32BE(16), alto = png.readUInt32BE(20)
  const rgb = ['-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1']
  const referencia = ffmpeg(['-i', video, '-fps_mode', 'passthrough', ...rgb])
  const tira = ffmpeg(['-i', 'pipe:0', ...rgb], png)
  const celda = ancho / 5, fila = alto / filas.length
  assert.ok(Number.isInteger(celda) && Number.isInteger(fila))
  for (const [y, indices] of filas.entries()) for (const [x, n] of indices.entries()) {
    // Las pistas muestran todo el fotograma. Con el recorte de vídeo sólo entran las dos bandas derechas.
    for (const px of zona ? [160, 224] : [64, 160, 224]) {
      const fraccion = zona ? (px - zona[0]) / (zona[2] - zona[0]) : px / 256
      const a = 3 * ((72 * (n - inicio) + 36) * 256 + px)
      const b = 3 * ((fila * y + Math.floor(fila / 2)) * ancho + celda * x + Math.floor(celda * fraccion))
      // La conversión de YUV a RGB puede redondear de forma distinta al ampliar.
      for (let c = 0; c < 3; c++)
        assert.ok(Math.abs(referencia[a + c] - tira[b + c]) <= 2, 'Fotograma ' + n + ' incorrecto en la tira')
    }
    // En la copia que empieza en 90, la imagen local 10 debe llevar el rótulo «100».
    if (n === 100) {
      const linea = j => Array.from({ length: 17 }, (_, i) => {
        const p = ((y + 1) * fila - 24 + 5 + 2 * j) * ancho + x * celda + celda / 2 - 17 + 2 * i
        return tira[3 * p] === 255 ? '#' : '.'
      }).join('')
      assert.deepEqual(Array.from({ length: 7 }, (_, j) => linea(j)), [
        '..#....###...###.', '.##...#...#.#...#', '..#...#..##.#..##', '..#...#.#.#.#.#.#',
        '..#...##..#.##..#', '..#...#...#.#...#', '.###...###...###.'
      ])
    }
  }
}

function ejecuta(cwd, archivo, args, estado, input, tmp = cwd) {
  const ruta = fileURLToPath(new URL('../herramientas/' + archivo, import.meta.url))
  const env = { ...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp }
  const r = spawnSync(process.execPath, [ruta, ...args], { ...proceso, cwd, env, input, encoding: 'utf8' })
  assert.ifError(r.error)
  assert.equal(r.stderr, '')
  assert.equal(r.status, estado, r.stdout.slice(0, 1000))
  assert.equal(r.stdout.trim().split('\n').length, 1)
  return JSON.parse(r.stdout)
}

function peticion(dir, method, params, tmp) {
  const entrada = JSON.stringify({ jsonrpc: '2.0', id: 8, method, params }) + '\n'
  const r = ejecuta(dir, 'mcp.mjs', [], 0, entrada, tmp)
  assert.equal(r.jsonrpc, '2.0')
  assert.equal(r.id, 8)
  return r
}

function rpc(dir, method, params, tmp) {
  const r = peticion(dir, method, params, tmp)
  assert.equal(r.error, undefined, JSON.stringify(r.error))
  return r.result
}

test('MCP conserva las 3600 pausas de 7200 fotogramas aunque excedan la línea de órdenes de Windows', t => {
  const dir = mkdtempSync(join(tmpdir(), 'retina pausas '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const tracks = 'pistas con pausa.json'
  const frames = Array.from({ length: 7200 }, (_, frame) => ({
    frame, subjects: { rueda: [frame === 7197 ? 7196 : frame, 50, 20] }
  }))
  writeFileSync(join(dir, tracks), JSON.stringify({ width: 8192, height: 100, fps: 24, frames }))
  const holds = Array.from({ length: 3600 }, (_, i) => [2 * i, 2 * i + 1])
  assert.ok(JSON.stringify(holds).length > 32767)
  const cli = (...args) => ejecuta(dir, 'retina.mjs', ['continuity', 'tracks=' + tracks, ...args], 0)
  assert.deepEqual(cli().findings.map(h => [h.kind, h.frame]), [['freeze', 7197]])
  const r = rpc(dir, 'tools/call', { name: 'continuity', arguments: { tracks, holds, sheet: false } })
  assert.equal(r.isError, false)
  const informe = JSON.parse(r.content[0].text)
  assert.equal(informe.total, 0)
  assert.deepEqual(informe, cli('holds=[[7196,7197]]'))
  // La última pausa debe pasar por la misma validación que las anteriores.
  holds[3599] = [7198, 7200]
  const mal = rpc(dir, 'tools/call', { name: 'continuity', arguments: { tracks, holds } })
  assert.equal(mal.isError, true)
  assert.match(JSON.parse(mal.content[0].text).error, /holds/i)
})

test('El esquema de MCP sólo ofrece tira en pistas con sheetVideo y reserva el recorte para vídeo', () => {
  const { inputSchema } = rpc(tmpdir(), 'tools/list').tools.find(o => o.name === 'continuity')
  assert.equal(inputSchema.properties.session, undefined)
  assert.equal(inputSchema.properties.sheet.type, 'boolean')
  assert.equal(inputSchema.properties.beforeRange.type, 'array')
  assert.equal(inputSchema.properties.sheetVideo.type, 'string')
  assert.equal(inputSchema.properties.sheetStart.type, 'integer')
  assert.equal(inputSchema.properties.sheetStart.minimum, 0)
  const pistas = inputSchema.oneOf.find(o => o.required.includes('tracks'))
  assert.equal(pistas.properties.sheet, undefined)
  assert.deepEqual(pistas.if.required, ['sheet'])
  assert.equal(pistas.if.properties.sheet.const, true)
  assert.deepEqual(pistas.then.required, ['sheetVideo'])
  for (const k of ['sheetVideo', 'sheetStart']) assert.equal(pistas.else.properties[k], false)
  for (const k of ['video', 'frame', 'count', 'region', 'beforeRange']) assert.equal(pistas.properties[k], false)
  const video = inputSchema.oneOf.find(o => o.required.includes('video')).properties
  const match = inputSchema.properties.matches.items
  assert.deepEqual([match.minItems, match.maxItems], [3, 4])
  assert.deepEqual(match.prefixItems.map(p => p.type), ['string', 'number', 'number', 'number'])
  assert.deepEqual(inputSchema.properties.gaps.items.prefixItems.map(p => p.type), ['string', 'string', 'number'])
  for (const k of ['tracks', 'margins', 'gaps', 'matches', 'maxSpeed', 'maxAcceleration', 'sheetVideo', 'sheetStart']) assert.equal(video[k], false)
  assert.equal(video.cues.items.prefixItems[1].type, 'number')
  assert.deepEqual(inputSchema.properties.cues.items.prefixItems[1].anyOf.map(x => x.type), ['number', 'null'])
})

test('MCP rechaza parámetros de imagen no válidos con -32602', () => {
  for (const args of [{ tracks: 'p.json', sheet: true }, { video: 'v.mp4', sheet: 'true' }, { video: 'v.mp4', out: 'a.png' }]) {
    const r = peticion(tmpdir(), 'tools/call', { name: 'continuity', arguments: args })
    assert.equal(r.error?.code, -32602)
    assert.match(r.error.message, /sheet/i)
    assert.equal(r.result, undefined)
  }
})

test('La pista de iluminación llega al CLI en ambos idiomas y a MCP', { skip: falta && 'Falta ' + falta }, t => {
  const dir = mkdtempSync(join(tmpdir(), 'retina luz '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const video = 'ventana.mkv'
  const niveles = Buffer.alloc(160 * 90 * 7)
  for (let i = 0; i < niveles.length; i++) {
    const x = i % 160, y = Math.floor(i / 160) % 90
    niveles[i] = 40 + (x * 3 + y * 2) % 80 + (i >= 3 * 160 * 90 ? 60 : 0)
  }
  ffmpeg(['-f', 'rawvideo', '-s', '160x90', '-pix_fmt', 'gray', '-r', '24', '-i', 'pipe:0',
    '-c:v', 'ffv1', join(dir, video)], niveles)
  const cli = cmd => ejecuta(dir, 'retina.mjs', [cmd, 'video=' + video], 0)
  const ingles = cli('continuity'), espanol = cli('continuidad')
  assert.deepEqual(ingles.candidateCuts, [3])
  const h = ingles.findings.find(h => h.kind === 'possible_cut')
  assert.equal(h.frame, 3)
  assert.deepEqual(h.lighting, { delta: 60, correlation: 1, coverage: 1 })
  assert.match(h.hint, /lights/)
  const e = espanol.hallazgos.find(h => h.tipo === 'posible_corte')
  assert.deepEqual(e.iluminacion, { variacionMedia: 60, correlacion: 1, cobertura: 1 })
  assert.match(e.sugerencia, /iluminación/)
  const mcp = rpc(dir, 'tools/call', { name: 'continuity', arguments: { video } })
  assert.equal(mcp.isError, false)
  assert.deepEqual(JSON.parse(mcp.content[0].text), ingles)
})

test('Continuidad de vídeo desde fuera del proyecto', { skip: falta && 'Falta ' + falta }, async t => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'retina montaje ')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const video = join(dir, 'vídeo con destellos.mp4'), montaje = join(dir, 'actual.mp4'), antes = join(dir, 'antes.mp4')
  const original = pelicula(video, [24,226,36,42,210,54,60,66,72,78,84,90,96,102,108,114,221,126])
  const comunes = [32,38,44,50,56,62,68,68,68,74,80,170,176,182]
  const actual = pelicula(montaje, [...comunes,42,194,200,206])
  const anterior = pelicula(antes, [...comunes,188,194,42,206])
  const cli = (args, estado = 0) => ejecuta(dir, 'retina.mjs', args, estado)
  const mcp = (args, tmp) => rpc(dir, 'tools/call', { name: 'continuity', arguments: args }, tmp)
  const zona = JSON.stringify(region)
  const fps = 24000 / 1001
  function pistas(nombre, inicio, fin, { diametro = () => 20, ...datos } = {}) {
    const frames = Array.from({ length: 2 * (fin - inicio) + 1 }, (_, i) => {
      const frame = inicio + i / 2
      return { frame, subjects: { rueda: [50 + i, 72, diametro(frame)] } }
    })
    const ruta = join(dir, nombre + '.json')
    writeFileSync(ruta, JSON.stringify({ width: 512, height: 144, fps, frames, ...datos }))
    return ruta
  }

  await t.test('Pistas a medio fotograma, pico y extremos en una copia menor desplazada, por CLI y MCP', () => {
    const tracks = pistas('poses con salto', 92.5, 105.5, {
      diametro: n => n < 99.5 ? 20 : n < 100 ? 24 : n < 100.5 ? 30 : 45,
      cues: [['entrada', 92.5, 92.5, 1], ['salida', 105, 105.5, 1]]
    })
    const filas = [[93,94,95,96,97], [101,102,103,104,105], [98,99,100,101,102]]
    const base = cli(['continuity', 'tracks=' + tracks])
    assert.deepEqual(base.findings.map(h => [h.kind, h.frame, h.peakFrame]), [
      ['short_lead', 92.5, undefined], ['short_lead', 105.5, undefined], ['scale_jump', 99.5, 100.5]
    ])
    const r = cli(['continuity', 'tracks=' + tracks, 'sheetVideo=' + video, 'sheetStart=90', 'out=map.png'])
    assert.deepEqual(r, { ...base, rows: filas, sheetStart: 90, sheet: join(dir, 'map.png') })
    compruebaTira(readFileSync(r.sheet), video, filas, { inicio: 90 })
    const es = cli(['continuidad', 'pistas=' + tracks, 'videoTira=' + video, 'inicioTira=90', 'sale=mapa.png'])
    assert.deepEqual([es.inicio, es.fin, es.inicioTira, es.filas], [92.5, 105.5, 90, filas])
    assert.deepEqual(readFileSync(es.tira), readFileSync(r.sheet))
    const antes = readdirSync(dir)
    const m = mcp({ tracks, sheetVideo: video, sheetStart: 90, sheet: true })
    assert.equal(m.isError, false)
    assert.deepEqual(m.content.map(c => c.type), ['text', 'image'])
    assert.deepEqual(JSON.parse(m.content[0].text), { ...base, rows: filas, sheetStart: 90 })
    assert.equal(m.content[1].mimeType, 'image/png')
    assert.deepEqual(Buffer.from(m.content[1].data, 'base64'), readFileSync(r.sheet))
    assert.deepEqual(readdirSync(dir), antes)
  })

  await t.test('La tira enseña el impacto aunque haya suficiente anticipación, también en MCP', () => {
    const tracks = pistas('aterrizaje', 40, 56, { cuts: [43.5] })
    const cues = [['rueda', null, 53.5, 10]]
    const r = cli(['continuity', 'tracks=' + tracks, 'sheetVideo=' + video, 'sheetStart=40',
      'cues=' + JSON.stringify(cues), 'out=aterrizaje.png'])
    assert.deepEqual(r.findings, [])
    assert.deepEqual(r.leads, [{ subject: 'rueda', frame: 53.5, from: 43.5, value: 10, threshold: 10, unit: 'frames' }])
    assert.deepEqual(r.rows, [[51,52,53,54,55]])
    const respuesta = mcp({ tracks, sheetVideo: video, sheetStart: 40, sheet: true, cues })
    assert.equal(respuesta.isError, false)
    const { sheet, ...informe } = r
    assert.deepEqual(JSON.parse(respuesta.content[0].text), informe)
    const bytes = Buffer.from(respuesta.content[1].data, 'base64')
    assert.deepEqual(bytes, readFileSync(sheet))
    compruebaTira(bytes, video, r.rows, { inicio: 40 })
  })

  await t.test('La tira enseña el menor margen también si se respeta el encuadre', () => {
    const tracks = pistas('ala', 1, 16, { margins: [['rueda', 50]] })
    const filas = [[1,2,3,4,5]]
    const r = cli(['continuity', 'tracks=' + tracks, 'sheetVideo=' + video, 'out=ala.png'])
    assert.deepEqual([r.total, r.motion[0].minMargin.frame, r.rows], [0, 1, filas])
    const m = mcp({ tracks, sheetVideo: video, margins: [['rueda', 53]], sheet: true })
    assert.equal(m.isError, false)
    const { findings, rows } = JSON.parse(m.content[0].text)
    assert.deepEqual(rows, filas)
    assert.deepEqual(findings.map(h => [h.kind, h.from, h.to, h.peakFrame, h.side]), [['frame_edge', 1, 2, 1, 'left']])
    const bytes = Buffer.from(m.content[1].data, 'base64')
    assert.deepEqual(bytes, readFileSync(r.sheet))
    compruebaTira(bytes, video, filas)
  })

  await t.test('La tira conserva las dos poses de cada empalme aunque varios cortes compartan ventana', () => {
    const frames = Array.from({ length: 29 }, (_, i) => ({
      frame: 100 + .5 * i, subjects: { ojo: i < 8 ? [50 + i, 42, 20] : [i + (i < 12 ? 60 : 118), 58, i < 12 ? 30 : 20] }
    }))
    const matches = [['ojo', 104, 12, 25], ['ojo', 106, 12, 25]]
    const tracks = pistas('empalmes_vecinos', 100, 114, { frames, cuts: [104, 106], matches })
    const r = cli(['continuity', 'tracks=' + tracks, 'sheetVideo=' + video, 'sheetStart=100', 'out=doble.png'])
    assert.equal(r.total, 4)
    for (const { from, frame } of r.matches) assert.ok(r.rows.some(row => row.includes(from) && row.includes(frame)))
    const m = mcp({ tracks, sheetVideo: video, sheetStart: 100, sheet: true })
    assert.deepEqual(JSON.parse(m.content[0].text).rows, r.rows)
    const bytes = Buffer.from(m.content[1].data, 'base64')
    assert.deepEqual(bytes, readFileSync(r.sheet))
    compruebaTira(bytes, video, r.rows, { inicio: 100 })
    const i = cli(['continuidad', 'pistas=' + tracks, 'videoTira=' + video, 'inicioTira=100', 'sale=doble-es.png'])
    assert.deepEqual(i.filas, r.rows)
    assert.deepEqual(readFileSync(i.tira), bytes)
  })

  await t.test('Empalme optativo entre planos. Mide un fotograma y muestra el corte en la CLI y en MCP', () => {
    const frames = Array.from({ length: 31 }, (_, i) => {
      const frame = 1 + .5 * i
      const x = 50 + 2 * frame
      return { frame, subjects: { ojo: frame < 11.5 ? [x, 50, 20] : [x + 4, 42, 25] } }
    })
    const tracks = pistas('empalme', 1, 16, { frames, cuts: [11.5], matches: [['ojo', 11.5, 10, 25]] })
    const filas = [[9, 10, 11, 12, 13]]
    const r = cli(['continuity', 'tracks=' + tracks, 'sheetVideo=' + video, 'out=union.png'])
    assert.deepEqual([r.total, r.rows], [0, filas])
    const matches = [['ojo', 11.5, 9, 24]]
    const s = cli(['continuidad', 'pistas=' + tracks, 'empalmes=' + JSON.stringify(matches)])
    const m = mcp({ tracks, sheetVideo: video, matches, sheet: true })
    assert.equal(m.isError, false)
    const info = JSON.parse(m.content[0].text)
    assert.deepEqual(info.rows, filas)
    assert.deepEqual(info.matches, [{ subject: 'ojo', from: 10.5, frame: 11.5, dx: 6, dy: -8,
      value: 10, threshold: 9, unit: 'px', scaleChange: 25, scaleLimit: 24 }])
    assert.deepEqual(s.empalmes, [{ sujeto: 'ojo', desde: 10.5, n: 11.5, dx: 6, dy: -8,
      valor: 10, umbral: 9, unidad: 'px', cambioDeEscala: 25, limiteDeEscala: 24 }])
    assert.deepEqual(s.porTipo, { desplazamiento_en_corte: 1, escala_en_corte: 1 })
    assert.deepEqual(info.byKind, { cut_offset: 1, cut_scale: 1 })
    assert.ok(info.findings.every(x => x.hint && x.frame === 11.5))
    const bytes = Buffer.from(m.content[1].data, 'base64')
    assert.deepEqual(bytes, readFileSync(r.sheet))
    compruebaTira(bytes, video, filas)
    assert.equal(cli(['continuity', 'video=' + video, 'matches=[]'], 1).ok, false)
    assert.equal(mcp({ video, matches }).isError, true)
    assert.equal(mcp({ tracks, matches: [['ojo', 12, 5]] }).isError, true)
  })

  await t.test('La menor separación centra la tira incluso si el umbral se cumple. CLI y MCP', () => {
    const frames = Array.from({ length: 31 }, (_, i) => ({
      frame: 1 + .5 * i, subjects: { pico: [50 + i, 72, 10], aro: [71, 75, 20] }
    }))
    const tracks = pistas('distancia', 1, 16, { frames, gaps: [['pico', 'aro', 3]] })
    const filas = [[9, 10, 11, 12, 13]]
    const r = cli(['continuity', 'tracks=' + tracks, 'sheetVideo=' + video, 'out=distancia.png'])
    assert.deepEqual([r.total, r.gaps[0].value, r.gaps[0].frame, r.rows], [0, 3, 11.5, filas])
    const gaps = [['pico', 'aro', 4]]
    const s = cli(['continuidad', 'pistas=' + tracks, 'separaciones=' + JSON.stringify(gaps)])
    const m = mcp({ tracks, sheetVideo: video, gaps, sheet: true })
    assert.equal(m.isError, false)
    const { findings, rows } = JSON.parse(m.content[0].text)
    assert.deepEqual(rows, filas)
    assert.deepEqual(findings.map(h => [h.kind, h.from, h.to, h.peakFrame, h.other]), [['small_gap', 10.5, 12.5, 11.5, 'aro']])
    assert.deepEqual(s.hallazgos.map(h => [h.tipo, h.desde, h.hasta, h.nPico, h.otro]), [['poca_separacion', 10.5, 12.5, 11.5, 'aro']])
    assert.deepEqual([s.separaciones[0].muestras, s.separaciones[0].valor], [31, 3])
    const bytes = Buffer.from(m.content[1].data, 'base64')
    assert.deepEqual(bytes, readFileSync(r.sheet))
    compruebaTira(bytes, video, filas)
    assert.equal(cli(['continuity', 'video=' + video, 'gaps=[]'], 1).ok, false)
    assert.equal(mcp({ video, gaps }).isError, true)
  })

  await t.test('Sin avisos usa el centro de las pistas, origen cero y admite el redondeo de fps', () => {
    const tracks = pistas('sin avisos', 1, 11, { fps: fps * (1 + 0.9e-6) })
    const r = cli(['continuity', 'tracks=' + tracks, 'sheetVideo=' + video, 'out=centro.png'])
    assert.deepEqual([r.findings, r.sheetStart, r.rows], [[], 0, [[4,5,6,7,8]]])
    compruebaTira(readFileSync(r.sheet), video, r.rows)
  })

  await t.test('Conserva ambos lados de los impactos aunque las filas empiecen muy cerca', () => {
    for (const [a, b] of [[104, 101], [102, 104.5]]) {
      const tracks = pistas('impactos', 100, 106, { cuts: [102], cues: [['rueda', null, a, 10], ['rueda', null, b, 5]] })
      const r = cli(['continuity', 'tracks=' + tracks, 'sheetVideo=' + video, 'sheetStart=100', 'out=dos' + a + '.png'])
      assert.equal(r.total, 2)
      for (const n of [a, b]) assert.ok(r.rows.some(f => f.includes(Math.floor(n)) && f.includes(Math.ceil(n))))
      compruebaTira(readFileSync(r.sheet), video, r.rows, { inicio: 100 })
    }
  })

  await t.test('Una tira de cinco enteros sigue cabiendo al acumular sextos de fotograma', () => {
    let n = 0
    const frames = Array.from({ length: 25 }, (_, i) => ({ frame: i ? n += 1/6 : 0, subjects: { x: [i, 1, 2] } }))
    const tracks = pistas('sextos', 0, 4, { frames })
    assert.deepEqual(cli(['continuity', 'tracks=' + tracks, 'sheetVideo=' + video, 'out=sextos.png']).rows, [[0,1,2,3,4]])
  })

  await t.test('23,976 coincide con 24000/1001 justo a una parte por millón', () => {
    const tracks = pistas('ntsc', 0, 8, { fps: 23.976 })
    const r = cli(['continuity', 'tracks=' + tracks, 'sheetVideo=' + video, 'out=ntsc.png'])
    compruebaTira(readFileSync(r.sheet), video, r.rows)
  })

  await t.test('Si el filtro vuelve a contar desde cero, rechaza la lectura y la tira sin crear PNG', () => {
    // Dos secuencias MPEG-2 válidas con distinto tamaño. El cambio reinicia los índices de trim y select.
    for (const tam of ['160x90', '320x180'])
      ffmpeg(['-f', 'lavfi', '-i', 'color=s=' + tam + ':r=24', '-frames:v', '6', '-c:v', 'mpeg2video',
        '-threads:v', '1', '-bf', '0', join(dir, tam + '.mp4')])
    const lista = join(dir, 'lista.txt'), edit = join(dir, 'empalme.mp4')
    writeFileSync(lista, "file '160x90.mp4'\nfile '320x180.mp4'\n")
    ffmpeg(['-f', 'concat', '-i', lista, '-c', 'copy', edit])
    const tracks = pistas('montado', 0, 10, { fps: 24, width: 160, height: 90 })
    for (const args of [['video=' + edit, 'frame=2', 'count=5'], ['tracks=' + tracks, 'sheetVideo=' + edit]]) {
      assert.match(cli(['continuity', ...args, 'out=confusion.png'], 1).error, /parameters|format/i)
      assert.ok(!existsSync(join(dir, 'confusion.png')))
    }
    const error = mcp({ video: edit, frame: 2, count: 5, sheet: true })
    assert.equal(error.isError, true)
    assert.deepEqual(error.content.map(p => p.type), ['text'])
  })

  await t.test('Seis avisos separados conservan el informe completo y sólo ilustran cinco filas', () => {
    const copia = join(dir, 'larga.mp4')
    pelicula(copia, Array.from({ length: 20 }, (_, n) => 32 + 8 * n))
    const cues = [2.5,5.5,8.5,11.5,14.5,17.5].map(n => ['golpe', n - 1, n, 2])
    const tracks = pistas('seis', 0, 19, { cues })
    const r = cli(['continuity', 'tracks=' + tracks, 'sheetVideo=' + copia, 'out=cinco.png'])
    assert.equal(r.findings.length, 6)
    assert.deepEqual(r.rows, [[0,1,2,3,4], [3,4,5,6,7], [6,7,8,9,10], [9,10,11,12,13], [12,13,14,15,16]])
    compruebaTira(readFileSync(r.sheet), copia, r.rows)
  })

  await t.test('Exige la cobertura de todo el intervalo, la proporción y la cadencia sin dejar PNG', () => {
    // Los cinco fotogramas centrales sí existen en las dos copias mal alineadas.
    const tracks = pistas('intervalo', 90, 107)
    for (const [ruta, inicio, error] of [
      [tracks, 91, /start|range/i], [tracks, 89, /frame|range/i],
      [pistas('otra tasa', 90, 107, { fps: fps * (1 + 1.1e-6) }), 90, /fps|rate/i],
      [pistas('otra forma', 90, 107, { width: 513 }), 90, /aspect|ratio/i],
      [pistas('cuatro enteros', 90.5, 94.5), 90, /five|5/]
    ]) {
      const r = cli(['continuity', 'tracks=' + ruta, 'sheetVideo=' + video, 'sheetStart=' + inicio, 'out=fallo.png'], 1)
      assert.match(r.error, error)
      assert.ok(!existsSync(join(dir, 'fallo.png')))
    }
    const antes = readdirSync(dir)
    const m = mcp({ tracks, sheetVideo: video, sheetStart: 89, sheet: true })
    assert.equal(m.isError, true)
    assert.deepEqual(m.content.map(c => c.type), ['text'])
    assert.match(JSON.parse(m.content[0].text).error, /frame|range/i)
    assert.equal(mcp({ tracks, sheetVideo: video, sheetStart: 90, sheet: false }).isError, true)
    assert.deepEqual(readdirSync(dir), antes)
  })

  await t.test('Las opciones de copia sólo sirven para ilustrar pistas completas en PNG', () => {
    const tracks = pistas('opciones', 2, 12)
    const p = 'tracks=' + tracks, v = 'video=' + video, copia = 'sheetVideo=' + video, out = 'out=fallo.png'
    for (const args of [[p, out], [p, copia], [p, copia, 'out=fallo.jpg'], [p, 'sheetStart=0'], [v, copia, out],
      [p, v, copia, out], ...['sheetStart=-1', 'sheetStart=0.5', 'frame=0', 'count=5', 'region=' + zona].map(a => [p, copia, out, a])]) {
      const r = cli(['continuity', ...args], 1)
      assert.equal(r.ok, false, args.join(' '))
      assert.ok(!existsSync(join(dir, 'fallo.png')) && !existsSync(join(dir, 'fallo.jpg')))
    }
  })

  await t.test('CLI en español, ventanas de cinco en los extremos y cortes que enmarcan un destello intencionado', () => {
    const r = cli(['continuidad', 'video=' + video, 'zona=' + zona, 'cortes=[4,5]', 'sale=tira.png'])
    assert.equal(r.ok, true)
    assert.deepEqual([r.inicio, r.fin, r.muestras, r.zona], [0, 17, 18, region])
    assert.deepEqual(r.porTipo, { destello: 2 })
    assert.deepEqual(r.hallazgos.map(h => [h.tipo, h.n, h.contexto]), [['destello', 1, [0,4]], ['destello', 16, [13,17]]])
    assert.match(r.hallazgos[0].sugerencia, /fotograma|destello/i)
    assert.deepEqual(r.filas, [[0,1,2,3,4], [13,14,15,16,17]])
    assert.equal(r.tira, join(dir, 'tira.png'))
    compruebaTira(readFileSync(r.tira), video, r.filas, { zona: region })
  })

  await t.test('MCP incrusta el PNG de la selección con sus índices absolutos, incluso con TEMP enlazado', () => {
    const tipos = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'frame=pict_type',
      '-of', 'csv=p=0', video], { ...proceso, encoding: 'utf8' }).trim().split(/\r?\n/)
    assert.deepEqual([tipos[4], tipos[16]], ['B', 'B'], 'El clip debe tener destellos en fotogramas B')
    const real = join(dir, 'temporal'), enlace = join(dir, 'enlace')
    mkdirSync(real)
    symlinkSync(real, enlace, process.platform === 'win32' ? 'junction' : 'dir')
    const r = mcp({ video, frame: 3, count: 15, region, sheet: true }, enlace)
    assert.equal(r.isError, false)
    assert.deepEqual(r.content.map(x => x.type), ['text', 'image'])
    const informe = JSON.parse(r.content[0].text), imagen = r.content[1]
    assert.equal(informe.ok, true)
    assert.equal(informe.sheet, undefined)
    assert.deepEqual([informe.start, informe.end, informe.samples, informe.region], [3, 17, 15, region])
    assert.deepEqual(informe.findings.map(h => [h.kind, h.frame, h.from, h.to]), [['flash', 4, 3, 5], ['flash', 16, 15, 17]])
    for (const h of informe.findings) {
      assert.ok(Math.abs(h.seconds - h.frame * 1001 / 24000) < 1e-6)
      assert.match(h.hint, /frame|flash/i)
    }
    assert.deepEqual(informe.rows, [[3,4,5,6,7], [13,14,15,16,17]])
    assert.equal(imagen.mimeType, 'image/png')
    compruebaTira(Buffer.from(imagen.data, 'base64'), video, informe.rows, { zona: region })
    assert.deepEqual(readdirSync(real), [])
  })

  await t.test('CLI en inglés, pausa y corte compartidos en dos montajes con el mismo intervalo', () => {
    const args = ['continuity', 'video=' + montaje, 'region=' + zona, 'frame=3', 'count=15']
    const sin = cli(args)
    assert.deepEqual(sin.byKind, { freeze: 1, possible_cut: 1, flash: 1 })
    assert.deepEqual(sin.candidateCuts, [11])
    const pausa = sin.findings.find(h => h.kind === 'freeze')
    assert.deepEqual([pausa.frame, pausa.from, pausa.to], [7, 6, 8])
    const con = cli([...args, 'before=' + antes, 'cuts=[11]', 'holds=[[6,8]]'])
    assert.deepEqual(con.candidateCuts, [])
    assert.deepEqual(con.findings.map(h => [h.kind, h.frame]), [['flash', 14]])
    assert.deepEqual(con.before.findings.map(h => [h.kind, h.frame]), [['flash', 16]])
  })

  await t.test('MCP y CLI comparan rangos inclusivos desplazados sin copiar cortes, pausas ni avisos al anterior', () => {
    const r = mcp({ video: montaje, before: antes, frame: 3, count: 14, beforeRange: [5,17], region,
      cuts: [11], holds: [[6,8]], cues: [['campana',9,10,3]] })
    assert.equal(r.isError, false)
    assert.deepEqual(r.content.map(x => x.type), ['text'])
    const info = JSON.parse(r.content[0].text)
    assert.deepEqual([info.start, info.end, info.samples], [3,16,14])
    assert.deepEqual([info.before.start, info.before.end, info.before.samples], [5,17,13])
    assert.deepEqual(info.findings.map(h => [h.kind, h.frame]), [['short_lead',10], ['flash',14]])
    assert.deepEqual(info.before.byKind, { freeze: 1, possible_cut: 1, flash: 1 })
    assert.deepEqual(info.before.candidateCuts, [11])
    assert.equal(info.before.findings.find(h => h.kind === 'flash').frame, 16)
    const es = cli(['continuidad', 'video=' + montaje, 'antes=' + antes, 'n=3', 'cuantos=14', 'rangoAntes=[5,17]',
      'zona=' + zona, 'pausas=[[6,8]]', 'cortes=[11]', 'avisos=[["campana",9,10,3]]'])
    assert.deepEqual([es.antes.inicio, es.antes.fin, es.antes.muestras], [5,17,13])
    assert.deepEqual(es.porTipo, { poca_anticipacion: 1, destello: 1 })
    assert.deepEqual(es.antes.porTipo, { congelacion: 1, posible_corte: 1, destello: 1 })
  })

  await t.test('Si solo hay un salto en la versión anterior, MCP muestra cinco imágenes del montaje actual', () => {
    const r = mcp({ video, region, frame: 6, count: 5, before: antes, beforeRange: [15,17], sheet: true })
    assert.equal(r.isError, false)
    assert.deepEqual(r.content.map(x => x.type), ['text', 'image'])
    const info = JSON.parse(r.content[0].text)
    assert.deepEqual(info.findings, [])
    assert.deepEqual(info.before.findings.map(h => [h.kind, h.frame]), [['flash',16]])
    assert.deepEqual(info.rows, [[6,7,8,9,10]])
    compruebaTira(Buffer.from(r.content[1].data, 'base64'), video, info.rows, { zona: region })
  })

  await t.test('El rango de comparación requiere una película anterior y tres fotogramas como mínimo', () => {
    const r = mcp({ video, beforeRange: [15,17] })
    assert.equal(r.isError, true)
    assert.match(JSON.parse(r.content[0].text).error, /beforeRange/)
    const es = cli(['continuidad', 'video=' + video, 'antes=' + antes, 'rangoAntes=[16,17]'], 1)
    assert.match(es.error, /rangoAntes/)
  })

  await t.test('El análisis sin escena no admite la opción de sesión de las herramientas residentes', () => {
    const r = mcp({ video, session: 'prueba-retina' })
    assert.equal(r.isError, true)
    assert.match(JSON.parse(r.content[0].text).error, /unknown option.*session/i)
    const es = cli(['continuidad', 'video=' + video, 'sesion=prueba-retina'], 1)
    assert.match(es.error, /opción.*sesion/i)
  })

  await t.test('Una selección corta se analiza sin tira y falla al pedirla, sin fabricar fotogramas', () => {
    const recorte = { video, frame: 14, count: 4, region }
    assert.equal(mcp(recorte).isError, false)
    const r = mcp({ ...recorte, sheet: true })
    assert.equal(r.isError, true)
    assert.deepEqual(r.content.map(x => x.type), ['text'])
    assert.match(JSON.parse(r.content[0].text).error, /five frames|5 frames/i)
    const es = cli(['continuidad', 'video=' + video, 'n=14', 'cuantos=4', 'sale=corta.png'], 1)
    assert.match(es.error, /cinco fotogramas|5 fotogramas/i)
    assert.ok(!existsSync(join(dir, 'corta.png')))
  })

  await t.test('Rechaza usar la película como destino y conserva todas las entradas byte a byte', () => {
    assert.equal(cli(['continuity', 'video=' + video, 'out=' + video], 1).ok, false)
    for (const [ruta, copia] of [[video, original], [montaje, actual], [antes, anterior]])
      assert.ok(readFileSync(ruta).equals(copia), ruta)
  })
})
