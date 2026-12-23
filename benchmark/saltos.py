# Busca fotogramas que saltan de uno a otro más de lo que saltan en Cycles: parpadeos, piezas que desaparecen, cortes mal hechos.
#   saltos.py carpeta_retina primero ultimo
import sys
import numpy as np
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
dir_, a, b = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
def chico(p):
    im = Image.open(p); im.draft('RGB', (324, 136)); return np.asarray(im.convert('RGB').resize((162, 68), Image.BOX), float)
r = range(a, b + 1)
with ThreadPoolExecutor(6) as h: x, y = (list(h.map(chico, [p % f for f in r])) for p in (dir_ + '/1%04d.png', 'ESCENA/render/final/frame_%04d.png'))
d = [(f, np.abs(x[i] - x[i - 1]).mean(), np.abs(y[i] - y[i - 1]).mean(), np.abs(x[i] - y[i]).mean()) for i, f in enumerate(r) if i]
print('fotograma: cambio respecto al anterior en Retina y en Cycles')
for f, p, q, _ in sorted(d, key=lambda t: -abs(t[1] - t[2]))[:6]: print(f'  {f}: {p:.2f} {q:.2f}')
s = [t[3] for t in d]; print(f'diferencia con Cycles: mediana {np.median(s):.2f}, peor {max(s):.2f} en el {d[int(np.argmax(s))][0]}')
