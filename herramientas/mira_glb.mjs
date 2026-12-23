// Resume lo que hay dentro de un GLB:  node mira_glb.mjs escena.glb
import { openSync, readSync } from 'node:fs';
const f = openSync(process.argv[2]), c = Buffer.alloc(20); readSync(f, c, 0, 20, 0); const n = c.readUInt32LE(12), b = Buffer.alloc(n); readSync(f, b, 0, n, 20);
const j = JSON.parse(b.toString()), A = j.accessors ?? [], T = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }, N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
console.log(Object.keys(j).map(k => `${k}:${j[k].length ?? ''}`).join(' ')); console.log('extensiones', j.extensionsUsed ?? [], 'json', (n / 1048576).toFixed(1), 'MB');
let t = 0; const peso = {}; const suma = (k, i) => { if (i !== undefined) peso[k] = (peso[k] ?? 0) + A[i].count * N[A[i].type] * T[A[i].componentType] / 1048576; };
for (const m of j.meshes) for (const p of m.primitives) { t += A[p.indices].count / 3; suma('indices', p.indices); for (const k in p.attributes) suma(k, p.attributes[k]); for (const x of p.targets ?? []) for (const k in x) suma('forma ' + k, x[k]); }
for (const a of j.animations ?? []) for (const s of a.samplers) { suma('animación', s.output); }
console.log('triángulos', t, 'MB', Object.fromEntries(Object.entries(peso).map(([k, v]) => [k, +v.toFixed(1)])));
console.log('animaciones', (j.animations ?? []).map(a => [a.name, a.channels.length]), 'huesos', (j.skins ?? []).map(s => s.joints.length), 'cámaras', JSON.stringify(j.cameras));
console.log('tipos', [...new Set(A.map(a => `${a.type}/${a.componentType}/${a.normalized ?? ''}`))].join(' '), 'interp', [...new Set((j.animations ?? []).flatMap(a => a.samplers.map(s => s.interpolation)))].join());
console.log('matrices sueltas', j.nodes.filter(x => x.matrix).length, 'sin vista', A.filter(a => a.bufferView === undefined).length, JSON.stringify(j.materials[0]));
