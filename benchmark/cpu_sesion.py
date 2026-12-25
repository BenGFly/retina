"""Prueba del protocolo interactivo con el corto de la vela, sin controlador Vulkan."""
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory


def comprueba(programa):
    with TemporaryDirectory() as carpeta:
        ruta = Path(carpeta)
        imagen = dict(orden="imagen", n=130, muestras=1, instantes=1)
        ordenes = [
            dict(imagen, sale=str(ruta / "antes.png")),
            dict(orden="cambia", revelado=dict(exposicion=-5)),
            dict(imagen, sale=str(ruta / "despues.png")),
            dict(orden="deshaz"),
            dict(imagen, sale=str(ruta / "restaurada.png")),
            dict(imagen, zona=[3, 2, 14, 9], amplia=2, sale=str(ruta / "zona.png")),
            dict(imagen, orden="tira", cuantos=3, sale=str(ruta / "tira.png")),
            dict(orden="sal"),
        ]
        r = subprocess.run(
            [programa, "abierta", "48", "--cpu"],
            input="".join(json.dumps(o) + "\n" for o in ordenes),
            env=dict(os.environ, VK_DRIVER_FILES="/nonexistent"),
            stdout=subprocess.PIPE, text=True, check=True,
        )
        respuestas = [json.loads(linea) for linea in r.stdout.splitlines()]
        if len(respuestas) != len(ordenes) or not all(x["ok"] for x in respuestas):
            raise RuntimeError(r.stdout)
        if respuestas[0]["grafica"] != "CPU" or "temblor" not in respuestas[-1]:
            raise RuntimeError(r.stdout)
        antes = (ruta / "antes.png").read_bytes()
        if antes == (ruta / "despues.png").read_bytes():
            raise RuntimeError("No cambió la exposición")
        if antes != (ruta / "restaurada.png").read_bytes():
            raise RuntimeError("Deshacer no recuperó el PNG")
        if struct.unpack(">II", (ruta / "zona.png").read_bytes()[16:24]) != (22, 14):
            raise RuntimeError("Zona incorrecta")
        print(r.stdout)


if __name__ == "__main__":
    comprueba(sys.argv[1] if len(sys.argv) > 1 else "salida/vela")
