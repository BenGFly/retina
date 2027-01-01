// Sombras y luz que llega derecha del sol y de las fuentes.
// --- sombras ------------------------------------------------------------------------------------
vec3 paso(vec3 o, vec3 d, float t) {
  rayQueryEXT q; vec3 v = vec3(1.);
  rayQueryInitializeEXT(q, accelerationStructureEXT(T_.acel), gl_RayFlagsTerminateOnFirstHitEXT | CARAS, MASCARA_SOMBRA, o, 0., d, t);
  while (rayQueryProceedEXT(q)) {
    // solo llegan aquí los objetos marcados como transparentes
    int i = rayQueryGetIntersectionInstanceCustomIndexEXT(q, false), k = rayQueryGetIntersectionPrimitiveIndexEXT(q, false);
    Inst I = Insts(T_.insts).d[i]; uint im = I.mats != 0ul ? Uints(I.mats).d[k] : I.material;
    Mat m = Mats(T_.mats).d[im];
    if ((m.marcas & ((CON_FINO_LLAMA ? M_LLAMA : 0u) | M_SIN_SOMBRA)) != 0u) continue;
    float a = CON_ALFA ? opacidad(q, I, uint(k), im, m) : 1.;
    if (a <= 0.) continue;
    if (CON_FINO_LLAMA && (m.marcas & M_FINO) != 0u) {
      uvec3 tri = indices_de(I, uint(k)); Verts vs = Verts(I.verts); vec2 b = rayQueryGetIntersectionBarycentricsEXT(q, false);
      vec3 n = (1. - b.x - b.y) * vs.d[tri.x].n + b.x * vs.d[tri.y].n + b.y * vs.d[tri.z].n;
      if (CON_NORMALES_PLANAS && all(equal(n, vec3(0.)))) {
        vec3 a = vs.d[tri.x].p;
        n = cross(vs.d[tri.y].p - a, vs.d[tri.z].p - a);
      }
      n = normalize(n * mat3(rayQueryGetIntersectionWorldToObjectEXT(q, false)));
      // En exacto, la sombra y la conexión final atraviesan la misma lámina.
      vec3 tinta = m.base;
      if (EXACTO && m.patron == 10u) {
        tinta *= (1. - b.x - b.y) * color_de(vs.d[tri.x].u) + b.x * color_de(vs.d[tri.y].u) + b.y * color_de(vs.d[tri.z].u);
      }
      if (EXACTO && CON_TEXTURAS && (m.marcas & M_MAPAS) != 0u) {
        Mapas mapas = mapas_de(im);
        if (mapas.color != 0ul) {
          vec2 h;
          vec2 uv = uv_candidata(q, I, tri, b, h);
          tinta *= muestra_mapa(mapas.color, mapas.bordes, uv, h, true, mapas.bordes >> 17);
        }
      }
      float F = fresnel(abs(dot(n, d)), m.ior); vec3 color = (1. - 2. * F / (1. + F)) * tinta;
#ifdef LUCES_BLENDER
      if ((m.marcas & M_UNA_INTERFAZ) != 0u) {
        float c = dot(n, d);
        color = (1. - fresnel(abs(c), c > 0. ? 1. / m.ior : m.ior)) * tinta;
      }
#endif
      v *= CON_ALFA ? mix(vec3(1.), color, a) : color; continue;
    }
    if (a < 1.) { v *= 1. - a; continue; }
    rayQueryConfirmIntersectionEXT(q);
  }
  if (rayQueryGetIntersectionTypeEXT(q, true) != gl_RayQueryCommittedIntersectionNoneEXT) return vec3(0.);
  if (CON_CAJAS && lum(v) > 0.) v *= cruza_humo(o, d, t);
  return v;
}

#include "lamparas.glsl"
#ifdef LUCES_BLENDER
uint g_rebote_luz;
#endif

