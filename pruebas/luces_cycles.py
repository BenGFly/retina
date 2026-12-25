"""Hace con Cycles los valores que lleva la tabla de src/motor/comprueba_luces.blood: una luz de Blender por imagen, sobre un suelo,
una pared, una chapa y una tapa que da sombra. La escena de los dos archivos tiene que ser la misma.

  blender -b --factory-startup -P pruebas/luces_cycles.py -- [casos] [--muestras N] [--sal CARPETA]

Los casos van con comas; sin ellos se hacen todos. Las muestras se reparten entre dos semillas y cada línea dice cuánto se apartan
una de otra, para saber cuánto ruido queda. Con --sal se guardan las imágenes. Va en el procesador."""
import argparse
import math
import os
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Matrix, Vector

CASOS = ("esfera disco foco lineal constante suavizado panel sin_sombra rebotes0 rebotes1 sin_mis visible frente dorso "
         "reflejo incidente plastico tulipa pulido dibujo cristal_pegado cristal_medio").split()
ANCHO, ALTO = 160, 100
LAMPARA = -.4, -.2, 1.6
BOMBILLA = Vector((.5, 1., 1.4))
CRISTAL = {"cristal_pegado": .1, "cristal_medio": .6}   # a qué distancia del panel


def cuadro(p, u, v, material):
    """Un rectángulo con su centro y dos medios lados. La cara de delante mira hacia u × v."""
    p, u, v = map(Vector, (p, u, v))
    malla = bpy.data.meshes.new("cuadro")
    malla.from_pydata([p - u - v, p + u - v, p + u + v, p - u + v], [], [(0, 1, 2, 3)])
    malla.uv_layers.new().data.foreach_set("uv", (0, 0, 1, 0, 1, 1, 0, 1))
    malla.materials.append(material)
    o = bpy.data.objects.new("cuadro", malla)
    bpy.context.collection.objects.link(o)
    return o


def material(nombre):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    m.node_tree.nodes.clear()
    return m, m.node_tree, m.node_tree.nodes.new("ShaderNodeOutputMaterial").inputs["Surface"]


def mate(color):
    m, arbol, salida = material("mate")
    n = arbol.nodes.new("ShaderNodeBsdfDiffuse")
    n.inputs["Color"].default_value = *color, 1.
    arbol.links.new(n.outputs[0], salida)
    return m


def transparente(color):
    m, arbol, salida = material("transparente")
    n = arbol.nodes.new("ShaderNodeBsdfTransparent")
    n.inputs["Color"].default_value = *color, 1.
    arbol.links.new(n.outputs[0], salida)
    return m


def principled(color, metal, rugosidad):
    m, arbol, salida = material("principled")
    n = arbol.nodes.new("ShaderNodeBsdfPrincipled")
    n.inputs["Base Color"].default_value = *color, 1.
    n.inputs["Metallic"].default_value = metal
    n.inputs["Roughness"].default_value = rugosidad
    n.inputs["IOR"].default_value = 1.5
    arbol.links.new(n.outputs[0], salida)
    return m


def cielo():
    """La misma imagen de 16 × 8 que `cielo()` en comprueba_luces.blood. Blender guarda las filas de abajo arriba."""
    x, y, c = np.arange(16)[None, :, None], np.arange(8)[:, None, None], np.arange(3)
    texeles = np.ones((8, 16, 4), np.float32)
    texeles[..., :3] = (x * 73 + y * 151 + c * 89 + x * y * 31) % 256 / 255.
    imagen = bpy.data.images.new("cielo", 16, 8)
    imagen.colorspace_settings.name = "sRGB"
    imagen.pixels.foreach_set(texeles[::-1].ravel())
    imagen.pack()
    return imagen


