// De dónde le llega la luz a cada zona de la imagen, aprendido de los instantes anteriores del mismo fotograma.
//
// En una habitación con una ventana, casi todos los rebotes elegidos por el material acaban en la pared y unos pocos en la
// ventana, que es la que manda: eso es el ruido. Aquí cada bloque de 16×16 píxeles apunta en un mapa de direcciones cuánta luz
// ha traído cada rebote (guia_suma) y guia.comp lo convierte en una tabla para sortear. El primer rebote de cada camino se elige
// parte con el material y parte con la tabla, y se divide por la probabilidad de las dos: la media de la imagen no cambia.
#ifndef GUIA_GLSL
#define GUIA_GLSL
const uint GUIA_LADO = 16u;      // casillas por lado del mapa de direcciones
const uint GUIA_BLOQUE = 16u;    // píxeles por lado de cada zona
const uint GUIA_ALFAS = 5u;      // repartos entre material y tabla que se comparan: 0, 1/4, 1/2, 3/4 y 0,9
const uint GUIA_TABLA = 4u + (GUIA_LADO + 1u) + GUIA_LADO * (GUIA_LADO + 1u);   // cabecera, filas y casillas de cada fila, acumuladas
const uint GUIA_SUMAS = GUIA_LADO * GUIA_LADO + GUIA_ALFAS;
const uint GUIA_LUCES = 128u;    // tramos de la lista de luces entre los que se reparten los rayos de sombra; igual que en instante.blood
const uint GUIA_TAM = GUIA_TABLA + GUIA_SUMAS + 2u * GUIA_LUCES + 1u;           // en números de 32 bits; igual que en carga.blood
const uint GUIA_APRENDE = 16u;   // instantes que se apuntan: con más, las sumas no cabrían en 32 bits
const float GUIA_ESCALA = 262144.;
layout(buffer_reference, scalar, buffer_reference_align = 4) buffer Guia { float cuanto; uint listo; float libre[2]; float d[]; };   // cuanto: parte de los rebotes que elige la tabla
layout(buffer_reference, scalar, buffer_reference_align = 4) buffer SumasGuia { uint d[]; };
Guia guia_de(uint64_t sitio, uint b) { return Guia(sitio + 4ul * uint64_t(GUIA_TAM) * uint64_t(b)); }
SumasGuia sumas_de(uint64_t sitio, uint b) { return SumasGuia(sitio + 4ul * (uint64_t(GUIA_TAM) * uint64_t(b) + uint64_t(GUIA_TABLA))); }
// Al final de cada zona, lo que ha traído cada tramo de luces y la tabla para sortearlos
layout(buffer_reference, scalar, buffer_reference_align = 4) buffer LucesZona { uint suma[GUIA_LUCES]; float acum[GUIA_LUCES + 1u]; };
LucesZona luces_de(uint64_t zona) { return LucesZona(zona + 4ul * uint64_t(GUIA_TABLA + GUIA_SUMAS)); }
float alfa_guia(uint i) { return i == 4u ? .9 : .25 * float(i); }

// La esfera extendida en un cuadrado sin cambiar las áreas (Clarberg 2008): todas las casillas valen el mismo ángulo sólido
vec2 en_cuadro(vec3 d) {
  vec3 a = abs(d); float r = sqrt(max(1. - a.z, 0.)), f = atan(min(a.x, a.y), max(a.x, a.y)) * 2. / PI; if (a.x < a.y) f = 1. - f;
  vec2 p = vec2(r - f * r, f * r); if (d.z < 0.) p = 1. - p.yx;
  return clamp(vec2(d.x < 0. ? -p.x : p.x, d.y < 0. ? -p.y : p.y) * .5 + .5, 0., .99999994);
}
vec3 de_cuadro(vec2 p) {
  vec2 q = 2. * p - 1., a = abs(q); float s = 1. - a.x - a.y, r = 1. - abs(s), f = (r <= 0. ? 1. : (a.y - a.x) / r + 1.) * PI / 4., k = r * sqrt(max(2. - r * r, 0.));
  return vec3(q.x < 0. ? -cos(f) * k : cos(f) * k, q.y < 0. ? -sin(f) * k : sin(f) * k, s < 0. ? r * r - 1. : 1. - r * r);
}
uint casilla_guia(vec3 d) { uvec2 c = min(uvec2(en_cuadro(d) * float(GUIA_LADO)), GUIA_LADO - 1u); return c.y * GUIA_LADO + c.x; }
// Con qué densidad sortea la tabla la dirección `d`
float pdf_guia(Guia g, vec3 d) {
  uint c = casilla_guia(d), y = c / GUIA_LADO, x = c % GUIA_LADO, f = GUIA_LADO + 1u + y * (GUIA_LADO + 1u) + x;
  return (g.d[y + 1u] - g.d[y]) * (g.d[f + 1u] - g.d[f]) * float(GUIA_LADO * GUIA_LADO) / (4. * PI);
}
uint busca_guia(Guia g, uint desde, inout float u) {
  uint a = 0u, b = GUIA_LADO - 1u;
  while (a < b) { uint m = (a + b + 1u) >> 1; if (g.d[desde + m] <= u) a = m; else b = m - 1u; }
  float p = g.d[desde + a], q = g.d[desde + a + 1u]; u = clamp((u - p) / max(q - p, 1e-12), 0., .99999994); return a;
}
vec3 toma_guia(Guia g, vec2 u) {
  uint y = busca_guia(g, 0u, u.y), x = busca_guia(g, GUIA_LADO + 1u + y * (GUIA_LADO + 1u), u.x);
  return de_cuadro((vec2(x, y) + u) / float(GUIA_LADO));
}

