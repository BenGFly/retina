// Humo, polvo y bruma: volúmenes metidos en cajas del mundo.
#include "materiales/ruido.glsl"
// Ruido que además cambia con el tiempo: se pasa poco a poco de un dibujo a otro.
float nube_viva(vec3 p, float w, int octavas, float r) {
  const vec3 salto = vec3(37.27, 91.73, 53.91); float s = 0., a = 1., m = 0.;
  for (int i = 0; i < octavas; i++) {
    float j = floor(w), f = w - j; f = f * f * f * (f * (f * 6. - 15.) + 10.);
    s += a * mix(perlin(p + j * salto), perlin(p + (j + 1.) * salto), f); m += a; a *= r; p *= 2.; w *= 2.;
  }
  return .5 * s / m + .5;
}
// La densidad es `densidad * contorno * remolinos`. Van aparte porque los remolinos son lo caro y solo hacen falta dentro del contorno.
float contorno(HumoG h, vec3 x) {
  if (h.forma == 0u) return 1.;
  if (h.forma == 1u) return sm(length(x / h.medio), 1., .4);
  float z = x.y + h.medio.y, r = (length(x.xz / h.estira) - h.radio) / h.ancho; vec3 b = abs(x) / h.medio;   // anillo de polvo que se abre a ras de suelo
  return exp(-r * r - pow(max(z, 0.) / h.alto, 1.5)) * sm(b.x, 1., .8) * sm(b.z, 1., .8) * sm(x.y / h.medio.y, 1., .5);
}
float remolinos(HumoG h, vec3 x) { return h.escala > 0. ? sm(nube_viva((x + h.deriva) * h.escala, h.tiempo * h.escala, 6, .6), h.umbral.x, h.umbral.y) : 1.; }
// Por dónde entra y sale un rayo de la caja. Vacío si x >= y.
vec2 corte(HumoG h, vec3 o, vec3 d, float t) {
  vec3 a = h.centro - h.medio, b = h.centro + h.medio; if (h.forma == 2u) b.y = min(b.y, a.y + 3.7 * h.alto);   // más arriba ya no queda polvo
  vec3 i = 1. / d, p = (a - o) * i, q = (b - o) * i, c = min(p, q), l = max(p, q);
  return vec2(max(max(c.x, c.y), max(c.z, 0.)), min(min(l.x, l.y), min(l.z, t)));
}
const uint PASOS_HUMO = 4096u;   // solo por seguridad
// Primer choque con una mota antes de `t`, o -1. Cada humo se sigue por separado y gana el más cercano.
float choca_humo(vec3 o, vec3 d, float t, out HumoG cual) {
  float fin = -1.;
  for (uint i = 0u; i < T_.n_humos; i++) {
    HumoG h = Humos(T_.humos).d[i]; if (h.densidad <= 0.) continue;
    vec2 c = corte(h, o, d, t); float s = c.x;
    for (uint n = 0u; n < PASOS_HUMO; n++) {
      s -= log(1. - (n == 0u ? azar1() : azar())) / h.densidad; if (!(s < c.y)) break;
      vec3 x = o + d * s - h.centro; float u = azar(), e = contorno(h, x);
      if (u < e && u < e * remolinos(h, x)) { t = s; fin = s; cual = h; break; }
    }
  }
  return fin;
}
// Cuánta luz deja pasar el humo entre dos puntos
float cruza_humo(vec3 o, vec3 d, float t) {
  float v = 1.;
  for (uint i = 0u; i < T_.n_humos && v > 0.; i++) {
    HumoG h = Humos(T_.humos).d[i]; if (h.densidad <= 0.) continue;
    vec2 c = corte(h, o, d, t); if (c.x >= c.y) continue;
    if (h.forma == 0u && h.escala <= 0.) { v *= exp(-h.densidad * (c.y - c.x)); continue; }
    float s = c.x;
    for (uint n = 0u; n < PASOS_HUMO; n++) {
      s -= log(1. - azar()) / h.densidad; if (!(s < c.y)) break;
      vec3 x = o + d * s - h.centro; if (azar() < contorno(h, x)) v *= 1. - remolinos(h, x);
      if (v < .05) { if (azar() < .5) { v = 0.; break; } v *= 2.; }
    }
  }
  return v;
}
// Hacia dónde rebota la luz en una mota (Henyey y Greenstein). `c`: coseno entre la dirección que trae y la que se lleva.
float fase(float c, float g) { float k = 1. + g * g - 2. * g * c; return (1. - g * g) / (4. * PI * k * sqrt(k)); }
vec3 rebota_humo(vec3 d, float g, vec2 u) {
  float s = (1. - g * g) / (1. - g + 2. * g * u.x), c = abs(g) < 1e-3 ? 1. - 2. * u.x : clamp((1. + g * g - s * s) / (2. * g), -1., 1.), r = sqrt(1. - c * c);
  return base(d) * vec3(r * cos(2. * PI * u.y), r * sin(2. * PI * u.y), c);
}
