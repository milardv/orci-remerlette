"""Engins de glisse : snowboard, snowscoot, yooner et airboard.

blender -b --python-exit-code 1 --python tools/engins.py
Écrit public/data/engins.glb et tools/engins.blend. Mètres ; dans le script (gauche, avant, haut), neige à 0.
Matière « Decor » : l'image range la couleur principale (rouge), la deuxième (vert) et le blanc (bleu), teintées par src/player/rides.ts.
"""
import math
from pathlib import Path
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'public/data/engins.glb'
clamp, ss = lambda x: np.clip(x, 0, 1), lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
P = lambda x, f, h: Vector((x, -f, h))
bpy.ops.wm.read_factory_settings(use_empty=True)

# ------------------------------------------------------------ matières
MATS = {}
def mat(name, color=(1, 1, 1), rough=0.5, metal=0.0, image=None):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if image is not None:
        h, w = image.shape[:2]; im = bpy.data.images.new(name, w, h); im.pixels.foreach_set(np.dstack([image, np.ones((h, w))]).astype(np.float32).ravel()); im.pack()
        t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = im; m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
    MATS[name] = m; return m
A, B = (0.05, 0.35, 0.55), (0.95, 0.55, 0.05)
one, two = lambda: mat('Couleur1', A, 0.38), lambda: mat('Couleur2', B, 0.4)
black, rubber = lambda: mat('Noir', (0.022, 0.024, 0.028), 0.55), lambda: mat('Gomme', (0.03, 0.031, 0.034), 0.92)
steel, foam = lambda: mat('Acier', (0.62, 0.64, 0.67), 0.28, 0.9), lambda: mat('Semelle', (0.05, 0.055, 0.065), 0.3)

def canvas(w, h, art, k=3):
    """Dessin net, lissé par suréchantillonnage. `art(x, y)` : x de -1 à 1, y de 0 (arrière) à 1 (avant) ; rend r, g, b."""
    x, y = np.meshgrid((np.arange(w * k) + 0.5) / (w * k) * 2 - 1, (np.arange(h * k) + 0.5) / (h * k)); im = np.dstack(art(x, y)).astype(np.float32)
    return im.reshape(h, k, w, k, 3).mean((1, 3))
def layer(base, mask, value): return [np.where(mask, v, b) for b, v in zip(base, value)]
R, G, W, K = (1, 0, 0), (0, 1, 0), (0, 0, 1), (0, 0, 0)

# ------------------------------------------------------------ formes
def finish(o, *mats, bevel=0.0, seg=2, angle=50):
    for m in mats: o.data.materials.append(m)
    if o.name not in bpy.context.scene.collection.objects: bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    if bevel:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(35); b.harden_normals = False
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.modifier_apply(modifier='b')
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle)); return o
def mesh(name, verts, faces):
    m = bpy.data.meshes.new(name); m.from_pydata([tuple(v) for v in verts], [], faces); m.validate(); return bpy.data.objects.new(name, m)

def board(name, f0, f1, width, rise, th, uv=(0.16, 1.0), nu=72, nv=10, decor=None, tip=0.15, blunt=2.3):
    """Planche : `width(f)` demi-largeur, `rise(f)` hauteur de la semelle, bouts arrondis sur `tip`."""
    L = f1 - f0; t = (1 - np.cos(np.linspace(0, math.pi, nu + 1))) / 2; fs = f0 + t * L; verts, faces, tops, base = [], [], [], []
    for f in fs:
        d = max(min(f - f0, f1 - f), 0.0); w = width(f) * (1 if d >= tip else max(0.02, (1 - ((tip - d) / tip) ** blunt) ** (1 / blunt)))
        for z in (0, 1):
            for i in range(nv + 1): verts.append(P((2 * i / nv - 1) * w, f, rise(f) + z * th))
    n = nv + 1; at = lambda s, z, i: s * 2 * n + z * n + i
    for s in range(nu):
        for i in range(nv):
            faces.append((at(s, 1, i), at(s + 1, 1, i), at(s + 1, 1, i + 1), at(s, 1, i + 1))); tops.append(0)
            faces.append((at(s, 0, i + 1), at(s + 1, 0, i + 1), at(s + 1, 0, i), at(s, 0, i))); tops.append(1)
        for i in (0, nv):
            q = (at(s, 0, i), at(s + 1, 0, i), at(s + 1, 1, i), at(s, 1, i)); faces.append(q if i == 0 else q[::-1]); tops.append(2)
    for s in (0, nu):
        for i in range(nv):
            q = (at(s, 0, i), at(s, 1, i), at(s, 1, i + 1), at(s, 0, i + 1)); faces.append(q if s == 0 else q[::-1]); tops.append(2)
    o = mesh(name, verts, faces); u = o.data.uv_layers.new(name='UVMap')
    for p, k in zip(o.data.polygons, tops):
        p.material_index = k
        for li in p.loop_indices:
            c = o.data.vertices[o.data.loops[li].vertex_index].co; u.data[li].uv = (c.x / uv[0] / 2 + 0.5, (-c.y - f0) / L * uv[1])
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    return finish(o, decor or one(), foam(), steel(), angle=40)

