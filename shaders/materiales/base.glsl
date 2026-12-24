// Lo que todo material entrega al trazador.
// --- materiales ---------------------------------------------------------------------------------
struct Sup { vec3 base, emision; float rug, metal, trans, sss, hoja, barniz, barniz_rug, ior, vista; vec3 radio; vec3 n; vec3 f0; vec3 tela; float tela_rug; uint marcas; };   // f0 negativo: el reflejo de frente sale de ior, metal y base
#include "texturas.glsl"
