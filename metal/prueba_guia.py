"""Ejecuta la selección escalar del GLSL preparado para Metal sin necesitar GPU."""
import os
from pathlib import Path
import re
import subprocess
import tempfile

import genera


def prueba(tmp):
    genera.prepara(tmp)
    glsl = (tmp / "guia.glsl").read_text(encoding="utf8")
    # Solo se sustituyen los tipos de referencia y las tablas de la GPU.
    funciones = []
    for nombre in ("tramo_de", "sortea_tramo"):
        cuerpo = re.search(rf"^uint {nombre}\(.*?^\}}", glsl, re.M | re.S)
        assert cuerpo
        funciones.append(cuerpo[0].replace("inout float u", "float& u"))
    fuente = r"""
#include <algorithm>
#include <cassert>
using uint = unsigned;
using std::min;
constexpr uint GUIA_LUCES = 128, g_tabla = 0;
struct { uint n_luces; } T_;
struct TramosLuz { uint desde[129]; } tramos;
struct LucesZona { float acum[129]; } zona;
TramosLuz tramos_luz() { return tramos; }
LucesZona luces_de(uint) { return zona; }
float max(float x, float y) { return std::max(x, y); }
float clamp(float x, float a, float b) { return std::clamp(x, a, b); }
""" + "\n".join(funciones) + r"""
int main() {
    T_.n_luces = 5;
    tramos.desde[1] = 2;
    std::fill(tramos.desde + 2, tramos.desde + 129, 5u);
    // El segundo tramo existe pero no tiene peso. El redondeo no debe elegirlo.
    std::fill(zona.acum + 1, zona.acum + 129, 1.f);
    float u = (2.f + .99999994f) / 3.f;
    assert(u == 1.f && sortea_tramo(u) == 0 && u < 1.f);
    // Una tabla antigua todavía da peso a un tercer tramo ya vacío.
    zona.acum[1] = .25f;
    zona.acum[2] = .5f;
    u = .75f;
    assert(sortea_tramo(u) == 1 && u < 1.f);
}
"""
    exe = tmp / "guia"
    subprocess.run([os.environ.get("CXX", "c++"), "-std=c++17", "-x", "c++", "-", "-o", exe],
                   input=fuente, text=True, check=True)
    subprocess.run([exe], check=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as carpeta:
        prueba(Path(carpeta))
