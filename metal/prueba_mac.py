"""Batería de imágenes Metal y tiempos del trazador por plano de Feria."""
import argparse
import csv
import json
import math
import os
from pathlib import Path
import re
import statistics
import struct
import tempfile
from types import SimpleNamespace
import subprocess
import sys
import time
import compara
import imagen

# Centros de benchmark/feria.py. No se importa para no exigir NumPy ni Pillow.
PLANOS = dict(ojos=20, cristal=59, pelo=95, piel=131, texturas=167, humo=203, todo=254)
TIEMPOS = re.compile(r"BLAS/TLAS inicial ([\d.]+) ms .*?exposición ([\d.]+) ms .*?GPU ([\d.]+) ms")


def ejecuta(nombre, salida, *opciones, memoria=None, **ajustes):
    env = {k: v for k, v in os.environ.items() if not k.startswith("METAL_") or k == "METAL_OIDN"}
    env.update({"METAL_"+k: str(v) for k, v in ajustes.items()})
    if memoria is not None:
        env["METAL_MEDIR"] = "1"
    inicio = time.perf_counter()
    orden = [sys.executable, str(Path(__file__).with_name("imagen.py")), nombre, salida, *map(str, opciones)]
    r = subprocess.run(orden, env=env, text=True, stderr=subprocess.PIPE)
    duracion = time.perf_counter() - inicio
    sys.stderr.write(r.stderr)
    r.check_returncode()
    if memoria is not None:
        memoria.extend(map(int, re.findall(r"RSS máximo \(bytes\): (\d+)", r.stderr)))
    return TIEMPOS.findall(r.stderr), duracion


def comprueba(salida):
    tam, rgb = compara.lee(str(salida)+".pfm")
    if max(rgb) <= 0 or max(rgb) == min(rgb):
        raise ValueError(f"Imagen vacía o uniforme {salida}")
    with open(str(salida)+".png", "rb") as f:
        if f.read(8) != b"\x89PNG\r\n\x1a\n":
            raise ValueError(f"PNG incorrecto {salida}")
    return tam


def origen(destino):
    # Las nueve regiones del plano lineal de motor.comprueba_origen.
    for n, esperado in enumerate((1, 1, 0.5, 0.5)):
        ruta = destino / f"origen-{n}"
        ejecuta("origen", ruta, "--ancho", 96, "--fotograma", n, "--trozos", 4, "--muestras", 4,
                ALTO=96, DETALLE=2, EXACTO=1, OBTURADOR=0, REBOTES=3)
        tam, rgb = compara.lee(str(ruta) + ".pfm")
        if tam != (192, 192):
            raise ValueError(f"Resolución de trazado incorrecta {tam}")
        medias = [sum(rgb[3*(192*y+x)] for y in range(j,j+64) for x in range(i,i+64))/4096
                  for j in range(0,192,64) for i in range(0,192,64)]
        peor = max(abs(x-esperado) for x in medias)
        print("Origen", n, peor)
        if peor >= 0.001:
            raise ValueError(f"Suelo {n}, error máximo {peor}")


def puntos():
    # Compara los planos a la entrada del filtro como motor.comprueba_puntos.
    with tempfile.TemporaryDirectory() as carpeta:
        tmp = Path(carpeta)
        args = SimpleNamespace(escena="puntos", ancho=512, muestras=4, trozos=4,
                               fija=False, estabiliza=0)
        env = {k: v for k, v in os.environ.items() if not k.startswith("METAL_") or k == "METAL_OIDN"}
        env.update(METAL_PLANOS=str(tmp / "planos"), METAL_ALTO="288", METAL_TROZOS="4",
                   METAL_OBTURADOR="0", METAL_SEMILLA="1", METAL_CACHE="16")
        px = 512*288
        for exacto in (1, 0):
            planos = []
            for limpiar in (0, 1):
                env.update(METAL_EXACTO=str(exacto), METAL_LIMPIAR=str(limpiar))
                imagen.exporta(args, tmp / "toma", 0, env)
                subprocess.run([imagen.BIN / "retina-metal", tmp / "toma", tmp / "luz.pfm", imagen.BIN],
                               env=env, check=True)
                planos.append((tmp / "planos.0").read_bytes())
            a, b = planos
            if len(a) != 36*px or a[12*px:] != b[12*px:]:
                raise ValueError("Cambió una guía al rebajar puntos")
            bajan = 0
            for x, y in zip(struct.iter_unpack("<3f", a[:12*px]), struct.iter_unpack("<3f", b[:12*px])):
                if any(v > u or not math.isfinite(v) for u, v in zip(x, y)):
                    raise ValueError("Subió la luz al rebajar puntos")
                bajan += x != y
            print("Puntos", exacto, bajan)
            if not (0 < bajan < 0.002*px if exacto else bajan == 0):
                raise ValueError("Cantidad incorrecta de puntos rebajados")


