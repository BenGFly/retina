// Convierte un cielo esférico en EXR (el doble de ancho que de alto) al formato que lee Retina.
//   node cielo.mjs cielo.exr cielo.pan
// Formato: ancho y alto en 32 bits y luego un entero RGB9E5 por píxel, de arriba abajo.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const [de, a] = process.argv.slice(2);
const orden = (x, a) => { const r = spawnSync(x, ['-v', 'error', ...a], { maxBuffer: 2 ** 31 }); if (r.status !== 0) throw new Error(`${x}: ${r.stderr || r.error}`); return r.stdout; };
const [ancho, alto, forma] = orden('ffprobe', ['-select_streams', 'v:0', '-show_entries', 'stream=width,height,pix_fmt', '-of', 'csv=p=0', de]).toString().trim().split(',');
const w = +ancho, h = +alto, n = w * h, planos = { gbrpf32le: 3, gbrapf32le: 4 }[forma];
if (!planos) throw new Error(`El cielo viene en ${forma}: guárdalo como EXR de 32 bits por canal`);
// Se deja como viene: si ffmpeg pone o quita la transparencia, recorta a 1 lo que brilla más
const b = orden('ffmpeg', ['-i', de, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', forma, '-']);
if (b.length !== n * planos * 4) throw new Error(`Se esperaban ${n * planos * 4} bytes y han llegado ${b.length}`);
const f = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
const s = new Uint32Array(2 + n); s[0] = w; s[1] = h; let mayor = 0;
for (let i = 0; i < n; i++) {
  const c = [f[2 * n + i], f[i], f[n + i]].map(x => Math.min(Math.max(x || 0, 0), 65408)), m = Math.max(...c); mayor = Math.max(mayor, m);
  let e = Math.max(-16, Math.floor(Math.log2(m || 1e-30))) + 16; let d = 2 ** (e - 24); if (Math.floor(m / d + .5) === 512) { d *= 2; e++; }
  s[2 + i] = (Math.floor(c[0] / d + .5) | Math.floor(c[1] / d + .5) << 9 | Math.floor(c[2] / d + .5) << 18 | e << 27) >>> 0;
}
writeFileSync(a, Buffer.from(s.buffer)); console.log(`${w}x${h}, máximo ${mayor.toFixed(2)}, ${(s.byteLength / 1048576).toFixed(1)} MB`);
