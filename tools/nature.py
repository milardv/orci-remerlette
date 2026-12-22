"""Rochers, sapins, feuillus nus et buissons : modèles de public/data/nature.glb."""
import bpy, bmesh, random
import numpy as np
from math import sin, cos, pi, tau
from pathlib import Path
from mathutils import Vector, noise, Matrix
from mathutils.bvhtree import BVHTree

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
material = bpy.data.materials.new('Nature')
material.use_nodes = True
attr = material.node_tree.nodes.new('ShaderNodeVertexColor')
attr.layer_name = 'Teinte'
material.node_tree.links.new(attr.outputs[0], material.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])


def publish(name, points, faces, colors, smooth=False):
    """Repère de travail du jeu : y vers le haut."""
    m = bpy.data.meshes.new(name)
    m.from_pydata([(x, -z, y) for x, y, z in points], [], faces)
    m.validate()
    layer = m.color_attributes.new(name='Teinte', type='BYTE_COLOR', domain='POINT')
    layer.data.foreach_set('color', np.array([(*c, 1) for c in colors], dtype=np.float32).ravel())
    m.color_attributes.active_color = layer
    m.materials.append(material)
    m.polygons.foreach_set('use_smooth', [smooth] * len(m.polygons))
    obj = bpy.data.objects.new(name, m)
    bpy.context.collection.objects.link(obj)
    return obj


