// Piel de anfibio: granitos redondos, apretados y de tamaños distintos, con una película de agua por encima.
// `escala` son los granos por metro y `relieve` lo que suben respecto a su ancho. Se borran al alejarse, antes de poder temblar.
vec4 alto_granos(vec3 p, float escala, float h, out float cima) {
  vec4 x; vec3 c; float ve = 1. - sm(h * escala, .22, .9); cima = .6; if (ve <= 0.) return vec4(0.);
  vec3 q = p + (.35 / escala) * vec3(perlin(p * escala * .5), perlin(p * escala * .5 + 31.7), perlin(p * escala * .5 + 77.1));
  vec4 d = celdas(q, escala, .85, false, x, c), k = sm_g(d, .66, .04); cima = mix(.6, k.w, ve);
  return (ve / escala) * ((.45 + .85 * c.x * c.x) * k + .30 * nube_g(p, escala * 2.6, 3, .55, h));
}
vec3 normal_granos(vec3 n, Golpe g, Mat m) { float c; return inclina(n, g, m.relieve * alto_granos(g.pr, m.escala, huella(g.p), c).xyz); }
void granos(inout Sup s, Golpe g, Mat m) {
  float c; vec4 a = alto_granos(g.pr, m.escala, huella(g.p), c); s.base = m.base * g.col;
  float liso = g.uv.y >= 0. ? g.uv.y : 0.;   // 1 donde la piel va lisa: labios, yemas, borde del ojo
  s.base *= mix(.80 + .33 * c, 1., liso); s.n = inclina(s.n, g, m.relieve * (1. - liso) * a.xyz);
}
