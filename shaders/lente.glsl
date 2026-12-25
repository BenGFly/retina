// Luces pequeñas y lejanas que la cámara ve muy desenfocadas.
// Un rayo al azar por la lente acierta en una de ellas una vez de cada sesenta: el círculo sale con ruido y, tras la
// limpieza, con un borde distinto en cada fotograma. Aquí se hace al revés: se elige un punto de la luz y se calcula por
// qué punto de la lente pasa su rayo hacia este píxel. El brillo medio es el mismo y el círculo sale entero.
// En reflejos y cristales no hay lente que valga: ahí la luz se agranda FAROL_MAYOR veces y se atenúa lo mismo, para
// que los rayos la encuentren. Los rebotes difusos no la ven: con su tamaño apenas alumbran y solo dejarían motas.
const uint MAX_FAROLES_PIXEL = 12u;

// Lo que llega de la luz a la lente. Tapa todo menos las llamas, igual que en el camino de la cámara.
// Solo cuenta lo que hay de `t0`, donde el rayo cruza el plano cercano, a `t`.
float llega(vec3 o, vec3 d, float t0, float t) {
  rayQueryEXT q; float v = 1.;
  rayQueryInitializeEXT(q, accelerationStructureEXT(T_.acel), gl_RayFlagsTerminateOnFirstHitEXT | CARAS, MASCARA_CAMARA, o, t0, d, t);
  while (rayQueryProceedEXT(q)) {
    int i = rayQueryGetIntersectionInstanceCustomIndexEXT(q, false), k = rayQueryGetIntersectionPrimitiveIndexEXT(q, false);
    Inst I = Insts(T_.insts).d[i]; uint im = I.mats != 0ul ? Uints(I.mats).d[k] : I.material; Mat m = Mats(T_.mats).d[im];
    if (CON_FINO_LLAMA && (m.marcas & M_LLAMA) != 0u) continue;
    float a = CON_ALFA ? opacidad(q, I, uint(k), im, m) : 1.;
    if (a < 1.) { v *= 1. - a; continue; }
    rayQueryConfirmIntersectionEXT(q);
  }
  if (rayQueryGetIntersectionTypeEXT(q, true) != gl_RayQueryCommittedIntersectionNoneEXT) return 0.;
  if (CON_CAJAS && v > 0.) v *= cruza_humo(o, d, t);
  return v * exp(-T_.bruma_densidad * t);
}

// Punto de la lente por el que lo que está en `q` (ejes de la cámara) llega al punto enfocado `p`.
vec2 por_la_lente(vec2 p, vec3 q) { return p + (p - q.xy) * (T_.foco / (q.z - T_.foco)); }
vec3 en_camara(vec3 p) { p -= T_.cam; return vec3(dot(p, T_.cam_x), dot(p, T_.cam_y), dot(p, T_.cam_z)); }

// Silueta de la luz vista desde el punto enfocado `p`, sobre el plano paralelo a la lente que pasa por su centro:
// una elipse alargada hacia fuera. Proyección exacta de una esfera.
struct Silueta { vec2 centro, eje; float corto, largo; };
Silueta silueta(FarolG f, vec2 p, vec3 q) {
  Silueta s; vec2 a = q.xy - p; float h = q.z - T_.foco, D = h * h - f.r * f.r, l = length(a);
  s.centro = q.xy + a * (f.r * f.r / D); s.eje = l > 1e-6 * h ? a / l : vec2(1., 0.);
  s.corto = f.r * h / sqrt(D); s.largo = s.corto * sqrt(1. + l * l / D); return s;
}

// Qué luces pueden verse desde este píxel. `s`: su centro en la película; `ancho`: lo que mide un píxel en ella.
// Si no caben todas en la lista, `resto` es la primera que queda sin mirar: esas se prueban una a una en cada muestra.
uint faroles_del_pixel(vec2 s, float ancho, out uint cuales[MAX_FAROLES_PIXEL], out uint resto) {
  uint n = 0u; vec2 p = s * T_.foco;
  for (resto = 0u; resto < T_.n_faroles && n < MAX_FAROLES_PIXEL; resto++) {
    FarolG f = Faroles(T_.faroles).d[resto]; vec3 q = en_camara(f.p); float k = T_.foco / (q.z - T_.foco); Silueta e = silueta(f, p, q);
    float holgura = 1.01 * e.largo * k + 3. * ancho * T_.foco * (1. + k);
    if (length(por_la_lente(p, vec3(e.centro, q.z))) < T_.lente + holgura) cuales[n++] = resto;
  }
  return n;
}

vec3 luz_de_farol(FarolG f, vec2 s, vec2 u) {
  vec2 p = s * T_.foco; vec3 q = en_camara(f.p); float k = T_.foco / (q.z - T_.foco), a = 2. * PI * u.y; Silueta e = silueta(f, p, q);
  vec2 w = sqrt(u.x) * vec2(e.largo * cos(a), e.corto * sin(a)); q.xy = e.centro + w.x * e.eje + w.y * vec2(-e.eje.y, e.eje.x);
  vec2 l = por_la_lente(p, q); if (dot(l, l) >= T_.lente * T_.lente) return vec3(0.);
  vec3 o = T_.cam + T_.cam_x * l.x + T_.cam_y * l.y, d = normalize(T_.cam + T_.cam_x * q.x + T_.cam_y * q.y + T_.cam_z * q.z - o);
  // hasta la superficie de la esfera, no hasta su centro: lo que haya justo delante también tapa
  vec3 c = f.p - o; float t = dot(c, d); vec3 h = c - d * t; t -= sqrt(max(0., f.r * f.r - dot(h, h)));
  // el plano cercano quita de la vista la luz que queda delante de él, y lo que la tapaba desde ahí
  float t0; if (!sale_del_plano(T_.cerca, d, T_.cam_z, t0) || t <= t0) return vec3(0.);
  return f.luz * (k * k * e.corto * e.largo / (T_.lente * T_.lente)) * llega(o, d, t0, t);
}
