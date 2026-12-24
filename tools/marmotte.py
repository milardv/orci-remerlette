"""Marmotte des Alpes : corps sculpté en volumes fondus, squelette, trois allures et terrier.

blender -b --python-exit-code 1 --python tools/marmotte.py
Écrit public/data/marmotte.glb et tools/marmotte.blend. Mètres ; dans le script (x, avant, haut).
La longueur du pelage est rangée dans l'alpha des couleurs de sommet, lue par src/world/marmots.ts.
"""
import math
from pathlib import Path
import bpy, bmesh
import numpy as np
import openvdb
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'public/data/marmotte.glb'
FACES = 14000
HEAD, BIG = np.array((0, 0.2, 0.172)), 1.14   # la tête, sculptée à part, est agrandie autour de la nuque

# ------------------------------------------------------------ volumes
class Field:
    def __init__(self, lo, hi, step):
        self.lo, self.step = np.array(lo, float), step
        self.x, self.f, self.z = np.meshgrid(*[np.arange(a, b, step, dtype=np.float32) for a, b in zip(lo, hi)], indexing='ij', sparse=True)

def at(p):
    g = Field.__new__(Field); g.x, g.f, g.z = p[:, 0], p[:, 1], p[:, 2]; return g
def clamp(v, a=0, b=1): return np.minimum(np.maximum(v, a), b)
def ss(v, a, b): t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * t
def join(first, *rest, k=0.02):
    for d in rest:
        h = clamp(0.5 + 0.5 * (d - first) / k); first = mix(d, first, h) - k * h * (1 - h)
    return first
def cut(a, b, k=0.004): return -join(-a, b, k=k)

def ball(g, c, r, pitch=0, yaw=0):
    """Ellipsoïde ; `pitch` lève l'avant, `yaw` tourne vers +x (degrés)."""
    x, f, z = g.x - c[0], g.f - c[1], g.z - c[2]
    if yaw: s, k = math.sin(math.radians(yaw)), math.cos(math.radians(yaw)); x, f = x * k - f * s, x * s + f * k
    if pitch: s, k = math.sin(math.radians(pitch)), math.cos(math.radians(pitch)); f, z = f * k + z * s, z * k - f * s
    a = np.sqrt((x / r[0]) ** 2 + (f / r[1]) ** 2 + (z / r[2]) ** 2); b = np.sqrt((x / r[0] ** 2) ** 2 + (f / r[1] ** 2) ** 2 + (z / r[2] ** 2) ** 2)
    return a * (a - 1) / np.maximum(b, 1e-6)

def rod(g, a, b, ra, rb):
    a, b = np.array(a), np.array(b); d = b - a; x, f, z = g.x - a[0], g.f - a[1], g.z - a[2]
    t = clamp((x * d[0] + f * d[1] + z * d[2]) / (d @ d)); return np.sqrt((x - d[0] * t) ** 2 + (f - d[1] * t) ** 2 + (z - d[2] * t) ** 2) - (ra + (rb - ra) * t)

EYE = (0.0335, 0.2515, 0.2)
FRONT = [(0.054, 0.121), (0.0615, 0.129), (0.07, 0.129), (0.0775, 0.12)]
BACK = [(0.066, -0.072), (0.0735, -0.0635), (0.0815, -0.061), (0.0895, -0.065), (0.0965, -0.076)]

def head(g):
    d = join(ball(g, (0, 0.222, 0.187), (0.047, 0.056, 0.042)), ball(g, (0, 0.196, 0.172), (0.05, 0.045, 0.046)), ball(g, (0, 0.262, 0.186), (0.031, 0.05, 0.029), -9), k=0.018)
    d = join(d, ball(g, (0, 0.289, 0.175), (0.023, 0.026, 0.0185), -6), k=0.014)
    for s in (-1, 1):
        d = join(d, ball(g, (s * 0.031, 0.226, 0.17), (0.026, 0.037, 0.028)), k=0.016)              # joues
        d = join(d, ball(g, (s * 0.0105, 0.3, 0.168), (0.0115, 0.013, 0.0115)), k=0.006)              # babines
        d = join(d, ball(g, (s * 0.031, 0.248, 0.2105), (0.011, 0.016, 0.005), 4, s * 16), k=0.008) # arcade
        d = cut(d, ball(g, (s * 0.037, 0.2525, 0.2), (0.0085, 0.0095, 0.0078)), k=0.005)              # orbite
        lid = np.sqrt((np.sqrt((g.f - EYE[1]) ** 2 + (g.z - EYE[2]) ** 2) - 0.0082) ** 2 + (g.x - s * 0.0365) ** 2) - 0.0019
        d = join(d, lid, k=0.004)
        ear = cut(ball(g, (s * 0.041, 0.198, 0.2165), (0.0078, 0.0125, 0.0125), 12, s * 28), ball(g, (s * 0.0458, 0.2045, 0.218), (0.0056, 0.009, 0.0085), 12, s * 28), k=0.004)
        d = join(d, ear, k=0.007)
    d = join(d, ball(g, (0, 0.279, 0.1555), (0.0165, 0.022, 0.0095), 6), k=0.006)                      # mâchoire
    mouth = np.maximum(np.abs(g.z - 0.1615 - 0.05 * np.abs(g.x)) - 0.0011, np.maximum(0.276 - g.f, np.abs(g.x) - 0.021)); d = cut(d, mouth, k=0.0025)
    return cut(d, np.maximum(np.maximum(np.abs(g.x) - 0.0008, 0.303 - g.f), np.abs(g.z - 0.169) - 0.0065), k=0.002)  # sillon sous la truffe

