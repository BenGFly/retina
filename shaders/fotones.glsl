// Densidad de luz en la propia superficie. El mapa guarda una lista por
// casilla. Una colisión de la tabla alarga la búsqueda sin sumar luz ajena.
const bool CON_FOTONES = (OPCIONES & 268435456u) != 0u;
const uint N_LISTAS = 524288u;
const uint SIGUIENTE = 0x00FFFFFFu;
const float ANCHO_FOTON = 2.4;  // en píxeles, a la distancia de enfoque

struct Foton {
  uint enlace, clave;
  vec3 energia, hacia;
};
layout(buffer_reference, scalar) buffer MapaFotones { uint cabeza[N_LISTAS]; Foton d[]; };

// Se corta cada lado del triángulo en n partes. Sus n² triángulos pequeños
// tienen todos la misma área, incluso en los bordes de la pieza. En las
// coordenadas baricéntricas hay dos por cuadrado, separados por la diagonal.
uvec2 celda_foton(rayQueryEXT q, out float area) {
  uint i = uint(rayQueryGetIntersectionInstanceCustomIndexEXT(q, true));
  uint k = uint(rayQueryGetIntersectionPrimitiveIndexEXT(q, true));
  Inst ob = Insts(T_.insts).d[i];
  Uints ind = Uints(ob.indices); Verts v = Verts(ob.verts);
  vec3 a = v.d[ind.d[3u*k]].p, b = v.d[ind.d[3u*k+1u]].p, c = v.d[ind.d[3u*k+2u]].p;
  mat3 m = mat3(rayQueryGetIntersectionObjectToWorldEXT(q, true));
  area = .5 * length(cross(m * (b-a), m * (c-a)));
  float lado = ANCHO_FOTON * 2. * T_.tan_fov * T_.foco / float(T_.res.y);
  // Con la lente abierta un punto desenfocado reparte su luz entre muchos
  // píxeles. Ampliamos la casilla sin salir del triángulo. Variar el tamaño
  // entre instantes evita que se dibujen las mismas aristas en toda la foto.
  lado = clamp(3. * T_.lente, lado, 16. * lado);
  lado *= .7 + .6 * a01(mezcla(0xacd923fbu, T_.trozo));
  // A partir de 8 × 196 608 fotones crece la resolución del mapa. Al
  // cuadruplicar la cantidad, el área se reduce a la mitad y cada casilla
  // sigue recibiendo el doble de muestras.
  float total = float(pc.cantidad) * float(T_.n_trozos);
  lado *= inversesqrt(sqrt(max(1., total / 1572864.)));
  float n = clamp(floor(.5 + sqrt(area) / max(lado, 1e-8)), 1., 32767.);
  area /= n*n;
  vec2 uv = n * rayQueryGetIntersectionBarycentricsEXT(q, true);
  uvec2 t = uvec2(min(floor(uv), vec2(n - 1.)));
  uint diagonal = uint(fract(uv.x) + fract(uv.y) > 1.);
  uint l = t.x | (t.y << 15) | (diagonal << 30);
  uint fila = mezcla(mezcla(i, k), l) & (N_LISTAS - 1u);
  return uvec2(fila, mezcla(mezcla(l, i), k));
}

// Una pared fina y una córnea que no da sombra no se usan como concentradores.
// La lista de destinos se prepara con el mismo criterio en fotones.blood.
bool vidrio_foton(Mat m, Inst ob) {
  return ob.mats == 0ul && m.transmision >= 1. && (m.marcas & (M_FINO | M_LLAMA | M_SIN_SOMBRA | M_ALFA)) == 0u;
}

#ifndef LANZA_FOTONES
uvec2 g_celda_salida;

// La energía ya viene dividida por el área, es decir, lleva el coseno
// geométrico. Se quita aquí porque evalua incluye el de la normal de sombreado.
vec3 recoge_fotones(uvec2 sitio, vec3 ng, mat3 B, vec3 wl, Capas c, float ps, uint reb, bool salida) {
  MapaFotones mapa = MapaFotones(pc.fotones);
  uint i = mapa.cabeza[sitio.x];
  // El orden de inserción depende del planificador de la gráfica. Sumar en
  // coma fija da exactamente el mismo resultado en cualquier orden.
  u64vec3 suma = u64vec3(0);
  while (i != 0u) {
    Foton f = mapa.d[i - 1u];
    i = f.enlace & SIGUIENTE;
    if (sitio.y != f.clave || reb + 1u + (f.enlace >> 24) > T_.rebotes + 8u) continue;
    float cs = dot(ng, f.hacia);
    if (cs <= 0.) continue;
    vec3 wi = f.hacia * B;
    float pdf;
    vec3 brdf = salida ? vec3(max(wi.z, 0.) * (CON_RELIEVE_BLENDER ? sombra_relieve(c.lisa, wi) : 1.) / PI) : evalua(c, wl, wi, ps, pdf);
    vec3 x = f.energia * brdf / cs;
    suma += u64vec3(max(x, vec3(0.)) * 1048576. + .5);
  }
  return vec3(suma) * (1. / 1048576.);
}
#endif
