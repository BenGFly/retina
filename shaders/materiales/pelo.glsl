// Fibra dieléctrica de Chiang et al., «A Practical and Controllable Hair and
// Fur Model for Production Path Tracing» (2016). El eje X va de raíz a punta.
// Cada componente de un vec4 sigue una ruta: R, TT, TRT y las restantes.
struct Fibra {
  vec3 p, normal; mat3 ejes;
  vec3 R, TT, TRT, otras;
  vec4 pesos, seno, coseno, varianza;
  vec3 azimut; float escala, cola;
};

vec3 unitario(vec3 v, vec3 respaldo) {
  float d = dot(v, v);
  return d > 1e-22 ? v * inversesqrt(d) : respaldo;
}

// El índice de la primitiva y el vértice central bastan en las dos geometrías.
// Esto evita exigir instrucciones SPIR-V de NVIDIA en una gráfica sin la extensión.
Fibra fibra(rayQueryEXT q, Inst I, Mat m, vec3 wo) {
  Verts vs = Verts(I.verts); Uints ix = Uints(I.indices);
  uint k = uint(rayQueryGetIntersectionPrimitiveIndexEXT(q, true));
  uint salto = CON_TUBOS ? 7u : 1u; // centro + LADOS_PELO
  uint i = ix.d[CON_TUBOS ? 3u * k : k];
  if (CON_TUBOS) {
    i -= i % salto;
    if (vs.d[i].v < 0.) i -= salto; // tapa de la punta
  }
  Vert A = vs.d[i], B = vs.d[i + salto];
  mat4x3 M = rayQueryGetIntersectionObjectToWorldEXT(q, true);
  vec3 x = rayQueryGetIntersectionObjectRayOriginEXT(q, true)
         + rayQueryGetIntersectionTEXT(q, true) * rayQueryGetIntersectionObjectRayDirectionEXT(q, true);
  // Centro de la esfera tangente al punto alcanzado, también si varía el radio.
  vec3 tramo = B.p - A.p; float dr = B.u - A.u;
  float den = dot(tramo, tramo) - dr * dr;
  float t = den <= 1e-22 ? float(dr > 0.) : clamp((dot(x - A.p, tramo) + A.u * dr) / den, 0., 1.);
  vec3 centro = A.p + t * tramo;
  float radio = max(mix(A.u, B.u, t), 1e-12);
  // La tangente usa los centros ya doblados. Los dos tramos vecinos comparten
  // dirección en la unión para que el brillo no se corte al cambiar de segmento.
  vec3 tang = unitario(tramo, vec3(0., 1., 0.));
  vec3 ta = tang, tb = tang;
  if (A.v > 0.) ta = unitario(tang + unitario(A.p - vs.d[i - salto].p, tang), tang);
  if (B.v >= 0.) tb = unitario(tang + unitario(vs.d[i + 2u * salto].p - B.p, tang), tang);
  vec3 eje = unitario(mat3(M) * mix(ta, tb, t), vec3(0., 1., 0.));
  float so = clamp(dot(wo, eje), -1., 1.);
  float co = sqrt(max(0., 1. - so * so));
  vec3 z = unitario(cross(eje, wo), base(eje)[0]);
  vec3 y = cross(z, eje);
  vec3 desplazamiento = mat3(M) * (x - centro);
  float h = clamp(-dot(desplazamiento, z) / max(radio * length(z * mat3(M)), 1e-12), -.99999, .99999);
  float cg = sqrt(1. - h * h);
  Fibra f;
  // La luz que entra por un lado y sale por el otro se cuenta en TT. Partir del
  // eje evita volver a chocar con la cara de salida tanto en LSS como en tubos.
  f.p = M * vec4(centro, 1.);
  f.ejes = mat3(eje, y, z); f.normal = cg * y - h * z;
  float eta = m.ior;
  float ct = sqrt(max(1e-8, 1. - (so / eta) * (so / eta)));
  float st = h * co / (eta * ct), gt = asin(clamp(st, -1., 1.));
  float F = fresnel(co * cg, eta);
  uint raiz = i / salto - uint(A.v);
  float variacion = 1. + m.sss_radio.z * (2. * a01(mezcla(raiz)) - 1.);
  vec3 paso = exp(-m.base2 * (variacion * 2. * sqrt(max(0., 1. - st * st)) / ct));
  vec3 vuelta = F * paso;
  f.R = vec3(F);
  f.TT = (1. - F) * (1. - F) * paso;
  f.TRT = f.TT * vuelta;
  f.otras = f.TRT * vuelta / max(vec3(1e-7), 1. - vuelta);
  vec4 energia = vec4(F, lum(f.TT), lum(f.TRT), lum(f.otras));
  f.pesos = energia / max(1e-20, dot(energia, vec4(1.)));
  float a = m.sss_radio.y;
  vec4 giro = vec4(-2., 1., 4., 0.) * a;
  f.seno = clamp(so * cos(giro) + co * sin(giro), -1., 1.);
  f.coseno = sqrt(max(vec4(0.), 1. - f.seno * f.seno));
  f.varianza = m.rugosidad * vec4(1., .25, 4., 4.);
  f.azimut = vec3(0., 1., 2.) * (PI + 2. * gt) - 2. * asin(h);
  f.escala = m.sss_radio.x;
  float borde = exp(-PI / f.escala);
  f.cola = borde / (1. + borde);
  return f;
}

