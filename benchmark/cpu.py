"""Compara los cuatro modos CPU con la misma escena, semilla y número de muestras."""
import hashlib
from pathlib import Path
import re
from statistics import median
import subprocess
from tempfile import TemporaryDirectory


def mide(programa, *args):
    modos = [(h, modo) for h in (1, 4) for modo in ("scalar", "simd")]
    tiempos = {clave: [] for clave in modos}
    referencia = None
    with TemporaryDirectory() as carpeta:
        ruta = Path(carpeta) / "cpu.png"
        for vuelta in range(6):
            for h, modo in (modos if vuelta % 2 == 0 else reversed(modos)):
                ruta.unlink(missing_ok=True)
                mensaje = subprocess.check_output(
                    [programa, *args, "--cpu", ruta, "320", "8", str(h), modo],
                    text=True,
                )
                firma = hashlib.sha256(ruta.read_bytes()).hexdigest()
                if referencia is None:
                    referencia = firma
                if firma != referencia:
                    raise RuntimeError(f"PNG distinto: {modo}, {h} hilos, vuelta {vuelta}")
                if vuelta > 0:
                    us = int(re.search(r"(\d+) us$", mensaje).group(1))
                    tiempos[h, modo].append(us / 1000)
    print(f"{programa} SHA-256: {referencia}")
    for (h, modo), serie in tiempos.items():
        print(f"{h} {modo}: {median(serie):.2f} ms (mediana), {serie}")


if __name__ == "__main__":
    mide("salida/carga", "benchmark/datos/shots/spheres/scene.glb")
    mide("salida/prueba")
