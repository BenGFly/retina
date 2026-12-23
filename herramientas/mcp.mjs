// Servidor MCP: cualquier agente abre una escena, la cambia y ve el resultado sin pasar por la consola.
// Habla JSON-RPC por la entrada y la salida estándar, sin dependencias. Por dentro usa retina.mjs en inglés.
//
//   { "mcpServers": { "retina": { "command": "node", "args": ["<ruta>/herramientas/mcp.mjs"] } } }
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'

const aqui = dirname(fileURLToPath(import.meta.url)), fotos = join(aqui, '..', 'salida', 'mcp'), consola = join(aqui, 'retina.mjs')
const texto = d => ({ type: 'string', description: d }), entero = d => ({ type: 'integer', description: d }), sino = d => ({ type: 'boolean', description: d })
const sesion = texto('Which open scene, when there are several')
const forma = (properties, required = []) => ({ type: 'object', properties: { ...properties, session: sesion }, required })
const calidad = { type: 'string', enum: ['draft', 'test', 'final'], description: 'draft: rough and quick. test: one clean frame. final: also merged with its neighbours, as in the finished film' }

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
  ['close', 'Close the scene and free the GPU.', forma({})],
]

const llama = args => new Promise(bien => execFile(process.execPath, [consola, ...args], { windowsHide: true, maxBuffer: 1 << 24 }, (_, sale, error) => bien((sale || error).trim())))
const plano = (o, antes = '') => Object.entries(o).flatMap(([k, v]) => v && typeof v === 'object' && !Array.isArray(v) ? plano(v, `${antes}${k}.`) : [`${antes}${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`])

let cuantas = 0
async function usa(nombre, { scene, changes, ...resto }) {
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
    if (m.method === 'initialize') di({ id: m.id, result: { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'retina', version: '0.1.0' }, instructions: 'Open a scene once, then loop: set, render only the object you changed, look at the picture, undo or keep. Use draft while exploring and strip before calling a shot finished.' } })
    else if (m.method === 'tools/list') di({ id: m.id, result: { tools: UTILES.map(([name, description, inputSchema]) => ({ name, description, inputSchema })) } })
    else if (m.method === 'tools/call') di({ id: m.id, result: await usa(m.params.name, m.params.arguments ?? {}) })
    else if (m.method === 'ping') di({ id: m.id, result: {} })
    else di({ id: m.id, error: { code: -32601, message: `unknown method: ${m.method}` } })
  } catch (e) { di({ id: m.id, error: { code: -32603, message: String(e.message ?? e) } }) }
})