# ------------------------------------------------------------------ rochers
def block(rng, center, size, joints, chips):
    """Bloc convexe taillé selon les trois familles de fractures du massif, angles éclatés."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=4)
    cuts = [(j * s, rng.uniform(.72, 1.0) * size[i]) for i, j in enumerate(joints) for s in (-1, 1)]
    for _ in range(chips):
        n = Vector((rng.gauss(0, 1), rng.gauss(.25, .8), rng.gauss(0, 1))).normalized()
        reach = sum(abs(n.dot(j)) * size[i] for i, j in enumerate(joints))
        cuts.append((n, reach * rng.uniform(.56, .8)))
    for n, k in cuts:
        n = (n + Vector((rng.uniform(-.13, .13), rng.uniform(-.13, .13), rng.uniform(-.13, .13)))).normalized()
        cut = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * k, plane_no=n, clear_outer=True)
        edges = [e for e in cut['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
        if edges: bmesh.ops.contextual_create(bm, geom=edges)
    points = [v.co + center for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return points, faces


def rock(index, seed, blocks, dip, beds):
    """Rocher : blocs soudés, cassures et feuillets, puis deux niveaux de détail."""
    rng = random.Random(seed)
    turn = Matrix.Rotation(dip, 3, 'X') @ Matrix.Rotation(dip * .6, 3, 'Z') @ Matrix.Rotation(seed, 3, 'Y')
    joints = [turn @ Vector(v) for v in ((1, 0, 0), (0, 1, 0), (0, 0, 1))]
    P, F = [], []
    for x, y, z, sx, sy, sz, chips in blocks:
        pts, faces = block(rng, turn @ Vector((x, y, z)), (sx, sy, sz), joints, chips)
        F += [tuple(i + len(P) for i in f) for f in faces]
        P += pts
    m = bpy.data.meshes.new('brut')
    m.from_pydata(P, [], F)
    obj = bpy.data.objects.new('brut', m)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    remesh = obj.modifiers.new('r', 'REMESH')
    remesh.mode, remesh.voxel_size = 'VOXEL', .032
    bpy.ops.object.modifier_apply(modifier='r')
    off = Vector((seed * 7.3, seed * 3.1, seed * 1.7))
    normals = [v.normal.copy() for v in m.vertices]
    for v, n in zip(m.vertices, normals):
        q = v.co.copy()
        h = q.dot(joints[1]) * beds + .5 * noise.noise(q * 1.3 + off)
        k = int(np.floor(h))
        ledge = random.Random(k * 31 + seed).random() - .5     # bancs plus ou moins saillants
        groove = max(0, 1 - min(h - k, 1 - h + k) * 9) * (.3 + abs(ledge))
        side = 1 - abs(n.dot(joints[1]))
        v.co = q + n * (side * (.075 * ledge - .05 * groove) + .05 * noise.noise(q * 2.7 + off)
                        + .03 * (abs(noise.noise(q * 6.3 + off)) - .25))
    m.update()
    for name, target in ((f'Roche{index}', 2300), (f'RocheLoin{index}', 150)):
        copy = bpy.data.objects.new('copie', m.copy())
        bpy.context.collection.objects.link(copy)
        bpy.context.view_layer.objects.active = copy
        d = copy.modifiers.new('d', 'DECIMATE')
        d.ratio = target / (2 * len(copy.data.polygons))
        bpy.ops.object.modifier_apply(modifier='d')
        t = copy.data
        t.validate()
        pts = [v.co.copy() for v in t.vertices]
        faces = [tuple(f.vertices) for f in t.polygons]
        # creux assombris : occultation par lancer de rayons
        tree = BVHTree.FromPolygons(pts, faces)
        colors = []
        dirs = [Vector((cos(i * 2.4) * (1 - (y := 1 - (i + .5) / 20) ** 2) ** .5, y, sin(i * 2.4) * (1 - y * y) ** .5)) for i in range(40)]
        for v in t.vertices:
            n = v.normal
            hit = [tree.ray_cast(v.co + n * .02, w, 1.1)[0] is not None for w in dirs if w.dot(n) > .1]
            g = 1 - .72 * sum(hit) / max(1, len(hit))
            g *= .86 + .3 * noise.noise(v.co * 1.9 + off)
            warm = max(0, noise.noise(v.co * 1.1 + off * 2))
            colors.append((.185 * g * (1 + .5 * warm), .182 * g * (1 + .22 * warm), .18 * g))
        rock_obj = publish(name, [tuple(p) for p in pts], faces, colors, True)
        rock_obj.data.set_sharp_from_angle(angle=.5 if target > 1000 else .7)
        bpy.data.objects.remove(copy)
        print(name, len(faces))
    bpy.data.objects.remove(obj)


# blocs (x, y, z, demi-tailles, éclats) : deux gros blocs, une aiguille, puis des affleurements en bancs inclinés
rock(0, 11, [(0, .1, 0, .85, .72, .7, 9), (.62, -.12, .3, .5, .42, .5, 6), (-.55, -.2, -.42, .46, .36, .42, 5)], .16, 3.1)
rock(1, 23, [(0, 0, 0, 1.0, .55, .72, 10), (-.3, .38, .08, .55, .34, .45, 7)], -.24, 3.8)
rock(2, 37, [(0, .35, 0, .48, 1.05, .5, 8), (.42, -.05, .22, .42, .66, .42, 6), (-.42, -.2, .1, .4, .5, .52, 6)], .13, 2.6)
rock(3, 41, [(0, -.1, 0, 1.55, .42, .75, 7), (.3, .32, -.1, 1.05, .3, .56, 6), (-.7, .6, -.16, .5, .26, .4, 5), (1.2, -.2, .5, .5, .3, .4, 5)], .3, 5.2)
rock(4, 59, [(0, .1, 0, 1.0, .8, .52, 7), (.8, -.05, .12, .55, .62, .42, 6), (-.85, -.1, -.1, .55, .5, .46, 6), (.12, .82, -.05, .42, .42, .34, 5)], -.42, 4.3)
rock(5, 67, [(0, -.12, 0, 1.9, .34, .8, 6), (-.8, .2, .1, .85, .28, .56, 6), (.95, .16, -.12, .75, .26, .5, 6), (.2, .42, 0, .5, .2, .36, 5)], .18, 5.8)

# ------------------------------------------------------------------ végétaux
white = np.array((.9, .93, .97))


def tube(P, F, C, path, radii, color, sides, snow=0.0):
    base = len(P)
    for i, p in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        a = d.orthogonal().normalized()
        b = d.cross(a)
        for k in range(sides):
            n = a * cos(tau * k / sides) + b * sin(tau * k / sides)
            P.append(tuple(p + n * radii[i]))
            C.append(tuple(np.array(color) * (1 - snow * max(0, n.y)) + white * snow * max(0, n.y)))
    for i in range(len(path) - 1):
        for k in range(sides):
            q = (k + 1) % sides
            F.append((base + i * sides + k, base + i * sides + q, base + (i + 1) * sides + q, base + (i + 1) * sides + k))


def spruce():
    """Conifère de 13,5 m : verticilles de branches tombantes, chargées de neige sur le dessus."""
    rng = random.Random(4)
    P, F, C = [], [], []
    tube(P, F, C, [Vector((0, 0, 0)), Vector((0, 4, 0)), Vector((0, 13, 0))], [.27, .2, .03], (.17, .115, .08), 5)
    needle, under = np.array((.045, .088, .055)), np.array((.03, .052, .036))
    whorls = 9
    for w in range(whorls):
        t = w / (whorls - 1)
        y = 1.7 + 10.6 * t ** .93
        reach = 3.35 * (1 - t) ** .82 + .28
        count = 7 if w < 5 else 6 if w < 7 else 5
        for k in range(count):
            a = tau * (k + .5 * (w % 2) + rng.uniform(-.2, .2)) / count
            r = reach * rng.uniform(.78, 1.1)
            d, s = Vector((cos(a), 0, sin(a))), Vector((-sin(a), 0, cos(a)))
            wide = r * .36 + .16
            drop = r * rng.uniform(.3, .46)
            rows = [(0, .15, .22), (.55, 1, -.12), (1, .1, -1)]
            base = len(P)
            load = rng.uniform(.35, 1)
            for u, half, fall in rows:
                mid = d * (r * u) + Vector((0, y + drop * fall * (1 if fall < 0 else .6), 0))
                for side in (-1, 0, 1):
                    ragged = 1 + rng.uniform(-.22, .22)
                    p = mid + s * (side * wide * half * ragged) - Vector((0, abs(side) * wide * half * .5, 0))
                    P.append(tuple(p))
                    cover = load * (.92 if side == 0 else .3) * (1 if u < .95 else .45) * rng.uniform(.6, 1)
                    C.append(tuple(needle * rng.uniform(.8, 1.35) * (1 - cover) + white * cover))
            for i in range(2):
                for j in range(2):
                    q = base + i * 3 + j
                    F.append((q, q + 1, q + 4, q + 3))
    for y0, y1, r in ((1.6, 6.5, 1.5), (5, 10, 1.0), (8.6, 13.6, .5)):      # cœur sombre
        base = len(P)
        for k in range(7):
            P.append((cos(tau * k / 7) * r, y0, sin(tau * k / 7) * r)); C.append(tuple(under))
        P.append((0, y1, 0)); C.append(tuple(needle))
        F.extend((base + (k + 1) % 7, base + k, base + 7) for k in range(7))
    publish('Sapin', P, F, C, True)


def bare(name, height, seed, trunks, spread, bark, twig):
    """Feuillu sans feuilles : charpentières, rameaux et brindilles."""
    rng = random.Random(seed)
    P, F, C = [], [], []

    def grow(start, direction, length, radius, depth):
        path, d, p = [start], direction.normalized(), start
        n = 3 if depth < 2 else 2
        for i in range(n):
            d = (d + Vector((rng.uniform(-.25, .25), .16, rng.uniform(-.25, .25))) * (.8 if depth else .35)).normalized()
            p = p + d * length / n
            path.append(p)
        radii = [radius * (1 - .62 * i / n) for i in range(n + 1)]
        if depth < 3: tube(P, F, C, path, radii, bark if depth < 2 else twig, 5 if depth == 0 else 3, .5 if depth else .12)
        else:
            side = d.orthogonal().normalized() * radius
            base = len(P)
            P.extend((tuple(path[0] - side), tuple(path[0] + side), tuple(path[-1])))
            C.extend([twig] * 3)
            F.append((base, base + 1, base + 2))
            return
        for k in range((6, 4, 5)[depth]):
            t = rng.uniform(.34 if depth == 0 else .25, 1)
            i = min(n - 1, int(t * n))
            at = path[i].lerp(path[i + 1], t * n - i)
            a = tau * (k + rng.random() * .6) / (6, 4, 5)[depth]
            out = Vector((cos(a), rng.uniform(.35, 1.0), sin(a)))
            if depth: out = (d * .8 + Vector((cos(a), rng.uniform(-.1, .7), sin(a)))).normalized()
            grow(at, out, length * rng.uniform(.4, .62) * spread, radii[i] * .5 if depth < 2 else .016 * height / 8, depth + 1)
    for k in range(trunks):
        a = tau * k / trunks
        lean = Vector((cos(a) * .5, 1, sin(a) * .5)) if trunks > 1 else Vector((.05, 1, .03))
        grow(Vector((cos(a) * .1 * (trunks > 1), 0, sin(a) * .1 * (trunks > 1))), lean, height * .62, height * .021 / trunks ** .4, 0 if trunks == 1 else 1)
    publish(name, P, F, C, True)


spruce()
bare('Feuillu', 9, 8, 1, 1.0, (.17, .135, .11), (.2, .145, .115))
bare('Buisson', 2.6, 3, 7, 1.0, (.16, .11, .085), (.21, .135, .1))

for o in bpy.data.objects:
    print(o.name, sum(len(p.vertices) - 2 for p in o.data.polygons), [round(v, 2) for v in o.dimensions])
bpy.ops.wm.save_as_mainfile(filepath=str(root / 'tools/nature.blend'), compress=True)
bpy.ops.export_scene.gltf(filepath=str(root / 'public/data/nature.glb'), export_format='GLB', export_yup=True, export_animations=False)