def big_head(g):
    f = Field.__new__(Field); f.x, f.f, f.z = [(a - c) / BIG + c for a, c in zip((g.x, g.f, g.z), HEAD)]; return head(f) * BIG

def leg_front(g, s):
    d = join(ball(g, (s * 0.058, 0.093, 0.115), (0.033, 0.05, 0.052)), rod(g, (s * 0.066, 0.092, 0.1), (s * 0.07, 0.06, 0.057), 0.027, 0.0205), rod(g, (s * 0.07, 0.06, 0.057), (s * 0.066, 0.09, 0.02), 0.0195, 0.0125), k=0.014)
    d = join(d, ball(g, (s * 0.066, 0.105, 0.0125), (0.0158, 0.02, 0.0098)), k=0.009)
    for x, f in FRONT: d = join(d, rod(g, (s * (0.066 + (x - 0.066) * 0.6), 0.108, 0.011), (s * x, f, 0.0065), 0.0055, 0.0048), k=0.003)
    return d
def leg_back(g, s):
    d = join(ball(g, (s * 0.068, -0.122, 0.09), (0.043, 0.066, 0.064), 20), rod(g, (s * 0.078, -0.11, 0.075), (s * 0.088, -0.072, 0.054), 0.034, 0.025), rod(g, (s * 0.088, -0.072, 0.054), (s * 0.082, -0.148, 0.022), 0.0235, 0.0145), k=0.016)
    d = join(d, rod(g, (s * 0.082, -0.15, 0.014), (s * 0.0815, -0.095, 0.011), 0.0125, 0.0135), k=0.009)
    for x, f in BACK: d = join(d, rod(g, (s * (0.0815 + (x - 0.0815) * 0.65), -0.094, 0.011), (s * x, f, 0.0065), 0.0062, 0.005), k=0.003)
    return d

def body(g):
    d = join(ball(g, (0, -0.132, 0.13), (0.1, 0.106, 0.098)), ball(g, (0, -0.03, 0.117), (0.107, 0.13, 0.092)), ball(g, (0, 0.085, 0.127), (0.087, 0.096, 0.086)), k=0.05)
    d = join(d, rod(g, (0, 0.12, 0.146), (0, 0.2, 0.172), 0.073, 0.056), k=0.04)
    d = join(d, rod(g, (0, -0.2, 0.12), (0, -0.275, 0.096), 0.027, 0.02), k=0.03)
    d = join(d, rod(g, (0, -0.275, 0.096), (0, -0.335, 0.081), 0.02, 0.0195), rod(g, (0, -0.335, 0.081), (0, -0.385, 0.076), 0.0195, 0.013), k=0.008)
    for s in (-1, 1): d = join(d, leg_front(g, s), leg_back(g, s), k=0.02)
    return join(d, big_head(g), k=0.026)

def surface(shape, lo, hi, step, faces):
    g = Field(lo, hi, step); v = np.asarray(shape(g), np.float32); v = np.array(np.broadcast_to(v, (g.x.size, g.f.size, g.z.size)))
    grid = openvdb.FloatGrid(background=1.0); grid.copyFromArray(v)
    pts, tris, quads = grid.convertToPolygons(isovalue=0.0, adaptivity=0.0)
    m = bpy.data.meshes.new('brut'); m.from_pydata(pts * step + np.array(lo), [], [q[::-1] for q in quads.tolist()] + [t[::-1] for t in tris.tolist()]); m.update()
    o = bpy.data.objects.new('brut', m); bpy.context.scene.collection.objects.link(o)
    b = bmesh.new(); b.from_mesh(m); bmesh.ops.triangulate(b, faces=b.faces)
    # une seule pièce, normales dehors
    bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(m); b.free()
    return o, faces / max(1, len(m.polygons))

