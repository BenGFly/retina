// Luz que entra en el material y sale por otro sitio.
// --- luz bajo la superficie: paseo al azar por dentro de la cera o la piel -----------------------
// Salida del paseo sin muestrear mapas de color ni metal/rugosidad ni levantar el Golpe entero.
void salida_paseo(rayQueryEXT q, vec3 d, bool fino, out vec3 p, out vec3 ng, out vec3 ns) {
  int i = rayQueryGetIntersectionInstanceCustomIndexEXT(q, true), k = rayQueryGetIntersectionPrimitiveIndexEXT(q, true);
  vec2 b = rayQueryGetIntersectionBarycentricsEXT(q, true);
  mat4x3 M = rayQueryGetIntersectionObjectToWorldEXT(q, true), W = rayQueryGetIntersectionWorldToObjectEXT(q, true);
  Inst I = Insts(T_.insts).d[i];
  Uints ix = Uints(I.indices);
  uvec3 t = uvec3(ix.d[3 * k], ix.d[3 * k + 1], ix.d[3 * k + 2]);
  Vert A = Verts(I.verts).d[t.x], B = Verts(I.verts).d[t.y], C = Verts(I.verts).d[t.z];
  float w = 1. - b.x - b.y;
  p = M * vec4(w * A.p + b.x * B.p + b.y * C.p, 1.);
  ng = normalize(cross(B.p - A.p, C.p - A.p) * mat3(W));
  ns = normalize((w * A.n + b.x * B.n + b.y * C.n) * mat3(W));
  uint mat = I.mats != 0ul ? Uints(I.mats).d[k] : I.material;
  Mat m = Mats(T_.mats).d[mat];
  if (CON_TEXTURAS && (m.marcas & M_MAPAS) != 0u) {
    Mapas mapas = mapas_de(mat);
    if (mapas.normal != 0ul && mapas.escala_normal != 0.) {
      vec2 a = vec2(A.u, A.v), h = vec2(B.u, B.v), c = vec2(C.u, C.v);
      if (I.uv != 0ul) { Coordenadas uv = Coordenadas(I.uv); a = uv.d[t.x]; h = uv.d[t.y]; c = uv.d[t.z]; }
      Golpe g; g.p = p; g.e1 = mat3(M) * (B.p - A.p); g.e2 = mat3(M) * (C.p - A.p); g.dt1 = h - a; g.dt2 = c - a;
      vec3 normal = muestra_mapa(mapas.normal, mapas.bordes >> 8, w * a + b.x * h + b.y * c,
                                 huella_uv(g, d), false, mapas.bordes >> 23);
      bool de_blender = CON_RELIEVE_BLENDER && (mapas.bordes & (7u << 23)) != 0u;
      ns = con_relieve(ns, g, normal, mapas.escala_normal, de_blender);
    }
  }
  ng = dot(ng, d) > 0. ? ng : -ng;
  ns = dot(ns, ng) > 0. ? ns : -ns;
  if (fino && (m.patron == 11u || m.patron == 12u || (CON_GRANOS && m.patron == 17u))) {
    Golpe g; g.p = p;
    vec3 ra = Verts(I.reposo).d[t.x].p, rb = Verts(I.reposo).d[t.y].p, rc = Verts(I.reposo).d[t.z].p;
    g.pr = w * ra + b.x * rb + b.y * rc;
    g.e1 = mat3(M) * (B.p - A.p); g.e2 = mat3(M) * (C.p - A.p);
    g.r1 = rb - ra; g.r2 = rc - ra;
    g.uv = vec2(0., w * A.v + b.x * B.v + b.y * C.v);
    g.col = w * color_de(A.u) + b.x * color_de(B.u) + b.y * color_de(C.u);
    ns = CON_GRANOS && m.patron == 17u ? normal_granos(ns, g, m) : normal_piel(ns, g, m.patron == 12u);
  }
}

bool paseo(inout vec3 p, inout vec3 ng, inout vec3 ns, inout vec3 T, vec3 A, vec3 radio, bool fino) {
  // Qué parte de la luz sobrevive a cada choque para que el conjunto se vea del color `A` (el ajuste de Cycles).
  // `radio` es, como en Cycles, lo que recorre la luz de media entre dos choques.
  A = clamp(A, 0.001, .999); vec3 k4 = sqrt(sqrt(A));
  vec3 al = min(mix(1.8260523782 * pow(atan(4.98511194385 * A), vec3(1.09686102424)), .496310210422 * pow(atan(4.23190299701 * A), vec3(2.40602999408)), k4), .999999);
  vec3 st = 1. / max(radio, vec3(1e-5)), ss = st * al, w = vec3(1.);
  vec3 o = aparta(p, -ng), d = base(-ns) * coseno(azar2());
  if (dot(d, ng) >= 0.) d = reflect(d, ng);
  for (int k = 0; k < 160; k++) {
    vec3 pr = w * T; pr /= max(pr.x + pr.y + pr.z, 1e-20); float e = k == 0 ? azar1() : azar(); int c = e < pr.x ? 0 : e < pr.x + pr.y ? 1 : 2;
    float t = -log(1. - (k == 0 ? azar1() : azar())) / st[c];
    rayQueryEXT q; rayQueryInitializeEXT(q, accelerationStructureEXT(T_.acel), gl_RayFlagsOpaqueEXT, 0x02, o, 0., d, t); while (rayQueryProceedEXT(q)) {}
    if (rayQueryGetIntersectionTypeEXT(q, true) != gl_RayQueryCommittedIntersectionNoneEXT) {
      t = rayQueryGetIntersectionTEXT(q, true); vec3 tr = exp(-st * t); w *= tr / max(dot(pr, tr), 1e-20);
      T *= w; salida_paseo(q, d, fino, p, ng, ns);
      if (CON_FOTONES && pc.fotones != 0ul) { float area; g_celda_salida = celda_foton(q, area); }
      return true;
    }
    vec3 tr = exp(-st * t); w *= ss * tr / max(dot(pr, st * tr), 1e-20); o += d * t;
    float z = 1. - 2. * azar(), r = sqrt(max(0., 1. - z * z)), f = 2. * PI * azar(); d = vec3(r * cos(f), r * sin(f), z);
    if (k > 12) { float r1 = min(.98, max(w.x, max(w.y, w.z))); if (azar() > r1) return false; w /= r1; }
  }
  return false;
}