def tarjeta(caso):
    """Inclinada, para que se vea lo que ilumina delante y lo que ilumina detrás."""
    m, arbol, salida = material("tarjeta")
    luz = arbol.nodes.new("ShaderNodeEmission")
    luz.inputs["Strength"].default_value = .2 if caso == "dibujo" else 4.
    geometria = arbol.nodes.new("ShaderNodeNewGeometry")
    if caso in ("frente", "dorso"):
        mezcla = arbol.nodes.new("ShaderNodeMixShader")
        ramas = [luz, arbol.nodes.new("ShaderNodeBsdfTransparent")]
        arbol.links.new(geometria.outputs["Backfacing"], mezcla.inputs[0])
        for entrada, rama in zip(mezcla.inputs[1:], ramas if caso == "frente" else ramas[::-1]):
            arbol.links.new(rama.outputs[0], entrada)
        arbol.links.new(mezcla.outputs[0], salida)
    else:
        foto = arbol.nodes.new("ShaderNodeTexEnvironment")
        foto.image = cielo()
        hacia = (arbol.nodes.new("ShaderNodeTexCoord").outputs["Reflection"] if caso == "reflejo"
                 else geometria.outputs["Incoming"])
        arbol.links.new(hacia, foto.inputs["Vector"])
        arbol.links.new(foto.outputs["Color"], luz.inputs["Color"])
        if caso == "dibujo":
            # El color va por UV y el brillo, por la dirección de quien mira.
            base = arbol.nodes.new("ShaderNodeTexImage")
            base.image, base.extension = foto.image, "REPEAT"
            difuso, suma = arbol.nodes.new("ShaderNodeBsdfDiffuse"), arbol.nodes.new("ShaderNodeAddShader")
            arbol.links.new(base.outputs["Color"], difuso.inputs["Color"])
            arbol.links.new(difuso.outputs[0], suma.inputs[0])
            arbol.links.new(luz.outputs[0], suma.inputs[1])
            luz = suma
        arbol.links.new(luz.outputs[0], salida)
    return cuadro((-.5, .5, 1.1), (.5, 0, 0), (0, .25, .45), m)


def lampara(tipo, vatios, *, sitio=LAMPARA, hacia=(0, 0, -1), camara=False, caida=None, suave=0., mis=True, rebotes=1024, **datos):
    luz = bpy.data.lights.new("lampara", tipo)
    luz.energy = vatios
    luz.cycles.use_multiple_importance_sampling = mis
    luz.cycles.max_bounces = rebotes
    if tipo != "AREA":
        luz.use_soft_falloff = True
    for nombre, valor in datos.items():
        setattr(luz, nombre, valor)
    if caida:
        luz.use_nodes = True
        arbol = luz.node_tree
        arbol.nodes.clear()
        emision, nodo = arbol.nodes.new("ShaderNodeEmission"), arbol.nodes.new("ShaderNodeLightFalloff")
        nodo.inputs["Strength"].default_value = 1.
        nodo.inputs["Smooth"].default_value = suave
        arbol.links.new(nodo.outputs[caida], emision.inputs["Strength"])
        arbol.links.new(emision.outputs[0], arbol.nodes.new("ShaderNodeOutputLight").inputs[0])
    o = bpy.data.objects.new("lampara", luz)
    bpy.context.collection.objects.link(o)
    o.matrix_world = Matrix.Translation(Vector(sitio)) @ Vector(hacia).to_track_quat("-Z", "Y").to_matrix().to_4x4()
    o.visible_camera = camara


def bombilla(caso):
    for k in range(2):
        rugosidad = 0. if caso == "pulido" else .2 + .2 * k
        cuadro((-.2 + k, -.85, .04), (.5, 0, 0), (0, .3, 0), principled((.3, .12, .05), 0., rugosidad))
    if caso == "tulipa":
        x, y, z = Vector((.2, 0, 0)), Vector((0, .2, 0)), Vector((0, 0, .2))
        for p, u, v in (x, y, z), (-x, z, y), (y, z, x), (-y, x, z), (z, x, y), (-z, y, x):
            cuadro(BOMBILLA + p, u, v, mate((.8, .8, .8))).visible_shadow = False
    lampara("POINT", 60, sitio=BOMBILLA, shadow_soft_size=.1 if caso == "pulido" else .02, mis=caso != "pulido")


