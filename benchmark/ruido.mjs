// Cuánto se aparta una imagen de su referencia (misma escena, muchísimas muestras). En valores de 0 a 255.
//   node ruido.mjs imagen.png referencia.png [...]
import { spawnSync } from 'node:child_process';
const lee = f => { const r = spawnSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 2 ** 30 }); if (r.status) throw new Error(String(r.stderr)); return r.stdout; };
const a = process.argv.slice(2);
for (let i = 0; i < a.length; i += 2) { const x = lee(a[i]), y = lee(a[i + 1]); if (x.length !== y.length) throw new Error('tamaños distintos'); let s = 0; for (let k = 0; k < x.length; k++) s += (x[k] - y[k]) ** 2; console.log(a[i], 'RMSE', Math.sqrt(s / x.length).toFixed(2)); }
