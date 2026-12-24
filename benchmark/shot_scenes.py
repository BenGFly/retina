"""Build the five Blender scenes from scratch. Object names match the supplied GLB files."""

import math

import bpy
from mathutils import Vector


def diffuse(name, rgb, strength=0):
    m = bpy.data.materials.new(name)
    if not m.node_tree:
        m.use_nodes = True
    nodes = m.node_tree.nodes
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    if strength:
        # Principled keeps emission on export. IOR 1 and zero albedo remove reflected light.
        n = nodes.new("ShaderNodeBsdfPrincipled")
        n.inputs["Base Color"].default_value = (0, 0, 0, 1)
        n.inputs["IOR"].default_value = 1
        n.inputs["Roughness"].default_value = 1
        n.inputs["Emission Color"].default_value = (*rgb, 1)
        n.inputs["Emission Strength"].default_value = strength
    else:
        n = nodes.new("ShaderNodeBsdfDiffuse")
        n.inputs["Color"].default_value = (*rgb, 1)
        n.inputs["Roughness"].default_value = 0
    m.node_tree.links.new(n.outputs[0], output.inputs["Surface"])
    return m


def box(name, center, dimensions, material):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj = bpy.context.object
    obj.name = name
    obj.scale = dimensions
    obj.data.materials.append(material)
    return obj


