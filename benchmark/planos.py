# Pone lado a lado unos fotogramas de Retina y los de Cycles y dice cuánto se separan.
#   planos.py carpeta_retina salida.png 150 210 285 345 [recorte x0 y0 x1 y1 en tanto por uno]
# Las cifras se miden a un cuarto de tamaño: el grano y el dibujo fino, que no pueden coincidir punto por punto, no cuentan.
import sys
import numpy as np
from PIL import Image, ImageDraw
CY = 'ESCENA/render/final/frame_%04d.png'
a = sys.argv[1:]; dir_, sal = a[0], a[1]; rec = None; r = a[2:]
if 'recorte' in r: i = r.index('recorte'); rec = [float(x) for x in r[i + 1:i + 5]]; r = r[:i]
W = 960; filas = []
for f in map(int, r):
    x, y = (Image.open(p).convert('RGB') for p in (f'{dir_}/{10000 + f}.png', CY % f))
    if y.size != x.size: y = y.resize(x.size, Image.LANCZOS)
    if rec: b = [int(rec[0] * x.width), int(rec[1] * x.height), int(rec[2] * x.width), int(rec[3] * x.height)]; x, y = x.crop(b), y.crop(b)
    p, q = (np.asarray(i.resize((x.width // 4, x.height // 4), Image.BOX), float) for i in (x, y))
    print(f'{f}: diferencia media {np.abs(p - q).mean():.2f}, error {np.sqrt(((p - q) ** 2).mean()):.2f}, color medio retina {p.mean((0, 1)).round(1)} cycles {q.mean((0, 1)).round(1)}')
    h = round(W * x.height / x.width); t = Image.new('RGB', (2 * W + 8, h + 8))
    for i, im in enumerate((x, y)): t.paste(im.resize((W, h), Image.LANCZOS), (i * (W + 8), 0)); ImageDraw.Draw(t).text((i * (W + 8) + 12, 10), f"{('Retina', 'Cycles')[i]} {f}", fill=(255, 255, 255))
    filas.append(t)
t = Image.new('RGB', (filas[0].width, sum(i.height for i in filas))); y = 0
for i in filas: t.paste(i, (0, y)); y += i.height
t.save(sal)
