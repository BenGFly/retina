// Números al azar. Cada muestra de cada píxel tiene su propia secuencia bien repartida.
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
vec2 azar2() {
  uint s = mezcla(g_sem, g_dim++);
  uvec2 p = sobol(owen(g_i, s));
  return vec2(a01(owen(p.x, mezcla(s, 1u))), a01(owen(p.y, mezcla(s, 2u))));
}
float azar() { g_pcg = g_pcg * 747796405u + 2891336453u; uint w = ((g_pcg >> ((g_pcg >> 28) + 4u)) ^ g_pcg) * 277803737u; return a01((w >> 22) ^ w); }
