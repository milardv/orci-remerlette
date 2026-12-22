"""Restaurant d'altitude de Rocherousse : chalet, terrasse, mobilier et clients.

Repère local : x le long de la façade (nord -> sud, le soleil est en +x), y depuis le plancher,
z vers l'ouest (façade et piste). La position dans le domaine est appliquée par src/world/chalet.ts.
"""
import bpy, json, random
import numpy as np
from math import sin, cos, atan2, pi, hypot, sqrt
from pathlib import Path

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
rng = random.Random(2280)

materials = {}
for name in ['bardage', 'poutre', 'pierre', 'vitre', 'neige', 'uni', 'lumiere', 'kit', 'feu']:
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    attr = m.node_tree.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Teinte'
    m.node_tree.links.new(attr.outputs[0], m.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
    materials[name] = m

parts = {}      # matière -> (sommets, faces, couleurs, uv, lissage)
solids, floors, kit, placements = [], [], {}, {}


def rgb(c):
    return [int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)] + [1]


def face(mat, c, points, uv=None, smooth=False):
    V, F, C, U, S = parts.setdefault(mat, ([], [], [], [], []))
    F.append(tuple(range(len(V), len(V) + len(points))))
    V.extend((x, -z, y) for x, y, z in points)
    C.extend([rgb(c)] * len(points))
    U.extend(uv or [(0, 0)] * len(points))
    S.append(smooth)


def mesh(mat, points, faces, colors, uv=None, smooth=True):
    V, F, C, U, S = parts.setdefault(mat, ([], [], [], [], []))
    base = len(V)
    V.extend((x, -z, y) for x, y, z in points)
    F.extend(tuple(base + i for i in f) for f in faces)
    C.extend([rgb(colors)] * len(points) if isinstance(colors, str) else colors)
    U.extend(uv or [(0, 0)] * len(points))
    S.extend([smooth] * len(faces))


def block(x0, z0, x1, z1):
    """Obstacle haut : arrête aussi la caméra."""
    solids.append([x0, z0, x1, z1, 1])


def finish(name):
    obj_mesh = bpy.data.meshes.new(name)
    V, F, C, U, M, S = [], [], [], [], [], []
    for k, (mat, (v, f, c, u, s)) in enumerate(parts.items()):
        F.extend(tuple(len(V) + i for i in q) for q in f)
        V += v; C += c; U += u; S += s
        M += [k] * len(f)
        obj_mesh.materials.append(materials[mat])
    obj_mesh.from_pydata(V, [], F)
    layer = obj_mesh.color_attributes.new(name='Teinte', type='BYTE_COLOR', domain='POINT')
    layer.data.foreach_set('color_srgb', np.array(C, dtype=np.float32).ravel())
    obj_mesh.color_attributes.active_color = layer
    uv = obj_mesh.uv_layers.new(name='UV')
    loops = np.zeros(len(obj_mesh.loops), dtype=np.int32)
    obj_mesh.loops.foreach_get('vertex_index', loops)
    uv.data.foreach_set('uv', np.array(U, dtype=np.float32)[loops].ravel())
    obj_mesh.polygons.foreach_set('material_index', M)
    obj_mesh.polygons.foreach_set('use_smooth', S)
    obj_mesh.validate()
    obj = bpy.data.objects.new(name, obj_mesh)
    bpy.context.collection.objects.link(obj)
    parts.clear()
    return obj


def unit(a):
    a = np.array(a, float)
    return a / (np.linalg.norm(a) or 1)


def beam(mat, c, p, q, w, h, up=(0, 1, 0)):
    """Pièce de section w × h entre deux points, fil du bois dans la longueur."""
    p, q = np.array(p, float), np.array(q, float)
    n = float(np.linalg.norm(q - p))
    d = unit(q - p)
    if abs(np.dot(d, up)) > .99: up = (1, 0, 0)
    s = unit(np.cross(d, up))
    t = np.cross(s, d)
    shift = rng.random() * 40
    corner = lambda e, a, b: tuple(e + s * a * w / 2 + t * b * h / 2)
    ring = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    for k in range(4):
        (a0, b0), (a1, b1) = ring[k], ring[(k + 1) % 4]
        size = w if k % 2 == 0 else h
        face(mat, c, [corner(p, a0, b0), corner(q, a0, b0), corner(q, a1, b1), corner(p, a1, b1)],
             [(shift, 0), (shift, n), (shift + size, n), (shift + size, 0)])
    ends = [(shift, 0), (shift + w, 0), (shift + w, h), (shift, h)]
    face(mat, c, [corner(p, *r) for r in ring], ends)
    face(mat, c, [corner(q, *r) for r in reversed(ring)], ends)


def box(mat, c, x, y, z, w, h, d, solid=False):
    """Boîte centrée en x, z et posée à la hauteur y."""
    if solid: solids.append([round(v, 3) for v in (x - w / 2, z - d / 2, x + w / 2, z + d / 2)])
    if max(w, h, d) == h: beam(mat, c, (x, y, z), (x, y + h, z), d, w, (1, 0, 0))
    elif w >= d: beam(mat, c, (x - w / 2, y + h / 2, z), (x + w / 2, y + h / 2, z), d, h)
    else: beam(mat, c, (x, y + h / 2, z - d / 2), (x, y + h / 2, z + d / 2), w, h)


def tube(mat, c, points, radii, segments=10, mask=0, flat=1.0, side=(1, 0, 0), smooth=True):
    """Volume lofté le long d'une ligne ; flat aplatit la section dans l'axe perpendiculaire à side."""
    P = [np.array(p, float) for p in points]
    V, F, C = [], [], []
    for i, p in enumerate(P):
        d = unit(P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)])
        a = np.array(side, float)
        a = unit(a - d * np.dot(a, d)) if abs(np.dot(unit(side), d)) < .98 else unit(np.cross(d, (0, 1, .01)))
        b = np.cross(d, a)
        r = radii[i]
        ra, rb = r if isinstance(r, tuple) else (r, r * flat)
        for k in range(segments):
            t = 2 * pi * k / segments
            V.append(tuple(p + a * cos(t) * ra + b * sin(t) * rb))
            C.append(rgb(c[i] if isinstance(c, list) else c))
    n = segments
    for i in range(len(P) - 1):
        for k in range(n):
            F.append((i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k))
    F.append(tuple(reversed(range(n))))
    F.append(tuple(range((len(P) - 1) * n, len(P) * n)))
    mesh(mat, V, F, C, [(mask, 0)] * len(V), smooth)


def ball(mat, c, x, y, z, rx, ry, rz, segments=12, rings=7, mask=0):
    pts, rad = [], []
    for i in range(rings + 1):
        t = pi * i / rings
        pts.append((x, y - cos(t) * ry, z))
        rad.append((max(.002, sin(t) * rx), max(.002, sin(t) * rz)))
    tube(mat, c, pts, rad, segments, mask)


# ------------------------------------------------------------------ toiture
clap, larch, dark, deck, pine = 'a98f74', '8f5426', '4a2d1b', '93836f', 'bd8a50'
grey, iron, snow = '8d8578', '2d3338', 'f6f9ff'
WEST, EAST = 7.8, -9.8          # façades du corps principal
HALL_W, HALL_E = 7.8, -12.6     # façades de la salle
D1 = (-18.6, -1.9, -10.6, 9.3)  # débords de toit : x0, x1, z0, z1
D2 = (-2.0, 9.5, -13.5, 10.6)


def roof(x, z):
    main = min(6.4 - .34 * abs(z + 1), 2.5 + .45 * (x + 18.4)) - .5 * max(0, x + 2)
    left = 5.2 - (.34 * (-10.4 - x) if x < -10.4 else .55 * (x + 10.4)) if z > -1 else 0
    hall = 6.3 - (.39 * (6 - x) if x < 6 else .9 * (x - 6)) if x > -2.2 else 0
    return max(main, left, hall)


def inside(x, z, m=0):
    return any(a - m <= x <= b + m and c - m <= z <= d + m for a, b, c, d in (D1, D2))


def border(x, z):
    """Distance au bord du toit, positive à l'intérieur."""
    each = [min(x - a, b - x, z - c, d - z) for a, b, c, d in (D1, D2)]
    if min(each) > -.15 or (-3 < x < -1 and D1[2] < z < D1[3]): return max(max(each), min(z - D1[2], D1[3] - z))
    return max(each)


