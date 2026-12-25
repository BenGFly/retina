// Paneles sin importancia múltiple, vistos de cerca. Repartidos por superficie, una muestra pesa coseno/distancia², y eso pegado al panel
// no tiene tope: salen puntos blancos sueltos. Repartidos por el ángulo que ocupa el panel desde el punto, pesan todas lo mismo. Con
// importancia múltiple no hace falta: el rebote que da en la lámpara ya le pone tope al peso, y este código cuesta tiempo.
// Solo se usa en exacto. En normal esos puntos caen en zonas ya quemadas: la imagen y el parpadeo se quedan igual y tardaba un 5 % más.
// La idea es de Ureña, Fajardo y King, «An Area-Preserving Parametrization for Spherical Rectangles» (EGSR 2013). Las cuentas van
// escritas de otra manera, sin restar números casi iguales, para que en 32 bits valgan también de canto y a milímetros del panel.

// Cerca es a menos de un cuarto de la diagonal (aquí, su inverso al cuadrado). Más allá, la peor muestra por superficie pesa unas tres
// veces la media, y no se nota.
const float PANEL_CERCA = 16.;

// Ángulo sólido con signo entre x = 0 y `x` de una franja del plano a distancia h, con `y` entre y.x e y.y, que están a `alto` una de otra
float franja(float x, vec2 y, float alto, float h) {
  float d2 = x * x + h * h;
  vec2 r = sqrt(d2 + y * y);
  float a = y.x * y.y > 0. ? d2 * alto * (y.x + y.y) / (y.y * r.x + y.x * r.y) : y.y * r.x - y.x * r.y;
  return atan(h * x * a, h * h * r.x * r.y + x * x * y.x * y.y);
}

// 1 - cos a, a partir del seno y el coseno, sin perder los ángulos pequeños
float uno_menos_cos(float s, float c) { return c > 0. ? s * s / (1. + c) : 1. - c; }

// Falso si toca repartirlo por superficie. `q` va del punto al centro del panel y sale apuntando a la muestra; `luz` ya va dividida por
// la densidad. Una elipse o un panel torcido se reparten por el rectángulo que los envuelve, y lo que cae fuera no da luz.
bool toma_panel(LamparaG l, inout vec3 q, out vec3 luz) {
  float h = -dot(l.eje, q), lu = length(l.u);
  vec3 ex = l.u / lu;
  float corre = dot(l.v, ex);   // lo que se tuerce `v`. Cero en un rectángulo
  vec3 ey = normalize(l.v - corre * ex);
  vec2 lado = vec2(l.tipo == 4u ? length(vec2(lu, corre)) : lu + abs(corre), dot(l.v, ey));
  vec2 c = vec2(dot(q, ex), dot(q, ey)), fuera = abs(c) - .5 * lado;
  bool gira = max(fuera.x, 0.) > fuera.y;   // `y` tiene que ser el lado del que el punto queda más fuera: de canto, al revés se pierden las cifras
  fuera = max(fuera, 0.);
  if (h <= 0. || (h * h + dot(fuera, fuera)) * PANEL_CERCA > dot(lado, lado)) return false;
  float area = lu * lado.y * (l.tipo == 4u ? PI * .25 : 1.);
  vec2 m = gira ? lado.yx : lado, k = gira ? c.yx : c;
  vec2 bx = k.x + vec2(-.5, .5) * m.x, by = k.y + vec2(-.5, .5) * m.y;
  float f0 = franja(bx.x, by, m.y, h), s = franja(bx.y, by, m.y, h) - f0;
  if (s <= 0.) return false;
  vec2 u = azar2();
  // La x que deja a su izquierda la parte u.x del ángulo
  float a = .5 * (f0 + u.x * s), sa = abs(a) < .03 ? a * (1. - a * a / 6.) : sin(a), z = 2. * sa * sa;   // el seno de la gráfica falla cerca de cero
  float r = sqrt((by.x * by.x + h * h) * (by.y * by.y + h * h));
  float ka = uno_menos_cos(h * (by.x + by.y) / r, (by.x * by.y - h * h) / r), kb = uno_menos_cos(h * m.y / r, (by.x * by.y + h * h) / r);
  vec2 x;
  x.x = clamp(2. * h * sa * cos(a) / max(sqrt(max(ka - z, 0.)) * sqrt(max(kb - z, 0.)), 1e-30), bx.x, bx.y);
  // Con esa x, el seno de la altura es uniforme. `w` es lo que le falta para uno, que es lo que se pierde con el punto casi en el plano
  float d2 = x.x * x.x + h * h, w, hacia;
  vec2 rr = sqrt(d2 + by * by);
  if (by.x * by.y > 0.) {
    vec2 e = d2 / (rr * (rr + abs(by)));
    w = mix(e.x, e.y, u.y);
    hacia = by.y;
  } else {
    hacia = mix(by.x / rr.x, by.y / rr.y, u.y);
    w = max(1. - abs(hacia), 1e-7);
  }
  x.y = clamp((hacia < 0. ? w - 1. : 1. - w) * sqrt(d2 / (w * (2. - w))), by.x, by.y);
  if (gira) x = x.yx;
  vec2 e = x - c;   // desde el centro de la lámpara, en partes de sus lados
  e.y /= lado.y; e.x = (e.x - corre * e.y) / lu;
  bool dentro = l.tipo == 4u ? dot(e, e) <= .25 : max(abs(e.x), abs(e.y)) <= .50001;   // el margen es para el redondeo de los bordes
  q = x.x * ex + x.y * ey - h * l.eje;
  luz = dentro ? l.luz * (s / (PI * area)) : vec3(0.);
  return true;
}
