# Retina contra Cycles

> **Cómo leer esto.** Cada motor se midió contra su propia imagen de muchas muestras, sin limpiar, y con los materiales simplificados. Sirve para comparar ruido y tiempo, no para decir que los dos den la misma imagen. Además, con las mismas muestras Retina deja más ruido en la cara, y parte de su ventaja viene de atajos propios de esta escena, como no calcular el relieve fino de las escamas en la luz rebotada. Está en marcha una comparación con la misma escena y una sola referencia de Cycles.

La escena es el camaleón de «Solo ante la mosca», con 6,7 millones de triángulos. Los dos hacen los mismos fotogramas a 2592×1080, con 64 muestras como máximo, desenfoque de movimiento y de lente, y limpieza de ruido. Son medianas de 11 fotogramas seguidos, sin contar el primero, e incluyen guardar el PNG.

- **Cycles, corto**: la escena tal como se entregó, con todos sus materiales.
- **Cycles, simple**: la misma, con los materiales reducidos a color y rugosidad por vértice, también la piel.
- **Retina**: escamas calculadas, y texturas de color, rugosidad y relieve en ropa, sombrero, cartel, lata y madera.
- **Retina, sin texturas**: como el simple de Cycles, pero con las escamas.

## Con el mismo ruido, medido otra vez

Repetido el 23 de diciembre por la tarde con la versión actual, seguidos y sin otra carga en la gráfica. Los mismos materiales reducidos en los dos, 2592×1080, limpieza de ruido y PNG guardado. Mediana sin contar el primer fotograma: 23 de la cara y 11 del plano medio. Las muestras de Retina están elegidas para que no deje más ruido que Cycles.

| | Cycles | Retina | Veces | Error de Cycles | Error de Retina |
|---|---|---|---|---|---|
| Plano medio, 64 muestras los dos | 7,13 s | **0,42 s** | ×17 | 5,15 | 4,06 |
| Cara, Cycles 64 y Retina 96 | 11,29 s | **2,39 s** | ×4,7 | 7,92 | 7,01 |

El error es contra 2.048 muestras del mismo motor, sin limpiar, a 1296×540. Datos en `datos/repite_*.txt`. Lo que sigue es la medida de la mañana, con una versión anterior.

| Tiempo por fotograma | Cycles, corto | Cycles, simple | Retina | Retina, sin texturas |
|---|---|---|---|---|
| Plano medio con el pueblo | 10,87 s | 8,00 s | **0,70 s** | 0,61 s |
| Primer plano de la cara | 22,98 s | 11,06 s | **1,91 s** | 1,79 s |

| Cuántas veces más rápido | Retina frente a Cycles, corto | Retina sin texturas frente a Cycles, simple |
|---|---|---|
| Plano medio con el pueblo | ×15,5 | ×13,2 |
| Primer plano de la cara | ×12,0 | ×6,2 |

| Arranque y memoria | Cycles, corto | Cycles, simple | Retina | Retina, sin texturas |
|---|---|---|---|---|
| Abrir la escena y sacar el primer fotograma | 30,94 s | 29,84 s | 8,74 s | 2,97 s |
| Memoria de la gráfica, pico | 4390 MB | 3820 MB | 3358 MB | 2229 MB |
| Memoria del PC, pico | 8920 MB | 8289 MB | 2475 MB | 932 MB |
| Temperatura máxima | 60 °C | 59 °C | 60 °C | 62 °C |

| Peso en disco | Blender | Retina |
|---|---|---|
| Programa | 672 MB | 53 MB |
| Escena | 488 MB | 501 MB |
| Un fotograma en PNG | 3,5 MB | 2,5 MB |

## Ruido

Diferencia con una referencia de 2.048 muestras del mismo motor, sin limpiar, en valores de 0 a 255 (menos es mejor). Un fotograma de cada plano a 1296×540, con 64 muestras y las escenas sin texturas.

| | Cycles, simple | Retina, sin texturas |
|---|---|---|
| Plano medio | 5,15 | 4,13 |
| Primer plano | 7,92 | 9,32 |

En la cara Retina deja más ruido con las mismas muestras: tiene que resolver las escamas, que Cycles simple no lleva. Lo iguala con 96 muestras (7,66). Así tarda 2,63 s por fotograma frente a 11,06 s: ×4,2.

## Qué no es comparable

![Retina y Cycles](imagenes/cara.png)

- Blender es un programa entero de animación, no solo un motor. Su peso incluye todo eso.
- El .blend lleva el corto completo, con todos sus planos y objetos. Lo de Retina lleva los 227 fotogramas que se exportaron y solo lo que se ve en ellos. Faltan las motas de polvo y la sombra del borde del párpado.
- Retina calcula las escamas solo donde mira la cámara; en los rebotes usa una versión sencilla. Los metales, el suelo y las piezas pequeñas van por vértice, sin relieve fino.
- Cycles para antes en las zonas limpias de la imagen (muestreo adaptativo, como en el corto); Retina hace siempre todas las muestras.
- Se mide con el escritorio en uso y las dos partes no se midieron a la vez. La misma versión de Retina ha llegado a variar un 13 % de un rato a otro según lo que hubiera abierto. Para comparar dos versiones entre sí hay que alternarlas.
- La memoria de la gráfica es lo que sube el uso de toda la tarjeta mientras se mide, así que otros programas abiertos pueden moverla un poco. Aquí 1 MB son 1.048.576 bytes.

## Cómo repetirlo

Hacen falta las copias de la escena que preparan los guiones de `herramientas/blender/` y Baku en el proyecto del corto.

```
./gpu.ps1 'bash benchmark/cycles.sh <carpeta con las copias>'   # unos 13 minutos
bash benchmark/retina.sh                                        # menos de 2 minutos
bash benchmark/calidad.sh retina
bash benchmark/calidad.sh cycles <carpeta con las copias>
node benchmark/resume.mjs
```
