// Las órdenes de retina.mjs en inglés. Si la orden llega en inglés, los nombres y la respuesta también van en inglés.
//   node herramientas/retina.mjs open feria
//   node herramientas/retina.mjs set material.fur.color=[0.2,0.8,0.9]
//   node herramientas/retina.mjs render frame=95 object=fuzzy out=a.png quality=draft
const ORDENES = { open: 'abre', sessions: 'abiertas', list: 'lista', look: 'mira', set: 'cambia', undo: 'deshaz', render: 'imagen', strip: 'tira', save: 'guarda', load: 'recupera', close: 'cierra' }
const CLAVES = {
  frame: 'n', count: 'cuantos', out: 'sale', from: 'de', object: 'objeto', region: 'zona', quality: 'calidad', full: 'entera', zoom: 'amplia', session: 'sesion', width: 'ancho', height: 'alto', dir: 'en',
  steps: 'instantes', samples: 'muestras', glass_samples: 'cristal', stabilize: 'estabiliza', camera: 'camara', grade: 'revelado', sky: 'cielo', fog: 'bruma',
  color: 'base', color2: 'base2', emission: 'emision', reach: 'alcance', cloth: 'tela', roughness: 'rugosidad', translucency: 'translucido', glass: 'cristal', opacity: 'opacidad', cutoff: 'corte', coat: 'barniz', coat_roughness: 'barniz_rugosidad',
  cloth_roughness: 'tela_rugosidad', bump: 'relieve', scale: 'escala', in_view: 'a_la_vista', normal_scale: 'escala_normal', thin: 'fino', flame: 'llama', no_shadow: 'sin_sombra', pattern: 'patron',
  on_camera: 'en_camara', casts_shadow: 'da_sombra', move: 'mueve', rotate: 'gira', eye: 'ojo', target: 'mira', roll: 'giro', lens: 'lente', focus: 'foco', near: 'cerca', shift_x: 'desvio_x', shift_y: 'desvio_y', exposure: 'exposicion', contrast: 'contraste', saturation: 'saturacion', bloom: 'resplandor', vignette: 'vineta', grain: 'grano', tint: 'tinte', fade: 'fundido',
  zenith: 'cenit', horizon: 'horizonte', ground: 'suelo', curve: 'curva', stars: 'estrellas', sun: 'sol', sun_light: 'luz_sol', sun_radius: 'radio_sol', sun_in_glass: 'sol_en_cristal', density: 'densidad',
}
const NOMBRES = {
  fuzzy: 'pompon', fur: 'pelo_pompon', caterpillar: 'oruga', caterpillar_skin: 'piel_oruga', marble: 'canica', marble_glass: 'vidrio_canica', bubble: 'pompa', spinning_top: 'peonza', lantern: 'farolillo', ribbon: 'cinta', silk: 'seda', petals: 'petalos',
  brass: 'laton', wood: 'madera', plate: 'plato', body: 'cuerpo', wick: 'mecha', fire: 'fuego', velvet: 'terciopelo', cotton: 'algodon', paper: 'papel', black: 'negro', eyes: 'ojo', mouth: 'boca', firefly: 'bicho', gold_thread: 'hilo_oro',
  bulbs: 'bombillas', candle: 'vela', wax: 'cera', flask: 'frasco', flask_glass: 'vidrio', books: 'libros', table: 'mesa', mat: 'tapete', fringe: 'flecos', enamel: 'esmalte', draft: 'boceto', test: 'prueba',
}
// Solo salen en las respuestas
const RESPUESTAS = {
  ready: 'listo', gpu: 'grafica', changes: 'cambios', removed: 'quitados', changed: 'cambia', mean: 'media', max: 'maximo', touched: 'tocados', where: 'donde', also_open: 'abiertas_ademas', approximate: 'aproximada', whole_frames: 'enteros', patches: 'trozos', rescued: 'rescatados', queue_ms: 'cola_ms', trace_ms: 'trazado_ms', total_ms: 'todo_ms',
  objects: 'objetos', materials: 'materiales', names: 'nombres', unnamed: 'sin_nombre', load_ms: 'carga_ms', triangles: 'triangulos', strands: 'hebras', parts: 'piezas', position: 'sitio', flicker: 'temblor', before: 'antes', worst: 'peores', already_open: 'ya_estaba',
}
const gira = o => Object.fromEntries(Object.entries(o).map(([a, b]) => [b, a]))
const claves_en = { ...gira(CLAVES), ...gira(RESPUESTAS) }, nombres_en = gira(NOMBRES)

export const es_ingles = orden => orden in ORDENES
export const orden_es = orden => ORDENES[orden]
export const camino_es = t => CLAVES[t] ?? NOMBRES[t] ?? t
export const valor_es = (clave, v) => ['objeto', 'material', 'calidad'].includes(clave) && typeof v === 'string' ? NOMBRES[v] ?? v : v
const palabra = t => claves_en[t] ?? nombres_en[t] ?? t, lista_en = t => t.split(', ').map(x => { const [a, ...b] = x.split(' '); return [palabra(a), ...b].join(' ') }).join(', ').replace('en metros', 'in metres').replace('en grados', 'in degrees')
// Los errores que un agente puede arreglar por su cuenta. Los demás salen como los da el motor
const ERRORES = [
  [/^«(.+)» no existe o no lleva (\d+) números\. Hay: (.+)$/, (_, c, n, h) => `"${palabra(c)}" does not exist or does not take ${n} number(s). Valid fields: ${lista_en(h)}`],
  [/^no hay ningún (\S+) llamado «(.+?)».*$/, (_, q, n) => `there is no ${palabra(q)} called "${palabra(n)}". Use list to see the names`],
  [/^no sé cambiar «(.+)»\. Hay: (.+)$/, (_, q, h) => `cannot change "${palabra(q)}". Valid: ${lista_en(h)}`],
  [/^«(.+)» no sale en el fotograma (\d+)$/, (_, q, n) => `"${palabra(q)}" is not visible in frame ${n}`],
  [/^«(.+)» no admite «(.+)»$/, (_, c, n) => `"${palabra(c)}" does not accept "${palabra(n)}"`],
  [/^«(.+)» espera (.+)$/, (_, c) => `"${palabra(c)}" takes one number, three numbers or true/false`],
  [/^«(.+)» no puede pasar de (\d+)$/, (_, c, m) => `"${c === 'cristal' ? 'glass_samples' : palabra(c)}" cannot be more than ${m}`],
  [/^demasiadas muestras por píxel.*$/, () => 'too many samples per pixel. Lower steps, samples or glass_samples'],
  [/^no hay nada abierto.*$/, () => 'no scene is open: use open <film>'],
]
const error_en = t => { for (const [r, f] of ERRORES) if (r.test(t)) return t.replace(r, f); return t }
export const respuesta_en = v => Array.isArray(v) ? v.map(respuesta_en) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k === 'alto' && 'temblor' in v ? 'high' : claves_en[k] ?? k, k === 'error' ? error_en(x) : respuesta_en(x)])) : typeof v === 'string' ? nombres_en[v] ?? v : v
