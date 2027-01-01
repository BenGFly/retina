// Servidor MCP: cualquier agente abre una escena, la cambia y ve el resultado sin pasar por la consola.
// Habla JSON-RPC por la entrada y la salida estándar, sin dependencias. Las órdenes de escena usan retina.mjs en inglés.
//
//   { "mcpServers": { "retina": { "command": "node", "args": ["<ruta>/herramientas/mcp.mjs"] } } }
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'

const aqui = dirname(fileURLToPath(import.meta.url)), fotos = join(aqui, '..', 'salida', 'mcp'), consola = join(aqui, 'retina.mjs')
const texto = d => ({ type: 'string', description: d }), entero = d => ({ type: 'integer', description: d }), sino = d => ({ type: 'boolean', description: d })
const sesion = texto('Which open scene, when there are several')
const forma = (properties, required = []) => ({ type: 'object', properties: { ...properties, session: sesion }, required })
const calidad = { type: 'string', enum: ['draft', 'test', 'final'], description: 'draft: rough and quick. test: one clean frame. final: also merged with its neighbours, as in the finished film' }
const archivo = d => ({ ...texto(d), pattern: '\\S' })
const indice = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER }
const marca = { type: 'number', minimum: 0 } // Las pistas pueden tener subfotogramas.

const UTILES = [
  ['open', 'Load a scene on the GPU and keep it there. Do it once; every later call reuses it.', forma({ scene: texto('Compiled scene, e.g. feria (the Fair) or vela (the candle)'), width: entero('Image width in pixels, 1920 by default') }, ['scene'])],
  ['list', 'Names of the objects and materials that can be changed.', forma({})],
  ['look', 'Current values of a material, an object, or the camera and grade if neither is given.', forma({ material: texto('Material name'), object: texto('Object name') })],
  ['set', 'Change materials, objects, camera, grade, sky or fog. Changes add up and stay on top of the animation until undo. If one is wrong, none is applied and the error lists the valid fields.',
    forma({ changes: { type: 'object', description: 'For example {"material":{"wax":{"color":[0.2,0.6,0.9]}},"object":{"fuzzy":{"scale":1.3}},"camera":{"fov":20},"grade":{"exposure":0.6}}' } }, ['changes'])],
  ['undo', 'Drop every change.', forma({})],
  ['render', 'Render a frame and get the picture back. With `object` or `region` only that part is traced again. `changed` says how much the picture moved since the last time, and `approximate` warns when the rest is older than the last change.',
    forma({ frame: entero('Frame number'), object: texto('Trace only this object'), region: { type: 'array', items: { type: 'integer' }, minItems: 4, maxItems: 4, description: 'Trace only [x0,y0,x1,y1] in pixels' }, quality: calidad, full: sino('Trace everything even if an object is given'), zoom: entero('Enlarge the picture 1 to 8 times') }, ['frame'])],
  ['strip', 'Render several frames in a row and measure flicker, which a still picture cannot show. Returns a number, the worst regions, the value of the previous measurement and the frames side by side.',
    forma({ frame: entero('First frame'), count: entero('How many, 3 to 16'), object: texto('Measure only this object'), quality: calidad }, ['frame'])],
  ['continuity', 'Find motion jumps, stalls or possible cuts offline. Give projected tracks (JSON) or a local video (FFmpeg). Inspect the findings even when ok is true. No scene needed.', {
    type: 'object', additionalProperties: false,
    oneOf: [
      { required: ['video'], properties: { tracks: false, margins: false, gaps: false, matches: false, maxSpeed: false, maxAcceleration: false, sheetVideo: false, sheetStart: false, cuts: { type: 'array', items: indice },
        cues: { type: 'array', items: { type: 'array', prefixItems: [{}, marca] } } },
        allOf: [
          { if: { required: ['beforeRange'] }, then: { required: ['before'] } },
          { if: { required: ['align'] }, then: { required: ['before', 'sheet'], properties: { sheet: { const: true } } } }
        ] },
      { required: ['tracks'], properties: { video: false, frame: false, count: false, region: false, beforeRange: false, align: false },
        if: { required: ['sheet'], properties: { sheet: { const: true } } },
        then: { required: ['sheetVideo'] }, else: { properties: { sheetVideo: false, sheetStart: false } } }
    ],
    if: { required: ['sheet'], properties: { sheet: { const: true } } }, then: { properties: { count: { type: 'integer', minimum: 5 } } },
    properties: {
      tracks: archivo('File with width, height, fps and frames [{frame, subjects: {name: [x,y,diameter]}}] in pixels'),
      video: archivo('Local constant-frame-rate video'), before: archivo('Earlier file of the same kind for comparison'),
      align: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'array', items: indice, minItems: 2, maxItems: 2 },
        description: 'With before and sheet, centre two rows on each [before,current] video frame pair. Include two frames on either side.' },
      beforeRange: { type: 'array', items: indice, minItems: 2, maxItems: 2,
        description: 'Earlier video [first,last] inclusive after retiming. Cut, hold and cue markers then describe the current video only.' },
      frame: { ...indice, description: 'First video frame, zero-based' },
      count: { ...entero('Video frames to inspect'), minimum: 3, maximum: 7200 },
      region: { type: 'array', items: indice, minItems: 4, maxItems: 4, description: 'Video crop [x0,y0,x1,y1], exclusive end' },
      cuts: { type: 'array', items: marca, uniqueItems: true, description: 'First frame of each intentional shot change in increasing order' },
      holds: { type: 'array', items: { type: 'array', items: marca, minItems: 2, maxItems: 2 }, description: 'Intentional pauses [[first,last],...] inclusive' },
      cues: { type: 'array', items: { type: 'array', minItems: 4, maxItems: 4,
        prefixItems: [{ type: 'string', pattern: '\\S' }, { anyOf: [marca, { type: 'null' }] }, marca, { type: 'number', exclusiveMinimum: 0 }] },
        description: 'Timing checks [[name,visibleFrame,impactFrame,minimumLeadFrames],...]. With tracks, null as visibleFrame measures the continuous time the named point is in frame before impact.' },
      matches: { type: 'array', items: { type: 'array', minItems: 3, maxItems: 4,
        prefixItems: [{ type: 'string', pattern: '\\S' }, marca, marca, marca] },
        description: 'Match a projected point at cut−1 and cut. Use [[name,cut,maxPixels,maxScalePercent],...]. The fourth field is optional. Requires tracks and declared cuts.' },
      gaps: { type: 'array', items: { type: 'array', minItems: 3, maxItems: 3,
        prefixItems: [{ type: 'string', pattern: '\\S' }, { type: 'string', pattern: '\\S' }, { type: 'number', exclusiveMinimum: 0 }] },
        description: 'Minimum screen distance between two in-frame points [[first,second,minimumPixels],...]. Tracks only. Diameters are ignored.' },
      margins: { type: 'array', items: { type: 'array', minItems: 2, maxItems: 2,
        prefixItems: [{ type: 'string', pattern: '\\S' }, { type: 'number', minimum: 0 }] },
        description: 'Check the distance of each named point from the frame edges [[name,minimumPixels],...]. Tracks only.' },
      maxAcceleration: { type: 'number', exclusiveMinimum: 0, description: 'Limit on the change in screen velocity, in frame widths per second squared (tracks)' },
      maxSpeed: { type: 'number', exclusiveMinimum: 0, description: 'Limit in frame widths per second (tracks)' },
      limit: { ...entero('Number of findings to return'), minimum: 1, maximum: 100 },
      sheet: sino('Return a PNG contact sheet, at least five whole frames'),
      sheetVideo: archivo('Local video to illustrate track findings with sheet=true. Match the track aspect ratio and fps.'),
      sheetStart: { ...indice, description: 'Track frame shown by the first frame of sheetVideo, default 0' }
    }
  }],
  ['close', 'Close the scene and free the GPU.', forma({})],
]

