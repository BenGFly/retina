"""Compara lo que tardan dos versiones en abrir un GLB.
  python benchmark/carga.py VECES carpeta_antes carpeta_despues escena.glb [otra.glb ...]
Antes, en cada carpeta: ./shaders.ps1; ./c.ps1 cortos.carga.main
Alterna las dos versiones y da la mediana. La primera apertura de cada una no cuenta: compila los programas de la gráfica.
Con --imagen también dibuja un fotograma y falla si los PNG no son idénticos. En Windows, dentro de ./gpu.ps1."""
import hashlib, json, math, os, pathlib, statistics, subprocess, sys, tempfile, zlib

con_imagen = '--imagen' in sys.argv
args = [x for x in sys.argv[1:] if x != '--imagen']
if len(args) < 4: sys.exit(__doc__)
veces, antes, despues, *escenas = args
try:
    veces = int(veces)
except ValueError:
    sys.exit(__doc__)
if veces < 1: sys.exit(__doc__)
versiones = [pathlib.Path(antes).resolve(), pathlib.Path(despues).resolve()]


def png_completo(datos):
    # Dos escrituras truncadas podrían coincidir. Comprueba los bloques de Retina sin instalar un lector.
    if not datos.startswith(bytes.fromhex('89504e470d0a1a0a0000000d49484452')): return False
    ancho = int.from_bytes(datos[16:20], 'big')
    alto = int.from_bytes(datos[20:24], 'big')
    # Retina escribe 8 bits por canal, sin entrelazar.
    canales = {0: 1, 2: 3, 4: 2, 6: 4}.get(datos[25]) if len(datos) >= 33 else None
    if not (ancho and alto and canales) or datos[24] != 8 or datos[26:29] != bytes(3): return False
    fila = 1 + ancho * canales
    i, bloques = 8, bytearray()
    while i + 12 <= len(datos):
        n = int.from_bytes(datos[i:i+4], 'big')
        fin = i + 8 + n
        if fin + 4 > len(datos): return False
        if zlib.crc32(datos[i+4:fin]) != int.from_bytes(datos[fin:fin+4], 'big'): return False
        tipo = datos[i+4:i+8]
        if tipo == b'IDAT': bloques.extend(datos[i+8:fin])
        if tipo == b'IEND':
            if n or fin + 4 != len(datos): return False
            lector = zlib.decompressobj()
            try:
                pixeles = lector.decompress(bloques, alto * fila + 1)
            except (zlib.error, OverflowError):
                return False
            return (lector.eof and not lector.unused_data and len(pixeles) == alto * fila
                    and max(pixeles[::fila]) <= 4)
        i = fin + 4
    return False


def abre(raiz, escena, png):
    programa = raiz / 'salida' / ('cortos.carga.exe' if os.name == 'nt' else 'cortos.carga')
    # Si el programa no escribe, nunca debe servir el PNG de la vuelta anterior.
    if con_imagen: png.unlink(missing_ok=True)
    r = subprocess.run([programa, escena, *([png] if con_imagen else [])], cwd=raiz, capture_output=True, text=True, encoding='utf-8')
    if r.returncode: sys.exit(f'{programa}: {r.stdout}{r.stderr}')
    try:
        d = json.loads(r.stdout)
        ms = d['carga_ms']
        if type(ms) not in (int, float) or not math.isfinite(ms) or ms <= 0:
            raise ValueError(f'carga_ms={ms!r}')
        for k in ('grafica_mb', 'mallas', 'objetos', 'imagenes'):
            if type(d[k]) is not int or d[k] < 0: raise ValueError(f'{k}={d[k]!r}')
        if not isinstance(d['grafica'], str) or not d['grafica'].strip():
            raise ValueError('falta el nombre de la gráfica')
    except (ValueError, KeyError, TypeError, OverflowError) as error:
        sys.exit(f'{programa}: medición inválida de {escena.name} ({error})')
    if not con_imagen: return d, None
    if not png.is_file() or not png.stat().st_size:
        sys.exit(f'{programa}: falta la imagen de {escena.name} o está vacía')
    datos = png.read_bytes()
    if not png_completo(datos):
        sys.exit(f'{programa}: PNG incompleto o dañado de {escena.name}')
    return d, hashlib.sha256(datos).digest()


distintas = False
with tempfile.TemporaryDirectory() as t:
    for escena in map(lambda x: pathlib.Path(x).resolve(), escenas):
        ms, mb, imagenes = [[], []], [0, 0], set()
        grafica = None
        recuento = None
        for vuelta in range(veces + 1):
            for v in (0, 1) if vuelta % 2 else (1, 0):
                d, imagen = abre(versiones[v], escena, pathlib.Path(t) / 'a.png')
                if grafica is not None and d['grafica'] != grafica:
                    sys.exit(f"{escena.name}: cambió la gráfica de {grafica} a {d['grafica']}")
                grafica = d['grafica']
                actual = (d['mallas'], d['objetos'], d['imagenes'])
                if recuento is not None and actual != recuento:
                    sys.exit(f'{escena.name}: cambió el número de mallas, objetos o imágenes de {recuento} a {actual}')
                recuento = actual
                imagenes.add(imagen)
                if vuelta:
                    ms[v].append(d['carga_ms'])
                    mb[v] = max(mb[v], d['grafica_mb'])
        a, b = map(statistics.median, ms)
        igual = '' if not con_imagen else ', imágenes idénticas' if len(imagenes) == 1 else ', IMÁGENES DISTINTAS'
        distintas |= len(imagenes) > 1
        print(f"{escena.name}: {a:.0f} -> {b:.0f} ms ({100 * (b / a - 1):+.0f} %), {mb[0]} -> {mb[1]} MB, {d['mallas']} mallas, {d['objetos']} objetos{igual}", flush=True)
if distintas: sys.exit(1)
