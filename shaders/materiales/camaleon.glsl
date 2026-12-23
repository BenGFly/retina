// Material propio del corto del camaleón.
// --- piel de camaleón: el mismo material procedural que en Blender, calculado por píxel -----------
#include "ruido.glsl"
struct Escama { vec4 alto; float surco, boton, celda, dist, fin; };
// Relieve de la piel en el punto `p` de la malla en reposo. `quita`: cuánto queda (labios y boca van lisos). `nr`: cercanía.
Escama escama(vec3 p, vec3 torcido, bool ojo, float big, float quita, float nr, float huella) {
  Escama s; vec4 e, x; vec3 c; vec3 w = p + torcido; vec4 d = celdas(w, ojo ? 520. : 330., .85, true, e, c);
  s.dist = d.w; s.celda = c.x; vec4 cupula = sm_g(d, .60, .05), surco = sm_g(e, 0., .11), fin = nube_g(p, 160., 4, .6, huella); s.surco = surco.w; s.fin = fin.w; s.boton = 0.;
  if (ojo) {
    s.alto = .00021 * (.5 * cupula + fin);
    if (nr > .001 && quita > .001) {
      vec3 q = p + .0011 * (vec3(nube(p * 420., 2, .5), nube(p * 420. + 31.7, 2, .5), nube(p * 420. + 77.1, 2, .5)) - .5);
      s.alto += .000165 * nr * quita * (sm_g(celdas(q, 1500., .9, false, x, c), .55, .05) + .45 * nube_g(p, 2600., 5, .65, huella));
    }
  } else {
    vec4 cs = por(cupula, surco), b = vec4(0.); vec3 cb; vec4 db = celdas(w, 88., 1., false, x, cb);
    if (cb.y > .62) b = sm(cb.y, .62, .66) * sm_g(db, .42, .12); s.boton = b.w;
    s.alto = .00165 * quita * (cs * pasa(big, .3, .7, .40, .70) + b) + .00012 * fin;
    if (720. * huella < 1. && quita > .001) s.alto += .000165 * quita * sm_g(celdas(w, 720., 1., false, x, c), .6, 0.);
    if (nr > .001) s.alto += .00052 * nr * (cs + .3 * nube_g(p, 1500., 5, .65, huella));
  }
  return s;
}
float cerca(vec3 p) { return pasa(length(p - T_.cam), .45, .95, 1., 0.); }
vec3 tuerce(vec3 p) { vec3 q = p * 55.; return .006 * (vec3(nube(q, 2, .5), nube(q + 31.7, 2, .5), nube(q + 77.1, 2, .5)) - .5); }
float alisa(bool ojo, vec4 k) { return ojo ? sm(k.w, .06, .11) : 1. - max(k.w, .65 * k.z); }
// Relieve donde sale la luz que ha viajado por dentro
vec3 normal_piel(vec3 n, Golpe g, bool ojo) { vec3 p = g.pr; return inclina(n, g, escama(p, tuerce(p), ojo, nube(p * 9., 4, .5), alisa(ojo, vec4(g.col, g.uv.y)), cerca(g.p), huella(g.p)).alto.xyz); }
void piel(inout Sup s, Golpe g, bool ojo) {
  vec3 p = g.pr; float big = nube(p * 9., 4, .5); vec3 q = p * 34.; q += .6 * vec3(perlin(q + 13.5), perlin(q + 47.2), perlin(q + 91.8)); float med = nube(q, 5, .6);
  vec4 k = vec4(g.col, g.uv.y); vec3 c;
  if (ojo) { float tt = k.w; c = mix(vec3(0.27468, 0.34670, 0.05951), vec3(0.04971, 0.27468, 0.16203), sm(tt, .05, .75)); c = mix(c, vec3(0.54572, 0.48515, 0.11193), .8 * sm(med, .50, .66)); c = mix(c, vec3(0.02315, 0.14413, 0.08022), .65 * sm(med, .46, .34)); }
  else { c = mix(vec3(0.02624, 0.18447, 0.09990), vec3(0.10224, 0.38133, 0.21223), sm(big, .36, .64)); c = mix(c, vec3(0.30054, 0.43415, 0.12214), .72 * sm(med, .50, .64)); c = mix(c, vec3(0.01096, 0.08650, 0.05781), .70 * sm(med, .46, .33)); }
  s.rug = ojo ? .5 : .62;
  if (g_detalle) {
    float nr = cerca(g.p); Escama e = escama(p, tuerce(p), ojo, big, alisa(ojo, k), nr, huella(g.p));
    if (ojo) {
      float tt = k.w; c = mix(c, vec3(0.63076, 0.62396, 0.23840), .42 * sm(e.celda, .55, 1.) * sm(e.dist, .62, .10) * sm(e.fin, .30, .62));
      if (nr > .001) { float bl = nube(p * 620., 6, .65); c = mix(c, vec3(0.71569, 0.67954, 0.27889), .34 * nr * sm(bl, .50, .66)); c = mix(c, vec3(0.03560, 0.14703, 0.05951), .36 * nr * sm(bl, .46, .32)); }
      c = mix(c, vec3(0.57112, 0.32314, 0.10462), sm(tt, .135, .07)); c = mix(c, vec3(0.10462, 0.02624, 0.01161), sm(tt, .055, .02)); c = mix(c, vec3(0.00802, 0.03955, 0.02416), .78 * k.x);
      s.rug = mix(pasa(k.x, 0., 1., .47, .68), .24, sm(tt, .10, .055));
    } else {
      float ck = mix(1., .75 * sm(e.dist, .66, .14), nr); c = mix(c, vec3(0.37124, 0.57758, 0.22323), .30 * ck * sm(e.celda, .6, 1.)); c = mix(c, vec3(0.01370, 0.11444, 0.08022), .28 * ck * sm(e.celda, .35, 0.)); c = mix(c, vec3(0.50289, 0.58408, 0.19462), .55 * e.boton);
      c = mix(c, vec3(0.34670, 0.62396, 0.32314), .5 * k.x); c = mix(c, vec3(0.48515, 0.50888, 0.14413), k.y * pasa(e.fin, .3, .7, .55, 1.)); c = mix(c, vec3(0.21223, 0.32314, 0.14413), .5 * k.z);
      c = mix(c, vec3(0.00700, 0.04971, 0.03560), (1. - e.surco) * mix(.42, .30, nr)); c = mix(c, mix(vec3(0.15593, 0.04231, 0.03689), vec3(0.39157, 0.12214, 0.10224), sm(med, .35, .65)), k.w);
      s.rug = mix(pasa(e.fin, .3, .7, .54, .66) + .25 * (1. - e.surco), .22, k.w);
    }
    s.n = inclina(s.n, g, e.alto.xyz);
  } else if (ojo) { c = mix(c, vec3(0.00802, 0.03955, 0.02416), .78 * k.x); c = mix(c, vec3(0.57112, 0.32314, 0.10462), sm(k.w, .135, .07)); }
  else { c = mix(c, vec3(0.34670, 0.62396, 0.32314), .5 * k.x); c = mix(c, vec3(0.00700, 0.04971, 0.03560), .12); c = mix(c, vec3(0.39157, 0.12214, 0.10224), k.w); }
  s.base = c;
}
