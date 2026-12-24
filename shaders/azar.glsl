// Números al azar bien repartidos, dentro de cada píxel y entre los de al lado.
//
// Todos los píxeles leen trozos seguidos de una sola secuencia, en el orden de una curva que recorre la imagen por cuadrados cada
// vez mayores (Ahmed y Wonka 2020). Así el error de un píxel compensa el de sus vecinos: el ruido que queda es de grano fino, que
// el limpiador quita bien, y no a manchas, que son las que tiemblan de un fotograma a otro. No cuesta tiempo.
// --- números al azar bien repartidos: Sobol con barajado de Owen ---------------------------------
uint g_i, g_sem, g_dim, g_pcg;
uint owen(uint x, uint s) {
  x = bitfieldReverse(x); x ^= x * 0x3d20adeau; x += s; x *= (s >> 16) | 1u; x ^= x * 0x05526c56u; x ^= x * 0x53a22864u;
  return bitfieldReverse(x);
}
uvec2 sobol(uint v) {
  uint x = bitfieldReverse(v);
  v ^= v >> 16; v ^= (v & 0xFF00FF00u) >> 8; v ^= (v & 0xF0F0F0F0u) >> 4; v ^= (v & 0xCCCCCCCCu) >> 2; v ^= (v & 0xAAAAAAAAu) >> 1;
  return uvec2(x, bitfieldReverse(v));
}
uint entrelaza(uint x) { x = (x | (x << 8)) & 0x00FF00FFu; x = (x | (x << 4)) & 0x0F0F0F0Fu; x = (x | (x << 2)) & 0x33333333u; return (x | (x << 1)) & 0x55555555u; }
// Empieza la muestra `i` de `cuantas` de este píxel. Si no caben todas en 32 bits, cada píxel lleva su propia secuencia.
void siembra(uvec2 px, uvec2 res, uint i, uint cuantas, uint semilla) {
  int b = findMSB(max(cuantas, 2u) - 1u) + 1, m = findMSB(max(max(res.x, res.y), 2u) - 1u) + 1;
  if (b + 2 * m <= 32) { g_i = ((entrelaza(px.x) | entrelaza(px.y) << 1) << b) | i; g_sem = mezcla(semilla, 0x5bd1e995u); }
  else { g_i = i; g_sem = mezcla(mezcla(px.x, px.y), semilla); }
  g_dim = 0u; g_pcg = mezcla(g_sem, g_i);
}
// Dos números para una decisión en el plano y uno para una sola. Cada llamada es una dimensión nueva de la secuencia.
vec2 azar2() {
  uint s = mezcla(g_sem, g_dim++);
  uvec2 p = sobol(owen(g_i, s));
  return vec2(a01(owen(p.x, mezcla(s, 1u))), a01(owen(p.y, mezcla(s, 2u))));
}
float azar1() { uint s = mezcla(g_sem, g_dim++); return a01(owen(bitfieldReverse(owen(g_i, s)), mezcla(s, 1u))); }
// Un número que ya ha servido para elegir el tramo [desde, hasta) vuelve a estar repartido entre 0 y 1 dentro de él. Elegir y
// apuntar con el mismo número deja cada opción con sus muestras bien repartidas; con dos sorteos sueltos le toca un puñado al azar.
float sobrante(float x, float desde, float hasta) { return clamp((x - desde) / max(hasta - desde, 1e-7), 0., .99999994); }
// Sin repartir: para lo que se decide un número de veces que no se sabe de antemano
float azar() { g_pcg = g_pcg * 747796405u + 2891336453u; uint w = ((g_pcg >> ((g_pcg >> 28) + 4u)) ^ g_pcg) * 277803737u; return a01((w >> 22) ^ w); }