def smooth_noise(size, seed, step):
    gen = np.random.default_rng(seed)
    grid = gen.random((size // step + 3, size // step + 3))
    at = np.arange(size) / step
    i = at.astype(int)
    f = at - i
    f = f * f * (3 - 2 * f)
    rows = grid[i][:, i] * (1 - f) + grid[i][:, i + 1] * f
    rows1 = grid[i + 1][:, i] * (1 - f) + grid[i + 1][:, i + 1] * f
    return rows * (1 - f[:, None]) + rows1 * f[:, None]


noise_a, noise_b, noise_c = smooth_noise(512, 5, 14), smooth_noise(512, 6, 5), smooth_noise(512, 9, 30)


def sheet(mat, c, xs, zs, keep, height, uv=None, flip=False, skirt=None):
    """Nappe sur une grille : ne garde que les mailles demandées, avec une jupe au bord."""
    index, V, F = {}, [], []

    def vertex(i, j, low=False):
        key = (i, j, low)
        if key not in index:
            index[key] = len(V)
            y = height(xs[i], zs[j])
            V.append((xs[i], skirt(xs[i], zs[j]) if low else y, zs[j]))
        return index[key]
    cells = {(i, j) for i in range(len(xs) - 1) for j in range(len(zs) - 1)
             if keep((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2)}
    for i, j in cells:
        q = [vertex(i, j), vertex(i, j + 1), vertex(i + 1, j + 1), vertex(i + 1, j)]
        F.append(tuple(reversed(q)) if flip else tuple(q))
        if skirt:
            for (di, dj), (a, b) in {(-1, 0): ((i, j), (i, j + 1)), (0, 1): ((i, j + 1), (i + 1, j + 1)),
                                     (1, 0): ((i + 1, j + 1), (i + 1, j)), (0, -1): ((i + 1, j), (i, j))}.items():
                if (i + di, j + dj) not in cells:
                    F.append((vertex(*a), vertex(*a, True), vertex(*b, True), vertex(*b)))
    mesh(mat, V, F, c, [uv(x, z) if uv else (x, z) for x, y, z in V])


def lines(a, b, step, extra=()):
    base = list(np.arange(a, b, step)) + [b]
    values = sorted(set(round(float(v), 3) for v in base + list(extra)))
    out = [values[0]]
    for v in values[1:]:
        if v - out[-1] > step * .3 or v in extra:
            if v in extra and v - out[-1] <= step * .3 and out[-1] not in extra: out.pop()
            out.append(v)
    if out[-1] != values[-1]:            # toujours finir pile au bord
        if out[-1] not in extra and len(out) > 1: out.pop()
        out.append(values[-1])
    return out


GROW = .16
xs = lines(-18.6 - GROW, 9.5 + GROW, .28, (-2.0 - GROW,))
zs = lines(-13.5 - GROW, 10.6 + GROW, .28, (-10.6 - GROW, 9.3 + GROW))


def blurred(x, z):
    """Creux et faîtages arrondis par le vent."""
    total = weight = 0
    for dx in (-.9, -.45, 0, .45, .9):
        for dz in (-.9, -.45, 0, .45, .9):
            px, pz = min(9.5, max(-18.6, x + dx)), min(10.6, max(-13.5, z + dz))
            w = 1.6 - abs(dx) * .5 - abs(dz) * .5
            total += roof(px, pz) * w
            weight += w
    return max(total / weight, roof(x, z) - .12)


def snow_top(x, z):
    d = max(0, border(x, z) + GROW)
    edge = sqrt(1 - (1 - min(d / .62, 1)) ** 2)
    i, j = int((x + 20) * 12) % 512, int((z + 16) * 12) % 512
    lumps = .34 * noise_c[i, j] + .16 * noise_a[i, j] + .04 * noise_b[i, j]
    return blurred(x, z) * edge + roof(x, z) * (1 - edge) + .1 + (.38 + lumps) * edge


sheet('neige', snow, xs, zs, lambda x, z: inside(x, z, GROW), snow_top, skirt=lambda x, z: roof(x, z) - .08)
wx, wz = lines(-18.6, 9.5, .7, (-10.4, 6, -2.0)), lines(-13.5, 10.6, .7, (-10.6, 9.3, -1))
plank = lambda x, z: (x, z) if x > -2 else (z, x)
sheet('bardage', '9c6a3c', wx, wz, inside, lambda x, z: roof(x, z) - .2, plank, flip=True)
sheet('uni', '4b3a2e', wx, wz, inside, lambda x, z: roof(x, z), plank, skirt=lambda x, z: roof(x, z) - .2)


def rake(points, w=.09, h=.34):
    for p, q in zip(points, points[1:]):
        beam('poutre', '6d452a', p, q, w, h)


edge = lambda pts, dy=-.14: [(x, roof(min(9.5, max(-18.6, x)), z) + dy, z) for x, z in pts]
rake(edge([(-18.6, 9.34), (-10.4, 9.34), (-6.2, 9.34), (-1.9, 9.34)]))
rake(edge([(-2.0, 10.64), (6, 10.64), (9.55, 10.64)]))
rake(edge([(-2.0, -13.54), (6, -13.54), (9.55, -13.54)]))
rake(edge([(-18.6, -10.64), (-13, -10.64), (-2, -10.64)]))
for x, z0, z1 in ((-18.64, -10.6, 9.3), (9.54, -13.5, 10.6)):
    rake(edge([(x, z0), (x, z1)]))
for i in range(46):                      # glaçons sous la galerie et l'égout sud
    south = i % 3 == 0
    x, z = (9.62, rng.uniform(-13, 10)) if south else (rng.uniform(-6, -2), 9.42)
    n = rng.uniform(.12, .55)
    y = roof(min(x, 9.5), z) - .1
    tube('neige', 'dcebfb', [(x, y, z), (x, y - n * .5, z), (x, y - n, z)], [.035, .02, .003], 5)
# gouttière sud et sa descente, chapeau inox de la cuisine
beam('uni', '5a4336', (9.68, 2.98, -13.4), (9.68, 2.98, 10.5), .15, .12)
tube('uni', 'b9c0c4', [(-.8, 6, -1), (-.8, 7.35, -1)], [.3, .3], 14)
tube('uni', '9fa8ad', [(-.8, 7.4, -1), (-.8, 7.52, -1), (-.8, 7.8, -1), (-.8, 7.92, -1)], [.48, .46, .2, .05], 14)


# ------------------------------------------------------------------ murs
def wall(axis, at, a, b, openings=(), out=larch, inn=pine, sign=1, mat='bardage', thick=.24, top=None, base=-.25, solid=True):
    """Mur droit : axis 'x' (z constant) ou 'z' (x constant) ; ouvertures (u0, u1, y0, y1)."""
    us = lines(a, b, .8, [u for o in openings for u in o[:2]] + [u for u in (-10.4, 6, -6.2) if a < u < b and axis == 'x'])
    half = thick / 2
    pos = lambda u, y, s: (u, y, at + s * half) if axis == 'x' else (at + s * half, y, u)
    high = lambda u: (top if top is not None else (roof(u, at) if axis == 'x' else roof(at, u)) - .18)
    turn = 1 if axis == 'x' else -1

    def quad(p, s, c):
        uv = [(q[1], q[0] if axis == 'x' else q[2]) for q in p]
        face(mat, c, p if s * turn > 0 else p[::-1], uv if s * turn > 0 else uv[::-1])
    for u0, u1 in zip(us, us[1:]):
        m = (u0 + u1) / 2
        cuts = sorted((o[2], o[3]) for o in openings if o[0] < m < o[1])
        low = base
        spans = []
        for y0, y1 in cuts:
            if y0 > low: spans.append((low, y0))
            low = y1
        spans.append((low, None))
        for y0, y1 in spans:
            t0, t1 = (y1, y1) if y1 is not None else (high(u0), high(u1))
            for s, c in ((sign, out), (-sign, inn)):
                quad([pos(u0, y0, s), pos(u1, y0, s), pos(u1, t1, s), pos(u0, t0, s)], s, c)
    for u, s in ((a, -1), (b, 1)):       # about des murs
        q = [pos(u, base, -1), pos(u, base, 1), pos(u, high(u), 1), pos(u, high(u), -1)]
        face('uni', dark, q if s * turn < 0 else q[::-1])
    for u0, u1, y0, y1 in openings:      # tableaux
        for p, q in (((u0, y0), (u0, y1)), ((u1, y1), (u1, y0)), ((u0, y1), (u1, y1)), ((u1, y0), (u0, y0))):
            pts = [pos(*p, -1), pos(*q, -1), pos(*q, 1), pos(*p, 1)]
            face('uni', dark, pts if turn < 0 else pts[::-1])
    if solid:
        doors = sorted((o[0], o[1]) for o in openings if o[2] <= .01)
        u = a
        for d0, d1 in doors + [(b, b)]:
            if d0 - u > .05:
                block(*((u, at - half, d0, at + half) if axis == 'x' else (at - half, u, at + half, d0)))
            u = d1


def window(axis, at, u0, u1, y0, y1, panes=2, bars=0, frame=dark):
    """Châssis vitré dans une ouverture."""
    put = lambda u, y, o=0: (u, y, at + o) if axis == 'x' else (at + o, y, u)
    w = .075
    for u in np.linspace(u0 + w / 2, u1 - w / 2, panes + 1):
        beam('poutre', frame, put(u, y0), put(u, y1), .11, w, (1, 0, 0) if axis == 'x' else (0, 0, 1))
    for y in [y0 + w / 2, y1 - w / 2] + [y0 + (y1 - y0) * (k + 1) / (bars + 1) for k in range(bars)]:
        beam('poutre', frame, put(u0, y), put(u1, y), .1, w)
    glass = [put(u0, y0), put(u1, y0), put(u1, y1), put(u0, y1)]
    face('vitre', 'dfeaf2', glass)


# façade ouest, corps nord : bardage gris délavé et poteaux
wall('x', WEST, -18, -12.3, [(-13.7, -12.8, .95, 1.75)], clap, clap)
window('x', WEST, -13.7, -12.8, .95, 1.75, 2)
for x in (-17.9, -16.1, -14.35, -12.45):
    box('poutre', dark, x, -.3, WEST + .2, .16, roof(x, 7.9) - .05, .18)
# entrée en retrait sous le pignon
wall('x', 6.3, -12.3, -8.9, [(-11.75, -9.85, 0, 2.2)], '6b3f22', pine)
wall('z', -12.3, 6.3, 7.9, (), '6b3f22', '6b3f22', -1)
for s, x in ((1, -11.75), (-1, -9.85)):  # deux vantaux ouverts vers l'intérieur
    beam('poutre', '5a3219', (x, 1.09, 6.2), (x + s * .12, 1.09, 5.3), .06, 2.16)
    solids.append([x - .08, 5.35, x + .1, 6.3])
box('poutre', dark, -10.8, 2.2, 6.32, 2.2, .2, .34)
# mur de pierre et cheminée
wall('x', WEST - .1, -8.9, -5.6, (), grey, grey, mat='pierre', thick=.6)
wall('z', -8.75, 6.3, 7.5, (), grey, grey, -1, 'pierre', .3)
box('pierre', grey, -8.0, 3.2, 6.75, 1.6, 3.9, 1.45)
for sx in (-1, 0, 1):
    for sz in (-1, 1):
        box('pierre', grey, -8 + sx * .6, 7.1, 6.75 + sz * .56, .26, .34, .24)
box('uni', '211d1b', -8, 7.08, 6.75, 1.1, .34, .9)
box('uni', '7b746a', -8, 7.42, 6.75, 1.95, .16, 1.8)
sheet('neige', snow, lines(-9, -7, .18), lines(5.83, 7.67, .18), lambda x, z: True,
      lambda x, z: 7.58 + .3 * sqrt(max(0, 1 - max(abs(x + 8) / 1.0, abs(z - 6.75) / .92) ** 4)), skirt=lambda x, z: 7.56)
# galerie vitrée puis salle, avec la fenêtre oblique, les portes et l'oculus des photos
gallery = [(-5.2, -3.9, .75, 2.2), (-3.7, -2.4, .75, 2.2)]
hall = [(-1.4, .35, .5, 2.2), (1.05, 4.75, 0, 2.35), (6.15, 7.75, .7, 2.3)]
wall('x', WEST, -5.6, -2, gallery)
wall('x', WEST, -2, 9, hall)
for u0, u1, y0, y1 in gallery: window('x', WEST, u0, u1, y0, y1, 2)
window('x', WEST, -1.4, .35, .5, 2.2, 1)
for z, c in ((WEST + .1, larch), (WEST - .1, pine)):
    tri = [(-1.4, .5, z), (-1.4, 2.2, z), (.0, 2.2, z)]
    face('bardage', c, tri[::-1] if z > WEST else tri, [(p[1], p[0]) for p in (tri[::-1] if z > WEST else tri)])
beam('poutre', dark, (-1.4, .5, WEST), (.0, 2.2, WEST), .2, .1)
window('x', WEST, 1.05, 2.1, 0, 2.35, 1)
window('x', WEST, 3.9, 4.75, 0, 2.35, 1)
beam('poutre', dark, (1.05, 2.4, WEST), (4.75, 2.4, WEST), .3, .12)
block(1.05, 7.68, 2.1, 7.92)
block(3.9, 7.68, 4.75, 7.92)


def leaf(hinge, tip):
    """Vantail vitré entrouvert."""
    (x0, z0), (x1, z1) = hinge, tip
    for y in (.1, .85, 2.2): beam('poutre', dark, (x0, y, z0), (x1, y, z1), .06, .12)
    for x, z in (hinge, tip): beam('poutre', dark, (x, .04, z), (x, 2.26, z), .06, .09)
    face('vitre', 'dfeaf2', [(x0, .1, z0), (x1, .1, z1), (x1, 2.2, z1), (x0, 2.2, z0)])
    n = 3
    for k in range(n):
        t0, t1 = k / n, (k + 1) / n
        solids.append([min(x0, x1) - .04 if abs(x1 - x0) < .3 else x0 + (x1 - x0) * t0, min(z0 + (z1 - z0) * t0, z0 + (z1 - z0) * t1) - .02,
                       max(x0, x1) + .04 if abs(x1 - x0) < .3 else x0 + (x1 - x0) * t1, max(z0 + (z1 - z0) * t0, z0 + (z1 - z0) * t1) + .02])


leaf((2.12, 7.7), (2.22, 6.8))
leaf((3.88, 7.7), (3.78, 6.8))
cx, cy, r0 = 6.95, 1.5, .8                # oculus
for z, s, c in ((WEST + .13, 1, larch), (WEST - .13, -1, pine)):
    for k in range(32):
        t0, t1 = 2 * pi * k / 32, 2 * pi * (k + 1) / 32

        def rim(t, square):
            m = r0 / max(abs(cos(t)), abs(sin(t))) if square else r0 * .86
            return cx + cos(t) * m, cy + sin(t) * m, z
        q = [rim(t0, False), rim(t0, True), rim(t1, True), rim(t1, False)]
        face('bardage', c, q if s > 0 else q[::-1], [(p[1], p[0]) for p in (q if s > 0 else q[::-1])])
ring = [(cx + cos(t) * .7, cy + sin(t) * .7, WEST) for t in np.linspace(0, 2 * pi, 33)]
for p, q in zip(ring, ring[1:]): beam('poutre', '5b3015', p, q, .34, .11, (0, 0, 1))
face('vitre', 'dfeaf2', ring[:-1])
# façade sud, sur la terrasse
south = [(-11.4, -8.4, .6, 2.4), (-7, -3, .6, 2.4), (-1.3, 1.3, 0, 2.35), (2.6, 6.6, .6, 2.4)]
wall('z', 9, HALL_E, HALL_W, south)
for u0, u1, y0, y1 in south:
    if y0: window('z', 9, u0, u1, y0, y1, 3 if u1 - u0 > 3.5 else 2)
beam('poutre', dark, (9, 2.4, -1.35), (9, 2.4, 1.35), .3, .12)
leaf((8.9, -1.28), (8.0, -1.42))
leaf((8.9, 1.28), (8.0, 1.42))
# façades est et nord, cloison de la cuisine
east = [(-.4, 2.2, .7, 2.4), (3.6, 6.2, .7, 2.4)]
wall('x', HALL_E, -2, 9, east, sign=-1)
for u0, u1, y0, y1 in east: window('x', HALL_E, u0, u1, y0, y1, 2)
wall('z', -2, HALL_E, EAST + .12, (), sign=-1)
back = [(-10, -7.4, .9, 2.3), (-6, -3.4, .9, 2.3)]
wall('x', EAST, -18, -2, back, sign=-1)
for u0, u1, y0, y1 in back: window('x', EAST, u0, u1, y0, y1, 2)
wall('z', -18, EAST, WEST, (), clap, clap, -1)
wall('z', -12.3, EAST, 6.3, (), pine, pine, 1)
# soubassement
for x0, x1, z0, z1 in ((-18.05, -2, EAST - .05, WEST + .05), (-2, 9.05, HALL_E - .05, HALL_W + .05)):
    for (ax, az), (bx, bz) in (((x0, z1), (x1, z1)), ((x1, z1), (x1, z0)), ((x1, z0), (x0, z0)), ((x0, z0), (x0, z1))):
        n = hypot(bx - ax, bz - az)
        face('pierre', '7d766b', [(ax, -4, az), (bx, -4, bz), (bx, -.2, bz), (ax, -.2, az)], [(-4, 0), (-4, n), (-.2, n), (-.2, 0)])

# charpente du pignon ouest (photos : poteaux, entrait, contrefiches)
F = 10.15
post = lambda x, y0, y1, w=.24: box('poutre', '6b3f22', x, y0, F, w, y1 - y0, w)
for x in (-1.85, 9.2): post(x, -.2, roof(x, F) - .2)
for x in (2.06, 5.88): post(x, -.2, roof(x, F) - .2, .27)
for x, y0 in ((.1, 2.45), (4.05, 2.4), (7.65, 2.45)): post(x, y0, roof(x, F) - .2, .235)
beam('poutre', '8a552d', (-2, 2.78, F), (9.3, 2.78, F), .2, .38)
beam('poutre', '8a552d', (-6.4, 2.5, 9.05), (-1.9, 2.5, 9.05), .18, .3)
for p, q in (((2.2, 4.25), (3.95, 3.05)), ((5.75, 4.6), (4.15, 3.05)), ((.8, 3.75), (1.95, 3.1)), ((7.55, 3.75), (6.0, 3.1)),
             ((-1.75, 1.75), (-.9, 2.6)), ((9.1, 1.75), (8.3, 2.6))):
    beam('poutre', '6b3f22', (*p, F), (*q, F), .13, .2)
box('poutre', '6b3f22', -5.9, -.2, 9.05, .22, 2.55, .22)
beam('poutre', '6b3f22', (-5.8, 1.7, 9.05), (-5.1, 2.4, 9.05), .12, .17)
for x, z in ((-1.85, F), (2.06, F), (5.88, F), (9.2, F), (-5.9, 9.05)): solids.append([x - .15, z - .15, x + .15, z + .15])
for x in (.1, 2.06, 4.05, 6, 7.65):       # pannes en débord
    y = roof(x, 9) - .36
    beam('poutre', '5f371d', (x, y, 7.8), (x, y, 10.55), .2, .3)
    beam('poutre', '5f371d', (x, y, HALL_E), (x, y, -13.45), .2, .3)
for x in np.arange(-17.5, -6, 1.45):
    if x < -12.3 or x > -8.9: beam('poutre', '5f371d', (x, roof(x, 9) - .3, 7.8), (x, roof(x, 9) - .3, 9.28), .14, .2)

# fermes de la salle, visibles de l'intérieur
for z in (-9.2, -4.6, 0, 4.4):
    for x0, x1 in ((-1.9, 6), (6, 8.9)):
        y0, y1 = (6.3 - (.39 * (6 - x) if x < 6 else .9 * (x - 6)) - .36 for x in (x0, x1))
        beam('poutre', '7c4d2a', (x0, y0, z), (x1, y1, z), .2, .3)
    beam('poutre', '7c4d2a', (-1.95, 2.95, z), (8.9, 2.95, z), .2, .28)
    box('poutre', '7c4d2a', 6, 3, z, .2, 2.95, .2)
    beam('poutre', '7c4d2a', (2.4, 3.05, z), (5.9, 4.9, z), .15, .2)
    if z != 0:
        box('poutre', '6b3f22', -1.95, 0, z, .28, 3, .28, True)
beam('poutre', '7c4d2a', (-1.95, 3, HALL_E), (-1.95, 3, HALL_W), .26, .3)
for x in (-9.6, -5.8):
    for z0, z1 in ((-9.7, -1), (-1, 7.6)):
        beam('poutre', '7c4d2a', (x, roof(x, z0) - .36, z0), (x, roof(x, z1) - .36, z1), .18, .28)

# planchers
floors.append([-12.3, EAST, -2, 7.9])
floors.append([-2, HALL_E, 9.1, 7.9])
face('bardage', 'a87b4e', [(-12.3, 0, 7.8), (-2, 0, 7.8), (-2, 0, EAST), (-12.3, 0, EAST)], [(7.8, -12.3), (7.8, -2), (EAST, -2), (EAST, -12.3)])
face('bardage', 'a87b4e', [(-2, 0, 7.8), (9, 0, 7.8), (9, 0, HALL_E), (-2, 0, HALL_E)], [(7.8, -2), (7.8, 9), (HALL_E, 9), (HALL_E, -2)])

# ------------------------------------------------------------------ terrasse
T = (17.0, -13.2, 13.0)                   # x sud, z est, z ouest
floors.append([-6.2, 7.9, 9.1, T[2]])
floors.append([9.1, T[1], T[0], T[2]])
face('bardage', deck, [(-6.2, -.01, 9.4), (-2.4, -.01, 9.4), (-2.4, -.01, 7.9), (-6.2, -.01, 7.9)], [(9.4, -6.2), (9.4, -2.4), (7.9, -2.4), (7.9, -6.2)])
face('bardage', deck, [(-2.4, 0, T[2]), (9.1, 0, T[2]), (9.1, 0, 7.9), (-2.4, 0, 7.9)], [(T[2], -2.4), (T[2], 9.1), (7.9, 9.1), (7.9, -2.4)])
face('bardage', deck, [(9.1, 0, T[2]), (T[0], 0, T[2]), (T[0], 0, T[1]), (9.1, 0, T[1])], [(9.1, T[2]), (T[0], T[2]), (T[0], T[1]), (9.1, T[1])])
rail_c = '77614c'
edges = [((-2.4, T[2]), (T[0], T[2])), ((T[0], T[2]), (T[0], T[1])), ((T[0], T[1]), (9.1, T[1]))]
for (ax, az), (bx, bz) in edges:
    n = hypot(bx - ax, bz - az)
    count = round(n / 1.95)
    ux, uz = (bx - ax) / n, (bz - az) / n
    low = 1.02 if ax != bx else .92
    for i in range(count + 1):
        x, z = ax + ux * n * i / count, az + uz * n * i / count
        box('poutre', '5d4936', x, -4.6, z, .16, 4.6 + low, .16)
    for k, y in enumerate((.2, .47, .74)):
        beam('poutre', rail_c, (ax + uz * .1, y, az - ux * .1), (bx + uz * .1, y, bz - ux * .1), .05, .17)
    beam('poutre', '836b54', (ax, low, az), (bx, low, bz), .2, .06)
    for y in np.arange(-.12, -1.1, -.24):
        beam('poutre', rail_c, (ax - uz * .06, y, az + ux * .06), (bx - uz * .06, y, bz + ux * .06), .05, .2)
    # bourrelet de neige sur la main courante
    m = max(2, round(n / .5))
    pts = [(ax + ux * n * i / m, low + .05, az + uz * n * i / m) for i in range(m + 1)]
    tube('neige', snow, pts, [(.11, .03 + .06 * rng.random()) if 0 < i < m else .02 for i in range(m + 1)], 8, side=(uz, 0, ux))
    pad = .14
    solids.append([min(ax, bx) - pad, min(az, bz) - pad, max(ax, bx) + pad, max(az, bz) + pad])
face('uni', '2b221c', [(-2.4, -.2, T[2]), (-2.4, -.2, T[1]), (T[0], -.2, T[1]), (T[0], -.2, T[2])])
solids.append([-2.5, 12.3, -2.3, 13.1])

# cabane des toilettes, en contrebas de la terrasse
wx0, wx1, wz0, wz1, wy = 11.6, 15.4, 13.25, 16.4, -2.75
for u0, u1, at, axis, s in ((wx0, wx1, wz1, 'x', 1), (wz0, wz1, wx0, 'z', -1), (wz0, wz1, wx1, 'z', 1)):
    wall(axis, at, u0, u1, (), '9a6233', dark, s, top=-.55, base=wy - 1, solid=False, thick=.12)
for x, z in ((wx0, wz1), (wx1, wz1), (wx0, wz0)): box('poutre', dark, x, wy - 1, z, .17, 3.2, .17)
for x, c in ((13.0, 'b98a52'), (14.1, 'b98a52')):
    box('bardage', c, x, wy, wz1 + .07, .85, 1.95, .06)
    box('uni', '1d5fa8', x, wy + 1.5, wz1 + .12, .22, .26, .02)
sheet('neige', snow, lines(wx0 - .4, wx1 + .4, .22), lines(wz0 - .1, wz1 + .5, .22), lambda x, z: True,
      lambda x, z: -.5 + .75 * sqrt(max(0, 1 - max(abs(x - 13.5) / 2.35, abs(z - 14.95) / 1.98) ** 3)) + .12 * noise_a[int(x * 14) % 512, int(z * 14) % 512],
      skirt=lambda x, z: -.62)

# talus de neige devant la terrasse (déneigement)
def bank(x, z):
    i, j = int((x + 20) * 11) % 512, int(z * 11) % 512
    lumps = .55 * noise_a[i, j] + .42 * noise_b[i, j] + .5 * noise_c[i, j] - .6
    ramp = min(1, max(0, (z - 13.6) / 5.2))
    side = min(1, max(0, (x + 6.2) / 3.4)) * min(1, max(0, (11.9 - x) / 2.2))
    crest = .15 + .3 * noise_c[j, i]
    slope = ramp * ramp * (3 - 2 * ramp)
    return (crest - 4.4 * slope + lumps * (1 - .5 * slope)) * side - (3.6 if x > 3 else .9) * (1 - side)


block(-2.3, 13, 11.6, 17.2)
block(wx0, 13, wx1, wz1)
sheet('neige', snow, lines(-6.4, 12, .24), lines(13.08, 19, .24), lambda x, z: True, bank)

# ------------------------------------------------------------------ intérieur
box('bardage', '8a5a30', -8.2, 0, -3.6, .62, 1.04, 8.6, True)
box('poutre', '5b3519', -8.12, 1.04, -3.6, .86, .07, 8.8)
box('poutre', dark, -7.85, .12, -3.6, .07, .05, 8.4)
solids.append([-12.2, .7, -8.2, .9])
box('bardage', '8a5a30', -10.2, 0, .8, 4, 1.04, .16)
box('uni', '3a4147', -12, 0, -3.6, .6, .95, 8.2)
box('poutre', '5b3519', -11.98, .95, -3.6, .66, .05, 8.3)
for y in (1.45, 1.95, 2.45):
    box('poutre', '6b3f22', -12.03, y, -4.6, .28, .045, 5.6)
    z = -7.2
    while z < -2:
        c = rng.choice(['2f5a38', '6b2f1e', 'c9a35a', '31475e', 'a9432f', 'd8d2b8', '4c3320'])
        h = rng.uniform(.24, .33)
        tube('kit', [c, c, c, 'e8e2cf'], [(-12.03, y + .045, z), (-12.03, y + .05 + h * .62, z), (-12.03, y + .05 + h * .75, z), (-12.03, y + .05 + h, z)], [.04, .04, .016, .014], 7)
        z += rng.uniform(.1, .17)
box('uni', 'b8bfc4', -12.0, 1.0, -.2, .5, .62, 1.0)      # machine à café
box('uni', '20262b', -11.72, 1.2, -.2, .06, .28, .9)
tube('uni', 'c9a052', [(-8.35, 1.1, -3), (-8.35, 1.46, -3)], [.05, .045], 12)          # colonne de tirage
tube('uni', 'c9a052', [(-8.35, 1.5, -3.34), (-8.35, 1.5, -2.66)], [.06, .06], 12)
for z in (-3.22, -3, -2.78):
    tube('uni', 'c9a052', [(-8.38, 1.48, z), (-8.52, 1.47, z), (-8.54, 1.4, z)], [.014, .014, .012], 8)
    tube('uni', '20262b', [(-8.33, 1.55, z), (-8.31, 1.72, z)], [.012, .02], 8)
box('uni', '8f979c', -8.5, 1.1, -3, .24, .02, .74)
# cheminée intérieure : foyer ouvert côté salle
for x in (-9.2, -6.0):
    box('pierre', grey, x, 0, 5.95, .7, 1.35, 1.1, True)
box('pierre', grey, -7.6, 1.35, 6.0, 3.9, .5, 1.2)
box('poutre', '4a2d1b', -7.6, 1.8, 5.6, 4.1, .16, .5)
box('pierre', '5d564d', -7.6, 0, 6.6, 2.5, 1.4, .2)
box('pierre', '7d766b', -7.6, 0, 5.75, 2.5, .22, 1.5, True)
sheet('pierre', grey, lines(-9.3, -5.9, .6), [6.0, 7.4], lambda x, z: True, lambda x, z: 2 if z < 7 else 2)
for z, y in ((5.5, 1.96),):
    for x0, x1, t in ((-9.4, -5.8, .55), (-8.9, -6.4, 1.2), (-8.7, -6.9, 1.9)):
        box('pierre', grey, (x0 + x1) / 2, y + t - .55, 6.6, x1 - x0, .7, 1.4)
for k in range(5):
    a = k * 1.3
    beam('poutre', '2c1c12', (-7.6 - .5 * cos(a), .3 + .07 * k, 5.8 - .16 * sin(a)), (-7.6 + .5 * cos(a), .32 + .07 * k, 5.8 + .16 * sin(a)), .12, .12)
for k in range(6):
    x = -7.98 + k * .15
    h = .42 + .28 * sin(k * 2.1) ** 2
    tube('feu', ['ff8a1e', 'ffb63a', 'ff7a14', 'ff4a08'], [(x, .34, 5.8), (x + .02, .34 + h * .35, 5.82), (x - .02, .34 + h * .7, 5.79), (x, .34 + h, 5.8)], [.05, .085, .045, .004], 7)
for s in (-1, 1):                        # vieux skis de bois croisés au mur
    beam('poutre', 'b07a42', (-4.7 - s * .55, 1.0, EAST + .17), (-4.7 + s * .55, 2.95, EAST + .17 + .02 * s), .09, .025, (0, 0, 1))
box('poutre', '4a2d1b', -12.1, 1.35, 3.2, .06, 1.25, 1.9)       # ardoise du jour
box('uni', '1f2624', -12.06, 1.42, 3.2, .05, 1.1, 1.74)
for k in range(6):
    n = rng.uniform(.6, 1.1)
    box('uni', 'e9e6da', -12.03, 2.3 - k * .15, 3.85 - n / 2, .02, .035 if k else .06, n)
    if k: box('uni', 'f0b04a', -12.03, 2.3 - k * .15, 2.62, .02, .035, .16)
finish('Chalet')


# ------------------------------------------------------------------ mobilier
def keep(name):
    kit[name] = finish(name)
    placements[name] = []


def put(name, x, y, z, a=0.0, c=None, s=1.0, tilt=0.0):
    placements[name].append([round(v, 4) for v in (x, y, z, a)] + [int(c, 16) if c else -1, round(s, 3), round(tilt, 3)])


wood_t = 'c08d55'
for x in (-.55, .55):
    box('kit', dark, x, 0, 0, .08, .7, .6)
    box('kit', dark, x, 0, 0, .1, .06, .74)
for k in range(5): box('kit', ['b9854f', 'b07b45', 'c08d55'][k % 3], 0, .7, -.32 + k * .16, 1.5, .05, .152)
keep('Table')
for s in (-1, 1):
    for q in (-1, 1): beam('kit', '2b3a33', (s * .24, 0, q * .22 - .02), (s * .2, .43, q * .19), .04, .04)
box('kit', '31473c', 0, .42, 0, .46, .035, .44)
for i in range(5): beam('kit', '31473c', (-.18 + i * .09, .45, -.21), (-.2 + i * .1, .86, -.3), .055, .02, (0, 0, 1))
beam('kit', '31473c', (-.24, .86, -.3), (.24, .86, -.3), .03, .06)
for s in (-1, 1):
    beam('kit', '31473c', (s * .25, .64, -.26), (s * .25, .64, .18), .05, .03)
    beam('kit', '31473c', (s * .25, .43, .17), (s * .25, .64, .18), .04, .04)
keep('Chaise')
for s in (-1, 1):
    for q in (-1, 1): beam('kit', '6b4526', (s * .2, 0, q * .2), (s * .17, .45, q * .16), .045, .045)
box('kit', '8f5f35', 0, .44, 0, .42, .045, .42)
for s in (-1, 1): beam('kit', '6b4526', (s * .17, .46, -.18), (s * .16, .95, -.27), .045, .045)
box('kit', '8f5f35', 0, .72, -.24, .4, .2, .03)
keep('ChaiseBois')
tube('kit', '2a2a2a', [(0, 0, 0), (0, .03, 0)], [.2, .19], 14)
tube('kit', 'a5adb2', [(0, .03, 0), (0, .72, 0)], [.028, .028], 8)
tube('kit', '6b3420', [(0, .72, 0), (0, .8, 0)], [.18, .175], 14)
keep('Tabouret')
frame = 'd8b27c'                         # transat bois et toile bleue, dossier vers -z
for s in (-1, 1):
    beam('kit', frame, (s * .3, .03, .62), (s * .3, 1.02, -.52), .035, .055)
    beam('kit', frame, (s * .27, .03, -.6), (s * .27, .46, .42), .035, .055)
    beam('kit', frame, (s * .33, .3, -.62), (s * .33, .62, -.1), .03, .045)
for y, z in ((.05, .6), (1.0, -.5), (.44, .4), (.05, -.58)): beam('kit', frame, (-.33, y, z), (.33, y, z), .035, .045)
cloth = [(1.0, -.5), (.78, -.37), (.52, -.22), (.33, -.08), (.27, .08), (.32, .24), (.44, .4)]
for (y0, z0), (y1, z1) in zip(cloth, cloth[1:]):
    q = [(-.27, y1, z1), (.27, y1, z1), (.27, y0, z0), (-.27, y0, z0)]
    face('kit', '3f55b8', q, smooth=True)
    face('kit', '34479c', [(x, y - .008, z) for x, y, z in q[::-1]], smooth=True)
keep('Transat')
box('kit', '24407c', 0, .36, 0, .46, .035, .46)
for s in (-1, 1):
    for q in (-1, 1): beam('kit', '24407c', (s * .19, 0, q * .19), (s * .2, .37, q * .2), .05, .05)
keep('TableBasse')
tube('kit', 'c9ccce', [(0, 0, 0), (0, 2.5, 0)], [.022, .022], 8)
tube('kit', '7b7f83', [(0, 0, 0), (0, .07, 0)], [.26, .24], 14)
for k in range(8):
    t0, t1 = 2 * pi * k / 8, 2 * pi * (k + 1) / 8
    rim = lambda t, y, r=1.35: (cos(t) * r, y, sin(t) * r)
    c = 'cf2f28' if k % 2 else 'f08a24'
    face('kit', c, [(0, 2.5, 0), rim(t1, 2.12), rim(t0, 2.12)])
    face('kit', 'a5251f' if k % 2 else 'c06d1b', [(0, 2.48, 0), rim(t0, 2.11), rim(t1, 2.11)])
    face('kit', c, [rim(t0, 2.12), rim(t1, 2.12), rim(t1, 1.97), rim(t0, 1.97)])
    face('kit', c, [rim(t0, 1.97), rim(t1, 1.97), rim(t1, 2.12), rim(t0, 2.12)])
keep('Parasol')
tube('kit', 'c9ccce', [(0, 0, 0), (0, 2.6, 0)], [.022, .022], 8)
tube('kit', '7b7f83', [(0, 0, 0), (0, .07, 0)], [.26, .24], 14)
tube('kit', ['cf2f28', 'cf2f28', 'b32721', 'cf2f28'], [(0, .95, 0), (0, 1.1, 0), (0, 1.7, 0), (0, 2.55, 0)], [.13, .17, .13, .03], 8, smooth=False)
keep('ParasolFerme')
tube('kit', '3b3330', [(0, 0, 0), (0, .5, 0), (0, .74, 0)], [.3, .16, .3], 20)
tube('kit', '2a2523', [(0, .74, 0), (0, .8, 0), (0, .8, 0), (0, .74, 0)], [.62, .62, .24, .2], 28)
keep('Brasero')
tube('kit', 'e8912a', [(0, 0, 0), (0, .12, 0)], [.03, .036], 10)
tube('kit', 'fff6e2', [(0, .12, 0), (0, .15, 0)], [.0365, .037], 10)
keep('Verre')
tube('kit', ['f1ece2', 'f1ece2', 'e4ddd0'], [(0, 0, 0), (0, .07, 0), (0, .071, 0)], [.03, .042, .036], 10)
keep('Tasse')
tube('kit', 'f3efe6', [(0, 0, 0), (0, .012, 0), (0, .022, 0)], [.07, .125, .13], 18)
for k in range(9):
    a = k * 2.4
    box('kit', ['d59a3b', 'c98a30', 'dba94b'][k % 3], cos(a) * .045, .02 + .008 * (k % 3), sin(a) * .045, .075, .014, .014)
ball('kit', '8f3a22', .04, .035, -.03, .035, .018, .06, 8, 4)
keep('Assiette')
for s in (-1, 1):                         # paire de skis debout, spatules en haut ; teinte par instance
    w = [.034, .04, .03, .028, .036, .044, .03, .012]
    y = [0, .12, .5, .85, 1.25, 1.52, 1.66, 1.74]
    lift = [0, 0, 0, 0, 0, .01, .04, .09]
    V, Fq = [], []
    for i in range(8):
        for q, e in ((-1, 0), (1, 0), (1, .018), (-1, .018)): V.append((s * .055 + q * w[i], y[i], lift[i] + e))
    for i in range(7):
        for k in range(4): Fq.append((i * 4 + k, i * 4 + (k + 1) % 4, i * 4 + 4 + (k + 1) % 4, i * 4 + 4 + k))
    Fq.append((28, 29, 30, 31))
    mesh('kit', V, Fq, 'ffffff', [(1, 0)] * len(V), False)
    box('kit', '1c2126', s * .055, .66, .05, .06, .3, .05)
    box('kit', 'd8dcde', s * .055, .74, .085, .045, .08, .03)
for s in (-1, 1):
    tube('kit', ['20252a', '20252a', 'c5cad0', 'c5cad0', '15191d', '15191d'], [(s * .16, 1.2, .06), (s * .16, 1.08, .06), (s * .16, 1.07, .06), (s * .155, .1, .05), (s * .155, .09, .05), (s * .15, -.02, .05)], [.017, .017, .008, .007, .035, .006], 7)
keep('Skis')
tube('kit', '20252a', [(0, 0, 0), (0, 1.4, 0)], [.006, .006], 5)
tube('kit', ['2f3a36', '2f3a36', '2f3a36'], [(0, .0, 0), (0, -.1, 0), (0, -.24, 0)], [.04, .11, .19], 16)
tube('lumiere', 'ffd9a0', [(0, -.21, 0), (0, -.25, 0), (0, -.29, 0)], [.05, .065, .02], 10)
keep('Lampe')

# ------------------------------------------------------------------ clients
skin, pants, boots = 'e0ac8a', '27303c', '1d2228'


def leg(s, hip, knee, foot, trousers=pants):
    x = s * .1
    tube('kit', trousers, [(x, hip[0], hip[1]), (x, (hip[0] + knee[0]) / 2, (hip[1] + knee[1]) / 2), (x * 1.15, knee[0], knee[1])], [.1, .092, .07], 9)
    tube('kit', trousers, [(x * 1.15, knee[0], knee[1]), (x * 1.2, (knee[0] * .5 + foot[0] * .5) + .02, (knee[1] + foot[1]) / 2), (x * 1.2, foot[0] + .2, foot[1])], [.075, .074, .078], 9)
    tube('kit', [boots, boots, 'b9c0c6', boots], [(x * 1.2, foot[0] + .32, foot[1] - .01), (x * 1.2, foot[0] + .2, foot[1]), (x * 1.2, foot[0] + .18, foot[1]), (x * 1.2, foot[0], foot[1] + .01)], [.07, .08, .08, .075], 9)
    tube('kit', boots, [(x * 1.2, foot[0] + .06, foot[1] - .09), (x * 1.2, foot[0] + .065, foot[1] + .05), (x * 1.2, foot[0] + .05, foot[1] + .2)], [.055, .06, .04], 9, side=(1, 0, 0))


def torso(base, chest, neck, apron=False):
    """Buste matelassé : la teinte de la veste est donnée par instance."""
    P = [np.array(p) for p in (base, chest, neck)]
    pts, rad = [], []
    for i in range(15):
        t = i / 14
        p = P[0] * (1 - t * 2) + P[1] * t * 2 if t < .5 else P[1] * (2 - t * 2) + P[2] * (t * 2 - 1)
        shape = np.interp(t, [0, .1, .45, .72, .86, .95, 1], [.15, .175, .165, .19, .17, .1, .062])
        quilt = .007 * (1 if i % 2 else -1) if .05 < t < .8 else 0
        pts.append((0, p[0], p[1]))
        rad.append((shape + quilt, (shape + quilt) * np.interp(t, [0, .7, .95, 1], [.72, .7, .86, 1])))
    rows = ['ffffff' if i % 2 else 'dcdcdc' for i in range(15)]
    rows[13] = rows[14] = '9a9a9a'
    tube('kit', rows, pts, rad, 14, 1)
    if apron: tube('kit', '23282d', [(0, base[0] - .32, base[1] + .02), (0, base[0], base[1] + .02), (0, chest[0], chest[1] + .012)], [(.19, .15), (.178, .135), (.12, .14)], 14)


def arm(s, shoulder, elbow, hand, mask=1, sleeve='ffffff'):
    ball('kit', sleeve, *shoulder, .074, .07, .074, 10, 6, mask)
    ball('kit', sleeve, *elbow, .057, .057, .057, 8, 5, mask)
    tube('kit', sleeve, [shoulder, tuple((np.array(shoulder) + elbow) / 2), elbow], [.068, .062, .055], 9, mask)
    mid = tuple((np.array(elbow) * .45 + np.array(hand) * .55))
    tube('kit', sleeve, [elbow, mid, tuple(np.array(elbow) * .12 + np.array(hand) * .88)], [.056, .05, .042], 9, mask)
    ball('kit', skin, *hand, .038, .045, .045, 8, 5)


# attablé
torso((.5, -.05), (.82, -.02), (1.16, .01))
for s in (-1, 1): leg(s, (.52, .0), (.5, .43), (0, .42 + s * .05))
arm(-1, (.21, 1.05, 0), (.27, .8, .17), (.12, .79, .42))
keep('Assis')
# en transat, allongé vers l'arrière
torso((.42, .07), (.67, -.12), (1.01, -.3))
for s in (-1, 1): leg(s, (.38, .06), (.56, .5), (.02, .82 + s * .04))
arm(-1, (.21, .91, -.25), (.29, .64, -.09), (.13, .6, .16))
keep('Allonge')
# debout
torso((.94, 0), (1.2, 0), (1.5, .01))
for s in (-1, 1): leg(s, (.95, 0), (.52, .03), (0, .0 + s * .03))
arm(-1, (.21, 1.4, 0), (.28, 1.12, -.03), (.2, .93, .12))
keep('Debout')
# personnel : tablier noir, manches retroussées
torso((.94, 0), (1.2, 0), (1.5, .01), True)
for s in (-1, 1): leg(s, (.95, 0), (.52, .02), (0, .0))
arm(-1, (.21, 1.4, 0), (.27, 1.14, .02), (.2, 1.09, .27))
keep('Serveur')
# bras droit articulé à l'épaule (origine), un verre à la main ou non
arm(1, (0, 0, 0), (-.05, -.24, .12), (.05, -.2, .36))
tube('kit', 'e8912a', [(.05, -.24, .4), (.05, -.13, .4)], [.028, .034], 9)
tube('kit', 'fff6e2', [(.05, -.13, .4), (.05, -.1, .4)], [.035, .035], 9)
keep('BrasVerre')
arm(1, (0, 0, 0), (-.05, -.25, .08), (.06, -.27, .34))
keep('Bras')


def head(kind):
    """Tête, origine au pied du cou, regard vers +z."""
    tone = {'bonnet': 'e3b08e', 'lunettes': 'd9a07c', 'long': 'eac0a2', 'casquette': 'b67a55'}[kind]
    tube('kit', tone, [(0, -.03, 0), (0, .06, .01), (0, .1, .02)], [.055, .05, .055], 10)
    tube('kit', tone, [(0, .055, .045), (0, .08, .045), (0, .12, .035), (0, .18, .022), (0, .24, .015), (0, .285, .01), (0, .305, .005)],
         [(.03, .035), (.055, .066), (.071, .087), (.079, .098), (.077, .096), (.054, .068), (.012, .015)], 14)
    tube('kit', tone, [(0, .19, .11), (0, .165, .13), (0, .148, .132), (0, .14, .115)], [.008, .013, .016, .006], 6)
    for s in (-1, 1): ball('kit', tone, s * .078, .17, .01, .012, .024, .017, 6, 4)
    ball('kit', 'a85d4d', 0, .112, .112, .024, .007, .01, 8, 4)
    if kind in ('bonnet', 'casquette', 'lunettes'):                   # lunettes de soleil
        for s in (-1, 1): ball('kit', '15181c', s * .035, .192, .1, .031, .021, .017, 9, 5)
        beam('kit', '15181c', (-.08, .197, .02), (-.066, .197, .09), .008, .01)
        beam('kit', '15181c', (.08, .197, .02), (.066, .197, .09), .008, .01)
    else:
        for s in (-1, 1): ball('kit', '2a1d16', s * .031, .19, .108, .012, .006, .006, 6, 4)
    hair = {'bonnet': '4a3122', 'lunettes': '2a1f1a', 'long': '8d5f35', 'casquette': '1f1815'}[kind]
    if kind == 'bonnet':
        tube('kit', 'ffffff', [(0, .205, .0), (0, .245, .0), (0, .25, 0), (0, .3, -.005), (0, .34, -.01), (0, .355, -.01)], [.095, .097, .09, .083, .048, .01], 14, 1, 1.12)
        ball('kit', 'f4f1ea', 0, .375, -.01, .033, .033, .033, 9, 6)
    elif kind == 'casquette':
        tube('kit', 'ffffff', [(0, .215, .0), (0, .27, .0), (0, .315, -.003), (0, .328, -.005)], [.09, .087, .055, .01], 14, 1, 1.12)
        tube('kit', 'ffffff', [(0, .222, .07), (0, .22, .13), (0, .212, .175)], [(.072, .006), (.068, .006), (.03, .005)], 10, 1)
        tube('kit', hair, [(0, .13, -.035), (0, .22, -.02)], [.074, .09], 12, 0, 1.0)
    else:
        tube('kit', hair, [(0, .2, -.022), (0, .25, -.012), (0, .3, -.008), (0, .322, -.01)], [.088, .091, .068, .015], 14, 0, 1.14)
        tube('kit', hair, [(0, .1 if kind == 'lunettes' else -.05, -.045), (0, .15, -.042), (0, .22, -.03)], [.06, .078, .086], 12, 0, .95)
    keep('Tete_' + kind)


for kind in ('bonnet', 'lunettes', 'long', 'casquette'): head(kind)

# verre du joueur : verre, bière et mousse séparés pour que le niveau baisse
tube('vitre', 'eef6fa', [(0, 0, 0), (0, .012, 0), (0, .03, 0), (0, .09, 0), (0, .165, 0)], [.032, .033, .03, .037, .041], 24)
keep('Chope')
tube('kit', ['d9821c', 'eda42f'], [(0, 0, 0), (0, 1, 0)], [.029, .0375], 24)
keep('Biere')
tube('kit', 'fff8e8', [(0, 0, 0), (0, .018, 0), (0, .026, 0)], [.0375, .038, .03], 24)
keep('Mousse')

# ------------------------------------------------------------------ mise en place
jackets = ['d8432f', '2467c9', 'e9a21f', '1f8f7d', '7a3fa8', 'f0ede4', '30343b', 'd34a86', '6fa72e', '1c3f66', 'e4672a', '58a9d6']
heads = ['bonnet', 'lunettes', 'long', 'casquette']
guests = []


def guest(pose, x, z, a, y=0.0, coat=None):
    k = len(guests)
    guests.append([pose, round(x, 3), y, round(z, 3), round(a, 4), int(coat or jackets[(k * 5 + k // 7) % len(jackets)], 16),
                   heads[(k * 3 + k // 4) % 4], int(rng.choice(jackets), 16), 1 if rng.random() < .62 else 0])


def table(x, z, chair, people, turn=0.0, meal=False):
    """Table de quatre, chaises de part et d'autre ; people = places occupées."""
    put('Table', x, 0, z, turn)
    solids.append([x - .78, z - .45, x + .78, z + .45] if turn == 0 else [x - .45, z - .78, x + .45, z + .78])
    for k, (dx, dz, a) in enumerate([(-.36, .78, pi), (.36, .78, pi), (-.36, -.78, 0), (.36, -.78, 0)]):
        px, pz = x + dx * cos(turn) + dz * sin(turn), z - dx * sin(turn) + dz * cos(turn)
        put(chair, px, 0, pz, a + turn + rng.uniform(-.12, .12))
        solids.append([px - .22, pz - .22, px + .22, pz + .22])
        if k in people:
            guest('Assis', px, pz, a + turn)
            fx, fz = px + sin(a + turn) * .5, pz + cos(a + turn) * .5
            if meal: put('Assiette', fx, .75, fz, rng.random() * 6)
            elif rng.random() < .6: put('Tasse' if rng.random() < .45 else 'Verre', fx + .1, .75, fz + .06)


# salle
table(1.2, 3.6, 'ChaiseBois', (0, 2, 3), 0, True)
table(6.6, 4.6, 'ChaiseBois', (1, 2), 0, True)
table(1.6, -5.2, 'ChaiseBois', (0, 1, 2, 3), 0, True)
table(6.3, -5.4, 'ChaiseBois', (0, 3))
table(1.4, -9.6, 'ChaiseBois', (1,))
table(6.3, -9.6, 'ChaiseBois', (0, 1, 2), 0, True)
table(-4.6, -7.4, 'ChaiseBois', (2, 3), 0, True)
table(-4.2, 4.6, 'ChaiseBois', (0, 1), 0)
for z in (-6.9, -5.9, -4.9, -1.2, -.3): put('Tabouret', -7.35, 0, z)
solids += [[-7.55, z - .2, -7.15, z + .2] for z in (-6.9, -5.9, -4.9, -1.2, -.3)]
for z in (-5.9, -.3): guest('Debout', -6.95, z, -pi / 2)
for z in (-6.6, -5.7, -.4): put('Verre', -8.05, 1.11, z)
for x, z in ((1.2, 3.6), (6.6, 4.6), (1.6, -5.2), (6.3, -5.4), (1.4, -9.6), (6.3, -9.6), (-4.6, -7.4), (-4.2, 4.6), (-8, -6), (-8, -3), (-8, 0)):
    put('Lampe', x, 2.05, z)
# terrasse
for x, z, people in ((.4, 11.2, (0, 1, 2)), (4.0, 11.4, (0, 3)), (7.4, 11.2, (1, 2, 3)), (11.2, 10.4, (0, 2)), (11.2, 6.4, (0, 1, 3)),
                     (11.3, 3.4, (2,)), (11.3, -4.2, (0, 1, 2, 3)), (11.3, -7.6, (1, 2)), (11.2, -11, (0, 3)), (14.6, 10.6, (0, 1))):
    table(x, z, 'Chaise', people, meal=z in (6.4, -4.2, 11.2))
for x, z, kind in ((4.0, 9.4, 'ParasolFerme'), (12.4, 8.4, 'Parasol'), (12.6, 4.9, 'ParasolFerme'), (12.6, -5.9, 'Parasol'), (12.5, -9.3, 'ParasolFerme'), (12.9, 12.0, 'ParasolFerme')):
    put(kind, x, 0, z, rng.random())
    solids.append([x - .2, z - .2, x + .2, z + .2])
seats = []
for k, z in enumerate((-11.4, -10.2, -8.4, -7.2, -5.2, -4.0, -1.0, .2, 1.4, 3.6, 4.8, 6.8, 8.0)):
    free = k in (6, 7, 8)
    a = pi / 2 + rng.uniform(-.08, .08) * (not free)
    put('Transat', 14.6, 0, z, a)
    solids.append([14.0, z - .34, 15.0, z + .34])
    if free: seats.append([14.6, z, round(a, 4)])
    elif k not in (2, 11): guest('Allonge', 14.6, z, a)
for z in (-10.8, -7.8, -4.6, -.4, .8, 4.2, 7.4):
    put('TableBasse', 14.95, 0, z)
    if z not in (-.4, .8): put('Verre', 14.95, .4, z + .08)
for x, z in ((9.9, 12.1), (14.2, -12.3)):
    put('Brasero', x, 0, z)
    solids.append([x - .6, z - .6, x + .6, z + .6])
guest('Debout', 9.0, 11.6, .9)
guest('Debout', 10.0, 11.1, pi + .4)
guest('Debout', -4.4, 10.4, 1.2)
guest('Debout', -3.6, 10.9, -2.0)
guest('Debout', 16.1, -2.8, pi / 2 + .3)

# skis : contre le bardage nord, plantés dans le talus, appuyés au garde-corps
for k in range(11):
    x = -17.6 + k * .47 + rng.uniform(-.08, .08)
    put('Skis', x, -.12, WEST + .62, pi, rng.choice(jackets), rng.uniform(.88, 1.04), .16)
for k in range(9):
    x = 1.0 + k * .98 + rng.uniform(-.3, .3)
    z = 14.6 + rng.uniform(-.3, .7)
    put('Skis', x, bank(x, z) - .22, z, rng.uniform(-.7, .7), rng.choice(jackets), rng.uniform(.88, 1.04), rng.uniform(-.14, .14))
for k in range(12):
    x = 6.2 + k * .42 if k < 8 else 14.6 + (k - 8) * .45
    if 9.2 < x < 10.7: continue
    put('Skis', x, 0, 12.55, pi, rng.choice(jackets), rng.uniform(.88, 1.04), -.2)
for k in range(5):
    x = -7.6 + k * .5
    put('Skis', x, -.1, WEST + .75, pi, rng.choice(jackets), rng.uniform(.9, 1.04), .15)

staff = [['Serveur', -9.9, 0, -3, pi / 2, int('f4f1ea', 16), 'long', int('30343b', 16), 0]]
for name, obj in kit.items(): obj['layout'] = json.dumps(placements[name])
bpy.data.objects['Chalet']['plan'] = json.dumps({
    'solids': [[round(v, 3) for v in s] for s in solids], 'floors': floors, 'guests': guests, 'staff': staff, 'seats': seats,
    'bar': [-7.35, -3.0], 'door': [-10.8, 7.2],
    'lamps': [p[:3] for p in placements['Lampe']],
})
bpy.ops.wm.save_as_mainfile(filepath=str(root / 'tools/rocherousse.blend'), compress=True)
bpy.ops.export_scene.gltf(filepath=str(root / 'public/data/rocherousse.glb'), export_format='GLB', export_yup=True,
                          export_extras=True, export_animations=False)
print('triangles', sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons), 'clients', len(guests))
