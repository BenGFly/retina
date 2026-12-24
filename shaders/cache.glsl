// La luz que sale de cada sitio de la escena, guardada mientras se traza el mismo fotograma.
//
// Casi todo el ruido y casi todo el tiempo de un interior están en los rebotes a partir del segundo choque: miles de caminos
// buscan por separado la misma luz de la misma pared. Aquí cada trozo de superficie apunta la que han encontrado los caminos que
// pasaron por él, y el siguiente que llegue tras un rebote mate la lee ya promediada y termina. Lo que ve la cámara se sigue
// calculando en cada píxel: la caché nunca se mira directamente. Es la idea de la SHaRC de NVIDIA, sin guardar nada de un
// fotograma a otro para que uno suelto salga igual que dentro de una animación.
#ifndef CACHE_GLSL
#define CACHE_GLSL
const uint CACHE_N = 1u << 19;       // casillas; igual que en carga.blood
const uint CACHE_SALTOS = 16u, CACHE_NADA = 0xFFFFFFFFu;
const float CACHE_ESCALA = 256., CACHE_MAX = 4000.;   // en partes de blanco: más brillo no cabría en 32 bits
// clave: qué sitio es, 0 si está libre. suma: lo apuntado en este instante. luz: lo de los anteriores (color y cuántos), que es lo que se lee.
layout(buffer_reference, scalar, buffer_reference_align = 4) buffer CacheLuz { uint clave[CACHE_N]; uint suma[4u * CACHE_N]; float luz[4u * CACHE_N]; };

#ifdef CON_AZAR
const uint CACHE_MINIMO = 1u;        // con menos apuntes, el camino sigue como si no hubiera caché
const uint CACHE_ENSENA = 16u;       // uno de cada tantos bloques de píxeles sigue un choque más para apuntar
const float CACHE_MATE = .9;         // qué parte de los rebotes tiene que ser mate para usarla ahí
const float CACHE_HUELLA = 3.;       // se lee cuando el haz del camino ya mide esto, en casillas: ni los reflejos nítidos ni los rincones la ven
const uint CACHE_CADENA = 3u;        // sitios que apunta cada camino
CacheLuz g_cache;
bool g_ensena = false;                // los caminos de este píxel apuntan
// Lado de las casillas: los mismos píxeles vistos desde la cámara, estén cerca o lejos
float lado_cache(vec3 p) { return exp2(ceil(log2(max(distance(p, T_.cam), 1e-3) * 2. * T_.tan_fov / float(T_.res.y) * float(pc.cache_px)))); }
uvec2 clave_cache(vec3 p, vec3 n, float lado) {
  ivec3 c = ivec3(floor((p + n * lado * .03) / lado)); vec3 a = abs(n);   // un poco hacia fuera: una pared justo en el borde no salta de casilla
  uint cara = a.x > a.y && a.x > a.z ? (n.x > 0. ? 0u : 1u) : a.y > a.z ? (n.y > 0. ? 2u : 3u) : (n.z > 0. ? 4u : 5u);
  uint d = floatBitsToUint(lado) ^ cara, h = mezcla(mezcla(mezcla(uint(c.x), uint(c.y)), uint(c.z)), d);
  return uvec2(h & (CACHE_N - 1u), mezcla(h ^ uint(c.x) * 73856093u ^ uint(c.y) * 19349663u ^ uint(c.z) * 83492791u, d) | 1u);
}
uint busca_cache(uvec2 k) {
  uint i = k.x;
  for (uint n = 0u; n < CACHE_SALTOS; n++) { uint v = g_cache.clave[i]; if (v == k.y) return i; if (v == 0u) return CACHE_NADA; i = (i + 1u) & (CACHE_N - 1u); }
  return CACHE_NADA;
}
uint sitio_cache(uvec2 k) {   // el suyo o uno libre
  uint i = k.x;
  for (uint n = 0u; n < CACHE_SALTOS; n++) {
    uint v = g_cache.clave[i]; if (v == 0u) { v = atomicCompSwap(g_cache.clave[i], 0u, k.y); if (v == 0u) return i; }
    if (v == k.y) return i;
    i = (i + 1u) & (CACHE_N - 1u);
  }
  return CACHE_NADA;
}
// La luz guardada alrededor de `p`. Se mira en un sitio al azar de los de al lado: así no se ven las casillas.
bool lee_cache(vec3 p, vec3 n, float lado, out vec3 luz) {
  mat3 B = base(n); uint i = busca_cache(clave_cache(p + lado * ((azar() - .5) * B[0] + (azar() - .5) * B[1]), n, lado));
  if (i == CACHE_NADA) return false;
  float k = g_cache.luz[4u * i + 3u]; if (k < float(CACHE_MINIMO)) return false;
  luz = vec3(g_cache.luz[4u * i], g_cache.luz[4u * i + 1u], g_cache.luz[4u * i + 2u]) * (T_.blanco / k); return true;
}
void apunta_cache(uint i, vec3 luz) {
  vec3 x = luz / T_.blanco; if (i == CACHE_NADA || any(isnan(x)) || any(isinf(x))) return;
  uvec3 q = uvec3(clamp(x, vec3(0.), vec3(CACHE_MAX)) * CACHE_ESCALA + vec3(azar(), azar(), azar()));
  atomicAdd(g_cache.suma[4u * i], q.x); atomicAdd(g_cache.suma[4u * i + 1u], q.y); atomicAdd(g_cache.suma[4u * i + 2u], q.z); atomicAdd(g_cache.suma[4u * i + 3u], 1u);
}
#endif
#endif
