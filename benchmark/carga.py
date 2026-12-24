"""Compara lo que tardan dos versiones en abrir un GLB.
  python benchmark/carga.py VECES carpeta_antes carpeta_despues escena.glb [otra.glb ...]
Antes, en cada carpeta: ./shaders.ps1; ./c.ps1 cortos.carga.main
Alterna las dos versiones y da la mediana. La primera apertura de cada una no cuenta: compila los programas de la gráfica.
Con --imagen dibuja también un fotograma y dice si sale idéntico. En Windows, dentro de ./gpu.ps1."""
import hashlib, json, os, pathlib, statistics, subprocess, sys, tempfile

con_imagen = '--imagen' in sys.argv
veces, antes, despues, *escenas = [x for x in sys.argv[1:] if x != '--imagen'] if len(sys.argv) > 4 else sys.exit(__doc__)
versiones = [pathlib.Path(antes).resolve(), pathlib.Path(despues).resolve()]


def abre(raiz, escena, png):
    programa = raiz / 'salida' / ('cortos.carga.exe' if os.name == 'nt' else 'cortos.carga')
    r = subprocess.run([programa, escena, *([png] if con_imagen else [])], cwd=raiz, capture_output=True, text=True, encoding='utf-8')
    if r.returncode: sys.exit(f'{programa}: {r.stdout}{r.stderr}')
    return json.loads(r.stdout), hashlib.sha256(png.read_bytes()).digest() if con_imagen else b''


with tempfile.TemporaryDirectory() as t:
    for escena in map(lambda x: pathlib.Path(x).resolve(), escenas):
        ms, mb, imagenes = [[], []], [0, 0], set()
        for vuelta in range(int(veces) + 1):
            for v in (0, 1) if vuelta % 2 else (1, 0):
                d, imagen = abre(versiones[v], escena, pathlib.Path(t) / 'a.png')
                imagenes.add(imagen); mb[v] = d['grafica_mb']
                if vuelta: ms[v].append(d['carga_ms'])
        a, b = map(statistics.median, ms)
        igual = '' if not con_imagen else ', imágenes idénticas' if len(imagenes) == 1 else ', IMÁGENES DISTINTAS'
        print(f"{escena.name}: {a:.0f} -> {b:.0f} ms ({100 * (b / a - 1):+.0f} %), {mb[0]} -> {mb[1]} MB, {d['mallas']} mallas, {d['objetos']} objetos{igual}", flush=True)
