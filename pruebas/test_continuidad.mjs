// node --test pruebas/test_continuidad.mjs   (sin GPU, sin FFmpeg)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { analizaPistas, mismaCadencia } from '../herramientas/movimiento.mjs'
import { analizaVideo } from '../herramientas/planos.mjs'

test('NTSC decimal y racional en el límite de una parte por millón', () => {
  for (const n of [24, 30, 60]) {
    const exacta = n * 1000 / 1001, redondeada = n * .999
    assert.ok(mismaCadencia(exacta, redondeada) && mismaCadencia(redondeada, exacta))
    assert.ok(!mismaCadencia(exacta, redondeada - 1e-8))
  }
})

const ruta = nombre => fileURLToPath(new URL('../herramientas/' + nombre, import.meta.url))
const pistas = (lista, inicio = 0, paso = 1) => ({
  width: 1000, height: 500, fps: 24,
  frames: lista.map((valor, i) => ({ frame: inicio + i * paso, subjects: {
    'rueda azul': typeof valor === 'number' ? [valor, 100, 200] : valor
  } }))
})
const analiza = (p, o = {}) => analizaPistas(p, o).findings
const alerta = (lista, tipo, f) => assert.ok(lista.some(x => x.kind === tipo && x.frame === f), JSON.stringify(lista))

test('Desplazamiento constante, respiración y pausa larga inmóvil', () => {
  for (const p of [pistas([0, 5, 10, 15, 20]), pistas([2, 2, 2, 2]),
    pistas(Array.from({ length: 60 }, (_, i) => [120, 130, 80 + Math.cos(i * Math.PI / 12)]))])
    assert.deepEqual(analiza(p), [])
})
test('Mide la velocidad con el paso real en medios fotogramas', () => {
  const p = pistas([50, 60, 70, 80, 90], 230, .5)
  const r = analizaPistas(p, { maxSpeed: .4 })
  assert.equal(r.motion[0].maxSpeed.value, .48)
  assert.equal(r.motion[0].maxSpeed.frame, 230.5)
  assert.equal(r.findings.length, 1)
  alerta(r.findings, 'fast_motion', 230.5)
})
test('Un corte intencionado empalma el movimiento aunque cambie la escala', () => {
  const p = pistas([[300,260,150], [350,260,160], [420,255,380], [500,255,400]], 400)
  alerta(analiza(p), 'scale_jump', 402)
  assert.deepEqual(analiza(p, { cuts: [402] }), [])
})
test('Revisa el eje cuando cambia el sentido en un encuadre similar', () => {
  const p = pistas([[440,250,220], [480,250,220], [520,250,240], [480,250,240]], 46)
  alerta(analiza(p, { cuts: [48] }), 'axis_change', 48)
  p.frames[2].subjects['rueda azul'][2] = 460
  alerta(analiza(p, { cuts: [48] }), 'scale_jump', 49)
  p.frames[3].subjects['rueda azul'][2] = 460
  assert.deepEqual(analiza(p, { cuts: [48] }), [])
})
test('Una pose salta y vuelve. Un rebote sostenido conserva su sentido', () => {
  const p = pistas([[500,200,120], [510,205,120], [510,280,120], [520,210,120]], 210)
  alerta(analiza(p), 'pose_pop', 212)
  assert.deepEqual(analiza(pistas([10, 25, 40, 54, 41, 28, 16, 5])), [])
})
test('Recuperación tras un subfotograma mal interpolado', () => {
  alerta(analiza(pistas([100,108,116,117,96,142,150,158], 997, .5)), 'pose_pop', 999)
})
test('Las pausas declaradas permiten repetir y siguen detectando un salto de escala', () => {
  const p = pistas([30, 40, 40, 40, 40, 50])
  alerta(analiza(p), 'freeze', 2)
  assert.deepEqual(analiza(p, { holds: [[1, 4]] }), [])
  p.frames[2].subjects['rueda azul'][2] = 240
  alerta(analiza(p, { holds: [[1, 4]] }), 'scale_jump', 2)
})
test('Animación a doses y ausencias explícitas de un objeto', () => {
  assert.deepEqual(analiza(pistas([400,400,440,440,480,480,520,520])), [])
  assert.deepEqual(analiza(pistas([10,12,null,600,602])), [])
})
test('Un arranque demasiado rápido y un impacto sin anticipación son revisables por separado', () => {
  const p = pistas([200,210,390,580,590], 100)
  const h = analiza(p, { cues: [['aro', 100, 104, 8]] })
  alerta(h, 'position_jump', 102)
  alerta(h, 'short_lead', 104)
  assert.equal(h.find(x => x.kind === 'short_lead').value, 4)
})
test('Rechaza un candidato incompleto o inválido', () => {
  for (const p of [pistas([]), pistas([0,1]), pistas([null,null,null]), pistas([null,2,null]), pistas([1,2,3],0,2),
    pistas([10,20,[1,2,0]]), pistas([10,20,[1,2,NaN]]), pistas([0,1,2],0,0)])
    assert.throws(() => analiza(p))
  for (const o of [{holds:[[10,8]]}, {cuts:[1,1]}, {cuts:[1.5]}, {cues:[['impacto',0,4,0]]}])
    assert.throws(() => analiza(pistas([1,2,3,4,5]), o))
})

