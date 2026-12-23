// Dibuja benchmark/resultados.json en una página: node benchmark/grafico.mjs > salida/grafico.html
import { readFileSync } from 'node:fs';
const r = JSON.parse(readFileSync('benchmark/resultados.json', 'utf8')), n = (x, d) => x.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
const O = 'Cycles, escena del corto', C = 'Retina', S = 'Cycles, materiales simples', L = 'Retina, sin texturas', PAR = { [O]: C, [S]: L };
// Cada Cycles se compara con el Retina que hace un trabajo parecido
const panel = (titulo, nota, filas, u, d) => { const m = Math.max(...filas.map(f => f[1])), de = Object.fromEntries(filas); return `<section><h3>${titulo}</h3><p>${nota}</p>${filas.map(([q, v]) => `<div class="f${q === C ? ' c' : q === L ? ' c l' : ''}" tabindex="0"><span class="q">${q}</span><span class="v"><i style="width:${(72 * v / m).toFixed(2)}%"></i><b>${n(v, d)} ${u}</b>${PAR[q] ? `<em>${n(v / de[PAR[q]], 1)} veces ${PAR[q]}</em>` : ''}</span></div>`).join('')}</section>`; };
const cuatro = f => [[O, f(r.original)], [C, f(r.retina)], [S, f(r.simple)], [L, f(r.liso)]], t = k => cuatro(x => x[k].s), m = k => cuatro(x => x.mem[k]);
console.log(`<!doctype html><meta charset="utf-8"><title>Retina contra Cycles</title><style>
:root{--si:#2a78d6}@media (prefers-color-scheme:dark){:root{--si:#3987e5}}.dark{--si:#3987e5}
body{margin:0;font:14px/1.4 var(--font-sans,system-ui);color:var(--foreground)}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:28px 32px}
h3{font-size:14px;font-weight:600;margin:0}p{margin:2px 0 10px;color:var(--muted-foreground);font-size:12px}
.f{position:relative;padding:4px 0;outline-offset:2px}.q{display:block;font-size:12px;color:var(--muted-foreground)}.c .q{color:var(--foreground);font-weight:600}
.v{display:flex;align-items:center;gap:8px;height:20px}i{height:14px;border-radius:0 4px 4px 0;background:color-mix(in srgb,var(--muted-foreground) 55%,transparent);min-width:2px;flex:none}.c i{background:var(--si)}.l i{opacity:.55}.l .q{font-weight:400}
b{font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap;font-size:13px}em{position:absolute;right:0;top:4px;font-style:normal;font-size:12px;color:var(--muted-foreground);opacity:0;white-space:nowrap}.f:hover em,.f:focus em{opacity:1}.f:hover i{filter:brightness(1.12)}
</style><main>${panel('Plano medio con el pueblo', 'Segundos por fotograma', t('plano'), 's', 1)}${panel('Primer plano de la cara', 'Segundos por fotograma', t('cara'), 's', 1)}${panel('Memoria de la gráfica', 'Pico, en MB', m('vram_suya_mb'), 'MB', 0)}${panel('Memoria del PC', 'Pico, en MB', m('ram_pico_mb'), 'MB', 0)}</main>`);
