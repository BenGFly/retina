"""Error RGB de dos semillas contra una referencia CPU de 32 muestras por píxel."""
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image


def imagen(programa, escena, carpeta, semilla, aprende=False, muestras=1):
    entorno = dict(os.environ, RUIDOS_GUIA=str(int(aprende)), RUIDOS_RULETA=str(int(aprende)),
                   RUIDOS_CACHE="4" if aprende else "0", RUIDOS_SEMILLA=str(semilla),
                   RUIDOS_CRUDO="1", VK_DRIVER_FILES="/nonexistent")
    subprocess.run([programa, "--cpu", escena, "0", "48", "4", str(muestras), carpeta],
                   env=entorno, stdout=subprocess.DEVNULL, check=True)
    with Image.open(carpeta / "10000.png") as foto:
        return np.asarray(foto.convert("RGB"), dtype=float)


def compara(programa):
    escenas = subprocess.check_output([programa, "--cpu", "lista"], text=True)
    print("escena base_1 base_2 guia_ruleta_cache_1 guia_ruleta_cache_2")
    for linea in escenas.splitlines():
        nombre = json.loads(linea)["escena"]
        with TemporaryDirectory() as carpeta:
            ruta = Path(carpeta)
            referencia = imagen(programa, nombre, ruta / "ref", 3, muestras=8)
            errores = []
            for aprende in (False, True):
                for semilla in (1, 2):
                    foto = imagen(programa, nombre, ruta / str(len(errores)), semilla, aprende)
                    errores.append(f"{np.sqrt(np.mean((foto - referencia)**2)):.2f}")
            print(nombre, *errores, flush=True)


if __name__ == "__main__":
    compara(sys.argv[1] if len(sys.argv) > 1 else "salida/ruidos")
