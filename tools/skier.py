import bpy
import math
import pathlib
from math import cos, sin, pi

root = pathlib.Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0


def xyz(point):
    return point[0], -point[2], point[1]


def linear(rgb):
    return tuple(((rgb >> shift & 255) / 255) ** 2.2 for shift in (16, 8, 0)) + (1,)


weave = bpy.data.images.new("Ripstop", 128, 128, alpha=False)
weave.colorspace_settings.name = 'Non-Color'
pixels = []
for row in range(128):
    for col in range(128):
        thread = cos((row + col) * pi / 4) * 0.065
        pixels.extend((0.5 + thread + 0.07 * sin(col * pi / 16),
                       0.5 - thread + 0.07 * sin(row * pi / 16), 0.99, 1))
weave.pixels[:] = pixels
weave.pack()


def material(name, color, roughness, metal=0, cloth=False):
    surface = bpy.data.materials.new(name)
    surface.use_nodes = True
    surface.diffuse_color = linear(color)
    tree = surface.node_tree
    shader = tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = surface.diffuse_color
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metal
    if cloth:
        texture = tree.nodes.new("ShaderNodeTexImage")
        texture.image = weave
        normal = tree.nodes.new("ShaderNodeNormalMap")
        normal.inputs["Strength"].default_value = 0.44
        tree.links.new(texture.outputs["Color"], normal.inputs["Color"])
        tree.links.new(normal.outputs["Normal"], shader.inputs["Normal"])
    return surface


red = material("Vermillon", 0xf03c1e, 0.61, cloth=True)
ink = material("Ripstop nuit", 0x192f48, 0.76, cloth=True)
slate = material("Renforts", 0x39536a, 0.67, cloth=True)
rubber = material("Caoutchouc", 0x101a24, 0.51)
ice = material("Ivoire", 0xf3f6f7, 0.29, 0.11)
amber = material("Safran", 0xffb31a, 0.37)
mirror = material("Ecran cuivre", 0xff7722, 0.12, 0.43)
steel = material("Aluminium", 0xa2b7c9, 0.31, 0.65)
blue = material("Bleu glacier", 0x1389ac, 0.38)

armature = bpy.data.armatures.new("Freeride")
rig = bpy.data.objects.new("Freeride", armature)
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')


def bone(name, parent, point, length=0.1):
    joint = armature.edit_bones.new(name)
    joint.head = xyz(point)
    joint.tail = (joint.head.x, joint.head.y, joint.head.z + length)
    if parent:
        joint.parent = armature.edit_bones[parent]


bone("Bank", None, (0, 0, 0))
bone("Pelvis", "Bank", (0, 0.98, 0))
bone("Spine", "Pelvis", (0, 0.98, 0), 0.55)
bone("Helmet", "Spine", (0, 1.7, 0))
sides = [(-1, "Right"), (1, "Left")]
for side, label in sides:
    bone("Hip" + label, "Bank", (side * 0.12, 0.98, 0))
    bone("Knee" + label, "Hip" + label, (side * 0.12, 0.52, 0))
    bone("Boot" + label, None, (side * 0.12, 0, 0))
    bone("Shoulder" + label, "Spine", (side * 0.235, 1.48, 0))
    bone("Elbow" + label, "Shoulder" + label, (side * 0.235, 1.18, 0))
    bone("Grip" + label, "Elbow" + label, (side * 0.235, 0.88, 0))
bpy.ops.object.mode_set(mode='OBJECT')

vertices, faces, weights, surfaces, coords = [], [], [], [], []