#ifdef CON_AZAR
// --- lo que usa el trazador ---------------------------------------------------------------------
uint64_t g_tabla = 0ul;            // zona de esta muestra
float g_guia = 0.;                 // en este choque, qué parte de los rebotes elige la tabla
float g_antes = -1., g_dens, g_mat, g_tab, g_escala;   // del primer rebote: luz que ya había, su densidad, la de cada forma de elegir y cuánto admite la tabla
uint g_casilla;
// Las luces, por tramos seguidos de la lista (instante.blood los escribe detrás): dónde empieza cada uno y la potencia que queda antes
layout(buffer_reference, scalar, buffer_reference_align = 4) readonly buffer TramosLuz { uint desde[GUIA_LUCES + 1u]; float antes[GUIA_LUCES + 1u]; };
const uint CANDIDATAS = 6u;        // luces que se comparan antes de lanzar el rayo de sombra
const uint DE_TABLA = 3u;          // de ellas, las que salen de la tabla de la zona
bool g_luces = false;              // este choque usa la tabla de luces de la zona y le apunta lo que encuentra
float g_nota = 0.;                 // cuánto se nota aquí un cambio de luz; 0 si esta muestra no enseña nada
TramosLuz tramos_luz() { return TramosLuz(T_.luces + 72ul * uint64_t(T_.n_luces)); }
uint tramo_de(uint luz) {
  TramosLuz t = tramos_luz(); uint a = 0u, b = GUIA_LUCES - 1u;
  while (a < b) { uint m = (a + b + 1u) >> 1; if (t.desde[m] <= luz) a = m; else b = m - 1u; }
  return a;
}
// Por cuánto cambia la probabilidad de elegir una luz de ese tramo al mirar también la tabla
float mas_luz(uint tramo) {
  LucesZona z = luces_de(g_tabla); if (z.acum[GUIA_LUCES] <= 0.) return 1.;
  TramosLuz t = tramos_luz(); float k = float(DE_TABLA) / float(CANDIDATAS);
  return 1. - k + k * (z.acum[tramo + 1u] - z.acum[tramo]) / max(t.antes[tramo + 1u] - t.antes[tramo], 1e-9);
}
uint sortea_tramo(inout float u) {
  LucesZona z = luces_de(g_tabla); uint a = 0u, b = GUIA_LUCES - 1u;
  while (a < b) { uint m = (a + b + 1u) >> 1; if (z.acum[m] <= u) a = m; else b = m - 1u; }
  float p = z.acum[a], q = z.acum[a + 1u]; u = clamp((u - p) / max(q - p, 1e-12), 0., .99999994); return a;
}
void suma_luz(uint tramo, float x) { atomicAdd(luces_de(g_tabla).suma[tramo], uint(min(x * g_nota, 1.) * GUIA_ESCALA + azar())); }
// Densidad de las dos formas de elegir juntas. `parte`: con qué frecuencia el camino rebota aquí en vez de entrar en el material
float con_guia(float pb, vec3 d, float parte) { return g_guia > 0. ? mix(pb, parte * pdf_guia(Guia(g_tabla), d), g_guia) : pb; }
// Apunta el primer rebote. `veces`: con qué frecuencia se llega a él, si es por un camino de varios.
void mira_guia(float luz, vec3 d, float pb, float parte, float veces) {
  g_antes = luz; g_casilla = casilla_guia(d); g_mat = pb; g_tab = Guia(g_tabla).listo != 0u ? parte * pdf_guia(Guia(g_tabla), d) : 0.;
  g_dens = veces * (g_guia > 0. ? mix(pb, g_tab, g_guia) : pb);
}
// Suma a la zona lo que ha traído ese rebote, `x`, ya en partes de lo que se nota
void suma_guia(float x) {
  SumasGuia s = SumasGuia(g_tabla + 4ul * uint64_t(GUIA_TABLA)); x *= x;
  atomicAdd(s.d[g_casilla], uint(min(x * g_dens, 1.) * GUIA_ESCALA + azar()));
  if (Guia(g_tabla).listo != 0u) for (uint i = 0u; i < GUIA_ALFAS; i++) {
    float a = alfa_guia(i) * g_escala, p = mix(g_mat, g_tab, a), q = mix(g_mat, g_tab, g_guia);
    atomicAdd(s.d[GUIA_LADO * GUIA_LADO + i], uint(min(x * q / max(p, 1e-9), 16.) * (GUIA_ESCALA / 16.) + azar()));
  }
}
#endif
#endif