def pon(caso):
    punto = dict(tipo="POINT", vatios=60, shadow_soft_size=.1)
    panel = dict(tipo="AREA", vatios=60, hacia=(0, .3, -1), shape="RECTANGLE", size=1., size_y=.6)
    if caso in ("frente", "dorso", "reflejo", "incidente", "dibujo"):
        tarjeta(caso)
        if caso == "dibujo":
            lampara(**punto)
    elif caso in ("plastico", "tulipa", "pulido"):
        bombilla(caso)
    elif caso in CRISTAL:
        # Un cristal de color que ni refleja ni desvía, paralelo al panel
        cuadro(Vector(LAMPARA) + CRISTAL[caso] * Vector((0, .3, -1)).normalized(), (1, 0, 0), Vector((0, 1, .3)).normalized(),
               transparente((.9, .6, .3)))
        lampara(**panel | dict(caida="Linear", suave=.5))
    else:
        lampara(**{
            "esfera": punto | dict(shadow_soft_size=.3, use_soft_falloff=False),
            "disco": punto | dict(shadow_soft_size=.3),
            "foco": dict(tipo="SPOT", vatios=60, hacia=(.2, .1, -1), shadow_soft_size=.2, spot_size=math.radians(75), spot_blend=.4),
            "lineal": punto | dict(caida="Linear"),
            "constante": punto | dict(caida="Constant"),
            "suavizado": punto | dict(caida="Quadratic", suave=1.),
            "panel": panel | dict(caida="Linear", suave=.5),
            "sin_sombra": punto | dict(use_shadow=False),
            "rebotes0": punto | dict(rebotes=0),
            "rebotes1": punto | dict(rebotes=1),
            "sin_mis": panel | dict(mis=False),
            "visible": panel | dict(vatios=20, sitio=(.2, .9, 1.1), hacia=(0, -1, -.2), shape="ELLIPSE", camara=True),
        }[caso])


def escena(caso):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    c = s.cycles
    c.device = "CPU"
    c.use_adaptive_sampling = c.use_denoising = False
    c.sample_clamp_direct = c.sample_clamp_indirect = c.blur_glossy = c.light_sampling_threshold = 0
    c.max_bounces = c.diffuse_bounces = c.glossy_bounces = c.transparent_max_bounces = 8
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = ANCHO, ALTO, 100
    s.view_settings.view_transform = "Raw"
    s.render.image_settings.file_format = "OPEN_EXR"
    s.render.image_settings.color_depth = "32"
    datos = bpy.data.cameras.new("camara")
    datos.sensor_fit, datos.angle_y = "VERTICAL", math.radians(40)
    s.camera = bpy.data.objects.new("camara", datos)
    s.collection.objects.link(s.camera)
    ojo = Vector((0, -4, 2.2))
    z = (ojo - Vector((0, .2, .6))).normalized()
    x = Vector((0, 0, 1)).cross(z).normalized()
    s.camera.matrix_world = Matrix.Translation(ojo) @ Matrix((x, z.cross(x), z)).transposed().to_4x4()
    cuadro((0, 0, 0), (2.5, 0, 0), (0, 2, 0), mate((.7, .7, .7)))
    cuadro((0, 1.5, 1), (2.5, 0, 0), (0, 0, 1), mate((.8, .5, .3)))
    cuadro((-.3, -.1, .7), (.35, 0, 0), (0, .35, 0), mate((.5, .5, .5)))
    cuadro((1.1, -.2, .02), (.6, 0, 0), (0, .8, 0), principled((.8, .8, .8), 1., .3))
    pon(caso)
    return s


def zonas(imagen):
    """Media de rojo, verde y azul en ocho zonas de 40 × 40, cuatro por fila, desde (0, 10)."""
    return imagen[10:90].reshape(2, 40, 4, 40, 3).mean((1, 3, 4)).ravel()


def main():
    p = argparse.ArgumentParser(prog="luces_cycles.py")
    p.add_argument("casos", nargs="?", default=",".join(CASOS))
    p.add_argument("--muestras", type=int, default=8192)
    p.add_argument("--sal")
    a = p.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    casos = a.casos.split(",")
    if raros := [c for c in casos if c not in CASOS]:
        p.error(f"no existe {', '.join(raros)}")
    with tempfile.TemporaryDirectory() as propia:
        carpeta = os.path.abspath(a.sal or propia)
        os.makedirs(carpeta, exist_ok=True)
        for caso in casos:
            s = escena(caso)
            s.cycles.samples = max(1, a.muestras // 2)
            tiras = []
            for semilla in 1, 2:
                s.cycles.seed = semilla
                s.render.filepath = os.path.join(carpeta, f"{caso}_{semilla}.exr")
                bpy.ops.render.render(write_still=True)
                foto = bpy.data.images.load(s.render.filepath)
                texeles = np.empty(ANCHO * ALTO * foto.channels, np.float32)
                foto.pixels.foreach_get(texeles)
                tiras.append(zonas(texeles.reshape(ALTO, ANCHO, -1)[::-1, :, :3].astype(float)))
            uno, otro = tiras
            media = (uno + otro) / 2
            ruido = np.abs(uno - otro).max() / 2 / media.mean()
            print("    " + ", ".join(f"{v:.5f}" for v in media) + f", // {caso}   ruido {100 * ruido:.3f} %", flush=True)


main()