def finish(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = rig
    palette = list(dict.fromkeys(surfaces))
    for surface in palette:
        mesh.materials.append(surface)
    uv = mesh.uv_layers.new()
    for face, surface in zip(mesh.polygons, surfaces):
        face.material_index = palette.index(surface)
        face.use_smooth = True
        for loop in face.loop_indices:
            uv.data[loop].uv = coords[mesh.loops[loop].vertex_index]
    for index, influence in enumerate(weights):
        for joint, factor in influence.items():
            group = obj.vertex_groups.get(joint) or obj.vertex_groups.new(name=joint)
            group.add([index], factor, 'REPLACE')
    obj.modifiers.new("Articulation", 'ARMATURE').object = rig
    for items in (vertices, faces, weights, surfaces, coords):
        items.clear()


def power(value, exponent):
    return math.copysign(abs(value) ** exponent, value)


def loft(joint, center, rings, exponent=1, folds=0, segments=20, blend=None):
    start = len(vertices)
    for level, (height, width, depth, offset, surface) in enumerate(rings):
        for step in range(segments + 1):
            angle = 2 * pi * step / segments
            ripple = folds * (sin(56 * height + angle * 3) + 0.55 * cos(95 * height - angle * 2))
            lateral = center[0] + width * power(sin(angle), exponent) * (1 + ripple)
            forward = center[2] + offset + depth * power(cos(angle), exponent) * (1 + ripple)
            elevation = center[1] + height
            vertices.append(xyz((lateral, elevation, forward)))
            coords.append((step / segments * 6, elevation * 7))
            if blend:
                other, pivot, radius = blend
                fraction = max(0, min(1, 0.5 + (elevation - pivot) / (2 * radius)))
                weights.append({joint: 1 - fraction, other: fraction})
            else:
                weights.append({joint: 1})
            if level and step:
                corner = start + (level - 1) * (segments + 1) + step - 1
                faces.append((corner, corner + 1, corner + segments + 2, corner + segments + 1))
                surfaces.append(surface)
    top = start + (len(rings) - 1) * (segments + 1)
    faces.extend((tuple(reversed(range(start, start + segments))), tuple(range(top, top + segments))))
    surfaces.extend((rings[0][-1], rings[-1][-1]))


def panel(joint, center, dimensions, surface, exponent=0.38, segments=12):
    width, height, depth = [size / 2 for size in dimensions]
    loft(joint, center, [(level * height, width * radius, depth * radius, 0, surface)
                         for level, radius in [(-1, 0.68), (-0.82, 0.95), (-0.54, 1),
                                               (0.54, 1), (0.82, 0.95), (1, 0.68)]], exponent, segments=segments)


panel("Pelvis", (0, 0.965, 0), (0.405, 0.23, 0.282), ink)
loft("Spine", (0, 0.98, 0), [
    (-0.082, 0.211, 0.159, 0, ink), (-0.037, 0.222, 0.166, 0, ink),
    (-0.024, 0.217, 0.162, 0, red), (0.021, 0.216, 0.165, 0, red),
    (0.055, 0.203, 0.15, 0, red), (0.086, 0.211, 0.16, 0, red),
    (0.114, 0.196, 0.148, 0, red), (0.15, 0.198, 0.151, 0, red),
    (0.215, 0.188, 0.146, 0, red), (0.31, 0.212, 0.161, 0, red),
    (0.389, 0.224, 0.166, 0, red), (0.403, 0.228, 0.169, 0, ice),
    (0.47, 0.235, 0.162, 0, red), (0.515, 0.231, 0.146, 0, ink),
    (0.56, 0.185, 0.131, 0, ink), (0.593, 0.117, 0.111, 0, ink)
], 0.83, 0.021, 32, ("Pelvis", 1.025, -0.11))
panel("Spine", (0, 1.52, -0.099), (0.356, 0.186, 0.225), red, 0.8)
panel("Spine", (0, 1.558, 0.008), (0.234, 0.164, 0.232), ink, 0.85)
panel("Spine", (0, 1.245, 0.159), (0.014, 0.565, 0.022), rubber)
panel("Helmet", (0, 1.642, 0.019), (0.222, 0.224, 0.257), rubber, 0.88)
loft("Helmet", (0, 1.7, 0), [
    (-0.06, 0.126, 0.145, -0.014, rubber), (-0.026, 0.145, 0.166, -0.005, ink),
    (0.014, 0.149, 0.17, 0, rubber), (0.027, 0.149, 0.173, 0.004, amber),
    (0.065, 0.14, 0.157, -0.004, ice), (0.111, 0.105, 0.124, -0.007, ice),
    (0.14, 0.056, 0.07, -0.005, ice), (0.146, 0.014, 0.02, 0, ice)
], 0.96, segments=32)
panel("Helmet", (0, 1.693, 0.112), (0.277, 0.116, 0.148), rubber, 0.81, 24)
panel("Helmet", (0, 1.694, 0.128), (0.263, 0.099, 0.135), mirror, 0.81, 24)

for side, label in sides:
    panel("Helmet", (side * 0.122, 1.64, -0.006), (0.048, 0.125, 0.112), ink)
    panel("Helmet", (side * 0.046, 1.837, -0.009), (0.019, 0.016, 0.09), rubber)
    panel("Spine", (side * 0.131, 1.343, 0.127), (0.053, 0.395, 0.069), ink)
    panel("Spine", (side * 0.131, 1.29, 0.159), (0.061, 0.043, 0.019), amber)
    leg = side * 0.12
    arm = side * 0.235
    loft("Knee" + label, (leg, 0, 0), [
        (0.21, 0.093, 0.098, 0, rubber), (0.272, 0.098, 0.103, 0, rubber),
        (0.285, 0.102, 0.105, 0, slate), (0.311, 0.091, 0.101, 0, ink),
        (0.35, 0.102, 0.108, -0.006, ink), (0.41, 0.091, 0.102, -0.01, ink),
        (0.462, 0.093, 0.105, 0, slate), (0.517, 0.096, 0.112, 0.009, slate),
        (0.56, 0.095, 0.108, 0.005, slate), (0.59, 0.097, 0.105, 0, ink),
        (0.625, 0.104, 0.114, 0, ink), (0.675, 0.097, 0.11, 0, ink),
        (0.73, 0.11, 0.126, 0, ink), (0.845, 0.115, 0.133, 0, ink),
        (0.942, 0.116, 0.135, 0, ink), (1.01, 0.094, 0.094, 0, ink)
    ], 0.86, 0.039, blend=("Hip" + label, 0.52, 0.082))
    panel("Hip" + label, (side * 0.218, 0.763, 0), (0.045, 0.172, 0.161), slate)
    panel("Hip" + label, (side * 0.239, 0.829, 0), (0.008, 0.012, 0.129), amber)
    loft("Elbow" + label, (arm, 0, 0), [
        (0.893, 0.063, 0.064, 0, ink), (0.957, 0.07, 0.067, 0, ink),
        (0.98, 0.079, 0.073, 0, red), (1.069, 0.08, 0.078, 0, red),
        (1.11, 0.075, 0.075, 0, red), (1.15, 0.082, 0.082, 0, ink),
        (1.18, 0.079, 0.085, 0, ink), (1.214, 0.086, 0.083, 0, red),
        (1.26, 0.082, 0.085, 0, red), (1.336, 0.091, 0.094, 0, red),
        (1.35, 0.091, 0.094, 0, ice), (1.406, 0.096, 0.102, 0, red),
        (1.48, 0.094, 0.102, 0, ink), (1.524, 0.079, 0.081, 0, ink),
        (1.552, 0.026, 0.033, 0, ink)
    ], 0.97, 0.033, blend=("Shoulder" + label, 1.18, 0.066))
    panel("Grip" + label, (arm, 0.874, 0), (0.119, 0.156, 0.148), rubber, 0.75)
    panel("Grip" + label, (arm - side * 0.05, 0.879, 0.04), (0.064, 0.091, 0.067), ink)
finish("Suit")

panel("Spine", (0, 1.272, -0.166), (0.311, 0.477, 0.158), rubber, 0.61)
panel("Spine", (0, 1.27, -0.204), (0.296, 0.443, 0.128), slate)
panel("Spine", (0, 1.236, -0.244), (0.246, 0.304, 0.084), blue)
panel("Spine", (0, 1.36, -0.277), (0.209, 0.02, 0.02), ice)
panel("Spine", (0, 1.153, -0.282), (0.197, 0.043, 0.022), ink)
panel("Spine", (0, 1.153, -0.296), (0.055, 0.05, 0.019), amber)
for side, label in sides:
    panel("Spine", (side * 0.115, 1.272, -0.268), (0.021, 0.354, 0.019), ink)
    panel("Spine", (side * 0.11, 1.39, -0.28), (0.033, 0.052, 0.012), amber)
finish("Pack")

for side, label in sides:
    joint = "Boot" + label
    leg = side * 0.12
    panel(joint, (leg, 0.124, 0.047), (0.126, 0.149, 0.322), rubber)
    panel(joint, (leg, 0.2, 0), (0.145, 0.19, 0.19), blue)
    for height in (0.167, 0.224):
        panel(joint, (leg, height, 0), (0.15, 0.024, 0.205), amber)
finish("Boots")

for side, label in sides:
    joint = "Boot" + label
    leg = side * 0.12
    start = len(vertices)
    for step in range(65):
        along = step / 32 - 1
        radius = (0.044 + 0.022 * along ** 2) * math.sqrt(max(0.01, 1 - (max(0, abs(along) - 0.92) / 0.08) ** 2))
        rise = 0.017 + max(0, along - 0.71) ** 2 + 0.55 * max(0, -along - 0.8) ** 2
        for lateral, vertical in [(-1, -1), (-1, 1), (1, 1), (1, -1)]:
            vertices.append(xyz((leg + radius * lateral, rise + 0.013 * vertical, 0.08 + along * 0.9)))
            weights.append({joint: 1})
            coords.append((lateral, along))
        if step:
            for edge in range(4):
                corner = start + (step - 1) * 4
                first, second = corner + edge, corner + (edge + 1) % 4
                faces.append((first, first + 4, second + 4, second))
                color = amber if step in (8, 9, 53, 54, 56) else ice if step in (10, 52) else blue
                surfaces.append(color if edge == 1 else rubber if edge == 3 else steel)
    for forward, height in ((-0.155, 0.088), (0.236, 0.072)):
        panel(joint, (leg, 0.028 + height / 2, forward), (0.084, height, 0.1), steel)
    panel(joint, (leg, 0.044, 0.04), (0.076, 0.032, 0.34), rubber)
    panel(joint, (leg, 0.124, -0.19), (0.05, 0.026, 0.085), amber)
    for edge in (-1, 1):
        panel(joint, (leg + edge * 0.069, 0.05, -0.17), (0.013, 0.022, 0.2), steel)
finish("Skis")

for side, label in sides:
    loft("Grip" + label, (side * 0.235, 0.88, 0), [
        (-1.165, 0.004, 0.004, 0, steel), (-1.08, 0.007, 0.007, 0, steel),
        (-1.077, 0.052, 0.052, 0, rubber), (-1.064, 0.052, 0.052, 0, rubber),
        (-1.055, 0.009, 0.009, 0, rubber), (-0.63, 0.009, 0.009, 0, steel),
        (-0.55, 0.01, 0.01, 0, amber), (-0.08, 0.012, 0.012, 0, ink),
        (-0.077, 0.021, 0.021, 0, rubber), (0.09, 0.021, 0.021, 0, rubber)
    ], segments=12)
finish("Poles")

rig.show_in_front = True
armature.display_type = 'STICK'
bpy.ops.wm.save_as_mainfile(filepath=str(root / "tools/skier.blend"), compress=True)
bpy.ops.export_scene.gltf(filepath=str(root / "public/data/skier.glb"), export_format='GLB',
                          export_animations=False, export_skins=True, export_yup=True)