def reflejos():
    # La misma lámina de latón de motor.comprueba_reflejos, sin emular el shader.
    with tempfile.TemporaryDirectory() as carpeta:
        tmp = Path(carpeta)
        args = SimpleNamespace(escena="reflejos", ancho=192, muestras=2, trozos=8,
                               fija=False, estabiliza=1)
        env = {k: v for k, v in os.environ.items() if not k.startswith("METAL_") or k == "METAL_OIDN"}
        env.update(METAL_PLANOS=str(tmp / "planos"), METAL_ESTABILIZA="1", METAL_PREVIOS="0",
                   METAL_ALTO="96", METAL_TROZOS="8", METAL_LIMPIAR="1", METAL_REBOTES="2",
                   METAL_OBTURADOR="50")
        for n in (4, 5, 6):
            imagen.exporta(args, tmp / ("toma" if n == 5 else f"toma.f{n}"), n, env)
        subprocess.run([imagen.BIN / "retina-metal", tmp / "toma", tmp / "luz.pfm", imagen.BIN],
                       env=env, check=True)
        crudos = [(tmp / f"planos.{n}").read_bytes() for n in (4, 5, 6)]
        # Desactivar ambas cachés no debe cambiar ni las guías ni la imagen filtrada.
        subprocess.run([imagen.BIN / "retina-metal", tmp / "toma", tmp / "sin-cache.pfm", imagen.BIN],
                       env=dict(env, METAL_CACHE_PROGRAMAS="0", METAL_REUTILIZAR_FOTOGRAMAS="0",
                                METAL_PLANOS=str(tmp / "sin-cache")), check=True)
        sin_cache = [(tmp / f"sin-cache.{n}").read_bytes() for n in (4, 5, 6)]
        if crudos != sin_cache or (tmp / "luz.pfm").read_bytes() != (tmp / "sin-cache.pfm").read_bytes():
            raise ValueError("La reutilización entre fotogramas cambió los planos o la imagen")
        pasos = crudos[1][192*96*36:]
        quietos = dados = vivos = 0
        for _, _, espera, sitio, giro in struct.iter_unpack("<5I", pasos):
            if giro & 255 == 255:
                if sitio >> 16 != 2:
                    raise ValueError("Solo refleja la lámina")
                quietos += 1
                vivos += bool(espera & 0x7fff)
                dados += bool(giro & 0xff00)
        print("Reflejos", quietos, dados, vivos)
        if quietos <= 4000 or not 20 < dados < vivos < quietos:
            raise ValueError("No se sigue el reflejo de la bola")


def paneles(destino):
    # El analítico de motor.comprueba_paneles normaliza el centro a 1.
    # Prueba ambos binarios de lámparas: normal y con opciones de Blender.
    for n in range(2):
        ruta = destino / f"panel-{n}"
        ejecuta("paneles", ruta, "--ancho", 96, "--fotograma", n, "--muestras", 256,
                ALTO=60, EXACTO=1, REBOTES=1)
        _, rgb = compara.lee(str(ruta) + ".pfm")
        media = sum(rgb) / len(rgb)
        if not 0.99 < media < 1.01:
            raise ValueError(f"Panel {n}: media {media} lejos del valor analítico")
        print("Panel", n, media)


