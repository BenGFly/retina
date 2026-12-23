# Mide el motor con «Feria» (src/cortos/feria.blood): tiempo, temblor, error, memoria y peso de cada plano.
#
#   python benchmark/feria.py corre <nombre> [chispa|rapida|entera] [en=carpeta] [ancho=1920] [instantes=16] [muestras=2] [cristal=8] [vecinos=3] [umbral=0]
#   python benchmark/feria.py compara <antes> <ahora>      tabla de antes y después; se niega si no son comparables
#   python benchmark/feria.py referencia [en=carpeta]      el fotograma central de cada plano con muchos rayos (una vez por VERSION)
#   python benchmark/feria.py video <nombre>               une los fotogramas de una pasada entera
#
# «chispa» hace un fotograma por plano sin juntar vecinos: menos de un minuto, para ir probando (tiempo y error, sin temblor).
# «rapida» hace cinco fotogramas seguidos de cada plano; «entera», los 288. `en` es la carpeta con `shaders` y `salida/cortos.feria`:
# así se miden dos versiones sin pisarse. En este PC, siempre por turno: ./gpu.ps1 'python benchmark/feria.py corre base'
# Los tiempos solo se comparan entre pasadas hechas en la misma gráfica y, mejor, una detrás de otra.
import json, os, statistics, subprocess, sys, time
import numpy as np
from PIL import Image

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLANOS = [('ojos', 0, 41), ('cristal', 42, 77), ('pelo', 78, 113), ('piel', 114, 149), ('texturas', 150, 185), ('humo', 186, 221), ('todo', 222, 287)]
FICHAS, FOTOS = os.path.join(RAIZ, 'benchmark', 'feria'), os.path.join(RAIZ, 'salida', 'feria')
AJUSTES = ('version', 'ancho', 'alto', 'instantes', 'muestras', 'cristal', 'vecinos', 'umbral')
centro = lambda p: (p[1] + p[2]) // 2


def ejecuta(en, tramos, o, destino):
    """Lanza el programa y devuelve la ficha de la escena y una línea por fotograma."""
    exe = os.path.join(en, 'salida', 'cortos.feria' + ('.exe' if os.name == 'nt' else ''))
    os.makedirs(destino, exist_ok=True)
    orden = [exe, tramos, *(str(o[k]) for k in ('ancho', 'instantes', 'muestras')), destino, str(o['vecinos']), str(o['cristal'])] + ([str(o['umbral'])] if o['umbral'] else [])
    t = time.time()
    p = subprocess.run(orden, cwd=en, capture_output=True, text=True, encoding='utf8')
    if p.returncode:
        sys.exit(f'Ha fallado ({p.returncode}): {p.stderr.strip()[-600:]}')
    filas = [json.loads(x) for x in p.stdout.splitlines() if x.startswith('{')]
    return filas[0], filas[1:], time.time() - t


def foto(carpeta, n):
    r = os.path.join(carpeta, f'{10000 + n}.png')
    return np.asarray(Image.open(r).convert('RGB')).astype(np.float32) if os.path.exists(r) else None


def peso(en):
    """Lo que ocupa el motor en disco, en MB: el programa y los programas de la gráfica."""
    exe = os.path.join(en, 'salida', 'cortos.feria' + ('.exe' if os.name == 'nt' else ''))
    s = os.path.join(en, 'shaders')
    return round((os.path.getsize(exe) + sum(os.path.getsize(os.path.join(s, f)) for f in os.listdir(s) if f.endswith('.spv'))) / 2**20, 2)


def mide(filas, carpeta, ref):
    sal = []
    for nombre, a, b in PLANOS:
        f = [x for x in filas if a <= x['n'] <= b]
        if not f:
            continue
        # El primero de cada tramo calcula también sus vecinos: no cuenta para el tiempo
        n = {x['n'] for x in f}
        sueltos = [x for x in f if x['n'] - 1 in n] or f
        med = lambda k: round(statistics.median(x[k] for x in sueltos), 1)
        p = {'plano': nombre, 'fotogramas': len(f), **{k: med(k) for k in ('trazado', 'limpieza', 'revelado', 'png')}, 'todo': round(statistics.median(x['todo'] + x['png'] for x in sueltos), 1)}
        # Temblor: lo que un fotograma se sale de la recta entre el anterior y el siguiente. Incluye lo que de verdad acelera,
        # así que vale para comparar dos versiones, no para comparar planos.
        t, ant, act = [], None, None
        for i in sorted(n):
            sig = foto(carpeta, i)
            if ant is not None and i - 2 in n and i - 1 in n:
                t.append(float(np.abs(ant - 2 * act + sig).mean() / 6**.5))
            ant, act = act, sig
        p['temblor'] = round(float(np.mean(t)), 4) if t else None
        r = foto(ref, centro((nombre, a, b)))
        q = foto(carpeta, centro((nombre, a, b)))
        if r is not None and q is not None and r.shape == q.shape:
            e = np.abs(q - r)
            p['error'], p['error_alto'] = round(float(e.mean()), 4), round(float(np.percentile(e, 99.9)), 2)
        sal.append(p)
    return sal