// I0(x) por exp(−x), sin formar los dos números enormes de la definición.
// Serie de potencias en el origen y expansión asintótica en la cola.
float bessel_escalada(float x) {
  if (x < 6.) {
    float a = .25 * x * x;
    float s = 1.;
    for (int k = 11; k >= 1; --k) s = 1. + s * (a / float(k * k));
    return exp(-x) * s;
  }
  float r = 1. / x;
  return sqrt(.15915494309 * r) * (1. + r * (.125 + r * (.0703125 + r * (.07324219 + r * .1121521))));
}

// Densidad por estereorradián, incluido el coseno. En el eje longitudinal
// la integral se hace en d(sen theta). En el azimut, en d phi.
vec3 evalua_fibra(Fibra f, vec3 wi, out float pdf) {
  vec3 d = wi * f.ejes;
  float si = clamp(d.x, -1., 1.), ci = sqrt(max(0., 1. - si * si));
  vec4 a = (ci * f.coseno) / f.varianza;
  vec4 x = si + f.seno, y = ci - f.coseno;
  vec4 m = exp(-.5 * (x*x + y*y) / f.varianza);
  m *= vec4(bessel_escalada(a.x), bessel_escalada(a.y), bessel_escalada(a.z), bessel_escalada(a.w));
  m /= f.varianza * (1. - exp(-2. / f.varianza));
  float phi = ci > 0. ? atan(d.z, d.y) : 0.;
  vec3 delta = mod(phi - f.azimut + PI, 2. * PI) - PI;
  vec3 t = exp(-abs(delta) / f.escala);
  vec3 n = t / ((1. + t) * (1. + t) * f.escala * (1. - 2. * f.cola));
  vec4 p = m * vec4(n, .5 / PI);
  pdf = dot(p, f.pesos);
  return p.x * f.R + p.y * f.TT + p.z * f.TRT + p.w * f.otras;
}

vec3 sigue_fibra(Fibra f, out vec3 wi, out float pdf) {
  float e = azar();
  int k = e < f.pesos.x ? 0 : e < f.pesos.x + f.pesos.y ? 1 : e < 1. - f.pesos.w ? 2 : 3;
  float v = f.varianza[k];
  vec2 u = azar2();
  float c = clamp(1. + v * log(max(1e-20, mix(exp(-2. / v), 1., u.x))), -1., 1.);
  float si = -c * f.seno[k] + sqrt(max(0., 1. - c*c)) * cos(2. * PI * u.y) * f.coseno[k];
  float ci = sqrt(max(0., 1. - si * si));
  float w = azar();
  float q = clamp(mix(f.cola, 1. - f.cola, w), 1e-7, 1. - 1e-7);
  float phi = k == 3 ? 2. * PI * w : f.azimut[k] + f.escala * log(q / (1. - q));
  wi = normalize(f.ejes * vec3(si, ci * cos(phi), ci * sin(phi)));
  return evalua_fibra(f, wi, pdf);
}
