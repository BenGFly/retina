"""Reduce un GLB 2.0 de Retina. El original y los archivos existentes se respetan.

    python herramientas/aligera.py escenas/planos.glb salida/planos.glb

Necesita NumPy y Pillow en la máquina que prepara el GLB. No hacen falta
para renderizarlo. Se conservan los valores de los accesos y los píxeles.
"""
import argparse
import hashlib
import io
import json
import mmap
import struct
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image

if __package__:
    from .viaje import MIB, glb, nuevo
else:
    from viaje import MIB, glb, nuevo

TIPOS = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
COMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
KHR = "KHR_mesh_quantization"


def visita(d):
    """También las extensiones pueden compartir una vista o un mapa."""
    if isinstance(d, dict):
        for k, v in d.items():
            yield k, v
            yield from visita(v)
    elif isinstance(d, list):
        for v in d:
            yield from visita(v)


def tam_indice(maximo):
    # Para los índices de triángulos, el valor de reinicio está reservado.
    return 5121 if maximo < 255 else 5123 if maximo < 65535 else 5125


def corto(x, uso, normalizado):
    """Devolver el candidato solo si al leerlo se recupera cada bit de float32."""
    if uso == "indices":
        tipo = tam_indice(int(x.max()))
        if np.dtype(TIPOS[tipo]).itemsize < x.itemsize:
            return tipo, False, x.astype(TIPOS[tipo])
    if uso.startswith("JOINTS_") and x.dtype == np.dtype("<u2") and x.max() <= 255:
        return 5121, False, x.astype("u1")
    if uso.startswith(("WEIGHTS_", "COLOR_")):
        if x.dtype == np.dtype("<u2") and normalizado and not (x % 257).any():
            return 5121, True, (x // 257).astype("u1")
        candidatos = [(5121, True), (5123, True)]
    elif uso == "NORMAL":
        candidatos = [(5120, True), (5122, True)]
    elif uso == "POSITION" or uso.startswith("TEXCOORD_"):
        candidatos = [(t, n) for t in (5121, 5123, 5120, 5122) for n in (True, False)]
        if uso == "POSITION":
            candidatos.sort(key=lambda t: np.dtype(TIPOS[t[0]]).itemsize)
    else:
        return None
    if x.dtype != np.dtype("<f4") or not np.isfinite(x).all():
        return None
    minimo, maximo = float(x.min()), float(x.max())
    for tipo, norm in candidatos:
        lim = np.iinfo(TIPOS[tipo])
        escala = np.float32(lim.max if norm else 1)
        if minimo < (-1 if norm and lim.min < 0 else lim.min) or maximo > (1 if norm else lim.max):
            continue
        y = np.rint(x * escala).astype(TIPOS[tipo])
        if np.array_equal((y.astype("<f4") / escala).view("<u4"), x.view("<u4")):
            return tipo, norm, y
    return None


class Escena:
    def __init__(self, b):
        self.b = b
        self.j, self.base, n = glb(b)
        buffers = self.j.get("buffers", [])
        if len(buffers) != 1 or "uri" in buffers[0] or n + self.base != len(b):
            raise ValueError("Se necesita un GLB con un único bloque BIN incrustado")
        if any("meshopt_compression" in x for x in self.j.get("extensionsUsed", [])):
            raise ValueError("Descomprime primero las vistas de meshopt")
        self.vistas = self.j["bufferViews"]
        self.accesos = self.j.get("accessors", [])
        self.refs = Counter(v for k, v in visita(self.j) if k == "bufferView" and isinstance(v, int))
        self.nuevos = {}
        self.ahorro = Counter()
        for i, v in enumerate(self.vistas):
            p = v.get("byteOffset", 0)
            if v.get("buffer", 0) != 0 or not (0 <= p < p+v["byteLength"] <= n):
                raise ValueError(f"bufferView {i} fuera del GLB")

    def datos(self, i):
        if i in self.nuevos:
            return self.nuevos[i]
        v = self.vistas[i]
        p = self.base + v.get("byteOffset", 0)
        return self.b[p:p+v["byteLength"]]

    def anade(self, datos, **campos):
        i = len(self.vistas)
        self.vistas.append(dict(buffer=0, byteLength=len(datos), **campos))
        self.nuevos[i] = datos
        return i

    def simple(self, i):
        """Conservar sin tocar lo intercalado, compartido o ya disperso."""
        a = self.accesos[i]
        v = a.get("bufferView")
        if v is None or self.refs[v] != 1 or v in self.nuevos:
            return False
        vista = self.vistas[v]
        return not (a.get("byteOffset") or "sparse" in a or "extensions" in a
                    or "byteStride" in vista or "extensions" in vista or "extras" in vista
                    or a["type"] not in COMP or a["count"] < 1
                    or a["count"] * COMP[a["type"]] * np.dtype(TIPOS[a["componentType"]]).itemsize != vista["byteLength"])

    def acorta(self, i, uso):
        if not self.simple(i):
            return
        a = self.accesos[i]
        v = a["bufferView"]
        nc = COMP[a["type"]]
        x = np.frombuffer(self.datos(v), TIPOS[a["componentType"]]).reshape(-1, nc)
        candidato = corto(x, uso, a.get("normalized", False))
        if candidato is None:
            return
        tipo, norm, y = candidato
        # Cada vértice empieza en múltiplo de cuatro, incluidos los VEC3.
        paso = y.itemsize * nc
        if uso != "indices" and paso % 4:
            paso = (paso + 3) & ~3
            y = np.pad(y, ((0, 0), (0, paso // y.itemsize - nc)))
        if y.nbytes >= x.nbytes:
            return
        if uso in ("NORMAL", "POSITION") or (uso.startswith("TEXCOORD_") and (not norm or tipo in (5120, 5122))):
            for campo in ("extensionsUsed", "extensionsRequired"):
                if KHR not in self.j.setdefault(campo, []):
                    self.j[campo].append(KHR)
        if paso > nc * y.itemsize:
            self.vistas[v]["byteStride"] = paso
        a["componentType"] = tipo
        if norm:
            a["normalized"] = True
        else:
            a.pop("normalized", None)
        for campo, funcion in (("min", np.min), ("max", np.max)):
            if campo in a:
                a[campo] = funcion(y[:, :nc], axis=0).tolist()
        self.ahorro["tipos de componente"] += x.nbytes - y.nbytes
        self.nuevos[v] = y.tobytes()

    def dispersa(self, indices, uso):
        """Comparar la lista densa, las diferencias con cero y una base común.

        Las normales de dos gestos suelen coincidir donde ninguno mueve la
        cara, incluso cuando la diferencia con la cara neutra no es cero.
        Comparar los 12 bytes de la fila también conserva el signo de -0.
        """
        filas = {}
        for i in dict.fromkeys(indices):
            a = self.accesos[i]
            if self.simple(i) and a["componentType"] == 5126 and a["type"] == "VEC3":
                filas[i] = np.frombuffer(self.datos(a["bufferView"]), "V12")
        if not filas:
            return
        n = len(next(iter(filas.values())))
        if any(len(x) != n for x in filas.values()):
            raise ValueError("Distinto número de vértices en las formas de una primitiva")
        # En sparse no se reserva el índice de reinicio de los triángulos.
        tipo = 5121 if n <= 256 else 5123 if n <= 65536 else 5125
        paso = 12 + np.dtype(TIPOS[tipo]).itemsize

        def coste(a, b):
            return int(np.count_nonzero(a != b)) * paso + 180

        cero = np.zeros(n, "V12")
        previo = {i: min(x.nbytes, coste(x, cero)) for i, x in filas.items()}
        comun = None
        if len(filas) > 1:
            # Buscar el valor mayoritario de cada vértice en una pasada.
            candidato = cero.copy()
            votos = np.zeros(n, "i4")
            for x in filas.values():
                libres = votos == 0
                candidato[libres] = x[libres]
                votos += np.where(x == candidato, 1, -1).astype("i4")
            mejor = {i: coste(x, candidato) for i, x in filas.items()}
            if sum(max(0, previo[i]-mejor[i]) for i in filas) > candidato.nbytes + 120:
                comun = self.anade(candidato.tobytes(), byteStride=12, target=34962)
                self.ahorro["formas " + uso] -= candidato.nbytes
        for i, x in filas.items():
            compartida = comun is not None and mejor[i] < previo[i]
            if not compartida and previo[i] == x.nbytes:
                continue
            a = self.accesos[i]
            v = a.pop("bufferView")
            a.pop("byteOffset", None)
            cambios = np.flatnonzero(x != (candidato if compartida else cero))
            if compartida:
                a["bufferView"] = comun
            if len(cambios) == 0:
                # Si el acceso completo coincide con la base nos basta la
                # misma vista. Al final se eliminan las vistas que sobran.
                self.nuevos[v] = b""
                self.ahorro["formas " + uso] += x.nbytes
                continue
            self.nuevos[v] = cambios.astype(TIPOS[tipo]).tobytes()
            self.vistas[v] = {"buffer": 0, "byteLength": len(self.nuevos[v])}
            valores = self.anade(x[cambios].tobytes())
            a["sparse"] = {"count": len(cambios), "indices": {"bufferView": v, "componentType": tipo},
                           "values": {"bufferView": valores}}
            self.ahorro["formas " + uso] += x.nbytes - len(cambios)*paso

    def geometria(self):
        for m in self.j.get("meshes", []):
            for p in m["primitives"]:
                if "indices" in p:
                    self.acorta(p["indices"], "indices")
                for k, i in p["attributes"].items():
                    self.acorta(i, k)
                for k in ("POSITION", "NORMAL"):
                    self.dispersa([t[k] for t in p.get("targets", []) if k in t], k)

    def imagenes(self):
        for i, im in enumerate(self.j.get("images", [])):
            v = im.get("bufferView")
            if v is None or im.get("mimeType") != "image/png" or self.refs[v] != 1:
                continue
            original = self.datos(v)
            # El canal alfa de una foto opaca es constante. Se puede quitar
            # si al descodificar se obtienen exactamente los mismos cuatro bytes.
            if original[24:26] != b"\x08\x06":
                continue
            foto = Image.open(io.BytesIO(original))
            if foto.info or foto.mode != "RGBA" or foto.getextrema()[3] != (255, 255):
                continue
            png = io.BytesIO()
            foto.convert("RGB").save(png, "PNG", compress_level=6)
            if png.tell() >= len(original):
                continue
            mejor = png.getvalue()
            if Image.open(io.BytesIO(mejor)).convert("RGBA").tobytes() != foto.tobytes():
                raise ValueError(f"No se han conservado los píxeles de la imagen {i}")
            self.ahorro["PNG"] += len(original)-len(mejor)
            self.nuevos[v] = mejor

    def escribe(self, ruta):
        unicas, offsets, vistas, indices = {}, [], [], {}
        n = 0
        for i, v in enumerate(self.vistas):
            d = self.datos(i)
            if not d:
                continue
            h = hashlib.sha256(d).digest()
            if h not in unicas:
                unicas[h] = (i, n)
                offsets.append(i)
                n += (len(d)+3) & ~3
            else:
                if d != self.datos(unicas[h][0]):
                    raise ValueError("Huella repetida con datos diferentes")
                self.ahorro["bloques repetidos"] += len(d)
            indices[i] = len(vistas)
            vistas.append(dict(v, byteOffset=unicas[h][1], byteLength=len(d)))

        self.j["bufferViews"] = vistas
        self.j["buffers"][0]["byteLength"] = n
        if len(vistas) != len(self.vistas):
            # Solo cambia la numeración cuando toda una forma es cero o coincide
            # exactamente con la base. También se conservan las vistas de imágenes.
            def actualiza(d):
                if isinstance(d, dict):
                    if "bufferView" in d and isinstance(d["bufferView"], int):
                        d["bufferView"] = indices[d["bufferView"]]
                    for campo in d.values():
                        actualiza(campo)
                elif isinstance(d, list):
                    for campo in d:
                        actualiza(campo)
            actualiza(self.j)
        j = json.dumps(self.j, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()
        j += b" " * (-len(j) % 4)
        tam = 28 + len(j) + n
        if tam >= 2**32:
            raise ValueError("El GLB supera el límite de cuatro GiB")
        with nuevo(ruta) as f:
            f.write(struct.pack("<4sIII4s", b"glTF", 2, tam, len(j), b"JSON"))
            f.write(j)
            f.write(struct.pack("<I4s", n, b"BIN\0"))
            for i in offsets:
                d = self.datos(i)
                f.write(d)
                f.write(b"\0" * (-len(d) % 4))
        for k, valor in sorted(self.ahorro.items()):
            print(f"  {k} ahorra {valor/MIB:.3f} MiB")
        print(f"{ruta}: {len(self.b)/MIB:.2f} -> {tam/MIB:.2f} MiB ({100*(1-tam/len(self.b)):.2f} % menos)")


def aligera(origen, destino, imagenes=True):
    if destino.exists():
        raise FileExistsError(f"El archivo {destino} ya existe")
    with origen.open("rb") as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as b:
        escena = Escena(b)
        escena.geometria()
        if imagenes:
            escena.imagenes()
        escena.escribe(destino)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("origen", type=Path)
    parser.add_argument("destino", type=Path)
    parser.add_argument("--sin-imagenes", action="store_true", help="Conserva las imágenes originales")
    args = parser.parse_args()
    try:
        aligera(args.origen, args.destino, not args.sin_imagenes)
    except (OSError, ValueError, KeyError, IndexError, struct.error) as e:
        parser.exit(1, f"aligera: {e}\n")


if __name__ == "__main__":
    main()
