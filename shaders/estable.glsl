// Lo que se guarda de cada fotograma para juntarlo con sus vecinos. Lo comparten movimiento.comp y estabiliza.comp.
// Dónde estaba y dónde estará el punto (en píxeles), a qué profundidad, profundidad y objeto de ahora, y giro (0..15) + deslizamiento (16..30).
struct Paso { uint antes, despues, espera, sitio, giro; };
// La primera distancia de espera siempre es positiva. Su signo marca una fuente visible.
const uint EMISOR = 0x8000u;
const uint SE_MUEVE = 0x80000000u;   // el deslizamiento es positivo, así que el bit del signo queda para el movimiento propio
const uint BRILLA = 0x8000u;   // marca que acompaña al número de objeto
const uint PELO = 0x7FFFu;     // todas las hebras son el mismo objeto: un rayo por píxel cae en una distinta cada vez, a menudo de otro tono y otra malla
layout(buffer_reference, scalar) buffer Pasos { Paso d[]; };
// Cada hueco guarda tres planos seguidos de 4 B por píxel: luz (RGB9E5), color (RGB9E5) y pasos (20 B) = 28 B por píxel.
uint64_t en_pasos(uint64_t hueco, uvec2 res) { return hueco + 8ul * uint64_t(res.x) * uint64_t(res.y); }
struct CamaraG { vec3 ojo; float tan_fov; vec3 x; float _a; vec3 y; float _b; vec3 z; float _c; };
layout(buffer_reference, scalar) readonly buffer Camaras { CamaraG d[2]; };
struct Postura { vec4 a, b, c; uint64_t verts, _libre; };
layout(buffer_reference, scalar) readonly buffer Posturas { Postura d[]; };
