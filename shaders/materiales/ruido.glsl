// Ruidos, celdas y relieve que comparten los materiales calculados por píxel.
// Los que acaban en _g devuelven también hacia dónde sube el valor: xyz la pendiente, w el valor.
#ifndef RUIDO_GLSL
#define RUIDO_GLSL
float sm(float v, float a, float b) { float t = clamp((v - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
float pasa(float v, float a, float b, float c, float d) { return mix(c, d, sm(v, a, b)); }
uvec3 tres(ivec3 p) {  // PCG3D
  uvec3 v = uvec3(p) * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v;
}
vec3 tres01(ivec3 p) { return vec3(tres(p) & 0x7fffffffu) * (1. / 2147483647.); }
// Ruido de Perlin. Las ocho esquinas de cada cubo se tratan de cuatro en cuatro, con un reparto barato (es lo que más se llama).
void esquinas(ivec3 i, out uvec4 a, out uvec4 b) {
  uvec3 u = uvec3(i) * uvec3(0x8da6b343u, 0xd8163841u, 0xcb1ab31fu);
  a = u.x + u.y + u.z + uvec4(0u, 0x8da6b343u, 0xd8163841u, 0x65bceb84u); b = a + 0xcb1ab31fu;
  a ^= a >> 15; a *= 0x2c1b3c6du; a ^= a >> 12; a *= 0x297a2d39u; a >>= 28; b ^= b >> 15; b *= 0x2c1b3c6du; b ^= b >> 12; b *= 0x297a2d39u; b >>= 28;
}
vec4 signo(uvec4 h, uint bit) { return uintBitsToFloat(uvec4(0x3f800000u) | (((h >> bit) & 1u) << 31u)); }
vec4 pendientes(uvec4 h, vec4 x, vec4 y, vec4 z, out vec4 gx, out vec4 gy, out vec4 gz) {   // las 12 aristas de un cubo
  vec4 a = signo(h, 0u), b = signo(h, 1u); bvec4 h8 = lessThan(h, uvec4(8u)), h4 = lessThan(h, uvec4(4u)); vec4 c4 = vec4(h4), c12 = vec4(equal(h & 13u, uvec4(12u)));
  gx = mix(b * c12, a, h8); gy = mix(a, b * c4, h8); gz = mix(b * (1. - c12), vec4(0.), h4); return gx * x + gy * y + gz * z;
}
vec4 perlin_g(vec3 p) {   // hacia dónde sube (xyz) y valor (w)
  vec3 i = floor(p), f = p - i, w = f * f * f * (f * (f * 6. - 15.) + 10.), dw = 30. * f * f * (f * (f - 2.) + 1.); uvec4 h, k; esquinas(ivec3(i), h, k);
  vec4 x = f.x - vec4(0., 1., 0., 1.), y = f.y - vec4(0., 0., 1., 1.), ax, ay, az, bx, by, bz, a = pendientes(h, x, y, vec4(f.z), ax, ay, az), b = pendientes(k, x, y, vec4(f.z - 1.), bx, by, bz);
  vec4 q = vec4((1. - w.x) * (1. - w.y), w.x * (1. - w.y), (1. - w.x) * w.y, w.x * w.y), c = mix(a, b, w.z); float va = dot(a, q), vb = dot(b, q);
  vec3 g = mix(vec3(dot(ax, q), dot(ay, q), dot(az, q)), vec3(dot(bx, q), dot(by, q), dot(bz, q)), w.z);
  g += dw * vec3(mix(c.y - c.x, c.w - c.z, w.y), mix(c.z - c.x, c.w - c.y, w.x), vb - va); return .982 * vec4(g, mix(va, vb, w.z));
}
vec4 valor(uvec4 h, vec4 x, vec4 y, vec4 z) {   // lo mismo cuando no hace falta la pendiente
  vec4 u = mix(y, x, lessThan(h, uvec4(8u))), v = mix(mix(z, x, equal(h & 13u, uvec4(12u))), y, lessThan(h, uvec4(4u)));
  return uintBitsToFloat(floatBitsToUint(u) ^ (h << 31u)) + uintBitsToFloat(floatBitsToUint(v) ^ ((h & 2u) << 30u));
}
float perlin(vec3 p) {
  vec3 i = floor(p), f = p - i, w = f * f * f * (f * (f * 6. - 15.) + 10.); uvec4 h, k; esquinas(ivec3(i), h, k);
  vec4 x = f.x - vec4(0., 1., 0., 1.), y = f.y - vec4(0., 0., 1., 1.), n; vec4 c = mix(valor(h, x, y, vec4(f.z)), valor(k, x, y, vec4(f.z - 1.)), w.z);
  vec2 r = mix(c.xz, c.yw, w.x); return .982 * mix(r.x, r.y, w.y);
}
float nube(vec3 p, int octavas, float r) { float s = 0., a = 1., m = 0.; for (int i = 0; i < octavas; i++) { s += a * perlin(p); m += a; a *= r; p *= 2.; } return .5 * s / m + .5; }
// Igual que `nube`, pero también devuelve hacia dónde sube (xyz) además del valor (w). Se salta lo más fino que un píxel.
vec4 nube_g(vec3 p, float escala, int octavas, float r, float huella) {
  vec4 s = vec4(0.); float a = 1., m = 0., e = escala;
  for (int i = 0; i < octavas; i++) { if (i == 0 || e * huella < 1.) s += a * perlin_g(p * e) * vec4(e, e, e, 1.); m += a; a *= r; e *= 2.; }
  s *= .5 / m; s.w += .5; return s;
}
// Paso suave y su pendiente
vec4 sm_g(vec4 v, float a, float b) { float k = 1. / (b - a), t = clamp((v.w - a) * k, 0., 1.); return vec4(v.xyz * 6. * t * (1. - t) * k, t * t * (3. - 2. * t)); }
vec4 por(vec4 a, vec4 b) { return vec4(a.xyz * b.w + b.xyz * a.w, a.w * b.w); }
// Celdas: distancia al centro más cercano, al borde (cada una con su pendiente) y tres números propios de cada celda
vec4 celdas(vec3 p, float escala, float azar_, bool con_borde, out vec4 borde, out vec3 propia) {
  p *= escala; ivec3 i = ivec3(floor(p)), mj = ivec3(0); vec3 f = p - vec3(i), mr = tres01(i) * azar_ - f; float d = dot(mr, mr); borde = vec4(0., 0., 0., 1.);
  for (uint k = 0u; k < 27u; k++) {
    if (k == 13u) continue; ivec3 o = ivec3(k % 3u, (k / 3u) % 3u, k / 9u) - 1;
    vec3 cerca = max(max(vec3(o) - f, f - vec3(o) - azar_), 0.); if (dot(cerca, cerca) >= d) continue;   // ni en el mejor caso queda más cerca
    vec3 r = vec3(o) + tres01(i + o) * azar_ - f; float q = dot(r, r); if (q < d) { d = q; mr = r; mj = o; }
  }
  propia = tres01(i + mj); d = sqrt(d);
  // El surco se nota hasta .11 del borde. Un vecino a distancia r deja el borde como poco a (r - d) / 2: con eso se
  // recorren solo las celdas que pueden contar, aunque estén a dos casillas.
  if (con_borde) {
    ivec3 a = ivec3(ceil(f - (d + .22) - azar_)), b = ivec3(floor(f + d + .22)), o = a;
    while (o.z <= b.z) {
      vec3 cerca = max(max(vec3(o) - f, f - vec3(o) - azar_), 0.); float m = d + 2. * min(borde.w, .11);
      if (dot(cerca, cerca) <= m * m && o != mj) {
        vec3 r = vec3(o) + tres01(i + o) * azar_ - f, e = r - mr; float l = dot(e, e);
        if (l > 1e-4) { e *= inversesqrt(l); float q = dot(.5 * (mr + r), e); if (q < borde.w) borde = vec4(-e * escala, q); }
      }
      if (++o.x > b.x) { o.x = a.x; if (++o.y > b.y) { o.y = a.y; o.z++; } }
    }
  }
  return vec4(-mr * (escala / max(d, 1e-6)), d);
}
// Inclina la normal según la pendiente del relieve, medida en reposo y llevada a la malla ya doblada
vec3 inclina(vec3 n, Golpe g, vec3 gr) {
  vec3 c = cross(g.e1, g.e2); return normalize(n - (dot(gr, g.r1) * cross(g.e2, c) + dot(gr, g.r2) * cross(c, g.e1)) / max(dot(c, c), 1e-30));
}
float huella(vec3 p) { return length(p - T_.cam) * 2. * T_.tan_fov / float(T_.res.y); }   // lo que mide un píxel ahí
#endif
