"""Prueba benchmark/carga.py sin Vulkan ni ejecutables. Uso: python pruebas/test_carga.py."""
import contextlib, io, json, pathlib, runpy, struct, subprocess, sys, unittest, zlib
from unittest.mock import patch

GUION = pathlib.Path(__file__).resolve().parents[1] / 'benchmark' / 'carga.py'


def png(gris):
    # Un píxel en escala de grises.
    def bloque(tipo, datos):
        return struct.pack('>I', len(datos)) + tipo + datos + struct.pack('>I', zlib.crc32(tipo + datos))
    cabecera = bloque(b'IHDR', struct.pack('>IIBBBBB', 1, 1, 8, 0, 0, 0, 0))
    cuerpo = zlib.compress(bytes([0, gris]) if gris is not None else b'')
    return b'\x89PNG\r\n\x1a\n' + cabecera + bloque(b'IDAT', cuerpo[:2]) + bloque(b'IDAT', cuerpo[2:]) + bloque(b'IEND', b'')


class PruebaCarga(unittest.TestCase):
    def ejecuta(self, caso='', args=('2', 'a', 'b', 'uno.glb', '--imagen')):
        llamadas = []
        salida = io.StringIO()

        def simula(orden, **kw):
            version, escena = kw['cwd'].name, orden[1].name
            llamadas.append((version, escena))
            n = len(llamadas)
            d = dict(carga_ms=999 if n < 3 else 10 if version == 'a' else 5,
                     grafica_mb=[999, 999, 22, 33, 12, 14][(n-1) % 6],
                     grafica='L4', mallas=1, objetos=4, imagenes=0)
            if n == 4:
                if caso == 'otra gráfica': d['grafica'] = 'T4'
                if caso == 'nan': d['carga_ms'] = float('nan')
                if caso == 'cero': d['carga_ms'] = 0
                if caso == 'sin cifra': del d['mallas']
                if caso == 'fallo': return subprocess.CompletedProcess(orden, 1, '', 'GLB dañado')
            if caso in ('mallas', 'objetos', 'imagenes') and version == 'b':
                d[caso] += 1
            if caso == 'otra vuelta' and n > 2: d['objetos'] += 1
            if caso == 'atípico' and n == 5: d['carga_ms'] = 9999
            if len(orden) == 3 and not (caso == 'ausente' and n == 4):
                contenido = png(80 if escena == 'uno.glb' else 120)
                if caso == 'distinta' and n == 4: contenido = png(123)
                if caso == 'cortada': contenido = contenido[:-3]
                if caso == 'sin píxeles': contenido = contenido[:33] + contenido[-12:]
                if caso == 'sin filas': contenido = png(None)
                if caso == 'corrupta': contenido = contenido[:-13] + bytes([contenido[-13] ^ 1]) + contenido[-12:]
                if caso == 'vacía': contenido = b''
                orden[2].write_bytes(contenido)
            return subprocess.CompletedProcess(orden, 0, json.dumps(d), '')

        codigo = 0
        with patch.object(sys, 'argv', [str(GUION), *args]), patch.object(subprocess, 'run', simula), contextlib.redirect_stdout(salida):
            try:
                runpy.run_path(str(GUION), run_name='__main__')
            except SystemExit as error:
                codigo = error.code
        return codigo, salida.getvalue(), llamadas

    def test_alterna_excluye_el_calentamiento_y_mide_el_pico(self):
        codigo, texto, llamadas = self.ejecuta()
        self.assertEqual(codigo, 0)
        self.assertEqual(''.join(v for v, _ in llamadas), 'baabba')
        self.assertIn('10 -> 5 ms', texto)
        self.assertIn('22 -> 33 MB', texto)
        self.assertIn('imágenes idénticas', texto)

    def test_sin_imagen(self):
        codigo, texto, _ = self.ejecuta(args=('1', 'a', 'b', 'uno.glb'))
        self.assertEqual(codigo, 0)
        self.assertNotIn('imágenes', texto)

    def test_rechaza_medidas_o_imagenes_invalidas(self):
        for caso in ('ausente', 'vacía', 'cortada', 'sin píxeles', 'sin filas', 'corrupta', 'otra gráfica', 'nan', 'cero', 'sin cifra', 'fallo'):
            with self.subTest(caso=caso):
                codigo, texto, _ = self.ejecuta(caso)
                self.assertTrue(codigo)
                self.assertNotIn('imágenes idénticas', texto)

    def test_mediana_con_un_valor_atipico(self):
        codigo, texto, _ = self.ejecuta('atípico', ('3', 'a', 'b', 'uno.glb'))
        self.assertEqual(codigo, 0)
        self.assertIn('10 -> 5 ms', texto)

    def test_comprueba_recuentos_incluso_sin_imagen(self):
        for caso in ('mallas', 'objetos', 'imagenes', 'otra vuelta'):
            with self.subTest(caso=caso):
                codigo, _, _ = self.ejecuta(caso, ('1', 'a', 'b', 'uno.glb'))
                self.assertIn('cambió el número', str(codigo))

    def test_una_diferencia_falla_aunque_la_escena_siguiente_coincida(self):
        codigo, texto, _ = self.ejecuta('distinta', ('2', 'a', 'b', 'uno.glb', 'dos.glb', '--imagen'))
        self.assertEqual(codigo, 1)
        self.assertIn('IMÁGENES DISTINTAS', texto)
        self.assertIn('dos.glb', texto)
        self.assertIn('imágenes idénticas', texto)

    def test_exige_escenas_y_repeticiones(self):
        for args in [('1', 'a', 'b', '--imagen'), ('0', 'a', 'b', 'uno.glb'), ('x', 'a', 'b', 'uno.glb')]:
            with self.subTest(args=args):
                codigo, _, llamadas = self.ejecuta(args=args)
                self.assertTrue(codigo)
                self.assertFalse(llamadas)


if __name__ == '__main__':
    unittest.main()