def decimate(o, ratio, guard=None):
    d = o.modifiers.new('alleger', 'DECIMATE'); d.ratio = min(1, ratio); d.use_collapse_triangulate = True
    if guard is not None:
        v = o.vertex_groups.new(name='garder'); p = np.array([x.co for x in o.data.vertices]); w = guard(p)
        for i, k in enumerate(w): v.add([i], float(k), 'REPLACE')
        d.vertex_group = 'garder'; d.invert_vertex_group = True; d.vertex_group_factor = 1.0
    bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.modifier_apply(modifier='alleger')
    o.vertex_groups.clear()

# ------------------------------------------------------------ couleurs
def rgb(h): c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]); return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def noise(p, scale, seed=0):
    q = p / scale + seed * 17.3; i = np.floor(q).astype(int); t = q - i; t = t * t * (3 - 2 * t); out = 0
    for c in np.ndindex(2, 2, 2):
        n = i + c; h = np.sin(n[:, 0] * 127.1 + n[:, 1] * 311.7 + n[:, 2] * 74.7) * 43758.5453; out = out + (h - np.floor(h)) * np.prod(np.where(c, t, 1 - t), axis=1)
    return out

def coat(p, n):
    """Couleur (linéaire) et longueur du poil, 0..1 pour 0..3 cm, selon l'endroit du corps."""
    p = p + ((p - HEAD) / BIG + HEAD - p) * ss(p[:, 1], 0.17, 0.2)[:, None]
    x, f, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; c = np.tile(rgb('7f694c'), (len(p), 1)); speck = noise(p, 0.007) * 0.6 + noise(p, 0.018, 3) * 0.4
    def lay(h, k): nonlocal c; c = mix(c, rgb(h), clamp(k)[:, None])
    back = ss(z + 0.25 * n[:, 2] * 0.06, 0.12, 0.178)
    lay('5a4e3f', back * 0.8); lay('372f2a', back * ss(speck, 0.45, 0.7) * 0.75)                      # dos poivré de noir
    lay('b98a4c', ss(-n[:, 2], 0.05, 0.75) * ss(0.2 - f, 0, 0.06)); lay('c89a58', ss(0.1 - z, 0, 0.05) * ss(0.075 - x, 0, 0.03) * 0.7)   # ventre roux
    lay('97794c', ss(f, 0.06, 0.14) * ss(0.19 - f, 0, 0.05) * (1 - back * 0.5) * 0.8)                      # épaules sable
    lay('92724a', ss(0.075 - z, 0, 0.04) * 0.6); lay('57493a', ss(0.017 - z, 0, 0.008) * 0.85)            # pattes, puis pieds sombres
    face = ss(f, 0.18, 0.212)
    lay('94866f', face * 0.9); lay('3b352f', face * ss(z, 0.2, 0.218) * ss(0.285 - f, 0, 0.03) * 0.9)         # calotte sombre
    lay('544a3f', ss(f, 0.225, 0.25) * ss(0.026 - x, 0, 0.014) * ss(z, 0.188, 0.2) * 0.7)                 # chanfrein
    lay('a3947c', face * ss(0.186 - z, 0, 0.022) * ss(x, 0.012, 0.03) * 0.9)                                   # joues claires
    lay('c6bca9', ss(f, 0.27, 0.298) * ss(0.188 - z, 0, 0.012) * 0.9); lay('a99c86', face * ss(0.163 - z, 0, 0.012) * 0.8)   # museau et menton
    ring = np.sqrt((f - EYE[1]) ** 2 + (z - EYE[2]) ** 2 + (x - EYE[0]) ** 2); lay('2b2521', 1 - ss(ring, 0.0095, 0.0145))
    ear = ss(z, 0.217, 0.224) * ss(x, 0.03, 0.036) * ss(0.216 - f, 0, 0.004); lay('7a6650', ear * 0.8); lay('a07f69', ear * ss(n[:, 1], 0.3, 0.8) * 0.45)
    tail = ss(-f, 0.225, 0.26); lay('6b5336', tail * 0.7); lay('241d19', ss(-f, 0.315, 0.355))
    c = c * (0.86 + 0.28 * speck)[:, None]
    long = np.full(len(p), 0.62); long = mix(long, 0.85, back * ss(0.17 - f, 0, 0.06)); long = mix(long, 0.95, tail)
    long = mix(long, 0.3, ss(0.07 - z, 0, 0.04) * (1 - tail)); long = mix(long, 0.06, ss(0.022 - z, 0, 0.008) * (1 - tail))
    long = mix(long, 0.34, face); long = mix(long, 0.55, face * ss(x, 0.03, 0.045) * ss(0.24 - f, 0, 0.02) * ss(0.2 - z, 0, 0.02))
    long = mix(long, 0.13, ss(f, 0.255, 0.285)); long = mix(long, 0.0, 1 - ss(np.sqrt(x ** 2 + (f - 0.312) ** 2 + (z - 0.178) ** 2), 0.009, 0.014)); long = mix(long, 0.1, ear); long = mix(long, 0.02, 1 - ss(ring, 0.0085, 0.017))
    return np.clip(c, 0, 1), long

