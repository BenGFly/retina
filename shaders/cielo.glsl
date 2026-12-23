// Lo que se ve cuando un rayo no choca con nada.
// --- cielo --------------------------------------------------------------------------------------
vec3 rgb9e5(uint c) { return vec3(c & 511u, (c >> 9) & 511u, (c >> 18) & 511u) * exp2(float(c >> 27) - 24.); }
vec3 cielo(vec3 d) {
  if (T_.panorama != 0ul) {  // foto esférica: +Y arriba, el centro mira hacia -Z
    vec2 t = vec2(fract(atan(d.x, -d.z) / (2. * PI) + .5) * float(T_.pan_ancho), acos(clamp(d.y, -1., 1.)) / PI * float(T_.pan_alto)) - .5;
    ivec2 i = ivec2(floor(t)), n = ivec2(T_.pan_ancho, T_.pan_alto); vec2 f = t - vec2(i); Uints p = Uints(T_.panorama);
    int x0 = (i.x + n.x) % n.x, x1 = (i.x + 1) % n.x, y0 = clamp(i.y, 0, n.y - 1) * n.x, y1 = clamp(i.y + 1, 0, n.y - 1) * n.x;
    return mix(mix(rgb9e5(p.d[y0 + x0]), rgb9e5(p.d[y0 + x1]), f.x), mix(rgb9e5(p.d[y1 + x0]), rgb9e5(p.d[y1 + x1]), f.x), f.y);
  }
  float h = d.y;
  vec3 c = h > 0. ? mix(T_.horizonte, T_.cenit, pow(h, T_.curva)) : mix(T_.horizonte, T_.suelo, min(1., -h * 6.));
  if (T_.estrellas > 0. && h > 0.) {
    vec3 q = d * 170.; ivec3 i = ivec3(floor(q));
    uint s = mezcla(uint(i.x) * 73856093u ^ uint(i.y) * 19349663u ^ uint(i.z) * 83492791u);
    if (a01(s) > .985) {
      vec3 f = fract(q) - .5 - .5 * (vec3(a01(mezcla(s, 1u)), a01(mezcla(s, 2u)), a01(mezcla(s, 3u))) - .5);
      float m = a01(mezcla(s, 4u));
      c += T_.estrellas * m * m * m * smoothstep(.13, .0, length(f)) * mix(vec3(1., .8, .6), vec3(.7, .85, 1.), a01(mezcla(s, 5u))) * min(1., h * 5.);
    }
  }
  return c;
}
// `c`: coseno del radio aparente. A través de un cristal o en un reflejo puede ser mayor, con la misma luz en total.
vec3 disco_sol(vec3 d, float c) { return dot(d, T_.sol_dir) > c ? T_.sol_color / (2. * PI * (1. - c)) : vec3(0.); }