def corre(nombre, modo, o, en):
    m = 0 if modo == 'chispa' else 2
    if modo == 'chispa':
        o['vecinos'] = 0
    tramos = '0-287' if modo == 'entera' else ','.join(f'{centro(p) - m}-{centro(p) + m}' for p in PLANOS)
    carpeta = os.path.join(FOTOS, nombre)
    escena, filas, segundos = ejecuta(en, tramos, o, carpeta)
    planos = mide(filas, carpeta, os.path.join(FOTOS, f'referencia_{escena["version"]}_{escena["ancho"]}'))
    f = {'nombre': nombre, 'fecha': time.strftime('%Y-%m-%d %H:%M'), 'modo': modo, **escena, 'umbral': o['umbral'], 'peso_mb': peso(en), 'memoria_mb': max(x['mb'] for x in filas), 'segundos': round(segundos, 1), 'media_ms': round(statistics.mean(p['todo'] for p in planos), 1), 'planos': planos}
    os.makedirs(FICHAS, exist_ok=True)
    json.dump(f, open(os.path.join(FICHAS, nombre + '.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
    ensena(f)


def ensena(f):
    print(f'{f["nombre"]}: {f["grafica"]}, {f["ancho"]}x{f["alto"]}, {f["instantes"]}x{f["muestras"]} rayos (cristal x{f["cristal"]}), {f["memoria_mb"]} MB, carga {f["carga_ms"]} ms, pasada {f["modo"]} en {f["segundos"]} s')
    print(f'{"plano":10}{"todo":>8}{"trazado":>9}{"limpia":>8}{"revela":>8}{"png":>7}{"temblor":>9}{"error":>8}{"p99,9":>8}')
    for p in f['planos']:
        print(f'{p["plano"]:10}{p["todo"]:8.0f}{p["trazado"]:9.0f}{p["limpieza"]:8.0f}{p["revelado"]:8.0f}{p["png"]:7.0f}{p["temblor"] or 0:9.3f}{p.get("error", float("nan")):8.3f}{p.get("error_alto", float("nan")):8.2f}')


def compara(a, b):
    a, b = (json.load(open(os.path.join(FICHAS, x + '.json'), encoding='utf8')) for x in (a, b))
    if a['version'] != b['version'] or a['ancho'] != b['ancho'] or a['modo'] != b['modo']:
        sys.exit('No son comparables: cambia la escena, el tamaño o el modo')
    misma = a['grafica'] == b['grafica']
    if not misma:
        print(f'Aviso: gráficas distintas ({a["grafica"]} y {b["grafica"]}); los tiempos no dicen nada del motor')
    otros = [k for k in AJUSTES if a.get(k, 0) != b.get(k, 0)]
    if otros:
        print('Ajustes distintos: ' + ', '.join(f'{k} {a.get(k, 0)} -> {b.get(k, 0)}' for k in otros))
    v = lambda x, y: '' if not x else f'{100 * (y / x - 1):+.1f} %'
    print(f'{"plano":10}{"ms antes":>10}{"ahora":>8}{"":>10}{"temblor":>10}{"ahora":>8}{"":>10}{"error":>8}{"ahora":>8}{"":>10}')
    for p, q in zip(a['planos'], b['planos']):
        e, g = p.get('error'), q.get('error')
        print(f'{p["plano"]:10}{p["todo"]:10.0f}{q["todo"]:8.0f}{v(p["todo"], q["todo"]):>10}{p["temblor"] or 0:10.3f}{q["temblor"] or 0:8.3f}{v(p["temblor"], q["temblor"]):>10}' + (f'{e:8.3f}{g:8.3f}{v(e, g):>10}' if e and g else ''))
    if all(p.get('error') and q.get('error') for p, q in zip(a['planos'], b['planos'])):
        # Media de los cocientes: que un plano lento o ruidoso no tape a los demás
        k = lambda c: 100 * (statistics.geometric_mean(q[c] / p[c] for p, q in zip(a['planos'], b['planos'])) - 1)
        print(f'cada plano por igual: tiempo {k("todo"):+.1f} %, error {k("error"):+.1f} %')
    print(f'{"media":10}{a["media_ms"]:10.0f}{b["media_ms"]:8.0f}{v(a["media_ms"], b["media_ms"]):>10}   memoria {a["memoria_mb"]} -> {b["memoria_mb"]} MB   peso {a["peso_mb"]} -> {b["peso_mb"]} MB   carga {a["carga_ms"]} -> {b["carga_ms"]} ms')


def main(args):
    o = {'ancho': 1920, 'instantes': 16, 'muestras': 2, 'cristal': 8, 'vecinos': 3, 'umbral': 0}
    en, sueltos = RAIZ, []
    for x in args:
        k, s, v = x.partition('=')
        if s and k == 'en':
            en = os.path.abspath(v)
        elif s and k in o:
            o[k] = float(v) if k == 'umbral' else int(v)
        else:
            sueltos.append(x)
    match sueltos:
        case ['corre', nombre, *m] if m in ([], ['chispa'], ['rapida'], ['entera']):
            corre(nombre, m[0] if m else 'rapida', o, en)
        case ['compara', a, b]:
            compara(a, b)
        case ['referencia']:
            # Sin juntar vecinos: es la verdad de ese instante, no una media
            o.update(instantes=32, muestras=16, cristal=4, vecinos=0, umbral=0)
            tmp = os.path.join(FOTOS, 'referencia_tmp')
            escena, filas, s = ejecuta(en, ','.join(str(centro(p)) for p in PLANOS), o, tmp)
            os.replace(tmp, os.path.join(FOTOS, f'referencia_{escena["version"]}_{escena["ancho"]}'))
            print(f'{len(filas)} fotogramas de referencia en {s:.0f} s')
        case ['video', nombre]:
            sale = os.path.join(FOTOS, nombre + '.mp4')
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', '24', '-start_number', '10000', '-i', os.path.join(FOTOS, nombre, '%05d.png'), '-vf', 'crop=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', sale], check=True)
            print(sale, round(os.path.getsize(sale) / 2**20, 1), 'MB')
        case _:
            sys.exit('Uso: feria.py corre <nombre> [chispa|rapida|entera] | compara <antes> <ahora> | referencia | video <nombre>')


main(sys.argv[1:])