def paint(o, rgba):
    a = o.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.asarray(rgba, np.float32).ravel()); o.data.color_attributes.active_color = a

MATS = {}
def material(name, color, rough):
    if name in MATS: return MATS[name]
    m = MATS[name] = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = rough
    if color: b.inputs['Base Color'].default_value = (*rgb(color), 1)
    else: v = m.node_tree.nodes.new('ShaderNodeVertexColor'); v.layer_name = 'Color'; m.node_tree.links.new(v.outputs['Color'], b.inputs['Base Color'])
    return m

def finish(o, name, mat):
    """Passe du repère du script à celui de Blender, où l'avant est -Y."""
    m = o.data; p = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', p); p = p.reshape(-1, 3); p[:, 1] *= -1; m.vertices.foreach_set('co', p.ravel()); m.flip_normals()
    m.materials.clear(); m.materials.append(mat); m.polygons.foreach_set('use_smooth', np.ones(len(m.polygons), bool)); m.update(); o.name = m.name = name; return o

def points(o): p = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', p); return p.reshape(-1, 3)
def normals(o): n = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('normal', n); return n.reshape(-1, 3)

# ------------------------------------------------------------ squelette
BONES = {  # nom : tête, queue, parent
    'racine': ((0, 0, 0), (0, 0.06, 0), None),
    'bassin': ((0, -0.15, 0.13), (0, -0.06, 0.14), 'racine'), 'dos': ((0, -0.06, 0.14), (0, 0.03, 0.143), 'bassin'), 'torse': ((0, 0.03, 0.143), (0, 0.115, 0.145), 'dos'),
    'cou': ((0, 0.115, 0.145), (0, 0.185, 0.172), 'torse'), 'tete': ((0, 0.185, 0.172), (0, 0.3, 0.178), 'cou'),
    'queue1': ((0, -0.21, 0.118), (0, -0.275, 0.096), 'bassin'), 'queue2': ((0, -0.275, 0.096), (0, -0.335, 0.081), 'queue1'), 'queue3': ((0, -0.335, 0.081), (0, -0.39, 0.075), 'queue2'),
}
for s, k in ((1, 'G'), (-1, 'D')):
    BONES |= {f'bras{k}': ((s * 0.064, 0.095, 0.108), (s * 0.07, 0.06, 0.057), 'torse'), f'avant{k}': ((s * 0.07, 0.06, 0.057), (s * 0.066, 0.092, 0.018), f'bras{k}'), f'main{k}': ((s * 0.066, 0.092, 0.018), (s * 0.066, 0.13, 0.008), f'avant{k}'),
              f'cuisse{k}': ((s * 0.07, -0.125, 0.092), (s * 0.088, -0.072, 0.054), 'bassin'), f'tibia{k}': ((s * 0.088, -0.072, 0.054), (s * 0.082, -0.15, 0.018), f'cuisse{k}'), f'pied{k}': ((s * 0.082, -0.15, 0.018), (s * 0.082, -0.065, 0.008), f'tibia{k}')}
def flip(p): return Vector((p[0], -p[1], p[2]))

def skeleton():
    a = bpy.data.armatures.new('Squelette'); o = bpy.data.objects.new('Squelette', a); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o; bpy.ops.object.mode_set(mode='EDIT')
    for n, (h, t, p) in BONES.items():
        b = a.edit_bones.new(n); b.head, b.tail = flip(h), flip(t); b.parent = a.edit_bones[p] if p else None; b.use_deform = n != 'racine'
    bpy.ops.object.mode_set(mode='OBJECT'); return o

