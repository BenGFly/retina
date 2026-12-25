// Bits altos de LamparaG.tipo, según marcas_lampara en lamparas.blood.
const uint L_TIPO = 7u, L_DISCO = 8u, L_SIN_SOMBRA = 16u, L_SIN_MIS = 32u;
const uint L_CAMARA = 64u, L_LINEAL = 128u, L_CONSTANTE = 256u, L_SUAVIZADO = 512u;

const bool L_BASICAS = (L_FUNCIONES & ~L_PANELES) == 1u;
const bool L_SUELTOS = EXACTO && (L_FUNCIONES & L_PANELES_SUELTOS) != 0u;   // algún panel sin importancia múltiple (panel.glsl)
const bool L_OTRAS = (L_FUNCIONES & 1u) != 0u;
const bool L_DISCOS = (L_FUNCIONES & L_DISCO) != 0u;
const bool L_VISIBLES = (L_FUNCIONES & L_CAMARA) != 0u;
const bool L_DIRECTAS = (L_FUNCIONES & L_SIN_MIS) != 0u;
const bool L_SIN_SOMBRAS = (L_FUNCIONES & L_SIN_SOMBRA) != 0u;
const bool L_TOPES = (L_FUNCIONES & 1024u) != 0u;
const bool L_CAIDA = (L_FUNCIONES & (L_LINEAL | L_CONSTANTE | L_SUAVIZADO)) != 0u;

bool es_disco(uint marcas, float radio) {
  return L_DISCOS && (!L_OTRAS || ((marcas & L_DISCO) != 0u && radio > 0.));
}

bool recibe_lampara(uint marcas, uint rebote) {
  uint fin = marcas >> 10;
  return fin == 0u || rebote < fin;
}

// La geometría ya aporta 1/t². El nodo Light Falloff multiplica esa
// contribución usando la distancia hasta la muestra, también en los paneles.
// Adaptación de Light Falloff de Cycles (Apache-2.0, Copyright 2011-2022 Blender Foundation). Véase THIRD_PARTY.md.
float caida_lampara(LamparaG l, uint marcas, float t) {
  if (!L_CAIDA || l.tipo == 2u) return 1.;
  float t2 = t * t;
  float f = (marcas & L_LINEAL) != 0u ? t : (marcas & L_CONSTANTE) != 0u ? t2 : 1.;
  if ((L_FUNCIONES & L_SUAVIZADO) != 0u && (marcas & L_SUAVIZADO) != 0u) {
    float s = l.tipo >= 3u ? l.radio : l.u.x;
    f *= t2 / (t2 + s);
  }
  return f;
}

// Para Cycles, un brillo por debajo de esta rugosidad es un espejo, y a un espejo solo llega la luz que encuentra el rebote. Una
// lámpara sin importancia múltiple no sale en los rebotes, así que ahí no se ve. En capas() esa rugosidad ya no se distingue de 0,03.
const float ESPEJO = .00376;
bvec2 g_espejo = bvec2(false);   // si lo son el brillo de la base y el del barniz, en el choque de ahora
Capas sin_espejos(Capas c) {
  if (g_espejo.x) c.mas = vec3(0.);
  if (g_espejo.y) c.ac = 1e9;   // un lóbulo tan ancho no brilla en ninguna parte, y lo que el barniz quita debajo no cambia
  return c;
}

// Disco perpendicular al segmento del punto iluminado al centro. La densidad
// del área uniforme pasa a ángulo sólido con el mismo coseno en ambos caminos.
vec3 toma_disco(LamparaG l, bool por_angulo, vec3 p, out vec3 d, out float t, out float pl) {
  vec3 q = l.p - p;
  float d2 = dot(q, q);
  if (d2 <= 0.) { t = pl = 0.; d = vec3(0.); return vec3(0.); }
  float s = sqrt(d2);
  vec2 u = azar2();
  if (por_angulo) {
    // Sin importancia múltiple nada le pone tope al peso, y pegado al disco saldrían puntos blancos, como con los paneles (panel.glsl).
    // Desde el punto el disco es un cono: repartido por ángulo, todas las muestras pesan lo mismo. `ancho` es 1 - cos del borde.
    float m = sqrt(l.radio * l.radio + d2), ancho = l.radio * l.radio / (m * (m + s));
    d = cono_luz(q / s, ancho, u);
    t = s / (1. - u.x * ancho); pl = 0.;
    return l.luz * (apertura(l, d, d2) * 2. / (m * (m + s)));
  }
  float a = 2. * PI * u.y;
  vec3 v = q + base(q / s) * vec3(cos(a), sin(a), 0.) * (l.radio * sqrt(u.x));
  float t2 = dot(v, v);
  t = sqrt(t2); d = v / t;
  float c = s / t;
  pl = t2 / (PI * l.radio * l.radio * c);
  return l.luz * (apertura(l, d, d2) * c / t2);
}

#include "panel.glsl"

vec3 toma_lampara_blender(LamparaG l, vec3 p, out vec3 d, out float t, out float pl) {
  if (L_BASICAS) return toma_lampara(l, p, d, t, pl);
  uint marcas = l.tipo;
  l.tipo &= L_TIPO;
  bool sin_mis = L_DIRECTAS && (marcas & L_SIN_MIS) != 0u;
  vec3 luz, q = l.p - p;
  if (es_disco(marcas, l.radio)) luz = toma_disco(l, EXACTO && sin_mis, p, d, t, pl);
  else if (L_SUELTOS && sin_mis && l.tipo >= 3u && toma_panel(l, q, luz)) { t = length(q); d = q / t; }
  else luz = toma_lampara(l, p, d, t, pl);
  if (sin_mis) pl = 0.;
  return L_CAIDA ? luz * caida_lampara(l, marcas, t) : luz;
}

vec3 golpe_disco(LamparaG l, uint marcas, vec3 q, vec3 d, float limite, float pdf, float ya) {
  float d2 = dot(q, q), a = dot(q, d);
  if (a <= 0.) return vec3(0.);
  float t = d2 / a;
  if (t <= ya || t >= limite + ya) return vec3(0.);
  vec3 x = t * d - q;
  float r2 = l.radio * l.radio;
  if (dot(x, x) > r2) return vec3(0.);
  float c = a / sqrt(d2), area = PI * r2;
  float w = peso_luz(pdf, t * t / (c * area));
  return l.luz * (apertura(l, d, d2) * caida_lampara(l, marcas, t) * w / area);
}