// Si la luz de `d` puede llegar: por delante o, en una lámina fina, también por detrás. Las dos normales tienen que estar de acuerdo.
bool llega(int modo, vec3 ng, vec3 n, vec3 d, Capas c) {
  if (EXACTO && modo == 4) return dot(ng, d) * dot(n, d) > 0.;
  if (CON_HOJA && modo == 0 && c.ph > 0.) return dot(ng, d) * dot(n, d) > 0.;
  return modo >= 2 || dot(ng, d) > 0.;
}

// El pelo y el humo no tienen una cara de salida. El vidrio y las láminas
// sí, de modo que el origen de la sombra depende de hacia dónde sale el rayo.
vec3 inicio_sombra(int modo, vec3 p, vec3 ng, vec3 d) {
  if (modo == 2 || modo == 3) return p;
  vec3 n = dot(ng, d) > 0. ? ng : -ng;
  return modo == 1 ? aparta(p, n) : salida_cara(p, n);
}

// El origen de la sombra ya se apartó de la superficie. La dirección y
// el alcance deben salir de ese nuevo origen o la luz se tapa a sí misma.
// Separa el extremo hacia el lado visible del emisor. Una dieciseisava
// parte del desplazamiento de aparta equivale a unos 16 ULP en el eje
// principal, suficiente para no atravesar el propio triángulo al redondear.
vec3 paso_emisor(vec3 o, vec3 q, vec3 nl, vec3 d) {
  vec3 lado = dot(nl, d) < 0. ? nl : -nl;
  vec3 v = (q - o) + (aparta(q, lado) - q) * (1. / 16.);
  float t = length(v);
  if (!(dot(v, d) > 0.)) return vec3(0.);
  return paso(o, v / t, t * .9999998);
}

const float DE_ESPALDAS = .1;   // lo que cuenta en esa comparación una que da la espalda. No cambia la media, solo cuántas veces sale

// Cuánta de la luz que llega por `d` devuelve este punto (con su coseno) y con qué densidad la habría encontrado el rebote
vec3 devuelve(vec3 d, vec3 wo, vec3 o, mat3 B, Capas c, int modo, float sin_difuso, float entra, Fibra h, out float pb) {
  pb = 0.;
  if (CON_PELO && modo == 3) return evalua_fibra(h, d, pb);
  if (EXACTO && modo == 4) return evalua_vidrio(c, o, d * B, pb);
  if (modo == 2) { pb = fase(-dot(wo, d), entra); return vec3(pb); }
  float cs = max(dot(B[2], d), 0.) / PI;
  if (modo == 1) { pb = CON_GUIA ? con_guia(cs, d, 1.) : cs; return vec3(CON_RELIEVE_BLENDER ? cs * sombra_relieve(c.lisa, d * B) : cs); }
  vec3 f = evalua(c, o, d * B, sin_difuso, pb); pb = max(pb - c.pd * entra * cs, 0.);
  if (CON_GUIA) pb = con_guia(pb, d, 1. - c.pd * entra);
  return f;
}

// `precise` en hoja aparte: conserva el redondeo exacto sin propagar NoContraction por los bucles del trazador.
vec3 mate_exacto(vec3 dif, float c) { precise vec3 f = dif * c / PI; return f; }

const uint PROPUESTAS = 3u;
const bool ESCENA_LISA = ESCENA_MATE || ESCENA_DIELECTRICA;
const uint INDIRECTAS = 2u;
// En el último reflejo fino, las siete propuestas de luz compiten con una
// microcara. Usamos el mismo equilibrio en las dos ramas del estimador.
const uint ULTIMAS = 7u;