def cache_temporal():
    # Escena inmóvil: ambas cachés tienen que acertar incluso si las direcciones cambian.
    with tempfile.TemporaryDirectory() as carpeta:
        tmp = Path(carpeta)
        glb = imagen.BIN.parents[1] / "benchmark/datos/shots/static/scene.glb"
        args = SimpleNamespace(escena=str(glb), ancho=128, muestras=4, trozos=1,
                               fija=False, estabiliza=1)
        env = {k: v for k, v in os.environ.items() if not k.startswith("METAL_") or k == "METAL_OIDN"}
        env.update(METAL_ENVIOS="1", METAL_ESTABILIZA="1", METAL_PREVIOS="0",
                   METAL_TROZOS="1", METAL_LIMPIAR="1", METAL_REBOTES="2")
        for n in (0, 1, 2):
            imagen.exporta(args, tmp / ("toma" if n == 1 else f"toma.f{n}"), n, env)
        esperado = None
        for programas, geometria in ((1,1), (0,1), (1,0)):
            p = f"{programas}-{geometria}"
            salida = tmp / (p + ".pfm")
            ajustes = dict(env, METAL_CACHE_PROGRAMAS=str(programas),
                          METAL_REUTILIZAR_FOTOGRAMAS=str(geometria), METAL_PLANOS=str(tmp / p))
            r = subprocess.run([imagen.BIN / "retina-metal", tmp / "toma", salida, imagen.BIN],
                               env=ajustes, text=True, capture_output=True, check=True)
            if ("Programa Metal reutilizado:" in r.stderr) != bool(programas):
                raise ValueError("La caché de programas no respeta su ajuste")
            if (re.search(r"Reutilización entre fotogramas \| BLAS [1-9][0-9]* \| TLAS 1", r.stderr)
                    is not None) != bool(geometria):
                raise ValueError("La caché de geometría no respeta su ajuste")
            imagenes = [salida.read_bytes()] + [(tmp / f"{p}.{n}").read_bytes() for n in (0,1,2)]
            if esperado is not None and imagenes != esperado:
                raise ValueError("La caché temporal cambió un plano o la imagen")
            esperado = imagenes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--oidn", action="store_true", help="Añade limpieza y estabilización")
    parser.add_argument("--feria", action="store_true", help="Añade los siete planos de Feria")
    parser.add_argument("--referencias", type=Path, help="Carpeta con los PFM Vulkan de los mismos planos")
    args = parser.parse_args()
    destino = imagen.BIN / "pruebas"
    destino.mkdir(exist_ok=True)
    subprocess.run([sys.executable, str(Path(__file__).with_name("prueba_fotos.py")),
                    imagen.BIN, "--gpu"], check=True)
    for nombre, escena, ajustes in [
        ("materiales", "prueba", {}),
        ("mapas", "texturas", {}),
        ("mechones", "mechones", dict(CURVAS=1)),
        ("curvas", "pelo", dict(CURVAS=1)),
        ("tubos", "pelo", dict(CURVAS=0)),
        ("causticas", "gotas", dict(CAUSTICAS=163840, REPARTO=4, CRISTAL=2)),
        ("aprendizaje", "ventana", dict(GUIA=1, RULETA=1, CACHE=16)),
        ("entrelazado", "rapido", dict(DETALLE=2, ENTRELAZAR=1)),
        ("huesos", "vela", dict(FILTRO=3)),
    ]:
        salida = destino / nombre
        mov = escena == "rapido"
        ejecuta(escena, salida, "--trozos", 2 if mov else 4, "--ancho", 512 if mov else 128, **ajustes)
        comprueba(salida)
    with tempfile.TemporaryDirectory() as carpeta:
        pan = Path(carpeta) / "prueba.pan"
        pan.write_bytes(struct.pack("<II32I", 8, 4, *([0xc0040201]*32)))
        lista = Path(carpeta) / "tomas.txt"
        lista.write_text("5 Camera 0 1\n6 Camera 0 1\n", encoding="utf8")
        glb = imagen.BIN.parents[1] / "benchmark/datos/shots/spheres/scene.glb"
        for nombre, montaje in (("camara", ""), ("montaje", lista)):
            salida = destino / nombre
            ejecuta(glb, salida, "--ancho", 96, "--fotograma", 5, PANORAMA=pan, CAMARA="Camera", MONTAJE=montaje)
            if comprueba(salida) != (96, 40):
                raise ValueError("Resolución de Camaleón incorrecta")
            env = dict(os.environ, METAL_PANORAMA=str(pan), METAL_CAMARA="Camera", METAL_MONTAJE=str(montaje))
            foto = Path(carpeta) / (nombre + ".png")
            ordenes = [dict(orden="imagen", n=6, sale=str(foto)), dict(orden="sal")]
            r = subprocess.run([imagen.BIN / "sesion", "abierta", "96", glb],
                               input="".join(json.dumps(o) + "\n" for o in ordenes),
                               text=True, capture_output=True, env=env, check=True, timeout=120)
            if not json.loads(r.stdout.splitlines()[-1])["ok"] or struct.unpack_from(">II", foto.read_bytes(), 16) != (96, 40):
                raise ValueError(r.stdout + r.stderr)
    origen(destino)
    paneles(destino)
    if args.oidn:
        cache_temporal()
        puntos()
        reflejos()
        salida = destino / "puntos"
        ejecuta("feria", salida, "--limpiar", "--ancho", 130, "--trozos", 2, EXACTO=1)
        comprueba(salida)
        for previos in (0, 1):
            salida = destino / f"estable-{previos}"
            ejecuta("rapido", salida, "--estabiliza", 1, "--previos", previos,
                    "--ancho", 512, "--trozos", 2, ENTRELAZAR=1, DETALLE=2)
            comprueba(salida)
        fija = destino / "fija"
        ejecuta("rapido", fija, "--fija", "--trozos", 4, "--estabiliza", 1)
        comprueba(fija)
        serie = destino / "secuencia"
        tiempos, _ = ejecuta("rapido", serie, "--fotograma", 0, "--hasta", 2,
                              "--estabiliza", 1, "--ancho", 128, "--trozos", 2)
        if len(tiempos) != 5:
            raise ValueError("Se volvieron a trazar los vecinos de la secuencia")
        for n in range(3):
            comprueba(serie / f"{n:05d}")
        sola = destino / "aislada"
        ejecuta("rapido", sola, "--fotograma", 2, "--estabiliza", 1, "--ancho", 128, "--trozos", 2)
        if (serie / "00002.pfm").read_bytes() != sola.with_suffix(".pfm").read_bytes():
            raise ValueError("La ventana reutilizada difiere del render aislado")
    if not args.feria and not args.referencias:
        return
    with (destino / "tiempos.csv").open("w", newline="") as f:
        tabla = csv.writer(f)
        tabla.writerow(["plano", "fotograma", "construccion_ms", "exposicion_ms", "gpu_ms", "total_4_s",
                        "rss_max_bytes", "semilla", "semilla_pixel", "ancho", "alto", "trozos", "muestras",
                        "rebotes", "obturador", "guia", "ruleta", "cache", "limpiar"])
        for nombre, n in PLANOS.items():
            salida = destino / nombre
            memoria = []
            tiempos, total = ejecuta("feria", salida, "--fotograma", n, "--ancho", 512,
                                      "--muestras", 4, "--trozos", 4, "--repeticiones", 4,
                                      memoria=memoria, GUIA=1, RULETA=1, CACHE=16, SEMILLA=0,
                                      REBOTES=12, OBTURADOR=50, ALTO=214)
            if len(tiempos) != 4 or len(memoria) != 4:
                raise ValueError("Faltan tiempos del trazador")
            medianas = [statistics.median(map(float, serie)) for serie in zip(*tiempos[1:])]
            semilla_pixel = (n * 2654435761 + 77) & 0xffffffff
            tabla.writerow([nombre, n, *medianas, round(total, 3), max(memoria), 0, semilla_pixel,
                            512, 214, 4, 4, 12, 0.5, 1, 1, 16, 0])
            f.flush()
            comprueba(salida)
            if args.referencias:
                print(nombre, end=" ")
                compara.compara(args.referencias / (nombre+".pfm"), str(salida)+".pfm")


if __name__ == "__main__":
    main()