const llama = args => new Promise(bien => execFile(process.execPath, [consola, ...args], { windowsHide: true, maxBuffer: 1 << 24 }, (_, sale, error) => bien((sale || error).trim())))
const plano = (o, antes = '') => Object.entries(o).flatMap(([k, v]) => v && typeof v === 'object' && !Array.isArray(v) ? plano(v, `${antes}${k}.`) : [`${antes}${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`])

class ParametrosInvalidos extends Error {}

async function continuidadMcp({ sheet = false, ...entrada }) {
  if (typeof sheet !== 'boolean') throw new ParametrosInvalidos('sheet must be a boolean')
  if (Object.hasOwn(entrada, 'out')) throw new ParametrosInvalidos('MCP returns images with sheet=true instead of out')
  if (sheet && !entrada.video && !(entrada.tracks && entrada.sheetVideo))
    throw new ParametrosInvalidos('sheet=true requires video or both tracks and sheetVideo')
  // El JSON ya está leído. Pasarlo por argv puede superar el límite de Windows con miles de marcas.
  const { continuidad } = await import('./continuidad.mjs')
  const dir = sheet && mkdtempSync(join(tmpdir(), 'retina-'))
  const foto = dir && join(dir, 'strip.png')
  try {
    if (foto) entrada.out = foto
    const respuesta = await continuidad(entrada)
    // La ruta devuelta puede ser la ruta física de un directorio temporal enlazado.
    const imagen = respuesta.ok && foto
    delete respuesta.sheet
    const text = JSON.stringify(respuesta)
    const content = [{ type: 'text', text }]
    if (imagen) content.push({ type: 'image', mimeType: 'image/png', data: readFileSync(foto).toString('base64') })
    return { content, isError: !respuesta.ok }
  } finally {
    if (foto && existsSync(foto)) unlinkSync(foto)
    if (dir) rmdirSync(dir)
  }
}