def corridor():
    """A window open to a uniform sky and forty emissive meshes."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = 960, 540
    sc.frame_set(1)
    sc.world = bpy.data.worlds.new("Exterior")
    if not sc.world.node_tree:
        sc.world.use_nodes = True
    background = next(n for n in sc.world.node_tree.nodes if n.type == "BACKGROUND")
    background.inputs["Color"].default_value = (0.62, 0.79, 1.0, 1)
    background.inputs["Strength"].default_value = 3.2

    plaster = diffuse("Yeso", (0.66, 0.63, 0.58))
    floor = diffuse("Suelo", (0.30, 0.24, 0.18))
    blue = diffuse("Azul", (0.08, 0.23, 0.31))
    ochre = diffuse("Ocre", (0.58, 0.23, 0.08))
    slate = diffuse("Pizarra", (0.10, 0.12, 0.14))
    light = diffuse("Filamento", (1.0, 0.54, 0.24), 22.0)

    # The room spans y = -4.6 to 2.8. The corridor spans x = 0 to 2.8.
    box("Suelo", (0, -0.9, -0.08), (6.8, 7.4, 0.16), floor)
    box("Techo", (0, -0.9, 3.18), (6.8, 7.4, 0.16), plaster)
    box("Espalda", (0, -4.68, 1.55), (6.8, 0.16, 3.1), plaster)
    box("Derecha", (3.48, -0.9, 1.55), (0.16, 7.4, 3.1), plaster)
    box("Ventana sur", (-3.48, -2.95, 1.55), (0.16, 3.3, 3.1), plaster)
    box("Ventana norte", (-3.48, 2.25, 1.55), (0.16, 1.1, 3.1), plaster)
    box("Antepecho", (-3.48, 0.2, 0.425), (0.16, 3.0, 0.85), plaster)
    box("Dintel", (-3.48, 0.2, 2.9), (0.16, 3.0, 0.4), plaster)
    box("Parteluz", (-3.48, 0.2, 1.775), (0.16, 0.075, 1.85), plaster)
    box("Fondo izquierdo", (-1.7, 2.88, 1.55), (3.4, 0.16, 3.1), blue)
    box("Fondo derecho", (3.1, 2.88, 1.55), (0.6, 0.16, 3.1), blue)
    box("Paso", (1.4, 2.88, 2.94), (2.8, 0.16, 0.32), blue)
    box("Banco", (-1.63, 0.47, 0.54), (2.0, 1.05, 0.16), ochre)
    for x in (-2.43, -0.83):
        box("Pata", (x, 0.47, 0.23), (0.12, 0.92, 0.46), ochre)
    box("Cubo", (-1.87, 0.4, 0.96), (0.68, 0.68, 0.68), plaster).rotation_euler.z = 0.32
    box("Peana", (2.30, 0.14, 0.5), (0.82, 0.82, 1.0), slate)
    box("Cubo pequeño", (2.30, 0.14, 1.22), (0.44, 0.44, 0.44), ochre).rotation_euler.z = -0.45

    box("Pasillo suelo", (1.4, 9.8, -0.08), (2.8, 14.0, 0.16), floor)
    box("Pasillo techo", (1.4, 9.88, 2.86), (2.8, 13.84, 0.16), plaster)
    for x in (-0.08, 2.88):
        box("Pasillo lateral", (x, 9.88, 1.39), (0.16, 13.84, 2.78), plaster)
    box("Pasillo fondo", (1.4, 16.88, 1.39), (2.8, 0.16, 2.78), blue)
    for k in range(20):
        y = 3.3 + k * 0.68
        for x in (0.42, 2.38):
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.065, location=(x, y, 2.52))
            bulb = bpy.context.object
            bulb.name = "Bombilla"
            bulb.data.materials.append(light)
        if k % 4 == 2:
            for x in (0.09, 2.71):
                box("Pilar", (x, y, 1.39), (0.18, 0.2, 2.78), ochre)

    bpy.ops.object.camera_add(location=(0.28, -4.05, 1.52))
    cam = sc.camera = bpy.context.object
    cam.name = "Pasillo"
    cam.rotation_euler = (Vector((0.23, 1.55, 1.35)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = 24
    cam.data.sensor_width = 36
    return sc


def gallery():
    """A side window lights the gallery from the left."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.world = bpy.data.worlds.new("Cielo")
    if not sc.world.node_tree:
        sc.world.use_nodes = True
    world = next(n for n in sc.world.node_tree.nodes if n.type == "BACKGROUND")
    world.inputs["Color"].default_value = (0.83, 0.91, 1, 1)
    world.inputs["Strength"].default_value = 3.6
    plaster = diffuse("Escayola", (0.74, 0.70, 0.64))
    limestone = diffuse("Caliza", (0.50, 0.46, 0.39))
    teal = diffuse("Verde petróleo", (0.048, 0.23, 0.25))
    oak = diffuse("Roble", (0.25, 0.115, 0.045))
    ochre = diffuse("Ocre", (0.84, 0.46, 0.05))
    clay = diffuse("Terracota", (0.62, 0.119, 0.052))
    blue = diffuse("Azul ultramar", (0.047, 0.111, 0.41))

    box("Suelo", (0, -0.5, -0.1), (7.2, 9.0, 0.2), limestone)
    box("Techo", (0, -0.5, 3.9), (7.2, 9.0, 0.2), plaster)
    box("Fondo", (0, 4.1, 1.9), (7.2, 0.2, 3.8), teal)
    box("Tras la cámara", (0, -5.1, 1.9), (7.2, 0.2, 3.8), plaster)
    box("Derecha", (3.7, -0.5, 1.9), (0.2, 9, 3.8), plaster)
    for name, y, length in (("Delante", -3.1, 3.8), ("Detrás", 3.3, 1.4)):
        box(name, (-3.7, y, 1.9), (0.2, length, 3.8), plaster)
    box("Antepecho", (-3.7, 0.7, 0.24), (0.2, 3.8, 0.48), plaster)
    box("Dintel", (-3.7, 0.7, 3.55), (0.2, 3.8, 0.5), plaster)
    for k in range(1, 5):
        box("Parteluz", (-3.7, -1.2 + k * 0.76, 1.89), (0.24, 0.09, 2.82), oak)
    for k in range(14):
        box("Listón", (0.17 + k * 0.235, 3.87, 1.9), (0.08, 0.26, 3.8), oak)
    for x, y, height, radius, mat in ((-1.42, 0.95, 0.73, 0.41, blue),
                                   (0.02, 1.73, 1.18, 0.66, clay),
                                   (1.42, 0.41, 0.48, 0.33, ochre)):
        box("Peana", (x, y, height / 2), (0.92, 0.92, height), plaster)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=radius,
                                           location=(x, y, height + radius))
        obj = bpy.context.object
        obj.data.materials.append(mat)
        for pol in obj.data.polygons:
            pol.use_smooth = True
    box("Móvil", (0, -0.58, 0.32), (0.64, 0.64, 0.64), teal).rotation_euler.z = math.radians(24)
    bpy.ops.object.camera_add(location=(0, -4.4, 1.8))
    sc.camera = cam = bpy.context.object
    cam.name = "Galería"
    cam.data.lens = 34.0
    cam.data.sensor_width = 36.0
    cam.rotation_euler = (Vector((0, 0.85, 1.08)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    return sc


def interior(shot):
    if shot == "corridor":
        sc = corridor()
        cube, offset, travel = "Cubo pequeño", (0.031, 0.0, 0.0), (-0.067, 0.068, 0.0)
    elif shot == "gallery":
        sc = gallery()
        cube, offset, travel = "Móvil", (0.148, 0.0, 0.0), (-0.055, 0.047, 0.0)
    else:
        raise ValueError(shot)

    sc.render.fps, sc.render.fps_base = 24, 1
    sc.render.use_motion_blur = True
    sc.render.motion_blur_shutter = 0.5
    sc.render.motion_blur_position = "CENTER"
    sc.frame_start, sc.frame_end = 1, 10
    for obj, delta in ((sc.camera, travel), (sc.objects[cube], offset)):
        center = obj.location.copy()
        for i in range(12):
            obj.location = center + Vector(delta) * (i - 4.5)
            obj.keyframe_insert(data_path="location", frame=i)
        for layer in obj.animation_data.action.layers:
            for strip in layer.strips:
                for channel in strip.channelbags:
                    for curve in channel.fcurves:
                        for k in curve.keyframe_points:
                            k.interpolation = "LINEAR"
    sc.frame_set(1)
    bpy.context.view_layer.update()
    return sc


def sphere(name, position, radius, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=radius, location=position)
    obj = bpy.context.object
    obj.name = name
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    obj.data.materials.append(mat)
    return obj


def principled(name, rgb, roughness=.4):
    mat = bpy.data.materials.new(name)
    if not mat.node_tree:
        mat.use_nodes = True
    shader = mat.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Roughness"].default_value = roughness
    return mat


def spheres(shot):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps, sc.render.fps_base = 24, 1
    sc.frame_start, sc.frame_end = 1, 12
    sc.frame_set(1)
    sc.render.use_motion_blur = True
    sc.render.motion_blur_shutter = .5
    sc.render.motion_blur_position = "CENTER"
    sc.world = bpy.data.worlds.new("Fondo")
    color = (0.18, 0.20, 0.25)
    if sc.world.node_tree:
        sc.world.node_tree.nodes["Background"].inputs["Color"].default_value = (*color, 1)
    else:
        sc.world.color = color
    bpy.ops.object.camera_add(location=(0, -5.8, 2.45))
    sc.camera = cam = bpy.context.object
    cam.name = "Cámara"
    cam.data.lens = 48
    cam.rotation_euler = (Vector((0, 0, 1)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    bpy.ops.mesh.primitive_plane_add(size=16)
    bpy.context.object.data.materials.append(principled("Suelo", (.38, .39, .41), .6))
    bpy.ops.object.light_add(type="AREA", location=(-3, -3, 5))
    light = bpy.context.object
    light.rotation_euler = (Vector((0, 0, .9)) - light.location).to_track_quat("-Z", "Y").to_euler()
    light.data.energy = 140
    light.data.color = (1, .92, .82)
    light.data.shape = "RECTANGLE"
    light.data.size, light.data.size_y = 2., 1.35
    obj = sphere("Esfera", (0, 0, 1), 1, principled("Sujeto", (.49, .21, .085), .43))
    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = 5.2
    cam.data.dof.aperture_fstop = 2.8
    sphere("Primer plano", (-1.20, -1.32, .40), .40, principled("Azul", (.06, .25, .61)))
    sphere("Segundo plano", (1.42, .85, .48), .48, principled("Ocre", (.62, .36, .07)))
    for i in range(sc.frame_end + 2):
        obj.location = ((i - 4.5) * .12, 0, 1.)
        obj.keyframe_insert(data_path="location", frame=i)
        cam.location = (-.047 * (i - 4.5), -5.8 + .045 * i, 2.45)
        cam.keyframe_insert(data_path="location", frame=i)
    sc.frame_set(1)
    bpy.context.view_layer.update()
    if shot == "static":
        for animated in (cam, obj):
            animated.animation_data_clear()
    if shot != "spheres":
        for name, changes in {
            "Sujeto": {"IOR": 1., "Roughness": .8, "Coat Weight": .85, "Coat Roughness": .18},
            "Azul": {"Metallic": 1., "Roughness": .21},
            "Ocre": {"IOR": 1., "Roughness": 1.},
            "Suelo": {"IOR": 1., "Roughness": 1.},
        }.items():
            node = bpy.data.materials[name].node_tree.nodes["Principled BSDF"]
            for key, value in changes.items():
                node.inputs[key].default_value = value
        sc.frame_set(1)
        bpy.context.view_layer.update()
    return sc


def scene(shot):
    if shot in ("corridor", "gallery"):
        return interior(shot)
    if shot in ("spheres", "moving", "static"):
        return spheres(shot)
    raise ValueError(f"Unknown shot {shot}")
