// node --test pruebas/test_alinear.mjs  (CPU, Node, FFmpeg y ffprobe)
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const falta = ['ffmpeg', 'ffprobe'].find(p => spawnSync(p, ['-version'], { windowsHide: true }).error?.code === 'ENOENT')
const proceso = { windowsHide: true, timeout: 30000, maxBuffer: 4 * 1024 ** 2 }
const ffmpeg = (args, input) => execFileSync('ffmpeg', ['-nostdin', '-v', 'error', ...args], { ...proceso, input })
const region = [128, 0, 256, 72], rgb = ['-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1']
const ventana = n => [n - 2, n - 1, n, n + 1, n + 2]

// Izquierda: parpadeo neutro para delatar si se pierde `region`. Derecha: luma única y croma opuesto por vídeo.
function pelicula(ruta, niveles, [u, v]) {
  const area = 256 * 72
  const imagenes = niveles.map((nivel, n) => {
    const b = Buffer.alloc(area * 3 / 2, nivel)
    for (let y = 0; y < 72; y++) b.fill(n % 2 ? 40 : 210, y * 256, y * 256 + 128)
    for (let y = 0; y < 36; y++) {
      const pu = area + y * 128, pv = pu + area / 4
      b.fill(128, pu, pu + 64).fill(u, pu + 64, pu + 128)
      b.fill(128, pv, pv + 64).fill(v, pv + 64, pv + 128)
    }
    return b
  })
  ffmpeg(['-f', 'rawvideo', '-s', '256x72', '-pix_fmt', 'yuv420p', '-r', '24000/1001', '-i', 'pipe:0',
    '-c:v', 'mpeg4', '-threads', '1', '-bf', '2', '-g', '6', '-q:v', '2', ruta], Buffer.concat(imagenes))
  return ffmpeg(['-i', ruta, '-fps_mode', 'passthrough', ...rgb])
}

function compruebaAlineada(png, refs, filasAntes, filasActual, zona) {
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a')
  assert.equal(filasAntes.length, filasActual.length)
  const filas = filasAntes.flatMap((a, i) => [[0, a], [1, filasActual[i]]])
  const ancho = png.readUInt32BE(16), alto = png.readUInt32BE(20), tira = ffmpeg(['-i', 'pipe:0', ...rgb], png)
  const celda = ancho / 5, fila = alto / filas.length
  assert.ok(Number.isInteger(celda) && Number.isInteger(fila))
  for (const [y, [fuente, indices]] of filas.entries()) for (const [x, n] of indices.entries()) {
    for (const px of zona ? [160, 224] : [64, 192]) {
      const fraccion = zona ? (px - zona[0]) / (zona[2] - zona[0]) : px / 256
      const a = 3 * ((72 * n + 36) * 256 + px)
      const b = 3 * ((fila * y + Math.floor(fila / 2)) * ancho + celda * x + Math.floor(celda * fraccion))
      for (let c = 0; c < 3; c++)
        assert.ok(Math.abs(refs[fuente][a + c] - tira[b + c]) <= 2, `Fila ${y} (${fuente ? 'actual' : 'antes'}) fotograma ${n}`)
      if (px >= 128)
        assert.ok(fuente === 0 ? tira[b] > tira[b + 2] + 60 : tira[b + 2] > tira[b] + 60, `Vídeo cruzado en fila ${y}`)
    }
  }
}

function ejecuta(cwd, archivo, args, estado, input) {
  const ruta = fileURLToPath(new URL('../herramientas/' + archivo, import.meta.url))
  const r = spawnSync(process.execPath, [ruta, ...args], { ...proceso, cwd, input, encoding: 'utf8' })
  assert.ifError(r.error); assert.equal(r.stderr, '')
  assert.equal(r.status, estado, r.stdout.slice(0, 1000))
  assert.equal(r.stdout.trim().split('\n').length, 1)
  return JSON.parse(r.stdout)
}
const peticion = (dir, method, params) => {
  const r = ejecuta(dir, 'mcp.mjs', [], 0, JSON.stringify({ jsonrpc: '2.0', id: 7, method, params }) + '\n')
  assert.deepEqual([r.jsonrpc, r.id], ['2.0', 7])
  return r
}

