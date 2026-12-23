# De Blender a Retina

Pasos con los que se trajo el camaleón. Son programas de Baku (`script.run`) y trabajan siempre sobre **copias** del `.blend`: se niegan a tocar el original. Los nombres de objetos y materiales son los de esa escena.

| Orden | Guion | Qué hace | Parámetros usados |
|---|---|---|---|
| 1 | `horno.js` | Hornea color y rugosidad de cada pieza a sus vértices | `{"f":[150,350],"sal":"…/copia_horneada.blend"}` |
| 2 | `normales.js` | Pone hacia fuera las caras de los metales que estaban del revés | `{"obs":["Star",…]}` |
| 3 | `texturas.js` | Hornea un grupo de piezas a tres imágenes: color, rugosidad con metal, y relieve. Una vez por grupo | `{"nom":"ropa","tam":4096,"hueco":0.0015,"obs":["Cloth_Vest",…]}` |
| 3 b | `curvas.js` | Convierte en malla las curvas que se mueven (la lengua), con una forma por fotograma | `{"a":657,"b":706}` |
| 4 | `simple.js` | Deja cada material en color y rugosidad por vértice. Las piezas sin hornear llevan el color medio de las de su material | `{"sal":"…/copia_simple.blend"}` |
| 5 | `metales.js` | Corrige a mano cuánto de metal tiene cada uno | `{"sal":"…/copia_simple.blend"}` |
| 6 | `mascaras.js` | Cambia el color de la piel por las máscaras del material de escamas | `{}` |
| 7 | `texturas_material.js` | Pone las imágenes en sus piezas. `alfa`: grupos cuyo color lleva transparencia | `{"grupos":{"ropa":["Cloth_Vest",…]},"alfa":["alas"]}` |
| 8 | `camaras.js` | Escribe el montaje: cámara, apertura y foco de cada fotograma, y las nubes de polvo | `{"a":139,"b":365,"sal":"…/planos.txt"}` |
| 9 | `visibles.js` | Añade al montaje qué objetos aparecen y desaparecen | `{"a":139,"b":365,"sal":"…/planos.txt"}` |
| 10 | `glb.js` | Exporta con la animación. `tex` incluye las imágenes | `{"a":139,"b":365,"tex":1,"cam":["Cam03",…],"sal":"…/planos.glb"}` |
| aparte | `cielo.js` | Retrata el cielo entero en EXR; luego, `node herramientas/cielo.mjs cielo.exr cielo.pan` | |

Para saber:

- `texturas.js` guarda los PNG en `<d>/.tools/exporta/tex/`, donde `d` es la carpeta del proyecto de Blender. Con `"reusa":1` los carga de ahí en vez de volver a hornear.
- `hornea.sh` hace los pasos 2 y 3 para todos los grupos, y `escena.sh 139 365 planos.glb Cam03 Cam04 Cam05 Cam06`, del 3 b al 10. Las rutas de dentro son las del proyecto del camaleón.
- En `texturas.js`, `"separa":1` aleja las piezas entre sí antes de hornear. Hace falta en los metales: juntas, el óxido de los huecos las tapa. `"opaca":"<nodo>"` hornea la salida de ese nodo como transparencia.
- Los pasos 6 y 7 no guardan: van en la misma sesión que la exportación.
- Las piezas que comparten malla comparten también las coordenadas de textura.
- La exportación tarda entre tres minutos y medio y ocho, según lo ocupado que esté el PC. No usa la gráfica.