def tube(name, pts, r, m, res=5, seg=14, cyclic=False, taper=None):
    """Tube lissé passant par les points donnés."""
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = res; c.resolution_u = seg; c.use_fill_caps = True
    s = c.splines.new('BEZIER'); s.bezier_points.add(len(pts) - 1); s.use_cyclic_u = cyclic
    for i, (b, p) in enumerate(zip(s.bezier_points, pts)): b.co = P(*p); b.handle_left_type = b.handle_right_type = 'AUTO'; b.radius = taper[i] if taper else 1
    o = bpy.data.objects.new(name, c); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.convert(target='MESH'); return finish(bpy.context.object, m, angle=60)
def rod(name, a, b, r, m, bevel=0.002, sides=20):
    a, b = P(*a), P(*b); bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r, radius2=r, depth=(b - a).length)
    bm.transform(Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4()); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); return finish(bpy.data.objects.new(name, me), m, bevel=bevel)
def box(name, c, size, m, bevel=0.006, rot=(0, 0, 0), seg=3):
    """`size` : largeur, longueur, hauteur ; `rot` : piqué, roulis, lacet (rad)."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bm.transform(Matrix.Translation(P(*c)) @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X') @ Matrix.Diagonal((*size, 1)))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); return finish(bpy.data.objects.new(name, me), m, bevel=bevel, seg=seg)
def sheet(name, fn, nu, nv, th, m, bevel=0.0, close=False):
    """Coque d'épaisseur `th` : `fn(u, v)` rend un point (gauche, avant, haut)."""
    vs = [P(*fn(i / nu, j / nv)) for i in range(nu + 1) for j in range(nv + 1)]; n = nv + 1
    o = mesh(name, vs, [(i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1) for i in range(nu) for j in range(nv)])
    bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = th; s.offset = 0; bpy.ops.object.modifier_apply(modifier='s'); return finish(o, m, bevel=bevel)
def turned(objs, m):
    for o in objs: o.data.transform(m)
    return objs
def join(name, objs, origin=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); o = bpy.context.object; o.name = o.data.name = name
    if origin is not None: o.data.transform(Matrix.Translation(-P(*origin))); o.location = P(*origin)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    print(name, len(o.data.polygons)); return o

# ------------------------------------------------------------ snowboard
def ridge(x, seed, rough=0.5):
    """Ligne de crête : 0..1."""
    r = np.random.default_rng(seed); y = np.zeros_like(x); a = 1.0
    for k in (1.5, 3, 6, 12): ph = r.random() * 9; t = x * k + ph; y += a * (1 - 2 * np.abs(t - np.floor(t) - 0.5)); a *= rough
    return y / 1.9