test('Alinear tiras de comparación en vídeo', { skip: falta && 'Falta ' + falta }, async t => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'retina alinear ')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const viejo = join(dir, 'viejo.mp4'), actual = join(dir, 'actual.mp4'), pistas = join(dir, 'pistas.json')
  const refs = [
    pelicula(viejo, Array.from({ length: 16 }, (_, n) => n === 5 ? 230 : 40 + 8 * n), [80, 180]),
    pelicula(actual, Array.from({ length: 16 }, (_, n) => n === 9 ? 230 : 44 + 8 * n), [180, 80])
  ]
  writeFileSync(pistas, JSON.stringify({ width: 256, height: 72, fps: 24000 / 1001,
    frames: Array.from({ length: 12 }, (_, frame) => ({ frame, subjects: { a: [40 + frame * 4, 36, 20] } })) }))
  const cli = (args, estado = 0) => ejecuta(dir, 'retina.mjs', args, estado), zona = JSON.stringify(region)

  await t.test('CLI en inglés con 1 a 3 pares en orden pedido, con y sin región, sin alterar detección', () => {
    const base = cli(['continuity', 'video=' + actual, 'before=' + viejo, 'region=' + zona])
    assert.deepEqual(base.findings.map(h => [h.kind, h.frame]), [['flash', 9]])
    assert.deepEqual(base.before.findings.map(h => [h.kind, h.frame]), [['flash', 5]])
    for (const [nombre, pares] of [['uno.png', [[4, 7]]], ['dos.png', [[4, 7], [10, 12]]], ['tres.png', [[13, 2], [4, 7], [10, 12]]]]) {
      const filasAntes = pares.map(([a]) => ventana(a)), filasActual = pares.map(([, b]) => ventana(b))
      const r = cli(['continuity', 'video=' + actual, 'before=' + viejo, 'region=' + zona, 'align=' + JSON.stringify(pares), 'out=' + nombre])
      assert.deepEqual(r, { ...base, before: { ...base.before, rows: filasAntes }, rows: filasActual, sheet: join(dir, nombre) })
      compruebaAlineada(readFileSync(r.sheet), refs, filasAntes, filasActual, region)
    }
    const completa = cli(['continuity', 'video=' + actual, 'before=' + viejo, 'align=[[4,7]]', 'out=completa.png'])
    compruebaAlineada(readFileSync(completa.sheet), refs, [ventana(4)], [ventana(7)])
  })

  await t.test('Comparación desfasada en castellano y por MCP con sheet:true', () => {
    const pares = [[13, 5], [6, 11]]
    const filasAntes = pares.map(([a]) => ventana(a)), filasActual = pares.map(([, b]) => ventana(b))
    const baseEs = cli(['continuidad', 'video=' + actual, 'antes=' + viejo, 'n=3', 'cuantos=11', 'rangoAntes=[4,15]', 'zona=' + zona])
    const es = cli(['continuidad', 'video=' + actual, 'antes=' + viejo, 'n=3', 'cuantos=11', 'rangoAntes=[4,15]', 'zona=' + zona,
      'alinear=' + JSON.stringify(pares), 'sale=desfase.png'])
    assert.deepEqual(es, { ...baseEs, antes: { ...baseEs.antes, filas: filasAntes }, filas: filasActual, tira: join(dir, 'desfase.png') })
    compruebaAlineada(readFileSync(es.tira), refs, filasAntes, filasActual, region)

    const esquema = peticion(dir, 'tools/list').result.tools.find(u => u.name === 'continuity').inputSchema
    assert.equal(esquema.properties.align.type, 'array')
    const video = esquema.oneOf.find(r => r.required.includes('video'))
    const dependencia = video.allOf.find(r => r.if.required.includes('align'))
    assert.deepEqual(dependencia.then.required, ['before', 'sheet'])
    assert.equal(dependencia.then.properties.sheet.const, true)
    assert.equal(esquema.oneOf.find(r => r.required.includes('tracks')).properties.align, false)
    const baseEn = cli(['continuity', 'video=' + actual, 'before=' + viejo, 'frame=3', 'count=11', 'beforeRange=[4,15]', 'region=' + zona])
    const archivos = readdirSync(dir)
    const m = peticion(dir, 'tools/call', { name: 'continuity', arguments: {
      video: actual, before: viejo, frame: 3, count: 11, beforeRange: [4, 15], region, align: pares, sheet: true
    } }).result
    assert.deepEqual([m.isError, m.content.map(c => c.type), m.content[1].mimeType], [false, ['text', 'image'], 'image/png'])
    assert.deepEqual(JSON.parse(m.content[0].text), { ...baseEn, before: { ...baseEn.before, rows: filasAntes }, rows: filasActual })
    const pngMcp = Buffer.from(m.content[1].data, 'base64')
    compruebaAlineada(pngMcp, refs, filasAntes, filasActual, region)
    assert.deepEqual(pngMcp, readFileSync(es.tira))
    assert.deepEqual(readdirSync(dir), archivos)
  })

  await t.test('Rechaza fuera de tramo, sobrescritura y entradas inválidas en CLI y MCP sin crear PNG', () => {
    const sinVideos = cli(['continuity', 'video=missing.mp4', 'before=missing2.mp4',
      'frame=8', 'count=9', 'beforeRange=[2,10]', 'align=[[9,10]]', 'out=mal.png'], 1)
    assert.match(sinVideos.error, /both sides of frame 9/)
    const ocupado = join(dir, 'ocupado.png')
    writeFileSync(ocupado, 'conservar')
    assert.equal(cli(['continuity', 'video=' + actual, 'before=' + viejo, 'align=[[4,7]]', 'out=' + ocupado], 1).ok, false)
    assert.equal(readFileSync(ocupado, 'utf8'), 'conservar')

    const v = 'video=' + actual, b = 'before=' + viejo, o = 'out=mal.png'
    for (const args of [
      [v, 'align=[[4,7]]', o], [v, b, 'align=[[4,7]]'], [v, b, 'align=[[4,7]]', 'out=mal.jpg'],
      ['tracks=' + pistas, 'before=' + pistas, 'sheetVideo=' + actual, 'align=[[4,7]]', o],
      ...['[]', '[[4,4],[5,5],[6,6],[7,7]]', '[4,7]', '[[4]]', '[[4,7,8]]', '[[4.5,7]]', '[[-1,7]]', '[[4,"7"]]',
        '[[9007199254740992,7]]', '"x"', '[[1,7]]', '[[14,7]]', '[[4,1]]', '[[4,14]]'].map(a => [v, b, 'align=' + a, o]),
      ...['[[5,7]]', '[[14,7]]', '[[7,4]]', '[[7,12]]'].map(a => [v, b, 'frame=3', 'count=11', 'beforeRange=[4,15]', 'align=' + a, o]),
      [v, b, 'beforeRange=[5,8]', 'align=[[6,7]]', o]
    ]) {
      assert.equal(cli(['continuity', ...args], 1).ok, false, args.join(' '))
      assert.ok(!existsSync(join(dir, 'mal.png')) && !existsSync(join(dir, 'mal.jpg')))
    }
    assert.equal(cli(['continuidad', v, 'antes=' + viejo, 'alinear=[]', 'sale=mal.png'], 1).ok, false)
    assert.ok(!existsSync(join(dir, 'mal.png')))

    for (const args of [
      { video: actual, before: viejo, align: [[4, 7]] }, { video: actual, before: viejo, align: [[4, 7]], sheet: false },
      { video: actual, align: [[4, 7]], sheet: true }, { video: actual, before: viejo, align: [], sheet: true },
      { video: actual, before: viejo, beforeRange: [4, 15], align: [[5, 7]], sheet: true },
      { tracks: pistas, before: pistas, sheetVideo: actual, align: [[4, 7]], sheet: true }
    ]) {
      const r = peticion(dir, 'tools/call', { name: 'continuity', arguments: args })
      assert.ok(r.error?.code === -32602 || (r.result?.isError && r.result.content.length === 1 && !JSON.parse(r.result.content[0].text).ok))
    }
  })
})
