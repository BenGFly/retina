// La luz que sale de cada sitio de la escena, guardada mientras se traza el mismo fotograma.
//
// Casi todo el ruido y casi todo el tiempo de un interior están en los rebotes a partir del segundo choque: miles de caminos
// buscan por separado la misma luz de la misma pared. Aquí cada trozo de superficie apunta la que han encontrado los caminos que
// pasaron por él, y el siguiente que llegue tras un rebote mate la lee ya promediada y termina. Lo que ve la cámara se sigue
// calculando en cada píxel: la caché nunca se mira directamente. Es la idea de la SHaRC de NVIDIA, sin guardar nada de un
// fotograma a otro para que uno suelto salga igual que dentro de una animación.
#ifndef CACHE_GLSL
#define CACHE_GLSL
const uint CACHE_SALTOS = 128u, CACHE_NADA = 0xFFFFFFFFu;   // casillas que se miran, como mucho, antes de dejar un sitio fuera
const uint CACHE_TRAMO = 16u;        // cada cuántas casillas ocupadas seguidas se va a buscar a otra parte de la tabla
const float CACHE_MAX = 1024000.;    // en blancos: más brillo no cabría en 32 bits. Un tope de unos miles quita luz a los destellos
// clave: qué sitio es, 0 si está libre. suma: lo apuntado en este instante. luz: lo de los anteriores (color y cuántos), que es lo que se lee.
// Van seguidas, y cuántas casillas hay depende del tamaño de la imagen (`casillas_cache`, en carga.blood).
layout(buffer_reference, scalar, buffer_reference_align = 4) buffer CacheClaves { uint d[]; };
layout(buffer_reference, scalar, buffer_reference_align = 4) buffer CacheSumas { uint d[]; };
layout(buffer_reference, scalar, buffer_reference_align = 4) buffer CacheLuces { float d[]; };
CacheSumas sumas_cache(uint64_t tabla, uint casillas) { return CacheSumas(tabla + 4ul * uint64_t(casillas)); }
CacheLuces luces_cache(uint64_t tabla, uint casillas) { return CacheLuces(tabla + 20ul * uint64_t(casillas)); }

#ifdef CON_AZAR
const uint CACHE_MINIMO = 1u;        // con menos apuntes, el camino sigue como si no hubiera caché
const uint CACHE_ENSENA = 16u;       // uno de cada tantos bloques de píxeles sigue un choque más para apuntar
const float CACHE_MATE = .9;         // qué parte de los rebotes tiene que ser mate para usarla ahí
const float CACHE_HUELLA = 3.;       // se lee cuando el haz del camino ya mide esto, en casillas: ni los reflejos nítidos ni los rincones la ven
const uint CACHE_CADENA = 3u;        // sitios que apunta cada camino
// `pc.cache_px` lleva dos números: abajo, el lado de una casilla en píxeles; en los ocho bits de arriba, a qué potencia de dos hay
// que elevar para saber cuántas casillas tiene la tabla.
uint cache_n() { return 1u << (pc.cache_px >> 24); }
bool g_ensena = false;                // los caminos de este píxel apuntan
// Lado de las casillas: los mismos píxeles vistos desde la cámara, estén cerca o lejos
float lado_cache(vec3 p) { return exp2(ceil(log2(max(distance(p, T_.cam), 1e-3) * 2. * T_.tan_fov / float(T_.res.y) * float(pc.cache_px & 0xFFFFFFu)))); }
uvec2 clave_cache(vec3 p, vec3 n, float lado) {
  ivec3 c = ivec3(floor((p + n * lado * .03) / lado)); vec3 a = abs(n);   // un poco hacia fuera: una pared justo en el borde no salta de casilla
  uint cara = a.x > a.y && a.x > a.z ? (n.x > 0. ? 0u : 1u) : a.y > a.z ? (n.y > 0. ? 2u : 3u) : (n.z > 0. ? 4u : 5u);
  uint d = floatBitsToUint(lado) ^ cara, h = mezcla(mezcla(mezcla(uint(c.x), uint(c.y)), uint(c.z)), d);
  return uvec2(h & (cache_n() - 1u), mezcla(h ^ uint(c.x) * 73856093u ^ uint(c.y) * 19349663u ^ uint(c.z) * 83492791u, d) | 1u);
}
// La casilla que se mira después de la `i`, que era la número `n`. Con la tabla medio llena se forman filas largas de casillas
// ocupadas; quien cae en una y solo mira las de al lado se queda sin sitio aunque sobre la mitad de la tabla. Y como quién se queda
// fuera depende de qué rayo llegue antes, la misma toma no sale dos veces igual. Por eso cada 16 casillas se salta a otra parte,
// que solo depende de la clave. Con 128 no se queda nadie fuera hasta tener ocupado el 85 %. Del 90 % en adelante sí queda alguno,
// y entonces la toma puede volver a no repetirse bit a bit: la imagen sigue siendo buena, porque esos caminos siguen rebotando.
uint otra_casilla(uint i, uint n, uvec2 k) { return ((n + 1u) % CACHE_TRAMO != 0u ? i + 1u : mezcla(k.y, n)) & (cache_n() - 1u); }
uint busca_cache(uvec2 k) {
  CacheClaves c = CacheClaves(pc.cache); uint i = k.x;
  for (uint n = 0u; n < CACHE_SALTOS; n++) { uint v = c.d[i]; if (v == k.y) return i; if (v == 0u) return CACHE_NADA; i = otra_casilla(i, n, k); }
  return CACHE_NADA;
}
uint sitio_cache(uvec2 k) {   // el suyo o uno libre
  CacheClaves c = CacheClaves(pc.cache); uint i = k.x;
  for (uint n = 0u; n < CACHE_SALTOS; n++) {
    uint v = c.d[i]; if (v == 0u) { v = atomicCompSwap(c.d[i], 0u, k.y); if (v == 0u) return i; }
    if (v == k.y) return i;
    i = otra_casilla(i, n, k);
  }
  return CACHE_NADA;
}
// La luz guardada alrededor de `p`. Se mira en un sitio al azar de los de al lado: así no se ven las casillas.
bool lee_cache(vec3 p, vec3 n, float lado, out vec3 luz) {
  mat3 B = base(n); uint i = busca_cache(clave_cache(p + lado * ((azar() - .5) * B[0] + (azar() - .5) * B[1]), n, lado));
  if (i == CACHE_NADA) return false;
  CacheLuces c = luces_cache(pc.cache, cache_n()); float k = c.d[4u * i + 3u]; if (k < float(CACHE_MINIMO)) return false;
  luz = vec3(c.d[4u * i], c.d[4u * i + 1u], c.d[4u * i + 2u]) * (T_.blanco / k); return true;
}
void apunta_cache(uint i, vec3 luz) {
  vec3 x = luz / T_.blanco; if (i == CACHE_NADA || any(isnan(x)) || any(isinf(x))) return;
  // Blancos enteros, redondeados al azar: con cientos de apuntes en cada sitio, la media sale igual de fina que con decimales
  uvec3 q = uvec3(clamp(x, vec3(0.), vec3(CACHE_MAX)) + vec3(azar(), azar(), azar()));
  CacheSumas c = sumas_cache(pc.cache, cache_n());
  atomicAdd(c.d[4u * i], q.x); atomicAdd(c.d[4u * i + 1u], q.y); atomicAdd(c.d[4u * i + 2u], q.z); atomicAdd(c.d[4u * i + 3u], 1u);
}
#endif
#endif