def snowboard():
    def art(x, y):
        yy, base = y * 1.56, [np.ones_like(x), np.zeros_like(x), np.zeros_like(x)]
        diag = yy + x * 0.13
        base = layer(base, diag > 1.10, G); base = layer(base, (diag > 1.055) & (diag < 1.085), W); base = layer(base, (diag > 1.18) & (diag < 1.20), K); base = layer(base, (diag > 1.23) & (diag < 1.235), K)
        far, near = 0.50 + 0.20 * ridge(x, 4), 0.28 + 0.26 * ridge(x * 0.9 + 0.3, 11)
        base = layer(base, yy < far, G); base = layer(base, (yy < far) & (yy > far - 0.045 - 0.05 * ridge(x * 3, 7)), W)
        base = layer(base, yy < near, K); base = layer(base, (yy < near) & (yy > near - 0.04 - 0.07 * ridge(x * 2.6, 9)), W)
        sun = np.hypot(x * 0.16 + 0.045, yy - 0.86); base = layer(base, sun < 0.062, W); return base
    w = lambda f: 0.1245 + 0.0245 * min(1, abs(f) / 0.6) ** 2; rise = lambda f: 0.004 + 0.105 * float(ss(abs(f), 0.52, 0.86)) ** 1.25
    out = [board('b', -0.78, 0.78, w, rise, 0.0115, decor=mat('Decor', image=canvas(192, 960, art), rough=0.22), tip=0.17, uv=(0.16, 1))]
    for f, yaw in ((0.26, 0.30), (-0.26, -0.10)):
        # repère de la fixation : pointe du pied à droite de la planche
        m = Matrix.Translation(P(0, f, 0.0155)) @ Matrix.Rotation(math.pi / 2 - yaw, 4, 'Z') @ Matrix.Rotation(math.pi, 4, 'Z'); part = []
        part += [box('p', (0, 0, 0.009), (0.112, 0.27, 0.014), black(), 0.006), rod('d', (0, 0.01, 0.016), (0, 0.01, 0.0195), 0.045, two(), 0.0015, 40)]
        for a in range(4): part.append(rod('v', (0.024 * math.cos(a * math.pi / 2 + 0.8), 0.01 + 0.024 * math.sin(a * math.pi / 2 + 0.8), 0.019), (0.024 * math.cos(a * math.pi / 2 + 0.8), 0.01 + 0.024 * math.sin(a * math.pi / 2 + 0.8), 0.022), 0.0055, steel(), 0.001, 12))
        for s in (-1, 1): part.append(sheet('f', lambda u, v, s=s: (s * (0.058 + 0.004 * v), -0.125 + 0.235 * u, 0.012 + (0.052 + 0.02 * math.sin(math.pi * min(1, u * 1.4)) - 0.045 * u * u) * v), 14, 3, 0.006, black(), 0.0015))
        # arceau de talon puis dossier
        part.append(tube('h', [(-0.058, -0.06, 0.05), (-0.054, -0.13, 0.06), (0, -0.158, 0.064), (0.054, -0.13, 0.06), (0.058, -0.06, 0.05)], 0.0075, steel()))
        def back(u, v): a = (u - 0.5) * 2.0 * (1 - 0.28 * v); return (0.062 * math.sin(a) * (1 - 0.08 * v), -0.088 - 0.066 * math.cos(a) + 0.035 * v * v * 0 - 0.006 * v + 0.05 * v * v * 0.6, 0.068 + 0.205 * v - 0.055 * abs(math.sin(a)) ** 2 * v)
        part.append(sheet('d', back, 14, 12, 0.007, two(), 0.002))
        # sangles de cheville et d'orteils, crémaillères
        def strap(f0, f1, top, wide, w=0.066): return lambda u, v: (w * math.cos(math.pi * u), f0 + (f1 - f0) * math.sin(math.pi * u) + (v - 0.5) * wide * (0.45 + 0.55 * math.sin(math.pi * u)), 0.05 + top * math.sin(math.pi * u) ** 0.75)
        part += [sheet('s', strap(-0.055, -0.005, 0.095, 0.055), 22, 4, 0.010, black(), 0.003), sheet('s', strap(0.075, 0.105, 0.052, 0.042, 0.062), 22, 4, 0.009, black(), 0.003)]
        part += [box('c', (0.064, -0.045, 0.082), (0.012, 0.03, 0.05), two(), 0.004, (0, 0.25, 0)), box('c', (0.061, 0.082, 0.066), (0.012, 0.026, 0.036), two(), 0.004, (0, 0.3, 0))]
        out += turned(part, m)
    return join('Snowboard', out)

