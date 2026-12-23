// Suelo del corto del camaleón: costra de sal agrietada a los lados y tierra pisada en la calle.
#include "ruido.glsl"
// Igual que `nube`, saltándose lo más fino que un píxel. `fino`: lo que mide un píxel en esa escala.
float nube(vec3 p, int octavas, float r, float fino) {
  float s = 0., a = 1., m = 0.; for (int i = 0; i < octavas; i++) { if (i == 0 || fino < 1.) s += a * perlin(p); m += a; a *= r; p *= 2.; fino *= 2.; } return .5 * s / m + .5;
}
// Distancia al borde de la celda más cercana en el plano (z) y su pendiente (xy).
vec3 borde_plano(vec2 p, float escala) {
  p *= escala; ivec2 i = ivec2(floor(p)), mj = ivec2(0); vec2 f = p - vec2(i), mr = vec2(0.); float d = 1e9; vec3 b = vec3(0., 0., 1.);
  for (int k = 0; k < 9; k++) { ivec2 o = ivec2(k % 3, k / 3) - 1; vec2 r = vec2(o) + tres01(ivec3(i + o, 0)).xy - f; float q = dot(r, r); if (q < d) { d = q; mr = r; mj = o; } }
  for (int k = 0; k < 25; k++) {
    ivec2 o = mj + ivec2(k % 5, k / 5) - 2; if (o == mj) continue;
    vec2 e = vec2(o) + tres01(ivec3(i + o, 0)).xy - f - mr; float l = dot(e, e); if (l < 1e-8) continue;
    e *= inversesqrt(l); float q = dot(mr, e) + .5 * sqrt(l); if (q < b.z) b = vec3(-e * escala, q);
  }
  return b;
}
vec4 raya(vec3 b, float a) { vec4 v = sm_g(vec4(b.xy, 0., b.z), 0., a); return vec4(-v.xyz, 1. - v.w); }   // 1 en el borde, 0 a distancia `a`
void suelo(inout Sup s, Golpe g) {
  vec3 q = vec3(g.pr.x, -g.pr.z, g.pr.y); float px = huella(g.p); bool fino = g_detalle;
  float n1 = nube(q * .35, fino ? 6 : 3, .6), n2 = nube(q * 2.6, fino ? 7 : 3, .62, px * 2.6);
  vec4 n3 = fino ? nube_g(q, 17., 7, .68, px) : vec4(0., 0., 0., nube(q * 17., 2, .68));
  float calle = sm(abs(q.x + (n1 - .5) * 2.6), 4.4, 1.3) * sm(abs(q.y - 2. + (n1 - .5) * 9.), 25., 12.5);
  float tierra = sm(calle + (n2 - .5) * 1.1, .34, .72), costra = 1. - tierra;
  vec3 sal = mix(vec3(.6939, .6445, .5395), vec3(.8796, .8469, .7682), sm(n2, .32, .68)); sal = mix(sal, vec3(.4851, .4072, .2831), .35 * sm(n3.w, .55, .72));
  vec3 polvo = mix(vec3(.2664, .2051, .1384), vec3(.4508, .3613, .2542), sm(n2, .33, .67));
  polvo = mix(polvo, vec3(.6867, .6038, .4678), .65 * sm(n3.w, .52, .70)); polvo = mix(polvo, vec3(.1248, .0887, .0497), .6 * sm(n3.w, .46, .32));
  if (!fino) { s.base = mix(sal, polvo, tierra); return; }
  // El borde de las placas se tuerce con otro ruido; su pendiente cuenta también para el relieve.
  vec4 tx = nube_g(q, 1.1, 5, .55, px), ty = nube_g(q + vec3(31.7, 0., 0.), 1.1, 5, .55, px); vec2 w = q.xy + .75 * (vec2(tx.w, ty.w) - .5);
  vec3 b1 = borde_plano(w, .85), b2 = borde_plano(w, 4.2); vec4 n4 = nube_g(q, 120., 5, .7, px);
  vec4 placa = raya(b1, .075) * costra, menuda = raya(b2, .05) * (.6 * costra); vec4 t = sm_g(vec4(b2.xy, 0., b2.z), .004, .018); float grieta = (1. - t.w) * tierra * .7;
  sal = mix(sal, vec3(.9647, .9473, .9047), .8 * placa.w); polvo = mix(polvo, vec3(.0887, .063, .0356), .5 * sm(n4.w, .56, .70));
  s.base = mix(mix(sal, polvo, tierra), vec3(.0685, .0467, .0262), .55 * grieta);
  vec2 v = .030 * placa.xy + .009 * menuda.xy + .0042 * tierra * t.xy;
  vec3 alto = .011 * n3.xyz + .0034 * n4.xyz + vec3(v, 0.) + .75 * (v.x * tx.xyz + v.y * ty.xyz);
  s.n = inclina(s.n, g, vec3(alto.x, alto.z, -alto.y));
}