def skin(o, rig):
    """Poids par proximité des os, lissés sur le maillage : pas de pli sec aux épaules ni aux hanches."""
    p = points(o); p[:, 1] *= -1; names = [n for n in BONES if n != 'racine']; w = np.zeros((len(p), len(names)))
    WIDE = {'bassin': 0.085, 'dos': 0.09, 'torse': 0.075, 'cou': 0.05, 'tete': 0.045}
    for i, n in enumerate(names):
        a, b = np.array(BONES[n][0]), np.array(BONES[n][1]); d = b - a; t = clamp(((p - a) @ d) / (d @ d)); r = WIDE.get(n, 0.02 if n[:5] != 'queue' else 0.024)
        if n[:6] == 'cuisse': r = 0.042
        if n[:4] == 'bras': r = 0.028
        far = np.linalg.norm(p - a - t[:, None] * d, axis=1) / r; w[:, i] = 1 / np.maximum(far, 0.25) ** 6
        side = BONES[n][0][0]
        if side: w[:, i] *= ss(p[:, 0] * np.sign(side), 0.012, 0.045)
    # la tête entière suit la tête
    skull = ss(p[:, 1], 0.185, 0.225); w /= w.sum(1, keepdims=True); w *= (1 - skull)[:, None]; w[:, names.index('tete')] += skull
    e = np.empty(len(o.data.edges) * 2, int); o.data.edges.foreach_get('vertices', e); e = e.reshape(-1, 2); deg = np.bincount(e.ravel(), minlength=len(p))[:, None]
    for _ in range(5): s = np.zeros_like(w); np.add.at(s, e[:, 0], w[e[:, 1]]); np.add.at(s, e[:, 1], w[e[:, 0]]); w = 0.5 * w + 0.5 * s / np.maximum(deg, 1)
    top = np.argsort(-w, axis=1)[:, :4]; keep = np.zeros_like(w); np.put_along_axis(keep, top, np.take_along_axis(w, top, 1), 1); keep /= keep.sum(1, keepdims=True)
    for i, n in enumerate(names):
        g = o.vertex_groups.new(name=n)
        for v in np.nonzero(keep[:, i] > 0.004)[0]: g.add([int(v)], float(keep[v, i]), 'REPLACE')
    o.parent = rig; o.modifiers.new('Squelette', 'ARMATURE').object = rig

def rigid(o, bone, rig):
    o.vertex_groups.new(name=bone).add(list(range(len(o.data.vertices))), 1, 'REPLACE'); o.parent = rig; o.modifiers.new('Squelette', 'ARMATURE').object = rig

# ------------------------------------------------------------ petites pièces
def tube(path, radii, sides=6):
    """Tube effilé le long de points (x, avant, haut)."""
    path = np.array(path, float); v, faces = [], []
    for i, (q, r) in enumerate(zip(path, radii)):
        d = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]; d /= np.linalg.norm(d); u = np.cross(d, (0, 0, 1) if abs(d[2]) < 0.9 else (0, 1, 0)); u /= np.linalg.norm(u); w = np.cross(d, u)
        v += [q + r * (math.cos(a) * u + math.sin(a) * w) for a in np.arange(sides) / sides * 2 * math.pi]
    for i in range(len(path) - 1):
        for k in range(sides): a, b = i * sides + k, i * sides + (k + 1) % sides; faces += [(a, b, b + sides), (a, b + sides, a + sides)]
    v += [path[0], path[-1]]; n = len(v)
    for k in range(sides): faces += [(n - 2, (k + 1) % sides, k), (n - 1, (len(path) - 1) * sides + k, (len(path) - 1) * sides + (k + 1) % sides)]
    return v, faces
def pieces(name, list_, mat):
    v, faces = [], []
    for a, b in list_: faces += [tuple(i + len(v) for i in t) for t in b]; v += [tuple(q) for q in a]
    m = bpy.data.meshes.new(name); m.from_pydata(v, [], faces); m.update(); o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o)
    b = bmesh.new(); b.from_mesh(m); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(m); b.free(); return finish(o, name, mat)