# ------------------------------------------------------------ snowscoot
PIVOT = (0, 0.42, 0.62)
def snowscoot():
    def art(x, y):
        base = [np.zeros_like(x)] * 3; base = layer(base, np.abs(((y * 9 - np.abs(x) * 0.6) % 1) - 0.5) < 0.17, G); base = layer(base, (np.abs(x) > 0.82) | (y < 0.09) | (y > 0.9), R); return base
    deck = mat('DecorScoot', image=canvas(128, 512, art), rough=0.35)
    rear = board('r', -0.84, 0.24, lambda f: 0.112 + 0.018 * abs((f + 0.3) / 0.54) ** 2, lambda f: 0.003 + 0.075 * float(ss(f, 0.02, 0.27)) ** 1.3 + 0.06 * float(ss(-f, 0.62, 0.88)) ** 1.3, 0.014, decor=deck, tip=0.11, uv=(0.13, 1))
    out = [rear, box('t', (0, -0.36, 0.021), (0.185, 0.60, 0.010), rubber(), 0.004)]
    for i in range(13): out.append(box('g', (0, -0.62 + i * 0.043, 0.0275), (0.165, 0.011, 0.005), rubber(), 0.0015, seg=1))
    # cadre : tube de direction, tube plongeant, hauban et goussets
    head0, head1 = (0, 0.475, 0.46), (0, 0.405, 0.665)
    out += [rod('h', head0, head1, 0.029, one(), 0.003, 28), rod('h', (0, 0.479, 0.447), (0, 0.475, 0.462), 0.034, steel(), 0.002, 28), rod('h', (0, 0.405, 0.663), (0, 0.400, 0.677), 0.034, steel(), 0.002, 28)]
    out += [tube('d', [(0, 0.462, 0.50), (0, 0.30, 0.31), (0, 0.10, 0.105), (0, -0.02, 0.052)], 0.024, one()), tube('u', [(0, 0.42, 0.615), (0, 0.24, 0.43), (0, 0.03, 0.18), (0, -0.16, 0.050)], 0.018, one())]
    for s in (-1, 1): out.append(tube('b', [(s * 0.004, 0.27, 0.30), (s * 0.045, 0.16, 0.16), (s * 0.082, 0.10, 0.045)], 0.011, one()))
    out += [box('m', (0, -0.075, 0.040), (0.10, 0.27, 0.018), steel(), 0.005), box('m', (0, 0.10, 0.044), (0.20, 0.055, 0.016), steel(), 0.005, (0.10, 0, 0))]
    for x, f in ((0.036, 0.02), (-0.036, 0.02), (0.036, -0.17), (-0.036, -0.17), (0.082, 0.1), (-0.082, 0.1)): out.append(rod('v', (x, f, 0.045), (x, f, 0.057), 0.008, black(), 0.0015, 6))
    frame = join('Snowscoot', out)
    # train avant : ski, fourche, potence et guidon tournent ensemble autour du tube de direction
    front = [board('a', 0.36, 1.02, lambda f: 0.105 + 0.014 * abs((f - 0.68) / 0.33) ** 2, lambda f: 0.003 + 0.13 * float(ss(f, 0.76, 1.06)) ** 1.2 + 0.03 * float(ss(-f, -0.46, -0.34)), 0.013, decor=deck, tip=0.10, uv=(0.13, 1), nu=48)]
    front += [box('m', (0, 0.585, 0.028), (0.15, 0.17, 0.018), steel(), 0.005)]
    for s in (-1, 1): front += [tube('f', [(s * 0.055, 0.585, 0.035), (s * 0.055, 0.565, 0.16), (s * 0.052, 0.525, 0.30), (s * 0.034, 0.492, 0.405)], 0.0165, two()), rod('v', (s * 0.05, 0.64, 0.034), (s * 0.05, 0.64, 0.044), 0.009, black(), 0.0015, 6), rod('v', (s * 0.05, 0.53, 0.034), (s * 0.05, 0.53, 0.044), 0.009, black(), 0.0015, 6)]
    front += [box('k', (0, 0.489, 0.425), (0.115, 0.05, 0.036), two(), 0.010, (0.33, 0, 0)), rod('q', (0, 0.489, 0.42), (0, 0.388, 0.715), 0.0155, steel(), 0.002)]
    front += [box('p', (0, 0.405, 0.735), (0.062, 0.095, 0.052), black(), 0.010, (0.33, 0, 0)), rod('p', (-0.034, 0.436, 0.742), (0.034, 0.436, 0.742), 0.019, black(), 0.003)]
    bar = lambda s: [(0, 0.436, 0.742), (s * 0.07, 0.434, 0.745), (s * 0.135, 0.408, 0.84), (s * 0.19, 0.375, 0.945), (s * 0.255, 0.355, 0.985), (s * 0.375, 0.335, 0.998)]
    for s in (-1, 1): front += [tube('g', bar(s), 0.0115, steel(), seg=16), rod('g', (s * 0.262, 0.3535, 0.986), (s * 0.385, 0.3335, 0.999), 0.0165, rubber(), 0.004), rod('g', (s * 0.256, 0.3545, 0.9855), (s * 0.263, 0.3533, 0.9863), 0.023, rubber(), 0.002)]
    front += [tube('t', [(-0.168, 0.389, 0.905), (0, 0.392, 0.905), (0.168, 0.389, 0.905)], 0.0095, steel()), box('e', (0, 0.396, 0.905), (0.17, 0.042, 0.042), two(), 0.014)]
    fork = join('SnowscootAvant', front, PIVOT); fork.parent = frame; return frame

