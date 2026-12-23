"""Un solo ZIP de viaje para varias escenas. Solo necesita Python 3.

    python herramientas/viaje.py crea salida/viaje.zip escenas/planos.glb escenas/caida.glb
    python herramientas/viaje.py abre salida/viaje.zip salida/copia [caida.glb]

Admite también el panorama y los textos de montaje. El ZIP contiene bloques
compartidos entre escenas. Para recuperar los ficheros originales hay que usar
«abre», que verifica sus huellas SHA-256 antes de darlos por buenos.
"""
import argparse
import hashlib
import json
import mmap
import struct
import zipfile
from contextlib import contextmanager, nullcontext
from pathlib import Path

MIB = 1024**2
BLOQUE = 8 * MIB
INDICE = "retina.json"


@contextmanager
def nuevo(ruta):
    """No sobrescribir una escena ni dejar un archivo a medias si algo falla."""
    ruta.parent.mkdir(parents=True, exist_ok=True)
    f = ruta.open("xb")
    try:
        with f:
            yield f
    except BaseException:
        ruta.unlink(missing_ok=True)
        raise


def glb(datos):
    if len(datos) < 28:
        raise ValueError("GLB cortado")
    magia, version, largo, n, texto = struct.unpack_from("<4sIII4s", datos)
    if (magia, version, largo, texto) != (b"glTF", 2, len(datos), b"JSON") or n + 28 > largo:
        raise ValueError("Se necesita un GLB 2.0 completo")
    nb, binario = struct.unpack_from("<I4s", datos, 20 + n)
    if binario != b"BIN\0" or 28 + n + nb > largo:
        raise ValueError("Falta el bloque BIN o está cortado")
    return json.loads(datos[20:20+n]), 28 + n, nb


def tramos(datos, es_glb):
    """Cortar por vistas. El JSON, los huecos y el relleno también cuentan."""
    if not es_glb:
        yield 0, len(datos), 1
        return
    j, base, n = glb(datos)
    anchos = {}
    for a in j.get("accessors", []):
        if "bufferView" in a:
            ancho = {5122: 2, 5123: 2, 5125: 4, 5126: 4}.get(a["componentType"], 1)
            anchos[a["bufferView"]] = ancho
    limites = {0, len(datos)}
    tipo = {}
    for i, v in enumerate(j.get("bufferViews", [])):
        if v.get("buffer", 0):
            continue
        p = base + v.get("byteOffset", 0)
        q = p + v["byteLength"]
        if not base <= p < q <= base + n:
            raise ValueError(f"bufferView {i} fuera del GLB")
        limites.update((p, q))
        tipo[p] = anchos.get(i, 1)
    inicio = 0
    for fin in sorted(limites)[1:]:
        yield inicio, fin, tipo.get(inicio, 1)
        inicio = fin


def seguro(nombre):
    if not nombre or nombre in (".", "..") or any(c in nombre for c in "/\\:\0"):
        raise ValueError(f"Nombre de archivo no válido: {nombre!r}")
    return nombre


def crea(destino, rutas):
    archivos, vistos = {}, {}
    total = 0
    with nuevo(destino) as f, zipfile.ZipFile(f, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for ruta in rutas:
            nombre = seguro(ruta.name)
            if nombre in archivos:
                raise ValueError(f"Nombre repetido: {nombre}")
            partes = []
            antes = f.tell()
            with ruta.open("rb") as origen, (mmap.mmap(origen.fileno(), 0, access=mmap.ACCESS_READ)
                                             if ruta.stat().st_size else nullcontext(b"")) as b:
                for p, q, ancho in tramos(b, ruta.suffix.lower() == ".glb"):
                    for i in range(p, q, BLOQUE):
                        d = b[i:min(q, i+BLOQUE)]
                        h = hashlib.sha256(d).digest()
                        if h not in vistos:
                            clave = f"datos/{len(vistos)}"
                            # Los exponentes y los bytes altos de los índices se
                            # parecen. Juntarlos por columnas ayuda al compresor.
                            paso = ancho if len(d) >= 1024 and len(d) % ancho == 0 else 1
                            if paso > 1:
                                d = b"".join(d[k::paso] for k in range(paso))
                            metodo = zipfile.ZIP_STORED if d.startswith((b"\x89PNG", b"\xff\xd8\xff")) else zipfile.ZIP_DEFLATED
                            z.writestr(clave, d, compress_type=metodo)
                            vistos[h] = (clave, paso)
                        partes.append(vistos[h])
                total += len(b)
                archivos[nombre] = dict(bytes=len(b), sha256=hashlib.sha256(b).hexdigest(), partes=partes)
            print(f"{nombre} añade {(f.tell()-antes)/MIB:.2f} MiB")
        z.writestr(INDICE, json.dumps(dict(version=1, archivos=archivos), separators=(",", ":")))
    print(f"{total/MIB:.2f} MiB en origen, {destino.stat().st_size/MIB:.2f} MiB para subir")


def abre(paquete, carpeta, nombres=()):
    with zipfile.ZipFile(paquete) as z:
        indice = json.loads(z.read(INDICE))
        if indice.get("version") != 1:
            raise ValueError("Versión de paquete desconocida")
        archivos = indice["archivos"]
        for nombre in nombres or archivos:
            ruta = carpeta / seguro(nombre)
            if nombre not in archivos:
                raise ValueError(f"{nombre} no está en el paquete")
            a = archivos[nombre]
            h = hashlib.sha256()
            if ruta.exists():
                with ruta.open("rb") as f:
                    for d in iter(lambda: f.read(BLOQUE), b""):
                        h.update(d)
                if h.hexdigest() != a["sha256"]:
                    raise FileExistsError(f"{ruta} ya existe y es diferente")
                print(f"{nombre} ya está verificado")
                continue
            with nuevo(ruta) as f:
                for clave, ancho in a["partes"]:
                    n = z.getinfo(clave).file_size
                    if ancho not in (1, 2, 4) or n > BLOQUE or n % ancho or f.tell()+n > a["bytes"]:
                        raise ValueError(f"Bloque inválido en {nombre}")
                    d = z.read(clave)
                    if ancho > 1:
                        orden = bytearray(n)
                        for k in range(ancho):
                            orden[k::ancho] = d[k*(n//ancho):(k+1)*(n//ancho)]
                        d = orden
                    f.write(d)
                    h.update(d)
                if f.tell() != a["bytes"] or h.hexdigest() != a["sha256"]:
                    raise ValueError(f"No coincide la huella de {nombre}")
            print(f"{nombre} verificado, SHA-256 {h.hexdigest()}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="orden", required=True)
    c = sub.add_parser("crea", help="empaqueta sin pérdida")
    c.add_argument("zip", type=Path)
    c.add_argument("archivos", type=Path, nargs="+")
    a = sub.add_parser("abre", help="recupera todos los archivos o solo los indicados")
    a.add_argument("zip", type=Path)
    a.add_argument("carpeta", type=Path)
    a.add_argument("nombres", nargs="*")
    args = parser.parse_args()
    try:
        if args.orden == "crea":
            crea(args.zip, args.archivos)
        else:
            abre(args.zip, args.carpeta, args.nombres)
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as e:
        parser.exit(1, f"viaje: {e}\n")


if __name__ == "__main__":
    main()
