"""Render synthetic belongings for the Wave 5 validation and backpack smoke sets."""

from math import cos, pi, sin
from pathlib import Path

import bpy
from mathutils import Vector


OUTPUT = Path(__file__).resolve().parent / "ranking-photos"
ITEMS = {
    "bt04": ("flask", (0.23, 0.38, 0.26)),
    "bt05": ("shaker", (0.31, 0.60, 0.46)),
    "bt06": ("glass", (0.15, 0.32, 0.21)),
    "bg04": ("tote", (0.65, 0.50, 0.33)),
    "bg05": ("sack", (0.47, 0.31, 0.19)),
    "bg06": ("grocery", (0.73, 0.63, 0.45)),
    "um04": ("compact", (0.37, 0.03, 0.10)),
    "um05": ("umbrella", (0.67, 0.04, 0.06)),
    "um06": ("striped", (0.59, 0.04, 0.09)),
    "smoke-backpack": ("backpack", (0.025, 0.035, 0.05)),
}
UNPAIRED = {"bt06", "bg06", "um06"}


def material(color):
    mat = bpy.data.materials.new("Matte")
    mat.diffuse_color = (*color, 1)
    return mat


def finish(location, scale, color):
    obj = bpy.context.object
    obj.location = location
    obj.scale = scale
    obj.data.materials.append(material(color))
    return obj


def sphere(location, scale, color):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12)
    return finish(location, scale, color)


def cube(location, scale, color):
    bpy.ops.mesh.primitive_cube_add()
    obj = finish(location, scale, color)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bevel = obj.modifiers.new("Rounded edges", "BEVEL")
    bevel.width = 0.10
    bevel.segments = 4
    obj.modifiers.new("Normals", "WEIGHTED_NORMAL")
    return obj


def cylinder(location, scale, color):
    bpy.ops.mesh.primitive_cylinder_add(vertices=32)
    return finish(location, scale, color)


def cord(points, color, thickness):
    curve = bpy.data.curves.new("Cord", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = thickness
    curve.bevel_resolution = 3
    line = curve.splines.new("POLY")
    line.points.add(len(points) - 1)
    for point, coordinates in zip(line.points, points):
        point.co = (*coordinates, 1)
    obj = bpy.data.objects.new("Cord", curve)
    bpy.context.collection.objects.link(obj)
    curve.materials.append(material(color))


def build(shape, color):
    dark = (0.045, 0.048, 0.046)
    if shape in {"flask", "shaker", "glass"}:
        width = {"flask": 0.43, "shaker": 0.55, "glass": 0.40}[shape]
        cylinder((0, 0, 0.90), (width, width, 0.81), color)
        sphere((0, 0, 1.62), (width, width, 0.23), color)
        lid_width = width if shape == "shaker" else width * 0.56
        cylinder((0, 0, 1.88), (lid_width, lid_width, 0.13), dark)
        if shape == "glass":
            cylinder((0, 0, 0.52), (width + 0.02, width + 0.02, 0.36), (0.18, 0.24, 0.13))
    elif shape in {"tote", "grocery"}:
        width = 0.89 if shape == "tote" else 0.68
        cube((0, 0, 0.72), (width, 0.31, 0.65), color)
        for y in (-0.25, 0.25):
            cord([(0.50 * cos(a * pi / 24), y, 1.30 + 0.60 * sin(a * pi / 24))
                  for a in range(25)], color, 0.063)
    elif shape == "sack":
        sphere((0, 0, 0.77), (0.69, 0.41, 0.70), color)
        cylinder((0, 0, 1.43), (0.31, 0.26, 0.13), color)
        cord([(-0.30, -0.09, 1.42), (-0.72, -0.25, 1.13), (-0.67, -0.31, 0.92)], dark, 0.029)
        cord([(0.30, -0.09, 1.42), (0.72, -0.25, 1.13), (0.67, -0.31, 0.92)], dark, 0.029)
    elif shape == "backpack":
        cube((0, 0, 0.89), (0.68, 0.38, 0.81), color)
        cube((0, -0.39, 0.53), (0.55, 0.17, 0.34), (0.065, 0.077, 0.095))
        cord([(-0.47, -0.57, 0.67), (0.47, -0.57, 0.67)], (0.13, 0.14, 0.16), 0.024)
        for x in (-0.48, 0.48):
            cord([(x, 0.27, 1.49), (x, 0.66, 1.26), (x, 0.74, 0.56), (x, 0.30, 0.22)], dark, 0.08)
    else:
        radius = 0.92 if shape == "compact" else 1.12
        top, edge = 1.75, 1.23
        vertices = [(0, 0, top)]
        for segment in range(8):
            angle = segment * pi / 4
            vertices.append((radius * cos(angle), radius * sin(angle), edge))
        faces = [(0, 1 + index, 1 + (index + 1) % 8) for index in range(8)]
        mesh = bpy.data.meshes.new("Canopy")
        mesh.from_pydata(vertices, [], faces)
        canopy = bpy.data.objects.new("Umbrella", mesh)
        bpy.context.collection.objects.link(canopy)
        mesh.materials.append(material(color))
        if shape == "striped":
            mesh.materials.append(material((0.75, 0.68, 0.59)))
            for face in mesh.polygons:
                face.material_index = face.index % 2
        cylinder((0, 0, 0.96), (0.025, 0.025, 0.72), dark)
        points = [(0, 0, 0.30), (0, 0, 0.20)] if shape == "compact" else [
            (0, 0, 0.34), (0, 0, 0.14), (0.09, 0, 0.09), (0.18, 0, 0.14), (0.18, 0, 0.23)
        ]
        cord(points, dark, 0.055)


def render(item_id, shape, color, side):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_shadows = True
    scene.display.shading.show_cavity = True
    scene.display.shading.cavity_type = "BOTH"
    build(shape, color)
    background = (0.33, 0.38, 0.43) if side == "lost" else (0.51, 0.44, 0.37)
    cube((0, 0, -0.16), (8, 8, 0.18), background)
    camera_position = (3.4, -5, 3.1) if side == "lost" else (-3.4, -5, 4.0)
    bpy.ops.object.camera_add(location=camera_position)
    camera = bpy.context.object
    camera.rotation_euler = (Vector((0, 0, 0.93)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 3.4
    scene.camera = camera
    scene.render.resolution_x = 320
    scene.render.resolution_y = 320
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "WEBP"
    scene.render.filepath = str(OUTPUT / f"{item_id}-{side}.webp")
    bpy.ops.render.render(write_still=True)


OUTPUT.mkdir(exist_ok=True)
for name, (shape_name, item_color) in ITEMS.items():
    render(name, shape_name, item_color, "lost")
    if name not in UNPAIRED:
        render(name, shape_name, item_color, "found")