// Las dos ramas del MIS han de sumar uno, también en la última conexión.
// Salvo en el reflejo fino, en exacto sin guía ponderamos como si hubiera
// dos propuestas de luz por una de material, aunque el primer choque
// mire más candidatos. La parte directa ya incluye la división por pl.
const bool EQUILIBRA_MALLAS = EXACTO && !CON_GUIA;
float peso_rebote_malla(float pb, float pl) {
  if (EQUILIBRA_MALLAS) return pb / (pb + float(INDIRECTAS) * pl);
  return pb * pb / (pb * pb + pl * pl);
}
float peso_directo_malla(float pl, float pb, float cobertura, uint n) {
  if (EQUILIBRA_MALLAS) return float(n) * cobertura / (float(n) * pl + pb);
  return cobertura * pl / (pl * pl + pb * pb);
}

// Con el sorteo estratificado, si cada intervalo mide al menos un estrato,
// todas las fuentes reciben una muestra. Para una fuente más rara se
// conserva la segunda oportunidad de encontrarla con el rebote.
bool cubre_mallas() {
  if (!EXACTO || CON_GUIA || T_.n_luces == 0u || T_.n_luces > PROPUESTAS) return false;
  for (uint i = 0u; i < T_.n_luces; ++i) if (Luces(T_.luces).d[i].prob < 1. / float(PROPUESTAS)) return false;
  return true;
}

// Coordenadas del punto del triángulo más cercano al origen. Si la
// perpendicular cae fuera, se busca la más cercana de las tres aristas.
vec2 pie_triangulo(vec3 a, vec3 e, vec3 f, vec3 n) {
  vec2 b = vec2(dot(cross(-a, f), n), dot(cross(e, -a), n)) / dot(n, n);
  if (min(b.x, b.y) >= 0. && b.x + b.y <= 1.) return b;
  vec3 r = f - e;
  float t = clamp(-dot(a, e) / dot(e, e), 0., 1.), s = clamp(-dot(a, f) / dot(f, f), 0., 1.);
  float z = clamp(-dot(a + e, r) / dot(r, r), 0., 1.);
  vec3 x = a + t * e, y = a + s * f, w = a + e + z * r;
  float xx = dot(x, x), yy = dot(y, y), zz = dot(w, w);
  return min(xx, yy) > zz ? vec2(1. - z, z) : xx < yy ? vec2(t, 0.) : vec2(0., s);
}

// Devuelve el inverso de la densidad por superficie. Lejos se conserva la
// muestra uniforme. Cerca, sin el peso del rebote, hay que compensar el 1/r².
// Se abre el triángulo en tres desde el pie Q. Visto desde la perpendicular
// a Q a distancia h, cada radio cubre un ángulo de 90 grados o menos. La
// distancia real siempre es igual o mayor, también si Q cae en una arista.
float area_mate(Luz l, vec3 p, vec3 n, float dob, vec2 u, inout vec2 bc) {
  vec3 a = l.p - p, e = l.e1, f = l.e2;
  float lado2 = max(dot(e, e), max(dot(f, f), dot(e - f, e - f)));
  // Como en panel.glsl, cerca es a menos de un cuarto del lado mayor.
  if (!(dob > 0.) || 16. * dot(a, n) * dot(a, n) > lado2 * dot(n, n)) return .5 * dob;
  vec2 b = pie_triangulo(a, e, f, n);
  vec3 x = -b.x * e - b.y * f, y = x + e, z = x + f, q = a - x;
  float h2 = dot(q, q);
  if (!(h2 > 0.) || 16. * h2 > lado2) return .5 * dob;
  // Cada arista se parte por la bisectriz. Se interpola en la cuerda
  // entre direcciones unitarias para no perder la parte que se ve de cerca.
  vec3 d = sqrt(h2 + vec3(dot(x, x), dot(y, y), dot(z, z)));
  vec3 t = d / (d + d.yzx);
  vec3 mx = mix(x, y, t.x), my = mix(y, z, t.y), mz = mix(z, x, t.z);
  vec3 m = sqrt(h2 + vec3(dot(mx, mx), dot(my, my), dot(mz, mz)));
  vec3 peso = 2. * dob * max(vec3(b.y, 1. - b.x - b.y, b.x), vec3(0.)) / ((d + d.yzx) * m);
  float suma = peso.x + peso.y + peso.z, elige = u.x * suma;
  vec3 i = elige < peso.x ? vec3(1., 0., 0.) : elige < peso.x + peso.y ? vec3(0., 1., 0.) : vec3(0., 0., 1.);
  float donde = clamp((elige - dot(i, vec3(0., peso.x, peso.x + peso.y))) / max(dot(i, peso), 1e-30), 0., 1.);
  vec3 extremo = donde < .5 ? i : i.zxy;
  float r = abs(2. * donde - 1.), l0 = (1. - r) / dot(i, m), l1 = r / dot(extremo, d);
  vec2 borde = (l0 * mix(i, i.zxy, dot(i, t)).yz + l1 * extremo.yz) / (l0 + l1);
  // Dentro de ese radio el coseno es uniforme. El cuadrado de k es
  // el jacobiano de la cuerda, entre 1/2 y 1 por haber partido la arista.
  vec3 w = x + borde.x * e + borde.y * f;
  float h = sqrt(h2), h1 = sqrt(h2 + dot(w, w)), co = mix(1., h / h1, u.y);
  float dist = h / co, k = h1 * (l0 + l1);
  bc = mix(b, borde, min(1., dist * sqrt(u.y * (1. + co) / (h1 * (h + h1)))));
  return suma * dist * dist * dist / (h * (1. + h / h1) * k * k);
}