def details(rig):
    out = []
    for s, k in ((1, 'G'), (-1, 'D')):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=0.0088, location=(s * EYE[0], -EYE[1], EYE[2])); e = bpy.context.object; bpy.ops.object.transform_apply(); e.name = f'Oeil{k}'; e.data.materials.append(material('Oeil', '120b07', 0.06)); e.data.polygons.foreach_set('use_smooth', np.ones(len(e.data.polygons), bool)); rigid(e, 'tete', rig); out.append(e)
        for toes, bone, size in ((FRONT, f'main{k}', 1.15), (BACK, f'pied{k}', 0.95)):
            c = [tube([(s * x, f + 0.002, 0.0085), (s * x, f + 0.0065 * size, 0.0085), (s * x, f + 0.0115 * size, 0.0058), (s * x, f + 0.015 * size, 0.0012)], [0.0026, 0.0024, 0.0016, 0.0003]) for x, f in toes]
            o = pieces(f'Griffes{bone}', c, material('Griffe', '2a231e', 0.35)); rigid(o, bone, rig); out.append(o)
    # incisives orangées
    def tooth(x, top, end, fwd): return tube([(x, fwd, top), (x, fwd + 0.0022, mix(top, end, 0.45)), (x, fwd + 0.0008, end)], [0.0024, 0.0023, 0.0013], 8)
    o = pieces('Dents', [tooth(-0.0024, 0.1655, 0.1535, 0.3045), tooth(0.0024, 0.1655, 0.1535, 0.3045)], material('Dent', 'dc9d4a', 0.25)); rigid(o, 'tete', rig); out.append(o)
    # moustaches
    rng = np.random.default_rng(4); hairs = []
    for s in (-1, 1):
        for i in range(11):
            a, b = rng.uniform(-0.5, 0.45), rng.uniform(0.9, 1.35); l = rng.uniform(0.032, 0.056); q = np.array((s * (0.017 + 0.003 * rng.random()), 0.293 + rng.uniform(-0.008, 0.006), 0.1695 + rng.uniform(-0.005, 0.006))); d = np.array((s * math.sin(b), math.cos(b) - 0.25, a * 0.7)); d /= np.linalg.norm(d)
            hairs.append(tube([q, q + d * l * 0.35, q + d * l * 0.7 + (0, -0.002, -0.002), q + d * l + (0, -0.006, -0.007)], [0.00042, 0.00036, 0.00026, 0.0001], 3))
        for i in range(3): q = np.array((s * 0.03, 0.258 - i * 0.004, 0.2135)); hairs.append(tube([q, q + (s * 0.007, 0.004, 0.011), q + (s * 0.016, 0.003, 0.019)], [0.00025, 0.0002, 0.0001], 3))
    o = pieces('Moustaches', hairs, material('Moustache', '1c1815', 0.5)); rigid(o, 'tete', rig); out.append(o)
    # truffe et ses narines
    def nose(g):
        d = join(ball(g, (0, 0.3095, 0.1795), (0.0098, 0.0072, 0.0068)), ball(g, (0, 0.3125, 0.1755), (0.0055, 0.0045, 0.0055)), k=0.004)
        for s in (-1, 1): d = cut(d, ball(g, (s * 0.0052, 0.3165, 0.178), (0.0024, 0.005, 0.0017), 0, s * 25), k=0.0015)
        return d
    o, k = surface(nose, (-0.014, 0.296, 0.166), (0.014, 0.322, 0.19), 0.0006, 900); decimate(o, k); finish(o, 'Truffe', material('Truffe', '1d1716', 0.32)); rigid(o, 'tete', rig); out.append(o)
    for o in out:
        if o.vertex_groups[0].name == 'tete': enlarge(o)
    return out

def enlarge(o):
    m = o.data; p = np.empty(len(m.vertices) * 3); m.vertices.foreach_get('co', p); c = HEAD * (1, -1, 1); m.vertices.foreach_set('co', ((p.reshape(-1, 3) - c) * BIG + c).ravel()); m.update()

# ------------------------------------------------------------ allures
SPAN = {n: (np.array(BONES[n][1]) - np.array(BONES[n][0]))[1:] for n in BONES}
def turn(v, a): c, s = math.cos(a), math.sin(a); return np.array((v[0] * c - v[1] * s, v[0] * s + v[1] * c))   # a > 0 lève l'avant
def angle(v): return math.atan2(v[1], v[0])

class Pose:
    """Angles dans le plan de profil (avant, haut), absolus, puis rendus relatifs au parent."""
    def __init__(self): self.world, self.yaw, self.roll, self.lift, self.slide = {}, {}, {}, 0.0, 0.0
    def set(self, n, a): self.world[n] = math.radians(a)
    def turned(self, n): return self.world.get(n, self.turned(BONES[n][2]) if BONES[n][2] else 0.0)
    def spot(self, n):
        """Tête de l'os, dans le plan."""
        p = BONES[n][2]
        if not p: return np.array((self.slide, self.lift))
        return self.spot(p) + turn(np.array(BONES[n][0])[1:] - np.array(BONES[p][0])[1:], self.turned(p))
    def leg(self, upper, lower, foot, to, bend, pitch):
        """Amène la cheville en `to` ; `bend` : côté du genou."""
        a, b, start = SPAN[upper], SPAN[lower], self.spot(upper); la, lb = np.linalg.norm(a), np.linalg.norm(b); d = np.array(to) - start; l = min(max(np.linalg.norm(d), abs(la - lb) + 0.004), la + lb - 0.001)
        k = math.acos(clamp((la * la + l * l - lb * lb) / (2 * la * l), -1, 1)); up = angle(d) + bend * k; self.world[upper] = up - angle(a); knee = start + la * np.array((math.cos(up), math.sin(up)))
        end = start + d / np.linalg.norm(d) * l; self.world[lower] = angle(end - knee) - angle(b); self.world[foot] = math.radians(pitch)
    def key(self, rig, frame):
        for n in BONES:
            p = BONES[n][2]; a = self.turned(n) - (self.turned(p) if p else 0); a = math.atan2(math.sin(a), math.cos(a)); b = rig.pose.bones[n]; b.rotation_mode = 'QUATERNION'
            r = Matrix.Rotation(self.yaw.get(n, 0), 3, 'Z') @ Matrix.Rotation(self.roll.get(n, 0), 3, 'Y') @ Matrix.Rotation(-a, 3, 'X'); m = rig.data.bones[n].matrix_local.to_3x3(); q = (m.inverted() @ r @ m).to_quaternion()
            if frame and b.rotation_quaternion.dot(q) < 0: q.negate()
            b.rotation_quaternion = q; b.keyframe_insert('rotation_quaternion', frame=frame)
            if n == 'racine': b.location = m.inverted() @ Vector((0, -self.slide, self.lift)); b.keyframe_insert('location', frame=frame)

