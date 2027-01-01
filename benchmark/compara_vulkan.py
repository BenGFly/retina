"""Compare three undenoised PNG 48×20 RGB frames per scene against an independent Vulkan run.

Run beside the Vulkan shaders with a release build at salida/ruidos.
Copy this script into the reference checkout when testing a pristine upstream build.
Repeat the loop on CPU with --cpu after the binary name and a different output root.
Run the Metal command from its checkout. Start with empty output directories.

export RUIDOS_CRUDO=1 RUIDOS_SEMILLA=17 RUIDOS_CACHE=0 RUIDOS_RULETA=0 RUIDOS_GUIA=0 RUIDOS_CAUSTICAS=0
for s in $(python3 benchmark/compara_vulkan.py --lista); do
    mkdir -p vk/$s
    salida/ruidos "$s" 0-2 48 1 32 vk/$s
done
for s in $(python3 benchmark/compara_vulkan.py --lista); do
    METAL_SEMILLA=17 METAL_CURVAS=0 python3 metal/imagen.py "$s" metal-out/$s --fotograma 0 --hasta 2 --ancho 48 --trozos 1 --muestras 32
done
python3 benchmark/compara_vulkan.py vk cpu-out metal-out

For a seed control, repeat the loops with RUIDOS_SEMILLA and METAL_SEMILLA set
to 18. Supply all directories in the same order after --segunda.
python3 benchmark/compara_vulkan.py vk cpu-out metal-out --segunda vk18 cpu18 metal18
Use --escena pelo --uno for just frame 0 of the hair convergence test.

"""
import argparse
from pathlib import Path

ESCENAS = "ventana cielo_sol hojas luces metal pelo cristal humo piel rapido oscuro gotas fino".split()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lista", action="store_true")
    parser.add_argument("--escena", choices=ESCENAS)
    parser.add_argument("--uno", action="store_true", help="Solo el fotograma 0")
    parser.add_argument("--segunda", type=Path, nargs="+", help="Mismas carpetas con otra semilla")
    parser.add_argument("rutas", type=Path, nargs="*")
    args = parser.parse_args()
    if args.lista:
        print(*ESCENAS)
        return
    if len(args.rutas) < 2:
        parser.error("Se necesita la referencia Vulkan y al menos una carpeta de prueba")

    if args.segunda and len(args.segunda) != len(args.rutas):
        parser.error("Se necesita otra semilla para cada trazador, incluido Vulkan")
    import numpy as np
    from PIL import Image

    cantidad = 1 if args.uno else 3
    escenas = [args.escena] if args.escena else ESCENAS

    def lee(ruta):
        nombres = sorted(ruta.glob("*.png"))
        if [p.name for p in nombres] not in [[f"{base+n:05d}.png" for n in range(cantidad)] for base in (0, 10000)]:
            raise ValueError(f"{ruta}: se requieren {cantidad} fotogramas desde 0")
        fotos = []
        for p in nombres:
            with Image.open(p) as im:
                if im.size != (48, 20):
                    raise ValueError(f"{p}: resolución incorrecta")
                fotos.append(np.asarray(im.convert("RGB"), dtype=float))
        return np.stack(fotos)

    def rmse(d):
        return np.sqrt(np.mean(d*d))

    for i, ruta in enumerate(args.rutas[1:], 1):
        columnas = ["RGB"]
        if not args.uno:
            columnas.append("temporal")
        if args.segunda:
            columnas.extend(["RGB segunda", "cambio Vulkan", "cambio candidato", "RGB promedio"])
        print(ruta, "RMSE", " / ".join(columnas))
        errores = []
        for escena in escenas:
            ref = lee(args.rutas[0] / escena)
            imagen = lee(ruta / escena)
            d = imagen - ref
            fila = [rmse(d)]
            if not args.uno:
                fila.append(rmse(np.diff(d, axis=0)))
            if args.segunda:
                ref2 = lee(args.segunda[0] / escena)
                imagen2 = lee(args.segunda[i] / escena)
                fila.extend([rmse(imagen2-ref2), rmse(ref2-ref), rmse(imagen2-imagen),
                             rmse((d+imagen2-ref2)/2)])
            errores.append(fila)
            print(escena, *np.round(errores[-1], 3))
        print("Media", *np.round(np.mean(errores, axis=0), 3))


if __name__ == "__main__":
    main()