// Al cerrar un reflejo fino, el sorteo de luz directa ya cubre el difuso.
// Reservar la dirección del material para la microcara. Se evalúa la BRDF
// completa en ambos sorteos y se usan las mismas densidades en los dos.
Capas solo_reflejo(Capas c) {
  c.pd = 0.; c.ps = 1.;
  return c;
}

// En esta variante todos los objetos son opacos y de emisión constante.
// Si el rayo no termina en una fuente de la lista, no hace falta levantar
// la superficie ni entrar otra vez en el bucle del trazador.
vec3 reflejo_final(vec3 p, vec3 ng, mat3 B, vec3 o, Capas c, vec2 u) {
  c = solo_reflejo(c);
  vec3 i = reflect(-o, microcara(o, c.a, u)), d = B * i;
  if (i.z <= 0. || dot(d, ng) <= 0.) return vec3(0.);
  rayQueryEXT q;
  rayQueryInitializeEXT(q, accelerationStructureEXT(T_.acel), gl_RayFlagsOpaqueEXT | CARAS, TODO, salida_cara(p, ng), 0., d, 1e6);
  while (rayQueryProceedEXT(q)) {}
  if (rayQueryGetIntersectionTypeEXT(q, true) == gl_RayQueryCommittedIntersectionNoneEXT) return vec3(0.);
  int luz = Insts(T_.insts).d[rayQueryGetIntersectionInstanceCustomIndexEXT(q, true)].luz;
  if (luz < 0) return vec3(0.);
  Luz l = Luces(T_.luces).d[uint(luz) + rayQueryGetIntersectionPrimitiveIndexEXT(q, true)];
  float t = rayQueryGetIntersectionTEXT(q, true);
  float pl = l.prob * t * t / max(.5 * abs(dot(cross(l.e1, l.e2), d)), 1e-12);
  float pb;
  vec3 f = evalua_capas(c, o, i, 0., true, pb);
  // El peso de la rama del reflejo, dividido por pb sin dividir entre cero.
  return f * Mats(T_.mats).d[l.material & ~MUESTRA_LUZ].emision / (pb + float(ULTIMAS) * pl);
}