# ------------------------------------------------------------ yooner
def yooner():
    def art(x, y): base = [np.ones_like(x), np.zeros_like(x), np.zeros_like(x)]; base = layer(base, np.abs(x) < 0.28, W); base = layer(base, np.abs(x) < 0.17, G); return layer(base, (y > 0.80) & (np.abs((y * 22) % 1 - 0.5) < 0.24), G)
    out = [board('p', -0.40, 0.60, lambda f: 0.050 + 0.014 * abs((f - 0.08) / 0.5) ** 2, lambda f: 0.003 + 0.13 * float(ss(f, 0.36, 0.64)) ** 1.25 + 0.012 * float(ss(-f, 0.3, 0.42)), 0.016, decor=mat('DecorPatin', image=canvas(64, 512, art), rough=0.25), tip=0.075, uv=(0.065, 1), nu=56, nv=6)]
    # caisson, amortisseur et bielles
    side = lambda s: (lambda u, v: (s * (0.036 + 0.016 * v), lerp(lerp(-0.30, 0.16, u), lerp(-0.25, -0.02, u), v), 0.020 + 0.135 * v - 0.02 * math.sin(math.pi * u) * v))
    lerp = lambda a, b, t: a + (b - a) * t
    for s in (-1, 1): out.append(sheet('c', side(s), 10, 6, 0.010, black(), 0.003))
    out += [box('c', (0, -0.09, 0.030), (0.074, 0.44, 0.026), black(), 0.008), rod('x', (-0.055, -0.21, 0.125), (0.055, -0.21, 0.125), 0.012, steel()), rod('x', (-0.055, -0.03, 0.118), (0.055, -0.03, 0.118), 0.012, steel())]
    out += [rod('a', (0, 0.055, 0.055), (0, -0.075, 0.165), 0.015, steel(), 0.002)]
    coil = [(0.026 * math.cos(a), 0.045 - 0.105 * k + 0.026 * math.sin(a) * 0.65, 0.063 + 0.09 * k + 0.026 * math.sin(a) * 0.76) for k, a in ((i / 48, i / 48 * 2 * math.pi * 6) for i in range(49))]; out.append(tube('r', coil, 0.0048, two(), res=3, seg=4))
    # selle creusée
    def seat(u, v):
        a, b = u * 2 - 1, v; half = 0.118 * (1 - 0.42 * float(ss(b, 0.45, 1))) * (1 - 0.18 * (1 - float(ss(b, 0, 0.16)))); x = a * half; return (x, -0.315 + 0.36 * b, 0.212 + 0.020 * a * a - 0.030 * a ** 4 + 0.034 * float(ss(-b, -0.30, 0)) - 0.016 * float(ss(b, 0.8, 1)))
    s = sheet('s', seat, 20, 22, 0.034, rubber(), 0.010); out.append(s)
    out += [box('s', (0, -0.14, 0.188), (0.155, 0.25, 0.018), one(), 0.007), box('s', (0, -0.322, 0.238), (0.15, 0.018, 0.045), one(), 0.007, (-0.25, 0, 0))]
    # manche devant l'assise, poignée en travers
    out += [tube('m', [(0, 0.17, 0.028), (0, 0.205, 0.14), (0, 0.232, 0.33), (0, 0.232, 0.50), (0, 0.215, 0.585)], 0.0165, one()), box('m', (0, 0.165, 0.036), (0.07, 0.10, 0.03), black(), 0.009)]
    out += [tube('g', [(-0.098, 0.196, 0.590), (-0.05, 0.210, 0.601), (0, 0.213, 0.603), (0.05, 0.210, 0.601), (0.098, 0.196, 0.590)], 0.0165, rubber()), rod('g', (0, 0.217, 0.565), (0, 0.213, 0.604), 0.022, black(), 0.004)]
    # griffe de frein, à l'arrière
    out += [box('f', (0, -0.385, 0.045), (0.09, 0.035, 0.030), steel(), 0.005)]
    for i in range(4): x = -0.033 + i * 0.022; out.append(tube('f', [(x, -0.395, 0.045), (x, -0.425, 0.030), (x, -0.432, 0.004)], 0.0048, steel(), res=3, seg=6, taper=(1, 0.9, 0.35)))
    return join('Yooner', out)

