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
  if (t0 > 0.) { o += d * t0; t -= t0; }
  if (CON_CAJAS && v > 0.) v *= cruza_humo(o, d, t);
  return v * exp(-T_.bruma_densidad * t);
}

// Cámara con la que se tomó esta muestra. La lente puede cambiar dentro del instante.
struct Optica { vec3 ojo, x, y, z; float radio, foco; };
Optica optica_central() { return Optica(T_.cam, T_.cam_x, T_.cam_y, T_.cam_z, T_.lente, T_.foco); }
vec3 en_camara(vec3 p, Optica c) { p -= c.ojo; return vec3(dot(p, c.x), dot(p, c.y), dot(p, c.z)); }

// Silueta de la luz vista desde el punto enfocado `p`, sobre el plano paralelo a la lente que pasa por su centro:
// una elipse alargada hacia fuera. Proyección exacta de una esfera.
struct Silueta { vec2 centro, eje; float corto, largo; };
Silueta silueta(FarolG f, vec2 p, vec3 q, float foco) {
  Silueta s; vec2 a = q.xy - p; float h = q.z - foco, D = h * h - f.r * f.r, l = length(a);
  s.centro = q.xy + a * (f.r * f.r / D); s.eje = l > 1e-6 * h ? a / l : vec2(1., 0.);
  s.corto = f.r * h / sqrt(D); s.largo = s.corto * sqrt(1. + l * l / D); return s;
}

// Qué luces pueden verse desde este píxel. `s`: su centro en la película; `ancho`: lo que mide un píxel en ella.
// Si no caben todas en la lista, `resto` es la primera que queda sin mirar: esas se prueban una a una en cada muestra.
uint faroles_del_pixel(vec2 s, float ancho, out uint cuales[MAX_FAROLES_PIXEL], out uint resto) {
  uint n = 0u; vec2 p = s * T_.foco;
  for (resto = 0u; resto < T_.n_faroles && n < MAX_FAROLES_PIXEL; resto++) {
    FarolG f = Faroles(T_.faroles).d[resto]; vec3 q = en_camara(f.p, optica_central()); float k = T_.foco / (q.z - T_.foco); Silueta e = silueta(f, p, q, T_.foco);
    float holgura = 1.01 * e.largo * k + 3. * ancho * T_.foco * (1. + k);
    if (length(p + (p - e.centro) * k) < T_.lente + holgura) cuales[n++] = resto;
  }
  return n;
}

// Luces que pueden cruzar el píxel mientras el obturador está abierto.
// En la pose media, la distancia entre cuaterniones extremos ya acota
// el desplazamiento de cada dirección unitaria. No hace falta medir el ángulo.
uint faroles_en_movimiento(vec2 pantalla, CamMov m, out uint cuales[MAX_FAROLES_PIXEL], out uint resto) {
  uint n = 0u; resto = 0u;
  float foco = min(m.foco0, m.foco1);
  float fondo = max(m.foco0, m.foco1), abertura = min(m.lente0, m.lente1);
  if (!(foco > 0. && abertura > 0. && abs(T_.tan_fov) > 1e-20 && abs(T_.tan_fov) < 1e20)) return 0u;
  vec4 fin = dot(m.q0, m.q1) < 0. ? -m.q1 : m.q1;
  float giro = length(fin - m.q0) + .0001;
  if (!(giro < 1.)) return 0u;
  vec3 x, y, z; ejes_quat(normalize(m.q0 + fin), x, y, z);
  vec3 delta = m.ojo1 - m.ojo0, ojo = m.ojo0 + .5 * delta;
  float paso = .5 * length(delta) + 2e-6 * (length(m.ojo0) + length(m.ojo1));
  float radio = max(m.lente0, m.lente1), cambio = m.tan_fov1 - m.tan_fov0;
  // El desvío de la lente mueve el punto de la película de cada muestra: se mira desde el del medio y se añade la mitad del viaje.
  vec2 s = pantalla * (m.tan_fov0 + .5 * cambio) + .5 * (m.desvio0 + m.desvio1), ancho = sqrt(1. + s * s);
  vec2 zoom = .5 * abs(pantalla * cambio) + .5 * abs(m.desvio1 - m.desvio0) + (6. + 2e-6 * vec2(T_.res)) * (max(abs(m.tan_fov0), abs(m.tan_fov1)) / float(T_.res.y));
  for (; resto < T_.n_faroles && n < MAX_FAROLES_PIXEL; resto++) {
    FarolG f = Faroles(T_.faroles).d[resto];
    vec3 v = f.p - ojo; float h = 1.01 * (f.r + paso + giro * length(v)) + .00001;
    float prof = dot(v, z), lejos = abs(prof) + h;
    vec2 margen = ancho * h + zoom * lejos + 1.01 * radio * ((lejos - foco) / foco);
    // Si puede cambiar de método, conservar la prueba por muestra.
    float sep = prof - h - fondo;
    bool segura = sep > max(2. * f.r, .01 * lejos) && f.r * fondo <= .49 * abertura * sep;
    if (!segura || !any(greaterThan(abs(vec2(dot(v, x), dot(v, y)) - s * prof), margen))) cuales[n++] = resto;
  }
  return n;
}

vec3 luz_de_farol(FarolG f, vec2 s, vec2 u, Optica cam, float cerca, bool movil) {
  vec3 q = en_camara(f.p, cam), o, d;
  float separacion = q.z - cam.foco, peso = 1.;
  // Con la cámara fija ya lo ha comprobado escribe_faroles.
  bool inversa = !movil || (cam.radio > 0. && cam.foco > 0. && separacion > f.r && f.r * cam.foco <= .5 * cam.radio * separacion);
  if (inversa) {
    vec2 p = s * cam.foco; float k = cam.foco / separacion, a = 2. * PI * u.y; Silueta e = silueta(f, p, q, cam.foco);
    vec2 w = sqrt(u.x) * vec2(e.largo * cos(a), e.corto * sin(a)); q.xy = e.centro + w.x * e.eje + w.y * vec2(-e.eje.y, e.eje.x);
    vec2 l = p + (p - q.xy) * k;
    if (dot(l, l) >= cam.radio * cam.radio) return vec3(0.);
    o = cam.ojo + cam.x * l.x + cam.y * l.y;
    d = normalize(cam.ojo + cam.x * q.x + cam.y * q.y + cam.z * q.z - o);
    peso = k * k * e.corto * e.largo / (cam.radio * cam.radio);
  } else {
    // Si durante el instante se cierra la lente o el foco alcanza la luz, se muestrea la lente directamente.
    o = cam.ojo; d = cam.x * s.x + cam.y * s.y + cam.z;
    if (cam.radio > 0.) {
      float a = 2. * PI * u.y;
      vec3 w = sqrt(u.x) * cam.radio * (cos(a) * cam.x + sin(a) * cam.y);
      o += w; d = d * cam.foco - w;
    }
    d = normalize(d);
  }
  vec3 c = f.p - o; float medio = dot(c, d); vec3 h = c - d * medio; float r2 = f.r * f.r - dot(h, h);
  if (!inversa && r2 < 0.) return vec3(0.);
  float mitad = sqrt(max(0., r2)), t = medio - mitad, t0 = 0.;
  if (cerca > 0.) {
    if (!sale_del_plano(cerca, d, cam.z, t0)) return vec3(0.);
    // Si el plano corta la esfera, aún se ve la cara de salida.
    if (t <= t0) t = medio + mitad;
    if (t > t0 + LEJOS_CAMARA) return vec3(0.);
  }
  if (!(t > t0)) return vec3(0.);
  return f.luz * peso * llega(o, d, t0, t);
}
