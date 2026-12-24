// Lo que se ve cuando un rayo no choca con nada.
// --- cielo --------------------------------------------------------------------------------------
vec3 rgb9e5(uint c) { return vec3(c & 511u, (c >> 9) & 511u, (c >> 18) & 511u) * exp2(float(c >> 27) - 24.); }
// Sitio de una dirección en la foto, de 0 a 1 por eje, y el camino de vuelta. Con foto, `curva` es su giro en vueltas
vec2 en_foto(vec3 d) { return vec2(fract(atan(d.x, -d.z) / (2. * PI) + .5 + T_.curva), acos(clamp(d.y, -1., 1.)) / PI); }
vec3 de_foto(float x, float y) { float a = (x - .5 - T_.curva) * 2. * PI, r = sqrt(max(0., 1. - y * y)); return vec3(r * sin(a), y, -r * cos(a)); }   // aquí `y` es la altura, no el sitio
vec3 cielo(vec3 d) {
  if (T_.panorama != 0ul) {  // foto esférica: +Y arriba, el centro mira hacia -Z
    vec2 t = en_foto(d) * vec2(T_.pan_ancho, T_.pan_alto) - .5;
    ivec2 i = ivec2(floor(t)), n = ivec2(T_.pan_ancho, T_.pan_alto); vec2 f = t - vec2(i); Uints p = Uints(T_.panorama);
    int x0 = (i.x + n.x) % n.x, x1 = (i.x + 1) % n.x, y0 = clamp(i.y, 0, n.y - 1) * n.x, y1 = clamp(i.y + 1, 0, n.y - 1) * n.x;
    return mix(mix(rgb9e5(p.d[y0 + x0]), rgb9e5(p.d[y0 + x1]), f.x), mix(rgb9e5(p.d[y1 + x0]), rgb9e5(p.d[y1 + x1]), f.x), f.y);
  }
  float h = d.y;
  vec3 c = h > 0. ? mix(T_.horizonte, T_.cenit, pow(h, T_.curva)) : mix(T_.horizonte, T_.suelo, min(1., -h * 6.));
  if (T_.estrellas > 0. && h > 0.) {
    vec3 q = d * 170.; ivec3 i = ivec3(floor(q));
    uint s = mezcla(uint(i.x) * 73856093u ^ uint(i.y) * 19349663u ^ uint(i.z) * 83492791u);
    if (a01(s) > .985) {
      vec3 f = fract(q) - .5 - .5 * (vec3(a01(mezcla(s, 1u)), a01(mezcla(s, 2u)), a01(mezcla(s, 3u))) - .5);
      float m = a01(mezcla(s, 4u));
      c += T_.estrellas * m * m * m * smoothstep(.13, .0, length(f)) * mix(vec3(1., .8, .6), vec3(.7, .85, 1.), a01(mezcla(s, 5u))) * min(1., h * 5.);
    }
  }
  return c;
}
// --- buscar lo que destaca en la foto -----------------------------------------------------------
// La tabla (motor/cielo.blood) va detrás de los píxeles: filas acumuladas y, de cada fila, sus casillas acumuladas.
layout(buffer_reference, scalar, buffer_reference_align = 4) readonly buffer TablaCielo { uint ancho, alto; float parte; uint libre; float d[]; };
TablaCielo tabla_cielo() { return TablaCielo(T_.panorama + 4ul * uint64_t(T_.pan_ancho) * uint64_t(T_.pan_alto)); }
float trozo_cielo(uint y, uvec2 n) { return 2. * PI / float(n.x) * (cos(PI * float(y) / float(n.y)) - cos(PI * float(y + 1u) / float(n.y))); }   // ángulo sólido de una casilla
// Con qué densidad se habría elegido `d` al buscar
float pdf_cielo(vec3 d) {
  TablaCielo t = tabla_cielo(); uvec2 n = uvec2(t.ancho, t.alto), c = min(uvec2(en_foto(d) * vec2(n)), n - 1u); uint f = n.y + 1u + c.y * (n.x + 1u) + c.x;
  return (t.d[c.y + 1u] - t.d[c.y]) * (t.d[f + 1u] - t.d[f]) / trozo_cielo(c.y, n);
}
uint busca_en(TablaCielo t, uint desde, uint n, inout float u) {   // última casilla cuyo acumulado no pasa de `u`; deja en `u` el sitio dentro de ella
  uint a = 0u, b = n - 1u;
  while (a < b) { uint m = (a + b + 1u) >> 1; if (t.d[desde + m] <= u) a = m; else b = m - 1u; }
  float p = t.d[desde + a], q = t.d[desde + a + 1u]; u = clamp((u - p) / max(q - p, 1e-12), 0., .99999994); return a;
}
vec3 toma_cielo(vec2 u, out float pdf) {
  TablaCielo t = tabla_cielo(); uvec2 n = uvec2(t.ancho, t.alto);
  uint y = busca_en(t, 0u, n.y, u.y), f = n.y + 1u + y * (n.x + 1u), x = busca_en(t, f, n.x, u.x);
  pdf = (t.d[y + 1u] - t.d[y]) * (t.d[f + x + 1u] - t.d[f + x]) / trozo_cielo(y, n);
  return de_foto((float(x) + u.x) / float(n.x), mix(cos(PI * float(y) / float(n.y)), cos(PI * float(y + 1u) / float(n.y)), u.y));
}
// `c`: coseno del radio aparente. A través de un cristal o en un reflejo puede ser mayor, con la misma luz en total.
vec3 disco_sol(vec3 d, float c) { return dot(d, T_.sol_dir) > c ? T_.sol_color / (2. * PI * (1. - c)) : vec3(0.); }
