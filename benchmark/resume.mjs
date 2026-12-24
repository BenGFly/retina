// Lee benchmark/datos y escribe benchmark/RESULTADOS.md y benchmark/resultados.json. Todo sale de los datos medidos.
import { readFileSync, writeFileSync, statSync, readdirSync, existsSync } from 'node:fs';
const D = 'benchmark/datos/', lee = f => existsSync(D + f) ? readFileSync(D + f, 'utf8') : null, mb = b => b / 1048576;
const mediana = v => { const s = [...v].sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const peso = f => { const s = statSync(f); return s.isDirectory() ? readdirSync(f).reduce((a, x) => a + peso(f + '/' + x), 0) : s.size; };
// Cada tanda tiene que estar entera y medida igual; si no, no se publica nada.
const TANDAS = { plano: [140, 'Cam03'], cara: [340, 'Cam06'] }, N = 12, MUESTRAS = 64, TAM = '2592x1080';
const exige = (f, bien, que) => { if (!bien) throw new Error(`${f}: ${que}`); };
const seguidos = (f, v, k) => exige(f, v.length === N && v.every((x, i) => x === TANDAS[k][0] + i), `se esperaban los fotogramas ${TANDAS[k][0]}-${TANDAS[k][0] + N - 1} y hay ${v.join(',')}`);
// Cycles: [fotograma, ms en total, ms de render, aparato, muestras, bytes]. El primero prepara la escena desde cero y se cuenta aparte.
const cycles = (v, k) => {
  const f = `cycles_${v}_${k}.txt`, t = lee(f); if (!t) return null;
  const m = t.match(/RESULT (\[.*\])/); exige(f, m && !/^(first_)?error/m.test(t), 'la medición falló'); const r = JSON.parse(m[1]);
  seguidos(f, r.map(x => x[0]), k); exige(f, r.every(x => x[4] === MUESTRAS), `medido con ${r[0][4]} muestras, no con ${MUESTRAS}`); exige(f, r.every(x => x[3] === 'OPTIX'), 'no usó la gráfica');
  const abrir = lee(`cycles_${v}_abrir.txt`);
  return { n: N - 1, s: mediana(r.slice(1).map(x => x[1])) / 1000, primero: r[0][1] / 1000, cargar: abrir ? +abrir / 1000 : null, png: r.map(x => mb(x[5])), aparato: r[0][3] };
};
const retina = (f, k, muestras = MUESTRAS) => {
  const t = lee(f); if (!t) return null; const F = t.split('\n').filter(l => /^F\d/.test(l)), cab = t.split('\n')[0], col = q => F.map(l => +l.match(new RegExp(q + ' ([\\d.]+)'))[1]);
  seguidos(f, F.map(l => +l.match(/^F(\d+)/)[1]), k); exige(f, cab.includes(TAM) && cab.includes(`${muestras} muestras`), `cabecera inesperada: ${cab}`);
  const m = mem(f.replace('.txt', '_memoria.json')); exige(f, m && m.salida === 0, 'el programa no terminó bien');
  return { n: N - 1, muestras, s: mediana(col('todo').slice(1)) / 1000, primero: col('todo')[0] / 1000, traza: mediana(col('trazado').slice(1)) / 1000, limpia: mediana(col('limpieza').slice(1)) / 1000, cargar: (+t.match(/leer (\d+)/)[1] + +t.match(/subir (\d+)/)[1]) / 1000, cab, mem: m };
};
const mem = f => { const t = lee(f); return t ? JSON.parse(t) : null; };
const maximos = v => v.reduce((a, b) => Object.fromEntries(Object.keys(a).map(k => [k, Math.max(a[k], b[k])])));   // Cycles mide las dos tandas en la misma sesión
const dos = f => { const r = { plano: f('plano'), cara: f('cara') }; if (r.plano?.mem && r.cara?.mem) r.mem = maximos([r.plano.mem, r.cara.mem]); return r; };
const memc = v => { const m = mem(`cycles_${v}_memoria.json`); if (m) exige(v, m.salida === 0, 'la medición de memoria falló'); return m; };
const igual = lee('igual_ruido.txt')?.trim().split(' ');   // muestras con las que Retina iguala el ruido de Cycles en la cara, y los dos errores
const P = { original: { ...dos(k => cycles('original', k)), mem: memc('original') }, simple: { ...dos(k => cycles('simple', k)), mem: memc('simple') }, retina: dos(k => retina(`retina_${k}.txt`, k)), liso: dos(k => retina(`retina_liso_${k}.txt`, k)), igual: igual ? { muestras: +igual[0], retina: +igual[1], cycles: +igual[2], cara: retina('retina_igual_cara.txt', 'cara', +igual[0]) } : null };
const C = 'ESCENA/', O = '.tools/oidn/bin/';
const pesos = { motor_blender: mb(peso(C + '.tools/baku')), motor_retina: mb(peso('salida/cortos.camaleon.exe') + ['trazador', 'piel', 'revelado'].reduce((a, x) => a + peso(`shaders/${x}.spv`), 0) + ['OpenImageDenoise.dll', 'OpenImageDenoise_core.dll', 'OpenImageDenoise_device_cuda.dll'].reduce((a, x) => a + peso(O + x), 0)), escena_blender: mb(peso(C + 'solo-ante-la-mosca.blend')), escena_retina: mb(peso('escenas/planos.glb') + peso('escenas/cielo.pan')), png_cycles: mediana([...P.original.plano.png, ...P.original.cara.png]), png_retina: mediana(Object.values(TANDAS).flatMap(([i]) => Array.from({ length: N }, (_, k) => mb(peso(`salida/bench/${10000 + i + k}.png`))))) };
// Los ocho fotogramas contra Cycles se vuelven a calcular con shots.py.
const archivo = 'benchmark/resultados.json';
const { shots } = existsSync(archivo) ? JSON.parse(readFileSync(archivo, 'utf8')) : {};
writeFileSync(archivo, JSON.stringify({ ...P, pesos, shots }, null, 1));
const s = x => x === null || x === undefined ? '—' : x.toFixed(2).replace('.', ',') + ' s', e = x => x === null || x === undefined ? '—' : Math.round(x).toLocaleString('es-ES') + ' MB', veces = (a, b) => a && b ? '×' + (a / b).toFixed(1).replace('.', ',') : '—';
const ruido = f => lee(f)?.trim().split('\n').map(l => +l.split(' ').pop()), rc = ruido('ruido_cycles.txt'), rk = ruido('ruido_retina.txt'), c2 = x => x.toFixed(2).replace('.', ',');
const falta = Object.entries({ 'Cycles corto': P.original, 'Cycles simple': P.simple, Retina: P.retina, 'Retina sin texturas': P.liso }).filter(([, x]) => !x.plano || !x.cara || !x.mem).map(x => x[0]);
if (falta.length || !rc || !rk || !igual) throw new Error('faltan mediciones: ' + [...falta, !rc && 'ruido de Cycles', !rk && 'ruido de Retina', !igual && 'igual ruido'].filter(Boolean).join(', '));
writeFileSync('benchmark/RESULTADOS.md', `# Retina contra Cycles

La escena es el camaleón de «Solo ante la mosca», con 6,7 millones de triángulos. Los dos hacen los mismos fotogramas a 2592×1080, con 64 muestras como máximo, desenfoque de movimiento y de lente, y limpieza de ruido. Son medianas de ${N - 1} fotogramas seguidos, sin contar el primero, e incluyen guardar el PNG.

- **Cycles, corto**: la escena tal como se entregó, con todos sus materiales.
- **Cycles, simple**: la misma, con los materiales reducidos a color y rugosidad por vértice, también la piel.
- **Retina**: la escena completa. Escamas, suelo, iris y mosca calculados; texturas de color, rugosidad y relieve en todo lo demás; brillo de las telas, córnea, bruma y motas en el aire.
- **Retina, sin texturas**: como el simple de Cycles, pero con las escamas.

| Tiempo por fotograma | Cycles, corto | Cycles, simple | Retina | Retina, sin texturas |
|---|---|---|---|---|
${[['Plano medio con el pueblo', 'plano'], ['Primer plano de la cara', 'cara']].map(([t, k]) => `| ${t} | ${s(P.original[k].s)} | ${s(P.simple[k].s)} | **${s(P.retina[k].s)}** | ${s(P.liso[k].s)} |`).join('\n')}

| Cuántas veces más rápido | Retina frente a Cycles, corto | Retina sin texturas frente a Cycles, simple |
|---|---|---|
| Plano medio con el pueblo | ${veces(P.original.plano.s, P.retina.plano.s)} | ${veces(P.simple.plano.s, P.liso.plano.s)} |
| Primer plano de la cara | ${veces(P.original.cara.s, P.retina.cara.s)} | ${veces(P.simple.cara.s, P.liso.cara.s)} |

| Arranque y memoria | Cycles, corto | Cycles, simple | Retina | Retina, sin texturas |
|---|---|---|---|---|
| Abrir la escena y sacar el primer fotograma | ${[P.original, P.simple, P.retina, P.liso].map(x => s(x.plano.cargar + x.plano.primero)).join(' | ')} |
| Memoria de la gráfica, pico | ${[P.original, P.simple, P.retina, P.liso].map(x => e(x.mem.vram_suya_mb)).join(' | ')} |
| Memoria del PC, pico | ${[P.original, P.simple, P.retina, P.liso].map(x => e(x.mem.ram_pico_mb)).join(' | ')} |
| Temperatura máxima | ${[P.original, P.simple, P.retina, P.liso].map(x => x.mem.grados_max + ' °C').join(' | ')} |

| Peso en disco | Blender | Retina |
|---|---|---|
| Programa | ${e(pesos.motor_blender)} | ${e(pesos.motor_retina)} |
| Escena | ${e(pesos.escena_blender)} | ${e(pesos.escena_retina)} |
| Un fotograma en PNG | ${pesos.png_cycles.toFixed(1).replace('.', ',')} MB | ${pesos.png_retina.toFixed(1).replace('.', ',')} MB |

## Retina, versión a versión

| Versión | Fecha | Plano medio | Primer plano | Gráfica | Escena |
|---|---|---|---|---|---|
${[...JSON.parse(readFileSync('benchmark/historial.json', 'utf8')), { version: '**Actual**', fecha: 'última medición', plano: P.retina.plano.s, cara: P.retina.cara.s, vram_mb: P.retina.mem.vram_suya_mb, escena_mb: pesos.escena_retina }].map(h => `| ${h.version} | ${h.fecha} | ${s(h.plano)} | ${s(h.cara)} | ${e(h.vram_mb)} | ${e(h.escena_mb)} |`).join('\n')}

Se midieron en momentos distintos: diferencias de menos de un 15 % pueden ser del ordenador y no del motor.

## Ruido

Diferencia con una referencia de 2.048 muestras del mismo motor, sin limpiar, en valores de 0 a 255 (menos es mejor). Un fotograma de cada plano a 1296×540, con 64 muestras y las escenas sin texturas.

| | Cycles, simple | Retina, sin texturas |
|---|---|---|
| Plano medio | ${c2(rc[0])} | ${c2(rk[0])} |
| Primer plano | ${c2(rc[1])} | ${c2(rk[1])} |

En la cara Retina deja más ruido con las mismas muestras: tiene que resolver las escamas, que Cycles simple no lleva. Lo iguala con ${P.igual.muestras} muestras (${c2(P.igual.retina)}). Así tarda ${s(P.igual.cara.s)} por fotograma frente a ${s(P.simple.cara.s)}: ${veces(P.simple.cara.s, P.igual.cara.s)}.

## Qué no es comparable

![Retina y Cycles](imagenes/cara.png)

- Blender es un programa entero de animación, no solo un motor. Su peso incluye todo eso.
- El .blend lleva el corto completo, con todos sus planos y objetos. Lo de Retina lleva los 227 fotogramas que se exportaron y solo lo que se ve en ellos. Lo que no sale en ellos (el salón de cerca, el título) no está.
- Retina calcula el relieve de las escamas solo donde mira la cámara; en los rebotes usa una versión sencilla. Las manchas de la piel no caen en los mismos sitios que en Blender, porque el ruido con que se dibujan es otro. Las piezas pequeñas (piedras, clavos, botones) van por vértice, sin relieve fino.
- Cycles para antes en las zonas limpias de la imagen (muestreo adaptativo, como en el corto); Retina hace siempre todas las muestras.
- Se mide con el escritorio en uso y las dos partes no se midieron a la vez. La misma versión de Retina ha llegado a variar un 13 % de un rato a otro según lo que hubiera abierto. Para comparar dos versiones entre sí hay que alternarlas.
- La memoria de la gráfica es lo que sube el uso de toda la tarjeta mientras se mide, así que otros programas abiertos pueden moverla un poco. Aquí 1 MB son 1.048.576 bytes.

## Cómo repetirlo

Hacen falta las copias de la escena que preparan los guiones de \`herramientas/blender/\` y Baku en el proyecto del corto.

\`\`\`
./gpu.ps1 'bash benchmark/cycles.sh <carpeta con las copias>'   # unos 13 minutos
bash benchmark/retina.sh                                        # menos de 2 minutos
bash benchmark/calidad.sh retina
bash benchmark/calidad.sh cycles <carpeta con las copias>
node benchmark/resume.mjs
\`\`\`
`);
console.log(readFileSync('benchmark/RESULTADOS.md', 'utf8'));
