"""Monta las comparaciones Retina | Cycles de benchmark/imagenes con los fotogramas de la última medición.
   python benchmark/imagenes.py [carpeta_con_los_png_de_retina] [carpeta_de_salida]"""
import sys
from PIL import Image, ImageDraw, ImageFont
de, a_ = (sys.argv[1:] + ['salida/bench', 'benchmark/imagenes'][len(sys.argv) - 1:])[:2]
F = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 26)

def par(n, zona, nombre, w=900):
    x = [Image.open(f).convert('RGB').crop(zona) for f in (f'{de}/{10000 + n}.png', f'ESCENA/render/final/frame_{n:04d}.png')]
    h = round(w * x[0].height / x[0].width); o = Image.new('RGB', (2 * w + 8, h)); d = ImageDraw.Draw(o)
    for i, (im, t) in enumerate(zip(x, ('Retina', 'Cycles'))):
        p = i * (w + 8); o.paste(im.resize((w, h), Image.LANCZOS), (p, 0)); q = d.textbbox((0, 0), t, font=F)
        d.rectangle((p, h - 46, p + q[2] + 28, h), fill=(0, 0, 0)); d.text((p + 14, h - 42), t, font=F, fill=(255, 255, 255))
    o.save(f'{a_}/{nombre}.png')

par(350, (1230, 0, 2592, 1080), 'cara')
par(150, (900, 20, 1900, 1080), 'plano')
par(150, (880, 640, 1500, 1080), 'ropa')