test('Una pose espuria entre dos tramos inmóviles deja una sola señal de retorno', () => {
  const golpe = pistas([40,40,40,100,40,40,40], 1121)
  assert.deepEqual(analiza(golpe).map(h => [h.kind,h.frame]), [['pose_pop',1124]])
  assert.deepEqual(analiza(golpe, {cuts:[1124,1125]}), [])
  assert.deepEqual(analiza(pistas([0,5,5,10,10,15,15,20])), [])
  assert.deepEqual(analiza(pistas([0,0,45,45,90,90,135,135])), [])
})

test('Un límite sostenido indica cuándo empieza y dónde alcanza el máximo', () => {
  const h = analiza(pistas([0,10,30,65,123,143,150], 337), {maxSpeed:.4})
  const p = h.filter(x => x.kind === 'fast_motion')
  assert.equal(p.length, 1)
  assert.deepEqual([p[0].from,p[0].frame,p[0].peakFrame,p[0].to], [338,339,341,342])
  assert.equal(p[0].value, 58 / 1000 * 24)
})

test('Unidades, tiempos y campos válidos, sin resultados infinitos ni avisos ignorados', () => {
  const p = pistas([1,2,3])
  for (const mal of [pistas([0,1e308,2]), pistas([[0,1,1e-310],2,3]), {...p, cutes:[1]},
    {...p, fps:1e-319}, {...p, frames:[p.frames[0],p.frames[1],{frame:1, subjects:{x:[0,1,1]}}]}])
    assert.throws(() => analiza(mal))
})

const fondo = gris => Buffer.alloc(160 * 90, gris)
const video = (imagenes, opciones = {}) => analizaVideo({ inicio: 7, ancho: 1920, alto: 1080, fps: 24, imagenes }, opciones).findings
test('A B A de un fotograma y corte duro sostenido con los mismos valores', () => {
  const a = fondo(16), b = fondo(110)
  const h = video([a,a,b,a,a])
  assert.equal(h.length, 1)
  alerta(h, 'flash', 9)
  alerta(video([a,a,b,b,b]), 'possible_cut', 9)
  assert.deepEqual(video([a,a,b,b,b], { cuts:[9] }), [])
})
test('Ningún supuesto flash atraviesa un corte declarado', () => {
  const a = fondo(20), b = fondo(170)
  assert.deepEqual(video([a,a,b,a,a], { cuts:[9,10] }), [])
})
test('Panorámica coherente y pausa de imagen entre dos cambios', () => {
  const patron = dx => Buffer.from(fondo(0).map((_, i) => ((i % 160 + dx) * 55 + Math.floor(i / 160) * 31) % 251))
  const a = patron(0), b = patron(17)
  assert.deepEqual(video([a,a,b,b,b]), [])
  alerta(video([0,6,6,6,12].map(fondo)), 'freeze', 9)
})

test('Una pausa más larga no justifica un duplicado suelto a su lado', () => {
  const x = [20,26,26,26,32,32,38]
  for (const [tramo, hold, f] of [[x,[1,3],5], [x.slice().reverse(),[3,5],2]]) {
    const h = analiza(pistas(tramo), { holds:[hold] })
    assert.deepEqual(h.map(p => [p.kind,p.frame]), [['freeze',f]])
    const l = video(tramo.map(fondo), { holds:[hold.map(i => i + 7)] })
    assert.deepEqual(l.map(p => [p.kind,p.frame]), [['freeze',f + 7]])
  }
})

test('Un retroceso aislado también cuenta tras un corte o una reaparición', () => {
  for (const [x, cuts] of [[[300,400,460,400,400],[1]], [[null,400,460,400,400],[]], [[400,400,460,400,300],[4]]])
    alerta(analiza(pistas(x), { cuts }), 'pose_pop', 2)
  assert.deepEqual(analiza(pistas([200,400,460,400,400]), { cuts:[1,3] }), [])
})

test('Un límite exacto no provoca falsas alarmas ni tapa un pico', () => {
  const hd = x => ({ ...pistas(x), width:1920 })
  assert.deepEqual(analiza(hd([0,48,96,144]), { maxSpeed:.6 }), [])
  alerta(analiza(hd([0,48,96.001,144]), { maxSpeed:.6 }), 'fast_motion', 2)
  for (const d of [191,192,193])
    alerta(analiza(hd([300,310,310+d,320+d])), d > 192 ? 'position_jump' : 'speed_spike', 2)
})

