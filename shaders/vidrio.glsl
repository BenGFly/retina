// Cristal macizo con microcaras GGX. Las direcciones salen del punto y están
// en la base de la normal. La segunda técnica (elegir una lámpara) usa la
// misma densidad en ángulo sólido que el camino que sale de la superficie.
// Véanse Walter et al. (2007), ec. 17 y 21, y Cycles 5.3.1,
// intern/cycles/kernel/closure/bsdf_microfacet.h, 844-922.
vec3 evalua_vidrio(Capas c, vec3 o, vec3 i, out float pdf) {
  pdf = 0.;
  if (o.z <= 0. || i.z == 0.) return vec3(0.);
  bool pasa = i.z < 0.;
  vec3 v = o + (pasa ? c.eta : 1.) * i;
  float r2 = dot(v, v);
  if (r2 < 1e-16) return vec3(0.);
  vec3 h = v * inversesqrt(r2);
  if (h.z < 0.) h = -h;
  float oh = dot(o, h), ih = dot(i, h);
  if (oh <= 0. || (pasa ? ih >= 0. : ih <= 0.)) return vec3(0.);

  float F = fresnel(min(oh, 1.), c.eta);
  // Escribir sin²(theta) con las componentes tangenciales evita restar dos
  // números casi iguales justo en el centro de un reflejo muy estrecho.
  float a2 = c.a * c.a, q = dot(h.xy, h.xy) + a2 * h.z * h.z;
  float D = a2 / (PI * q * q);
  float cambio = pasa ? (1. - F) * c.eta * c.eta * abs(oh * ih) / r2 : .25 * F;
  float peso = D * cambio / o.z;
  float g = 1. + lam(o.z, c.a);
  pdf = peso / g;
  return (pasa ? c.pasa : vec3(1.)) * (peso / (g + lam(i.z, c.a)));
}