def wave(p, at=0.0): return math.cos(2 * math.pi * (p - at))
def stride(p, start, hold, front, rear, high, ground):
    """Pied : posé et reculant pendant `hold`, puis ramené par l'air."""
    q = (p - start) % 1
    if q < hold: return mix(front, rear, q / hold), ground, 0
    u = (q - hold) / (1 - hold); e = u * u * (3 - 2 * u); return mix(rear, front, e), ground + high * math.sin(math.pi * u) ** 0.8, u

def gallop(p):
    q = Pose(); g = wave(p, 0.66); q.lift = 0.026 + 0.017 * wave(p, 0.93); q.slide = 0.006 * wave(p, 0.4)   # g : ramassé (+), étiré (-)
    q.set('bassin', 17 * g + 3); q.set('dos', 1 * g); q.set('torse', -17 * g - 1); q.set('cou', -7 * g + 3); q.set('tete', -3 * g - 2)
    lash = wave(p, 0.85); q.set('queue1', 13 * lash - 22); q.set('queue2', 17 * wave(p, 0.97) - 30); q.set('queue3', 20 * wave(p, 0.08) - 32)
    for s, k, lag in ((1, 'G', 0.0), (-1, 'D', 0.075)):
        f, z, u = stride(p, 0.06 + lag, 0.27, 0.185, -0.02, 0.05, 0.02); q.leg(f'bras{k}', f'avant{k}', f'main{k}', (f, z), -1, -75 * math.sin(math.pi * u) * (1 - 0.35 * u) + 14 * u)
        f, z, u = stride(p, 0.53 + lag * 0.6, 0.27, -0.03, -0.27, 0.05, 0.021); q.leg(f'cuisse{k}', f'tibia{k}', f'pied{k}', (f, z), 1, -62 * math.sin(math.pi * u) * (1 - 0.5 * u) - 26 * ss(((p - 0.53 - lag * 0.6) % 1) / 0.27, 0.5, 1) * (u == 0))
    return q

def stand(q):
    for k in 'GD': q.leg(f'bras{k}', f'avant{k}', f'main{k}', (0.092, 0.018), -1, 0); q.leg(f'cuisse{k}', f'tibia{k}', f'pied{k}', (-0.15, 0.018), 1, 0)
    return q
def sniff(p):
    """À quatre pattes : respire, hume l'air, tourne un peu la tête."""
    q = Pose(); q.lift = 0.0012 * wave(p * 4); look = math.sin(2 * math.pi * p); q.set('torse', 1.5 + 0.6 * wave(p * 4)); q.set('cou', 7 + 5 * wave(p * 2, 0.2)); q.set('tete', 2 + 5 * wave(p * 2, 0.27) + 1.6 * wave(p * 10))
    q.yaw['cou'] = 0.2 * look; q.yaw['tete'] = 0.35 * look; q.set('queue1', -2 + 5 * wave(p * 2)); q.set('queue2', -5 + 7 * wave(p * 2, 0.1)); q.yaw['queue1'] = 0.14 * math.sin(4 * math.pi * p); return stand(q)
def watch(p, call=0.0):
    """Debout sur l'arrière-train, pattes sur le ventre : le guet. `call` : museau levé pour siffler."""
    q = Pose(); b = wave(p * 3); q.lift, q.slide = -0.047, 0.05; q.set('bassin', 66); q.set('dos', 79 + 0.6 * b); q.set('torse', 85 + 1.2 * b); q.set('cou', 62); q.set('tete', 1 + 18 * call + 1.5 * wave(p * 9))
    a = 2 * math.pi * p; look = 0.62 * math.tanh(2.4 * math.sin(a)) * (1 - call); q.yaw['cou'] = look * 0.45; q.yaw['tete'] = look; q.set('queue1', 14); q.set('queue2', 6); q.set('queue3', 2); q.yaw['queue1'] = 0.12 * math.sin(2 * a)
    for s, k in ((1, 'G'), (-1, 'D')):
        q.leg(f'cuisse{k}', f'tibia{k}', f'pied{k}', (-0.15 + 0.05, 0.018), 1, 0); c = q.spot(f'bras{k}'); q.leg(f'bras{k}', f'avant{k}', f'main{k}', (c[0] + 0.062, c[1] - 0.03 + 0.002 * b), -1, -72); q.roll[f'bras{k}'] = s * 0.55
    return q

