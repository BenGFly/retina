"""Compara los ejecutables de la base y del cambio sin activar --cpu.

Uso: python3 benchmark/cpu_compat.py DIR_BASE DIR_CAMBIO DIR_SPV
Se requiere el cargador Vulkan, pero ningún controlador.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
from tempfile import TemporaryDirectory


def ejecuta(binario, args, spv):
    with TemporaryDirectory() as carpeta:
        raiz = Path(carpeta)
        (raiz / "salida").mkdir()
        if spv:
            shutil.copytree(spv, raiz / "shaders")
        panorama = struct.pack("<II", 8, 4) + struct.pack("<I", 0xc0040201) * 32
        (raiz / "prueba.pan").write_bytes(panorama)
        r = subprocess.run([binario, *args], cwd=raiz, capture_output=True, input=b"",
                           env=dict(os.environ, VK_DRIVER_FILES=str(raiz / "sin-vulkan.json")),
                           timeout=120)
        imagenes = {p.relative_to(raiz).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest() for p in raiz.rglob("*.png")}
        return r.returncode, r.stdout, r.stderr, imagenes


def compara(base, cambio, shaders):
    escena = str(Path("benchmark/datos/shots/spheres/scene.glb").resolve(strict=True))
    casos = [
        ("ruidos", ["lista"], False),
        ("carga", [], False),
        ("prueba", [], True),
        ("prueba", ["validar"], True),
        ("carga", [escena, "salida.png"], True),
        ("ruidos", ["ventana", "0", "48", "1", "1", "salida"], True),
        ("vela", ["abierta", "48"], True),
        ("feria", ["abierta", "48"], True),
        ("pelo", ["0", "64", "1", "1"], True),
        ("texturas", ["0", "2"], True),
        ("camaleon", [escena, "prueba.pan", "Camera", "0", "0", "96", "1", "2", "0", "1", "1", "salida"], True),
    ]
    for programa, args, gpu in casos:
        for spv in ([None, shaders] if gpu else [None]):
            a, b = [ejecuta(d / programa, args, spv) for d in [base, cambio]]
            print(programa, args[:1], bool(spv), a[0], (a[1] + a[2])[:85], flush=True)
            if a != b or set(b[3]) - {"salida/esmalte.png"}:
                raise RuntimeError((programa, a, b))
            if gpu and (b[0] == 0 or (spv and b"vkCreateInstance" not in b[1]+b[2])):
                raise RuntimeError((programa, "No se verificó el inicio con Vulkan", b))


def comprueba_orden_cpu(cambio):
    """Una lista explícita conserva los PNG aunque cambie el orden de render."""
    escena = Path("benchmark/datos/shots/spheres/scene.glb").resolve(strict=True)
    with TemporaryDirectory() as carpeta:
        raiz = Path(carpeta)
        (raiz / "prueba.pan").write_bytes(struct.pack("<II", 8, 4) + struct.pack("<I", 0xc0040201) * 32)
        (raiz / "prueba.txt").write_text("0 Camera 0 1\n1 Camera 0 1\n2 Camera 0 1\n")
        env = dict(os.environ, VK_DRIVER_FILES=str(raiz / "sin-vulkan.json"))
        for orden, salida in [("0,2", "ordenado"), ("2,0", "invertido")]:
            r = subprocess.run(
                [cambio / "camaleon", "--cpu", escena, "prueba.pan", "prueba.txt",
                 orden, "0", "48", "1", "2", salida, "crudo"],
                cwd=raiz, env=env, capture_output=True, text=True, timeout=120, check=True,
            )
            if [linea.split()[1] for linea in r.stdout.splitlines()] != [f"F{n}" for n in orden.split(",")]:
                raise RuntimeError(r.stdout)
        for n in [10000, 10002]:
            if (raiz / "ordenado" / f"{n}.png").read_bytes() != (raiz / "invertido" / f"{n}.png").read_bytes():
                raise RuntimeError(f"Cambió el PNG al invertir la lista: {n}")
        print("camaleon CPU: dos fotogramas idénticos en ambos órdenes", flush=True)


def fotogramas(programa, ruta, escena, cpu):
    import numpy as np
    from PIL import Image

    env = dict(os.environ, RUIDOS_CRUDO="1", RUIDOS_SEMILLA="17", RUIDOS_CACHE="0",
               RUIDOS_RULETA="0", RUIDOS_GUIA="0", RUIDOS_CAUSTICAS="0")
    args = [programa]
    if cpu:
        env["VK_DRIVER_FILES"] = str(ruta / "sin-vulkan.json")
        args.append("--cpu")
    args.extend([escena, "0-2", "96", "4", "8", ruta])
    salida = subprocess.check_output(args, env=env, text=True)
    filas = [json.loads(linea) for linea in salida.splitlines()]
    if [f["n"] for f in filas] != [0, 1, 2] or any((f["camino"] == "CPU") != cpu for f in filas):
        raise RuntimeError(salida)
    fotos = []
    for i in range(3):
        with Image.open(ruta / f"{10000+i}.png") as foto:
            fotos.append(np.asarray(foto.convert("RGB"), dtype=float))
    return np.stack(fotos)


def compara_imagenes(base, cambio):
    import numpy as np

    escenas = subprocess.check_output([base / "ruidos", "lista"], text=True)
    for linea in escenas.splitlines():
        escena = json.loads(linea)["escena"]
        with TemporaryDirectory() as carpeta:
            ruta = Path(carpeta)
            antes = fotogramas(base / "ruidos", ruta / "base", escena, False)
            ahora = fotogramas(cambio / "ruidos", ruta / "cambio", escena, False)
            if not np.array_equal(antes, ahora):
                raise RuntimeError(f"{escena}: cambió la salida GPU, diferencia máxima {np.max(np.abs(antes-ahora))}")
            cpu = fotogramas(cambio / "ruidos", ruta / "cpu", escena, True)
            error = cpu - ahora
            print(escena, "RMSE RGB", np.sqrt(np.mean(error**2)),
                  "RMSE temporal", np.sqrt(np.mean(np.diff(error, axis=0)**2)), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for nombre in ("base", "cambio", "shaders"):
        parser.add_argument(nombre, type=Path)
    parser.add_argument("--gpu", action="store_true", help="También compara imágenes con una GPU real y shaders/*.spv")
    a = parser.parse_args()
    base, cambio, shaders = [p.resolve(strict=True) for p in (a.base, a.cambio, a.shaders)]
    compara(base, cambio, shaders)
    comprueba_orden_cpu(cambio)
    if a.gpu:
        compara_imagenes(base, cambio)