# ------------------------------------------------------------ airboard
def airboard():
    F0, F1, HW = -0.60, 0.62, 0.325
    def outline(f): t = (f - F0) / (F1 - F0); d = min(t, 1 - t) * (F1 - F0); tip = 0.24 if t > 0.5 else 0.16; return HW * (0.94 + 0.06 * math.sin(math.pi * t)) * (1 if d >= tip else max(0.0, 1 - ((tip - d) / tip) ** 2.4) ** (1 / 2.4))
    def art(x, y):
        base = [np.ones_like(x), np.zeros_like(x), np.zeros_like(x)]; v = y * 1.22 - np.abs(x) * 0.17
        for a, b, c in ((0.70, 0.86, G), (0.885, 0.905, W), (0.655, 0.672, W), (0.06, 0.18, K), (0.20, 0.212, W)): base = layer(base, (v > a) & (v < b), c)
        return layer(base, np.abs(x) > 0.80, K)
    nose = lambda f: 0.15 * float(ss(f, 0.30, 0.66)) ** 1.3
    nu, nv = 80, 36; verts, faces, kinds = [], [], []; t = (1 - np.cos(np.linspace(0, math.pi, nu + 1))) / 2
    for f in F0 + t * (F1 - F0):
        w = max(outline(f), 0.004); end = min(1, w / 0.2) ** 0.55
        for z in (0, 1):
            for i in range(nv + 1):
                a = math.sin((2 * i / nv - 1) * math.pi / 2); edge = max(0, 1 - abs(a) ** 3.2) ** (1 / 2.4)
                # boudins sur les bords, creux au milieu, trois plis gonflés
                pad = 0.088 + 0.024 * math.exp(-((abs(a) - 0.72) / 0.2) ** 2) + 0.006 * math.cos(f * 2 * math.pi / 0.245); keel = 0.060 + 0.010 * abs(math.cos(a * math.pi * 2.5)) * (1 - abs(a) ** 6)
                verts.append(P(a * w, f, 0.074 + nose(f) + (pad if z else -keel) * edge * end))
    n = nv + 1; at = lambda s, z, i: s * 2 * n + z * n + i
    for s in range(nu):
        for i in range(nv): faces += [(at(s, 1, i), at(s + 1, 1, i), at(s + 1, 1, i + 1), at(s, 1, i + 1)), (at(s, 0, i + 1), at(s + 1, 0, i + 1), at(s + 1, 0, i), at(s, 0, i))]; kinds += [0, 1]
    o = mesh('a', verts, faces); u = o.data.uv_layers.new(name='UVMap')
    for p, k in zip(o.data.polygons, kinds):
        p.material_index = k
        for li in p.loop_indices: c = o.data.vertices[o.data.loops[li].vertex_index].co; u.data[li].uv = (c.x / (2 * HW) + 0.5, (-c.y - F0) / (F1 - F0))
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    out = [finish(o, mat('DecorToile', image=canvas(256, 512, art), rough=0.62), foam(), angle=80)]
    # couture, poignées, valve, bande antidérapante
    ring = [(s * outline(f), f, 0.074 + nose(f)) for s, fs in ((1, np.linspace(F0 + 0.01, F1 - 0.006, 22)), (-1, np.linspace(F1 - 0.006, F0 + 0.01, 22))) for f in fs]; out.append(tube('c', ring, 0.0075, rubber(), res=3, seg=5, cyclic=True))
    for s in (-1, 1):
        h = 0.074 + nose(0.30) + 0.088; out += [tube('p', [(s * 0.215, 0.215, 0.168), (s * 0.217, 0.232, 0.212), (s * 0.219, 0.285, 0.236), (s * 0.217, 0.340, 0.226), (s * 0.215, 0.356, 0.182)], 0.0135, rubber()), box('p', (s * 0.215, 0.212, 0.186), (0.052, 0.05, 0.010), two(), 0.003), box('p', (s * 0.215, 0.358, 0.198), (0.052, 0.05, 0.010), two(), 0.003, (0.12, 0, 0))]
    out += [rod('v', (0.09, -0.50, 0.150), (0.09, -0.50, 0.176), 0.018, black(), 0.004, 24)]
    def grip(u, v): a = u * 2 - 1; return (a * 0.115, -0.33 + 0.44 * v, 0.166 + 0.006 * math.cos((-0.33 + 0.44 * v) * 2 * math.pi / 0.245) + 0.024 * math.exp(-((abs(a * 0.115 / HW) - 0.72) / 0.2) ** 2))
    out.append(sheet('b', grip, 8, 24, 0.004, rubber(), 0.0)); return join('Airboard', out)