test('Dos pausas largas juntas no forman una cadencia, aunque duren lo mismo', () => {
  const x = [40,46,52,...Array(12).fill(58),...Array(12).fill(64),70,76,82]
  const h = analiza(pistas(x), { holds:[[3,14]] })
  assert.deepEqual(h.map(p => [p.kind,p.from,p.to]), [['freeze',15,26]])
  const l = video(x.map(fondo), { holds:[[10,21]] })
  assert.deepEqual(l.map(p => [p.kind,p.from,p.to]), [['freeze',22,33]])
})
test('El umbral respeta los decimales de la imagen y la duración del gesto', () => {
  const recta = Array.from({length:100}, (_,i) => 800 + 19.2*i)
  const con = { maxSpeed:.24, cues:[['suelo',57.1,65.1,8]] }
  const hd = { ...pistas(recta), width:1920 }
  assert.deepEqual(analiza(hd, con), [])
  hd.frames[3].subjects['rueda azul'][0] += .001
  con.cues[0][2] -= .001
  const h = analiza(hd,con)
  alerta(h,'fast_motion',3)
  alerta(h,'short_lead',con.cues[0][2])
})
test('Revisa el salto que bordea una pausa intencionada en los dos sentidos', () => {
  const x = [300,302,304,380,380,380,380,380,382,384]
  alerta(analiza(pistas(x), { holds:[[3,7]] }), 'speed_spike', 3)
  alerta(analiza(pistas(x.reverse()), { holds:[[2,6]] }), 'speed_spike', 7)
  assert.deepEqual(analiza(pistas([10,10,86,86,162,162,238,238])), [])
})

function llama(archivo, args, input) {
  const r = spawnSync(process.execPath, [ruta(archivo), ...args], { input, encoding: 'utf8', windowsHide: true })
  assert.equal(r.stderr, '')
  assert.equal(r.stdout.trim().split('\n').length, 1)
  return [r.status, JSON.parse(r.stdout)]
}
test('CLI bilingüe, comparación, resultados acotados, sin escena residente', t => {
  const dir = mkdtempSync(join(tmpdir(), 'retina pruebas '))
  const a = join(dir,'bien.json'), b = join(dir,'antes.json')
  writeFileSync(a, JSON.stringify(pistas([10,20,30,40,50,60])))
  writeFileSync(b, JSON.stringify(pistas([10,20,220,40,50,60])))
  t.after(() => { unlinkSync(a); unlinkSync(b); rmdirSync(dir) })
  const [, aviso] = llama('retina.mjs', [JSON.stringify({command:'continuity',tracks:a,limit:1,
    cues:[['suelo',0,2,3],['latón',3,3,3],['poste',1,2,2]]})])
  assert.equal(aviso.findings[0].subject, 'latón')
  assert.equal(aviso.omitted, 2)
  const [, justo] = llama('retina.mjs', ['continuity','tracks=' + a,'maxSpeed=0.23999999'])
  assert.ok(justo.findings[0].value > justo.findings[0].threshold)
  const [estado, r] = llama('retina.mjs', ['continuity', 'tracks=' + a, 'before=' + b, 'limit=1'])
  assert.equal(estado, 0)
  assert.equal(r.ok, true)
  assert.equal(r.total, 0)
  assert.ok(r.before.omitted >= 1)
  assert.equal(r.before.findings.length, 1)
  const [codigo, s] = llama('retina.mjs', [JSON.stringify({ orden:'continuidad', pistas:b })])
  assert.equal(codigo, 0)
  assert.equal(s.hallazgos[0].tipo,'salto_pose')
  assert.equal(s.hallazgos[0].sujeto, 'rueda azul')
  const mensaje = { jsonrpc:'2.0', id:1, method:'tools/call', params:{ name:'continuity', arguments:{ tracks:b } } }
  const [, rpc] = llama('mcp.mjs', [], JSON.stringify(mensaje) + '\n')
  assert.equal(rpc.result.isError,false)
  assert.equal(JSON.parse(rpc.result.content[0].text).total, s.total)
})
test('Errores de CLI en una sola línea, salida distinta de cero', () => {
  for (const args of [['continuidad'],['continuity','video=https://example.com/film.mp4'],['continuity','video=x','tracks=y'],
    ['continuity','tracks=x','frame=4'],['continuity','tracks=a','typo=true'],['continuity','video=x','video=y'],['{']]) {
    const [codigo, r] = llama('retina.mjs', args)
    assert.equal(codigo, 1)
    assert.equal(r.ok, false)
    assert.ok(r.error)
  }
})
