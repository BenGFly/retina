// Iris del camaleón y mosca del corto: los mismos materiales que en Blender, calculados por píxel.
#include "ruido.glsl"
// Cuánto se ve de canto una superficie (Layer Weight, Facing): 0 de frente, 1 en el borde
float canto(Golpe g, vec3 d, float potencia) { return 1. - pow(clamp(abs(dot(g.ns, d)), 0., 1.), potencia); }
// Iris: fibras que salen de la pupila. `abertura` va de 0 a 1.
void iris(inout Sup s, Golpe g, float abertura) {
  vec2 p = g.pr.xy; float r = max(length(p), 1e-6), pupila = .0056 + (abertura - .5) * .0072; vec2 a = p / r;
  vec3 q = vec3(a * 6., r * 90.) * 2.2; q += .5 * vec3(perlin(q + 13.5), perlin(q + 47.2), perlin(q + 91.8));
  vec4 f = nube_g(q, 1., 6, .68, 0.); float f2 = nube(vec3(a * 17., r * 60.) * 2., 4, .6);
  vec3 c = mix(vec3(0.8879, 0.3763, 0.0232), vec3(0.3916, 0.0529, 0.0037), sm(r, .0055, .0135)); c = mix(c, vec3(1.0000, 0.6867, 0.1912), .85 * sm(f.w, .46, .62)); c = mix(c, vec3(0.1022, 0.0144, 0.0024), .65 * sm(f2, .50, .64)); c = mix(c, vec3(0.1559, 0.0232, 0.0030), .6 * sm(f.w, .44, .34));
  c = mix(c, vec3(0.0103, 0.0033, 0.0015), sm(r, .0128, .0152)); float b = r + (f.w - .5) * .0009; c = mix(c, vec3(1.0000, 0.5776, 0.0762), .8 * sm(r - pupila, .0014, .0002)); c = mix(c, vec3(.0015), sm(b - pupila, .0004, -.0004));
  c = mix(c, vec3(0.0232, 0.0086, 0.0052), sm(r, .0151, .0158)); s.base = c; s.emision = .06 * c; s.rug = .45;
  // las fibras viven en (coseno, seno, radio): su pendiente se lleva al plano del ojo
  vec2 giro = (13.2 / r) * (f.xy - a * dot(a, f.xy)) + 198. * f.z * a; s.n = inclina(s.n, g, .6 * .0007 * vec3(giro, 0.));
}
// Ojos de la mosca: facetas oscuras de frente y rojizas de canto. El surco entre facetas viene ya en el color.
void ojo_mosca(inout Sup s, Golpe g, vec3 d) {
  vec3 c = g.col; s.rug = .2; s.base = c + canto(g, d, .7) * sm(c.r, .02, .15) * (vec3(0.5395, 0.0685, 0.0194) - vec3(0.2086, 0.0091, 0.0048));
}
// Cuerpo de la mosca: el color de frente viene en la textura; aquí se le suma el tornasol, que cambia con el ángulo.
// La cabeza es otra pieza, con el origen en su centro: por la altura se sabe cuál es, y no lleva tornasol.
void mosca(inout Sup s, Golpe g, vec3 d) {
  vec3 p = vec3(g.pr.x, -g.pr.z, g.pr.y); float x = abs(p.x), cabeza = sm(p.z, .0093, .0089), vientre = sm(p.y, .0105, .0150);
  float raya = sm(abs(x - .0032), .0011, .0006) * sm(p.y, .0135, .0105) * sm(p.y, -.0150, -.0130), v = 1. - cabeza;
  s.base += canto(g, d, .8) * v * (1. - .85 * raya) * (1. - .6 * vientre) * (vec3(0.0423, 0.0497, 0.1878) - vec3(0.0097, 0.0273, 0.0273)); s.barniz = mix(.5, .12, cabeza); s.barniz_rug = .12;
  // Película de 380 nm sobre la parte metálica: la luz que rebota arriba y abajo se suma o se anula según el color
  float co = abs(dot(g.ns, d)), dentro = sqrt(1. - (1. - co * co) / 2.25); vec3 fa = 2. * PI * 2. * 1.5 * 380. * dentro / vec3(620., 540., 450.), r2 = sqrt(max(s.base, 0.)), m = .4 * r2 * .83 * cos(fa), t = .04 * s.base;
  vec3 R = (.04 + s.base + m) / (1. + t + m); s.f0 = mix(vec3(.04), mix(s.base, R, v), s.metal);
}