def clips(rig):
    bpy.context.scene.render.fps = 60; rig.animation_data_create(); jobs = (('Course', 20, gallop), ('Arret', 240, sniff), ('Guet', 300, watch), ('Sifflet', 36, lambda p: watch(p, math.sin(math.pi * clamp(p * 1.0)) ** 0.7)))
    for name, count, make in jobs:
        a = bpy.data.actions.new(name); rig.animation_data.action = a; step = 1 if count < 40 else 6
        for f in range(0, count + 1, step): make(f / count).key(rig, f)
        rig.animation_data.action = None; t = rig.animation_data.nla_tracks.new(); t.name = name; t.strips.new(name, 0, a).name = name; t.mute = True
    for t in rig.animation_data.nla_tracks: t.mute = False

# ------------------------------------------------------------ terrier
def burrow():
    """Butte de neige et de terre rejetée. Le fond du trou reste au-dessus du sol du jeu, qui n'est pas percé."""
    def mound(g):
        x = g.x / 1.1; r = np.sqrt(x ** 2 + g.f ** 2); a = np.arctan2(g.f, x); lump = 0.014 * np.sin(a * 7 + 2) * np.sin(g.x * 23) + 0.012 * np.sin(a * 5 + 1) + 0.006 * np.sin(g.f * 60 + g.x * 47)
        top = 0.2 * np.exp(-((r - 0.27) / 0.13) ** 2) * (1 + 0.28 * np.sin(-a)) + 0.075 * (1 - ss(r, 0.1, 0.3)) + lump * (1 - ss(r, 0.4, 0.6)) - 0.22 * ss(r, 0.42, 0.74)
        spill = 0.07 * np.exp(-((x / 0.2) ** 2 + ((g.f - 0.42) / 0.2) ** 2)); return np.maximum((g.z - top - spill) * 0.6, np.maximum(-0.17 - g.z, r - 0.74))
    o, k = surface(mound, (-0.86, -0.78, -0.2), (0.86, 0.78, 0.36), 0.011, 3600); decimate(o, k); p, n = points(o), normals(o); x = p[:, 0] / 1.1; r = np.sqrt(x ** 2 + p[:, 1] ** 2)
    speck = noise(p, 0.03) * 0.6 + noise(p, 0.012, 2) * 0.4; hole = 1 - ss(r + 0.03 * speck, 0.17, 0.25)
    spill = np.exp(-((x / 0.24) ** 2 + ((p[:, 1] - 0.4) / 0.26) ** 2)); dirt = clamp(np.maximum(hole, ss(spill * 0.9 + (speck - 0.5) * 0.9, 0.35, 0.6)) + 0.5 * ss(speck, 0.62, 0.75) * ss(0.42 - r, 0, 0.1))
    earth = mix(np.tile(rgb('5d4632'), (len(p), 1)), rgb('3a2a1e'), speck[:, None]); c = mix(np.tile(rgb('eef4fb'), (len(p), 1)), earth, dirt[:, None]) * (1 - 0.93 * (1 - ss(r, 0.1, 0.22)))[:, None]
    paint(o, np.c_[c, np.ones(len(p))]); return finish(o, 'Terrier', material('Neige', None, 0.9))

# ------------------------------------------------------------ assemblage
def fur_uv(o):
    """Dépliage à échelle constante : une unité vaut 4 cm de peau."""
    bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(70), island_margin=0.0); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    m = o.data; uv = np.empty(len(m.loops) * 2, np.float32); m.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); t = uv[: len(uv) // 3 * 3].reshape(-1, 3, 2); e, f = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]; flat = np.abs(e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0]).sum() / 2; area = sum(p.area for p in m.polygons)
    m.uv_layers.active.data.foreach_set('uv', (uv * math.sqrt(area / flat) / 0.04).ravel())

def build():
    bpy.ops.wm.read_factory_settings(use_empty=True); rig = skeleton()
    o, k = surface(body, (-0.135, -0.42, -0.006), (0.135, 0.33, 0.25), 0.0021, FACES)
    # la tête et les pattes gardent plus de facettes que le dos
    decimate(o, k, lambda p: np.maximum(ss(p[:, 1], 0.17, 0.24), 0.75 * ss(0.035 - p[:, 2], 0, 0.02)) * 0.9)
    p, n = points(o), normals(o); c, long = coat(p, n); paint(o, np.c_[c, long]); finish(o, 'Corps', material('Pelage', None, 0.85)); fur_uv(o); skin(o, rig)
    details(rig); clips(rig); hole = burrow(); return rig, hole

rig, hole = build()
for t in rig.animation_data.nla_tracks: t.mute = False
for a in [m for m in bpy.data.objects if m.type == 'MESH']: print(a.name, len(a.data.polygons))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB', export_yup=True, export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_skins=True, export_def_bones=False, export_optimize_animation_size=True)
print('écrit', OUT.stat().st_size)
bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'marmotte.blend'), compress=True)