let cuantas = 0
async function usa(nombre, entrada) {
  if (nombre === 'continuity') return continuidadMcp(entrada)
  const { scene, changes, ...resto } = entrada
  if (!UTILES.some(u => u[0] === nombre)) throw new Error(`unknown tool: ${nombre}`)
  const args = [nombre, ...(scene ? [scene] : []), ...plano(changes ?? {}), ...plano(resto)], con_foto = nombre === 'render' || nombre === 'strip'
  let foto
  if (con_foto) { mkdirSync(fotos, { recursive: true }); foto = join(fotos, `${process.pid}_${cuantas++ % 32}.png`); args.push(`out=${foto}`) }
  const contesta = await llama(args); let bien = false
  try { bien = JSON.parse(contesta).ok } catch {}
  const content = [{ type: 'text', text: contesta }]
  if (bien && con_foto && existsSync(foto)) content.push({ type: 'image', mimeType: 'image/png', data: readFileSync(foto).toString('base64') })
  return { content, isError: !bien }
}

const di = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
createInterface({ input: process.stdin }).on('line', async l => {
  let m; try { m = JSON.parse(l) } catch { return di({ id: null, error: { code: -32700, message: 'not JSON' } }) }
  if (m.id === undefined) return
  try {
    if (m.method === 'initialize') di({ id: m.id, result: { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'retina', version: '0.1.0' }, instructions: 'Open a scene once, then loop: set, render only the object you changed, look at the picture, undo or keep. Use draft while exploring and strip before calling a shot finished. Run continuity offline on tracks or video.' } })
    else if (m.method === 'tools/list') di({ id: m.id, result: { tools: UTILES.map(([name, description, inputSchema]) => ({ name, description, inputSchema })) } })
    else if (m.method === 'tools/call') di({ id: m.id, result: await usa(m.params.name, m.params.arguments ?? {}) })
    else if (m.method === 'ping') di({ id: m.id, result: {} })
    else di({ id: m.id, error: { code: -32601, message: `unknown method: ${m.method}` } })
  } catch (e) { di({ id: m.id, error: { code: e instanceof ParametrosInvalidos ? -32602 : -32603, message: String(e.message ?? e) } }) }
})
