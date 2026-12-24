// Sombras y luz que llega derecha del sol y de las fuentes.
// --- sombras ------------------------------------------------------------------------------------
vec3 paso(vec3 o, vec3 d, float t) {
  rayQueryEXT q; vec3 v = vec3(1.);
  rayQueryInitializeEXT(q, accelerationStructureEXT(T_.acel), gl_RayFlagsTerminateOnFirstHitEXT | CARAS, CON_CORNEA ? 1u : TODO, o, 0., d, t);
  while (rayQueryProceedEXT(q)) {
    // solo llegan aquí los objetos marcados como transparentes
    int i = rayQueryGetIntersectionInstanceCustomIndexEXT(q, false), k = rayQueryGetIntersectionPrimitiveIndexEXT(q, false);
    Inst I = Insts(T_.insts).d[i]; uint im = I.mats != 0ul ? Uints(I.mats).d[k] : I.material;
    Mat m = Mats(T_.mats).d[im];
    if ((m.marcas & ((CON_FINO_LLAMA ? M_LLAMA : 0u) | M_SIN_SOMBRA)) != 0u) continue;
    float a = CON_ALFA ? opacidad(q, I, uint(k), im, m) : 1.;
    if (a <= 0.) continue;
    if (CON_FINO_LLAMA && (m.marcas & M_FINO) != 0u) {
      Uints ix = Uints(I.indices); Verts vs = Verts(I.verts); vec2 b = rayQueryGetIntersectionBarycentricsEXT(q, false);
      vec3 n = (1. - b.x - b.y) * vs.d[ix.d[3 * k]].n + b.x * vs.d[ix.d[3 * k + 1]].n + b.y * vs.d[ix.d[3 * k + 2]].n;
      n = normalize(n * mat3(rayQueryGetIntersectionWorldToObjectEXT(q, false)));
      float F = fresnel(abs(dot(n, d)), m.ior); vec3 color = (1. - 2. * F / (1. + F)) * m.base;
      v *= CON_ALFA ? mix(vec3(1.), color, a) : color; continue;
    }
    if (a < 1.) { v *= 1. - a; continue; }
    rayQueryConfirmIntersectionEXT(q);
  }
  if (rayQueryGetIntersectionTypeEXT(q, true) != gl_RayQueryCommittedIntersectionNoneEXT) return vec3(0.);
  if (CON_CAJAS && lum(v) > 0.) v *= cruza_humo(o, d, t);
  return v;
}

// Luz directa en un punto. `modo` 0: capas opacas; 1: difuso puro (salida de la cera o la piel); 2: una mota de humo,
// sin superficie, que reparte la luz según `entra` (hacia delante o hacia atrás). `sin_difuso` es la parte
// del difuso que entra en el material y `entra`, la probabilidad de que el camino la siga: se cuenta en su propia rama.
// El modo 3 (pelo) integra sobre la esfera entera: TT y TRT también reciben luz desde detrás.
vec3 luz_directa(vec3 p, vec3 ng, mat3 B, vec3 wo, Capas c, int modo, float sin_difuso, float entra, Fibra h) {
  vec3 L = vec3(0.); vec3 o = wo * B;
  if (lum(T_.sol_color) > 0.) {
    vec2 u = azar2(); float z = 1. - u.x * (1. - T_.sol_cos), r = sqrt(max(0., 1. - z * z)); vec3 d = base(T_.sol_dir) * vec3(r * cos(2. * PI * u.y), r * sin(2. * PI * u.y), z);
    float pb; vec3 f = CON_PELO && modo == 3 ? evalua_fibra(h, d, pb, true) : modo == 2 ? vec3(fase(-dot(wo, d), entra)) : modo == 1 ? vec3(max(dot(B[2], d), 0.) / PI) : evalua(c, o, d * B, sin_difuso, pb);
    if (lum(f) > 0. && (modo >= 2 || dot(ng, d) > 0.)) L += f * T_.sol_color * paso(modo >= 2 ? p : aparta(p, ng), d, 1e5);
  }
  if (T_.n_luces > 0u) {
    float e = azar(); Luces ls = Luces(T_.luces); uint a = 0u, b = T_.n_luces - 1u;
    while (a < b) { uint m = (a + b) >> 1; if (ls.d[m].acum > e) b = m; else a = m + 1u; }
    Luz l = ls.d[a]; vec2 u = azar2(); float su = sqrt(u.x); vec2 bc = vec2(su * (1. - u.y), su * u.y);
    vec3 q = l.p + bc.x * l.e1 + bc.y * l.e2, d = q - p; float d2 = dot(d, d), t = sqrt(d2); d /= t;
    vec3 nl = cross(l.e1, l.e2); float dob = length(nl); nl /= dob; float cl = abs(dot(nl, d));
    float pl = l.prob * d2 / max(cl * .5 * dob, 1e-12);
    float pb = 0.; vec3 f;
    if (CON_PELO && modo == 3) f = evalua_fibra(h, d, pb);
    else if (modo == 2) { pb = fase(-dot(wo, d), entra); f = vec3(pb); }
    else if (modo == 1) { float cs = max(dot(B[2], d), 0.); f = vec3(cs / PI); pb = cs / PI; }
    else { f = evalua(c, o, d * B, sin_difuso, pb); pb = max(pb - c.pd * entra * max(dot(B[2], d), 0.) / PI, 0.); }
    if (lum(f) > 0. && (modo >= 2 || dot(ng, d) > 0.) && cl > 1e-5) {
      uint mat = l.material; vec2 uv = (1. - bc.x - bc.y) * l.t0 + bc.x * l.t1 + bc.y * l.t2;
      float cobertura = 1.;
      if (CON_ALFA && (l.material & LUZ_ALFA) != 0u) {
        Inst emisor = Insts(T_.insts).d[l.material & ~LUZ_ALFA];
        mat = emisor.material;
        cobertura = cobertura_luz(emisor, a, bc, uv);
      }
      vec3 E = emision_fuente(mat, uv, nl, d) * cobertura;
      if (lum(E) > 0.) { float w = pl * pl / (pl * pl + pb * pb); L += f * E * w / pl * paso(modo >= 2 ? p : aparta(p, ng), d, t * .9995); }
    }
  }
  return L;
}

vec3 directa(vec3 p, vec3 ng, mat3 B, vec3 wo, Capas c, int modo, float sin_difuso, float entra) {
  Fibra sin_fibra;
  return luz_directa(p, ng, B, wo, c, modo, sin_difuso, entra, sin_fibra);
}
