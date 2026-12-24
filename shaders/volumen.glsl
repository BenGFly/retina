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
// En una bola el contorno solo disminuye al alejarse del centro. Entre los dos
// extremos de la cuerda, su valor en el punto más cercano acota toda la densidad.
// Trabajamos desde la entrada en la caja para no restar dos distancias grandes.
float cuerda(HumoG h, vec3 o, vec3 d, inout vec2 c) {
  vec3 v = d / h.medio, a = (o + c.x * d - h.centro) / h.medio;
  float vv = dot(v, v), cerca = -dot(a, v) / vv;
  vec3 x = a + cerca * v; float r2 = dot(x, x);
  if (r2 >= 1.) return 0.;
  float mitad = sqrt((1. - r2) / vv), centro = c.x + cerca;
  c = vec2(max(c.x, centro - mitad), min(c.y, centro + mitad));
  return min(1., sm(sqrt(r2), 1., .4) + .00001);   // margen de redondeo
}
const uint PASOS_HUMO = 4096u;   // solo por seguridad
// Primer choque con una mota antes de `t`, o -1. Hasta el primer intento se
// reparten juntos la distancia óptica y el sorteo de la mota. Si se acaba una
// caja antes, lo que falta sigue la misma ley exponencial en la siguiente.
// Incluso si se solapan, cada caja puede adelantar el choque de las anteriores.
float choca_humo(vec3 o, vec3 d, float t, out HumoG cual) {
  float fin = -1.;
  uint inicio = g_dim;
  vec2 u = azar2(); float falta = -log(1. - u.x), acepta = u.y;
  g_dim = inicio;
  for (uint i = 0u; i < T_.n_humos; i++) {
    HumoG h = Humos(T_.humos).d[i]; if (h.densidad <= 0.) continue;
    g_dim++;   // la luz de después conserva su dimensión aunque el rayo no toque el humo
    vec2 c = corte(h, o, d, t); if (c.x >= c.y) continue;
    float tope = h.forma == 1u ? cuerda(h, o, d, c) : 1.;
    if (tope <= 0. || c.x >= c.y) continue;
    float s = c.x, densidad = h.densidad * tope;
    for (uint n = 0u; n < PASOS_HUMO; n++) {
      float tramo = (c.y - s) * densidad;
      if (falta >= tramo) { falta -= tramo; break; }
      s += falta / densidad;
      float r = acepta * tope; falta = -log(1. - azar()); acepta = azar();
      vec3 x = o + d * s - h.centro; float e = contorno(h, x);
      if (r < e && r < e * remolinos(h, x)) { t = s; fin = s; cual = h; break; }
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