// Luz directa en un punto. `modo` 0: capas opacas; 1: difuso puro (salida de la cera o la piel); 2: una mota de humo,
// sin superficie, que reparte la luz según `entra` (hacia delante o hacia atrás). `sin_difuso` es la parte
// del difuso que entra en el material y `entra`, la probabilidad de que el camino la siga: se cuenta en su propia rama.
// El modo 3 (pelo) y el 4 (vidrio rugoso) también reciben luz desde detrás.
// En el último choque, solo_fuente entrega todo el peso al emisor. Si se
// pide espejo_final, se comparte con una muestra de la microcara.
vec3 luz_directa(vec3 p, vec3 ng, mat3 B, vec3 wo, Capas c, int modo, float sin_difuso, float entra, Fibra h, bool solo_fuente, bool secundaria, bool espejo_final) {
  vec3 L = vec3(0.); vec3 o = wo * B;
  if (CON_LAMPARAS) for (uint i = 0u; i < T_.n_lamparas; ++i) {
    vec3 d; float t, pl;
#ifdef LUCES_BLENDER
    LamparaG l = lampara(i);
    if (L_TOPES && !recibe_lampara(l.tipo, g_rebote_luz)) continue;
    vec3 luz = toma_lampara_blender(l, p, d, t, pl);
#else
    vec3 luz = toma_lampara(lampara(i), p, d, t, pl);
#endif
    if (lum(luz) <= 0. || !llega(modo, ng, B[2], d, c)) continue;
#ifdef LUCES_BLENDER
    float pb; vec3 f = devuelve(d, wo, o, B, L_DIRECTAS && modo == 0 && (l.tipo & L_SIN_MIS) != 0u ? sin_espejos(c) : c, modo, sin_difuso, entra, h, pb);
#else
    float pb; vec3 f = devuelve(d, wo, o, B, c, modo, sin_difuso, entra, h, pb);
#endif
#ifdef LUCES_BLENDER
    if (L_SIN_SOMBRAS && (l.tipo & L_SIN_SOMBRA) != 0u) {
      if (lum(f) > 0.) L += f * luz * peso_luz(pl, pb);
      continue;
    }
#endif
    if (lum(f) > 0.) L += f * luz * peso_luz(pl, pb) * paso(inicio_sombra(modo, p, ng, d), d, t);
  }
  if (lum(T_.sol_color) > 0.) {
    vec2 u = azar2(); float z = 1. - u.x * (1. - T_.sol_cos), r = sqrt(max(0., 1. - z * z)); vec3 d = base(T_.sol_dir) * vec3(r * cos(2. * PI * u.y), r * sin(2. * PI * u.y), z);
    float pb; vec3 f = CON_PELO && modo == 3 ? evalua_fibra(h, d, pb, true) : modo == 2 ? vec3(fase(-dot(wo, d), entra)) : modo == 1 ? devuelve(d, wo, o, B, c, 1, 0., 0., h, pb) : EXACTO && modo == 4 ? evalua_vidrio(c, o, d * B, pb) : evalua(c, o, d * B, sin_difuso, pb);
    if (lum(f) > 0. && llega(modo, ng, B[2], d, c)) L += f * T_.sol_color * paso(inicio_sombra(modo, p, ng, d), d, 1e5);
  }
  if (CON_BUSCA_CIELO) {
    float pl, pb; vec3 d = toma_cielo(azar2(), pl), f = devuelve(d, wo, o, B, c, modo, sin_difuso, entra, h, pb);
    if (pl > 0. && lum(f) > 0. && llega(modo, ng, B[2], d, c)) L += f * cielo(d) * (pl / (pl * pl + pb * pb)) * paso(inicio_sombra(modo, p, ng, d), d, 1e6);
  }
  if (T_.n_luces > 0u) {
    // Se miran varias fuentes repartidas por potencia y el rayo de sombra va a una sola, elegida según lo que cada una daría aquí
    // si nada la tapara. La media es la misma que con una al azar, y casi siempre se acierta con la que importa.
    // Si bastan dos triángulos, tomar una muestra de cada uno ahorra la tercera.
    // Cada uno pesa 1/2, aunque las potencias difieran. Se refleja el par
    // aleatorio para compensar fluctuaciones sin cambiar las dos marginales.
    bool pareja = solo_fuente && T_.n_luces == 2u;
    // Con muchas luces, cuando basta el sorteo directo se prueban seis
    // direcciones. Solo la elegida lanza un rayo de sombra.
    bool muchas = T_.n_luces > PROPUESTAS;
    uint cuantas = pareja ? 2u : CON_GUIA ? CANDIDATAS : PROPUESTAS;
    if (espejo_final) cuantas = ULTIMAS;
    else if (solo_fuente && muchas) cuantas = 2u * PROPUESTAS;
    else if (EQUILIBRA_MALLAS && !ESCENA_LISA && secundaria && muchas) cuantas = INDIRECTAS;
    Luces ls = Luces(T_.luces); vec3 mejor = vec3(0.), hacia = vec3(0.), punto = vec3(0.), cara = vec3(0.); float suma = 0., suya = 0., lejos = 0., e0 = azar1(), cambia = azar1(); vec2 u0 = azar2();
    bool tabla = CON_GUIA && g_luces && luces_de(g_tabla).acum[GUIA_LUCES] > 0.; uint cual = 0u, de_tabla = tabla ? DE_TABLA : 0u;
    // Densidad de la normal visible, dividida por el jacobiano del
    // reflejo. Esta forma de G1 / (4 coseno) también sirve de canto.
    float factor = 0.;
    if (ESCENA_DIELECTRICA) {
      float co = max(o.z, 0.);
      factor = 1. / (2. * (co + sqrt(co * co + c.a * c.a * (1. - co * co))));
    }
    uint n_luz = espejo_final ? ULTIMAS : INDIRECTAS;
    float mejor_pl = 0.;
    for (uint j = 0u; j < cuantas; j++) {
      uint a = 0u, b = T_.n_luces - 1u, tramo = 0u; float e;
      if (j < de_tabla) {   // un tramo de los que han alumbrado esta zona y, dentro, una luz por su potencia
        TramosLuz t = tramos_luz(); e = (float(j) + e0) / float(de_tabla); tramo = sortea_tramo(e);
        a = t.desde[tramo]; b = max(t.desde[tramo + 1u], a + 1u) - 1u; e = mix(t.antes[tramo], t.antes[tramo + 1u], e);
      } else e = (float(j - de_tabla) + fract(e0 + .5)) / float(cuantas - de_tabla);
      if (pareja) a = min(j, b);
      // El primer acumulado mayor que e sigue dentro de [a, a + ancho].
      // Si ancho es par, la mitad derecha conserva un candidato ya descartado.
      // Así el número de pasos solo depende del tamaño inicial del tramo.
      else for (uint ancho = b - a; ancho > 0u; ancho >>= 1u) {
        uint salto = (ancho + 1u) >> 1u;
        a = ls.d[a + (ancho >> 1u)].acum > e ? a : a + salto;
      }
      Luz l = ls.d[a]; vec2 u = pareja && j != 0u ? vec2(.99999994) - u0 : fract(u0 + float(j) * vec2(.7548777, .5698403)); float su = sqrt(u.x); vec2 bc = vec2(su * (1. - u.y), su * u.y);
      vec3 nl = cross(l.e1, l.e2); float dob = length(nl);
      // Al tomar una muestra por triángulo también puede tocar uno sin área.
      if (EXACTO && !(dob > 0.)) continue;
      float area = solo_fuente ? area_mate(l, p, nl, dob, u, bc) : .5 * dob;
      vec3 q = l.p + bc.x * l.e1 + bc.y * l.e2, d = q - p; float d2 = dot(d, d), t = sqrt(d2); d /= t;
      nl /= dob; float cl = abs(dot(nl, d));
      if (cl <= 1e-5 || !llega(modo, ng, B[2], d, c)) continue;
      float pl = l.prob * d2 / max(cl * .5 * dob, 1e-12); if (tabla) pl *= mas_luz(j < de_tabla ? tramo : tramo_de(a));
      float pb = 0.; vec3 f;
      if (ESCENA_DIELECTRICA) f = vec3(1.);
      else if (ESCENA_MATE && !CON_RELIEVE_BLENDER) {
        float cs = max(dot(B[2], d), 0.);
        f = mate_exacto(c.dif, cs); pb = cs / PI;
      }
      else f = devuelve(d, wo, o, B, c, modo, sin_difuso, entra, h, pb);
      if (lum(f) <= 0.) continue;
      uint mat = l.material; vec2 uv = (1. - bc.x - bc.y) * l.t0 + bc.x * l.t1 + bc.y * l.t2;
      float cobertura = 1.;
      if (CON_ALFA && (l.material & LUZ_ALFA) != 0u) {
        Inst emisor = Insts(T_.insts).d[l.material & ~LUZ_ALFA];
        mat = emisor.material;
        cobertura = cobertura_luz(emisor, a, bc, uv);
      }
      float peso = solo_fuente ? cobertura * area * cl / ((pareja ? 1. / float(T_.n_luces) : l.prob) * d2)
                                : ESCENA_DIELECTRICA ? 1. : peso_directo_malla(pl, pb, cobertura, INDIRECTAS);
      vec3 da = f * emision_fuente(mat, uv, nl, d) * peso; float s = lum(da);
      // En un dieléctrico no basta el coseno. La densidad de la mezcla
      // mate y GGX favorece también las luces cercanas al reflejo.
      // Solo estimamos su peso en el sorteo. Para la dirección elegida
      // se evalúa debajo el material completo, incluido Fresnel.
      if (ESCENA_DIELECTRICA) {
        float cs = max(dot(B[2], d), 0.);
        float nh = min(1., dot(B[2], normalize(wo + d)));
        float espejo = factor * D_ggx(nh, c.a);
        float estimada = c.pd * cs / PI + c.ps * espejo;
        float densidad = espejo_final ? espejo : estimada;
        s *= estimada * (solo_fuente ? 1. : peso_directo_malla(pl, densidad, 1., n_luz));
      }
      if (s <= 0.) continue;
      // Una bombilla cerrada suele tapar su cara trasera. Este factor solo
      // cambia la probabilidad del sorteo, nunca la emisión del triángulo.
      if (!solo_fuente && dot(nl, d) > 0.) s *= DE_ESPALDAS;
      suma += s; float parte = s / suma;   // el mismo número sirve para todos los relevos: lo que sobra de cada uno vuelve a estar repartido entre 0 y 1
      if (cambia < parte) {
        cambia /= parte; mejor = da; mejor_pl = pl; suya = s; hacia = d; lejos = t; cual = a;
        if (EXACTO) { punto = q; cara = nl; }
      } else cambia = (cambia - parte) / (1. - parte);
      cambia = min(cambia, .99999994);
    }
    if (suma > 0.) {
      if (ESCENA_DIELECTRICA) {
        float pb;
        if (espejo_final) c = solo_reflejo(c);
        vec3 f = devuelve(hacia, wo, o, B, c, modo, sin_difuso, entra, h, pb);
        mejor *= f * (solo_fuente ? 1. : peso_directo_malla(mejor_pl, pb, 1., n_luz));
      }
      vec3 inicio = inicio_sombra(modo, p, ng, hacia);
      mejor *= suma / (suya * float(cuantas)) * (EXACTO ? paso_emisor(inicio, punto, cara, hacia) : paso(inicio, hacia, lejos * .9995)); L += mejor;
      if (CON_GUIA && g_luces && g_nota > 0.) suma_luz(tramo_de(cual), lum(mejor));
    }
  }
  return L;
}

vec3 directa(vec3 p, vec3 ng, mat3 B, vec3 wo, Capas c, int modo, float sin_difuso, float entra) {
  Fibra sin_fibra;
  return luz_directa(p, ng, B, wo, c, modo, sin_difuso, entra, sin_fibra, false, false, false);
}