snowboard(); snowscoot(); yooner(); airboard()
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB', export_yup=True, export_animations=False, export_image_format='WEBP', export_image_quality=92, export_apply=True)
print('écrit', OUT.stat().st_size)
bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'engins.blend'), compress=True)

# aperçu : blender -b --python tools/engins.py -- apercu.png
import sys
if '--' in sys.argv:
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items} else 'BLENDER_EEVEE_NEXT'; sc.render.resolution_x, sc.render.resolution_y = 1700, 900
    for name, img in (('Decor', 0), ('DecorScoot', 0), ('DecorPatin', 0), ('DecorToile', 0)):
        nt = MATS[name].node_tree; tex = next(n for n in nt.nodes if n.type == 'TEX_IMAGE'); sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tex.outputs[0], sep.inputs[0]); last = None
        for c, col in (('Red', A), ('Green', B), ('Blue', (0.9, 0.9, 0.9))):
            mix = nt.nodes.new('ShaderNodeVectorMath'); mix.operation = 'MULTIPLY_ADD'; mix.inputs[1].default_value = col; nt.links.new(sep.outputs[c], mix.inputs[0])
            if last: nt.links.new(last.outputs[0], mix.inputs[2])
            last = mix
        nt.links.new(last.outputs[0], nt.nodes['Principled BSDF'].inputs['Base Color'])
    for n, x, yaw in (('Snowboard', -1.35, 0.5), ('Snowscoot', -0.45, 0.9), ('Yooner', 0.45, 0.9), ('Airboard', 1.35, 0.6)): o = bpy.data.objects[n]; o.location.x = x; o.rotation_euler.z = yaw
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.74, 0.9, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.7
    bpy.ops.mesh.primitive_plane_add(size=20); bpy.context.object.data.materials.append(mat('Neige', (0.85, 0.88, 0.93), 0.9))
    bpy.ops.object.light_add(type='SUN', rotation=(0.8, 0.25, 0.6)); bpy.context.object.data.energy = 3.4
    bpy.ops.object.camera_add(location=(0, -3.6, 2.1)); cam = bpy.context.object; cam.rotation_euler = (Vector((0, 0, 0.22)) - cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 36; sc.camera = cam
    sc.render.filepath = sys.argv[-1]; bpy.ops.render.render(write_still=True)
