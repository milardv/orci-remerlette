"""Motoneige de secours et traîneau, d'après la Lynx 69 Ranger Alpine.

blender -b --python-exit-code 1 --python tools/motoneige.py [-- image.png vue]
Écrit public/data/motoneige.glb et tools/motoneige.blend. Mêmes repères et mêmes outils que tools/engins.py.
Cotes : chenille 600 x 3968 mm au pas de 73,5 mm, voie des skis 1080 mm (constructeur) ; silhouette relevée sur les photos
libres de Schoppernau (Asurnipal, CC BY-SA 4.0) et de Carinthie (CC BY 4.0) sur Wikimedia Commons.
Origine de la motoneige : au sol, sous le pilote. Origine du traîneau : au sol, sous la boule d'attelage.
"""
import sys, math
from pathlib import Path
exec((Path(__file__).resolve().parent / 'engins.py').read_text().split('# ------------------------------------------------------------ snowboard')[0])
OUT = HERE.parent / 'public/data/motoneige.glb'
ORANGE, WHITE, DARK = (0.86, 0.17, 0.012), (0.80, 0.82, 0.84), (0.018, 0.019, 0.022)
orange, white, shell = lambda: mat('Orange', ORANGE, 0.34), lambda: mat('Blanc', WHITE, 0.32), lambda: mat('Coque', (0.026, 0.028, 0.032), 0.42)
seat, red, glow = lambda: mat('Selle', (0.030, 0.031, 0.034), 0.78), lambda: mat('Rouge', (0.55, 0.02, 0.018), 0.55), lambda: mat('Phare', (1, 0.97, 0.88), 0.12)
grey, tail, beacon = lambda: mat('Tole', (0.10, 0.105, 0.115), 0.5, 0.6), lambda: mat('FeuArriere', (0.7, 0.015, 0.01), 0.25), lambda: mat('Gyrophare', (1.0, 0.33, 0.01), 0.16)
def rod(name, a, b, r, m, bevel=0.002, sides=14):
    a, b = P(*a), P(*b); bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r, radius2=r, depth=(b - a).length)
    bm.transform(Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4()); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); return finish(bpy.data.objects.new(name, me), m, bevel=bevel if r > 0.02 else 0, seg=1)
thick = box
def box(name, c, size, m, bevel=0.006, rot=(0, 0, 0), seg=2): return thick(name, c, size, m, bevel if min(size) > 0.012 else 0, rot, seg if bevel > 0.008 else 1)
def at(x, xs, ys):
    """Courbe douce passant par les cotes relevées (Hermite monotone)."""
    xs, ys = np.asarray(xs, float), np.asarray(ys, float); d = np.diff(ys) / np.diff(xs); m = np.concatenate([[d[0]], np.where(d[:-1] * d[1:] > 0, 2 * d[:-1] * d[1:] / np.where(d[:-1] + d[1:] == 0, 1, d[:-1] + d[1:]), 0), [d[-1]]])
    i = int(np.clip(np.searchsorted(xs, x) - 1, 0, len(xs) - 2)); h = xs[i + 1] - xs[i]; t = min(1, max(0, (x - xs[i]) / h))
    return float((1 + 2 * t) * (1 - t) ** 2 * ys[i] + t * (1 - t) ** 2 * h * m[i] + t * t * (3 - 2 * t) * ys[i + 1] + t * t * (t - 1) * h * m[i + 1])
def skin(name, fn, nu, nv, m, caps=False, uv=False, angle=40):
    """Peau `fn(u, v)`, u en travers et v en long, avec les normales vers l'extérieur."""
    n = nu + 1; o = mesh(name, [P(*fn(i / nu, j / nv)) for j in range(nv + 1) for i in range(n)], [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(nv) for i in range(nu)])
    if uv:
        l = o.data.uv_layers.new(name='UVMap')
        for p in o.data.polygons:
            for k in p.loop_indices: i = o.data.loops[k].vertex_index; l.data[k].uv = (i % n / nu, i // n / nv)
    bm = bmesh.new(); bm.from_mesh(o.data)
    if caps:
        for e in (0, nv): bm.verts.ensure_lookup_table(); bm.faces.new([bm.verts[e * n + i] for i in range(nu)] if caps == 'ring' else [bm.verts[e * n + i] for i in range(n)])
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); return finish(o, m, angle=angle)
def ring(w, lo, hi, u, p=0.5, tuck=0.0):
    """Section arrondie : largeur `w`, de `lo` à `hi`, coins d'autant plus carrés que `p` est petit ; `tuck` resserre le bas."""
    a = u * 2 * math.pi; c, s = math.cos(a), math.sin(a); x, z = abs(c) ** p * math.copysign(1, c), abs(s) ** p * math.copysign(1, s); return x * w * (1 - tuck * max(0, -z)), (lo + hi) / 2 + z * (hi - lo) / 2
def words(text, size, m, place):
    """Lettres en relief d'un millimètre, posées par la matrice `place`."""
    c = bpy.data.curves.new('t', 'FONT'); c.body = text; c.size = size; c.extrude = 0.0008; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.shear = 0.22; c.space_character = 1.06; c.resolution_u = 1; c.offset = size * 0.018
    o = bpy.data.objects.new('t', c); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.convert(target='MESH')
    o = bpy.context.object; o.data.transform(place); return finish(o, m, angle=30)
def flank(s, x, f, h, tilt=0.0):
    """Repère d'une inscription sur le flanc gauche (+1) ou droit (-1)."""
    return Matrix.Translation(P(s * x, f, h)) @ Matrix.Rotation(s * math.pi / 2, 4, 'Z') @ Matrix.Rotation(math.pi / 2 - tilt, 4, 'X')
def coil(a, b, r, wire, turns, m):
    a, b = Vector(a), Vector(b); d = (b - a).normalized(); e = d.orthogonal().normalized(); g = d.cross(e); n = turns * 7
    c = bpy.data.curves.new('r', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = wire; c.bevel_resolution = 1; s = c.splines.new('POLY'); s.points.add(n)
    for i, p in enumerate(s.points): t = i / n; q = a + (b - a) * t + (e * math.cos(t * turns * 2 * math.pi) + g * math.sin(t * turns * 2 * math.pi)) * r; p.co = (*P(*q), 1)
    o = bpy.data.objects.new('r', c); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.convert(target='MESH'); return finish(bpy.context.object, m, angle=70)

# ------------------------------------------------------------ chenille
REAR, FRONT, DRIVE = (-1.015, 0.176, 0.150), (0.24, 0.150, 0.124), (0.53, 0.345, 0.105)   # galets et barbotin : avant, haut, rayon à la bande
def belt(n=108):
    """Tour de chenille : enveloppe des trois roues, points régulièrement espacés dans le sens de la marche."""
    wheels = [REAR, FRONT, DRIVE]; pts = []
    for k, (f, h, r) in enumerate(wheels):
        g, l, q = wheels[(k + 1) % 3]; d = math.hypot(g - f, l - h); base = math.atan2(l - h, g - f); off = math.acos((r - q) / d); a1 = base - off
        pf, ph, pr = wheels[k - 1]; e = math.hypot(f - pf, h - ph); a0 = math.atan2(h - ph, f - pf) - math.acos((pr - r) / e)
        while a1 < a0: a1 += 2 * math.pi
        pts += [(f + r * math.cos(a0 + (a1 - a0) * i / 24), h + r * math.sin(a0 + (a1 - a0) * i / 24)) for i in range(25)]
    p = np.array(pts + pts[:1]); s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))]); t = np.linspace(0, s[-1], n + 1)[:-1]; return np.column_stack([np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]), s[-1]
def track():
    path, length = belt(); n = len(path); mid = path.mean(0); vs, fs = [], []
    d = np.roll(path, -1, 0) - np.roll(path, 1, 0); nrm = np.column_stack([d[:, 1], -d[:, 0]]); nrm /= np.linalg.norm(nrm, axis=1)[:, None]
    for (f, h), (a, b) in zip(path, nrm):
        for x, k in ((-0.30, 0), (0.30, 0), (0.30, -0.012), (-0.30, -0.012)): vs.append(P(x, f + a * k, h + b * k))
    for i in range(n):
        j = (i + 1) % n
        for k in range(4): m = (k + 1) % 4; fs.append((i * 4 + k, i * 4 + m, j * 4 + m, j * 4 + k))
    o = mesh('b', vs, fs); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); o = join('Chenille', [finish(o, rubber(), angle=30)])
    o['tour'] = [round(float(v), 4) for v in path.ravel()]; o['longueur'] = float(length); print('chenille', round(length, 3)); return o
def lug():
    # une rangée : trois pavés de 38 mm, celui du milieu en quinconce ; origine sur la bande, hauteur vers l'extérieur
    out = [box('l', (x, f, 0.017), (w, 0.017, 0.036), rubber(), 0.004, (0.16 * s, 0, 0), 1) for x, f, w, s in ((-0.205, 0, 0.17, 1), (0, 0.030, 0.19, -1), (0.205, 0, 0.17, 1))]
    return join('Crampon', out + [box('g', (x, 0, 0.001), (0.03, 0.028, 0.005), steel(), 0.001, seg=1) for x in (-0.1, 0.1)])
def wheel(x, r, w=0.03):
    out = [rod('w', (x - w / 2, 0, 0), (x + w / 2, 0, 0), r, rubber(), 0.006, 36), rod('w', (x - w / 2 - 0.004, 0, 0), (x + w / 2 + 0.004, 0, 0), r * 0.80, grey(), 0.003, 30), rod('w', (x - w / 2 - 0.012, 0, 0), (x + w / 2 + 0.012, 0, 0), r * 0.24, black(), 0.004, 16)]
    for i in range(6): a = i * math.pi / 3; out += [box('w', (x + s * (w / 2 + 0.005), math.cos(a) * r * 0.5, math.sin(a) * r * 0.5), (0.006, r * 0.2, r * 0.52), black(), 0.003, (a + math.pi / 2, 0, 0), 1) for s in (-1, 1)]
    return out
def idler():
    # galet arrière : tourne autour de son axe
    o = join('Galet', wheel(-0.17, 0.132) + wheel(0.17, 0.132) + [rod('a', (-0.28, 0, 0), (0.28, 0, 0), 0.012, steel())]); o.data.transform(Matrix.Identity(4)); o.location = P(0, REAR[0], REAR[1]); return o

# ------------------------------------------------------------ carrosserie
F = [0.26, 0.42, 0.62, 0.86, 1.06, 1.26, 1.42, 1.555]
wide, crest = lambda f: at(f, F, [0.205, 0.315, 0.385, 0.395, 0.355, 0.30, 0.245, 0.155]), lambda f: at(f, F, [0.77, 0.815, 0.865, 0.875, 0.815, 0.725, 0.645, 0.55])
hem, belly = lambda f: at(f, F, [0.53, 0.535, 0.54, 0.535, 0.515, 0.485, 0.455, 0.435]), lambda f: at(f, F, [0.25, 0.165, 0.125, 0.165, 0.325, 0.385, 0.40, 0.412])
def hood(u, v):
    """Capot : `u` d'un bas de caisse à l'autre, `v` de la selle au nez ; arête vive au-dessus des ouïes."""
    f = F[0] + (F[-1] - F[0]) * v; a = (u - 0.5) * 2; w, t, e = wide(f), crest(f), hem(f); k = abs(a)
    x = w * math.copysign(at(k, [0, 0.3, 0.62, 1], [0, 0.40, 0.83, 1.0]), a); h = e + (t - e) * at(k, [0, 0.3, 0.62, 1], [1, 0.93, 0.62, 0])
    return x, f + 0.05 * (1 - k) * ss(v, 0.75, 1), h
def bodywork():
    def art(x, y):
        k = np.abs(x); base = [np.full_like(x, c) for c in WHITE]
        mesh_ = (((k * 46 + y * 60) % 1) < 0.26) | (((k * 46 - y * 60) % 1) < 0.26); hole = lambda m, b: layer(layer(b, m, (0.006, 0.006, 0.007)), m & mesh_, (0.055, 0.057, 0.062))
        def quad(a, b, c, d):
            pts = [a, b, c, d]; m = np.ones_like(x, bool)
            for (p, q), (r, s) in zip(pts, pts[1:] + pts[:1]): m &= (r - p) * (y - q) - (s - q) * (k - p) >= 0
            return m
        def vent(b, *p):
            cx, cy = np.mean(p, axis=0); big = [(cx + (a - cx) * 1.16, cy + (c - cy) * 1.16) for a, c in p]; return hole(quad(*p), layer(b, quad(*big), DARK))
        base = layer(base, (y < 0.13 + 0.05 * k) | ((k < 0.30) & (y < 0.52)), DARK)                       # console et tableau de bord
        base = vent(base, (0.44, 0.22), (0.80, 0.17), (0.80, 0.40), (0.52, 0.44)); base = vent(base, (0.36, 0.53), (0.66, 0.49), (0.60, 0.70), (0.38, 0.72)); base = vent(base, (0.10, 0.80), (0.42, 0.79), (0.36, 0.90), (0.10, 0.91))
        line = 0.93 - 0.05 * y; base = layer(base, (k > line - 0.045) & (k < line) & (y > 0.16) & (y < 0.66), ORANGE)
        return layer(base, (k > 0.955) | (y > 0.965), DARK)
    out = [skin('h', hood, 44, 34, mat('Capot', image=canvas(1024, 1024, art, 2), rough=0.3), uv=True)]
    # bas de caisse : il descend devant les pieds puis se relève pour dégager la suspension
    def pan(u, v):
        f = F[0] + (F[-1] - F[0]) * v; a = (u - 0.5) * 2; k = abs(a); w, e, b = wide(f), hem(f), belly(f)
        return w * math.copysign(at(k, [0, 0.42, 0.62, 0.86, 1], [0, 0.62, 0.90, 1.07, 1.0]), a), f, b + (e - b) * at(k, [0, 0.42, 0.62, 0.86, 1], [0, 0.03, 0.30, 0.82, 1.0])
    out.append(skin('p', pan, 34, 34, shell()))
    for s in (-1, 1):
        # filets orange et nom sur le flanc
        out += [skin('d', lambda u, v, s=s, o=o: (lambda f, k: (lambda q: (q[0] + s * 0.004, q[1], q[2]))(pan(0.5 + s * k / 2, (f - F[0]) / (F[-1] - F[0]))))(0.48 + 0.40 * v - o * 1.6, 0.74 - 0.10 * v - o + 0.018 * u * (1 - 0.7 * v)), 2, 14, orange()) for o in (0, 0.035)]
        # prise d'air et enjoliveur du nez
        out.append(box('n', (s * 0.07, 1.545, 0.452), (0.06, 0.05, 0.022), black(), 0.008, (0.3, 0, -s * 0.5)))
    # optiques : deux blocs sous le pare-brise
    for s in (-1, 1):
        out.append(skin('f', lambda u, v, s=s: (lambda q: (q[0], q[1], q[2] + 0.012 + 0.02 * math.sin(math.pi * u) * math.sin(math.pi * v)))(hood(0.5 + s * (0.025 + 0.150 * u), 0.535 + 0.17 * v - 0.05 * u)), 10, 10, black()))
        out.append(skin('f', lambda u, v, s=s: (lambda q: (q[0], q[1] + 0.004, q[2] + 0.022 + 0.02 * math.sin(math.pi * u) * math.sin(math.pi * v)))(hood(0.5 + s * (0.045 + 0.110 * u), 0.565 + 0.105 * v - 0.04 * u)), 10, 10, glow()))
    # tableau de bord
    out += [box('e', (0, 0.66, 0.885), (0.30, 0.20, 0.045), black(), 0.018, (-0.62, 0, 0)), box('e', (0, 0.632, 0.915), (0.15, 0.10, 0.006), mat('Ecran', (0.05, 0.22, 0.30), 0.2), 0.002, (-0.62, 0, 0))]
    return out
def windshield():
    # base sur le capot, sommet penché vers le pilote
    def fn(u, v):
        a = (u - 0.5) * 2; w = at(v, [0, 0.35, 0.8, 1], [0.30, 0.285, 0.20, 0.115]); lean = at(v, [0, 0.5, 1], [0, 0.26, 0.47]); return w * math.sin(a * 1.25) / math.sin(1.25), 1.14 - lean - 0.30 * (1 - math.cos(a * 1.25)) * (1 - 0.35 * v), 0.775 + 0.60 * v + 0.05 * (1 - math.cos(a * 1.25)) * (1 - v) - 0.05 * a * a * ss(v, 0.6, 1)
    o = skin('PareBrise', fn, 28, 20, mat('Verre', (0.55, 0.62, 0.68), 0.05)); edge = [fn(0, i / 12) for i in range(13)] + [fn(i / 16, 1) for i in range(1, 16)] + [fn(1, 1 - i / 12) for i in range(13)]
    return join('PareBrise', [o]), tube('b', edge, 0.005, black(), 2, 3)
def saddle():
    top = lambda f: at(f, [-0.42, -0.30, -0.05, 0.18, 0.36, 0.44], [0.735, 0.74, 0.715, 0.735, 0.785, 0.80]); w = lambda f: at(f, [-0.42, -0.1, 0.2, 0.44], [0.215, 0.20, 0.165, 0.175])
    def pad(f0, f1, top, w, low, soft=0.05, p=0.55):
        def fn(u, v):
            c = (1 - math.cos(math.pi * v)) / 2; f = f0 + (f1 - f0) * c; d = min(f - f0, f1 - f); k = math.sqrt(max(0, 1 - (1 - min(1, d / soft)) ** 2)); x, h = ring(w(f) * (0.86 + 0.14 * k), low, top(f) - 0.035 * (1 - k), u, p, -0.12); return x, f, h
        return skin('s', fn, 32, 22, seat(), caps='ring')
    out = [pad(-0.42, 0.44, top, w, 0.50), pad(-0.76, -0.38, lambda f: at(f, [-0.76, -0.6, -0.38], [0.835, 0.815, 0.80]), lambda f: 0.205, 0.52)]
    # surpiqûres
    for f, k in ((-0.22, 1), (0.20, 1)): out.append(tube('q', [(ring(w(f), 0.50, top(f), u, 0.55, -0.12)[0] * 1.004, f + 0.05 * math.sin(math.pi * (u * 2)), ring(w(f), 0.50, top(f), u, 0.55, -0.12)[1] + 0.001) for u in np.linspace(0.06, 0.44, 15)], 0.0028, black(), 1, 2))
    # dossier du passager, ses poignées
    def back(u, v):
        t = (1 - math.cos(math.pi * v)) / 2; k = math.sqrt(max(0, 1 - abs(2 * t - 1) ** 5)); x, y = ring(0.155 * (0.55 + 0.45 * k) * (1 + 0.10 * math.sin(math.pi * t)), -0.05 * k, 0.05 * k, u, 0.62); return x, -0.735 + y - 0.10 * t + 0.05 * ss(t, 0.7, 1), 0.80 + 0.30 * t
    out.append(skin('s', back, 36, 22, seat(), caps='ring')); out.append(box('s', (0, -0.70, 0.92), (0.17, 0.05, 0.13), black(), 0.02, (0.25, 0, 0)))
    for s in (-1, 1): out += [tube('g', [(s * 0.21, -0.72, 0.62), (s * 0.255, -0.68, 0.70), (s * 0.255, -0.52, 0.72), (s * 0.22, -0.44, 0.66)], 0.013, black(), 2, 5), box('g', (s * 0.16, -0.80, 0.70), (0.03, 0.05, 0.30), black(), 0.01, (0.2, 0, 0))]
    return out
def frame():
    out = [box('t', (0, -0.40, 0.475), (0.645, 1.68, 0.085), black(), 0.012)]
    for s in (-1, 1):
        # flancs du tunnel, bandeau blanc et orange, inscription
        out.append(sheet('t', lambda u, v, s=s: (s * (0.322 + 0.004 * v), -1.20 + 1.62 * u, 0.50 - v * (0.185 - 0.06 * abs(2 * u - 1) ** 3)), 16, 3, 0.006, black(), 0))
        out += [sheet('t', lambda u, v, s=s: (s * 0.331, -0.92 + 1.18 * u + 0.05 * v, 0.505 - 0.062 * v), 4, 1, 0.003, white()), sheet('t', lambda u, v, s=s: (s * 0.332, -0.80 + 0.95 * u + 0.03 * v, 0.434 - 0.013 * v), 4, 1, 0.003, orange())]
        out.append(words('SECOURS', 0.066, red(), flank(s, 0.3335, -0.36, 0.474)))
        # marchepied ajouré et son longeron
        for i in range(5): out.append(rod('m', (s * (0.35 + 0.036 * i), -0.84, 0.325), (s * (0.35 + 0.036 * i), 0.30, 0.225), 0.006, grey(), 0.001, 8))
        for i in range(15): f = -0.82 + 1.10 * i / 14; h = 0.325 - 0.10 * (f + 0.84) / 1.14; out.append(box('m', (s * 0.425, f, h), (0.165, 0.016, 0.014), grey(), 0.002, seg=1))
        out += [tube('m', [(s * 0.33, -0.90, 0.40), (s * 0.44, -0.88, 0.34), (s * 0.507, -0.80, 0.318), (s * 0.507, -0.2, 0.268), (s * 0.507, 0.22, 0.232), (s * 0.44, 0.34, 0.25), (s * 0.36, 0.36, 0.30)], 0.0125, black(), 3, 6)]
        out.append(sheet('m', lambda u, v, s=s: (s * (0.35 + 0.15 * u), 0.29 + 0.10 * v, 0.226 + 0.15 * v), 3, 4, 0.008, black(), 0.002))
        # glissières et balancier de la chenille
        out += [box('r', (s * 0.115, -0.36, 0.052), (0.022, 1.16, 0.035), grey(), 0.004), rod('r', (s * 0.115, -0.55, 0.07), (s * 0.115, -0.20, 0.36), 0.013, steel()), rod('r', (s * 0.115, -0.02, 0.07), (s * 0.115, 0.22, 0.36), 0.013, steel())]
        for f in (-0.62, -0.28, 0.05): out += turned(wheel(s * 0.21, 0.066, 0.024), Matrix.Translation(P(0, f, 0.094)))
        out.append(box('r', (s * 0.315, REAR[0], REAR[1] + 0.05), (0.014, 0.05, 0.27), black(), 0.004))
    out += [coil((0, -0.30, 0.10), (0, -0.05, 0.37), 0.034, 0.006, 8, red()), rod('r', (0, -0.31, 0.09), (0, -0.04, 0.38), 0.016, steel())]
    # bavette, feu rouge et attelage à boule
    out += [sheet('b', lambda u, v: ((u - 0.5) * 0.66, -1.235 - 0.09 * v - 0.02 * v * v, 0.50 - 0.36 * v), 6, 8, 0.008, black(), 0.002), box('b', (0, -1.262, 0.462), (0.40, 0.016, 0.034), tail(), 0.005, (0.2, 0, 0))]
    out += [box('a', (0, -1.30, 0.385), (0.10, 0.14, 0.014), steel(), 0.003), rod('a', (0, -1.345, 0.39), (0, -1.345, 0.42), 0.013, steel())]
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=0.025, location=P(0, -1.345, 0.437)); b = bpy.context.object; b.data.transform(b.matrix_world); b.matrix_world = Matrix.Identity(4); out.append(finish(b, steel(), angle=80))
    return out
def rack():
    """Porte-bagages orange, caisse de premiers secours et arceau du gyrophare."""
    loop = [(0.29, -0.52, 0.535), (0.325, -0.80, 0.565), (0.33, -1.15, 0.585), (0.27, -1.36, 0.595), (0, -1.40, 0.60), (-0.27, -1.36, 0.595), (-0.33, -1.15, 0.585), (-0.325, -0.80, 0.565), (-0.29, -0.52, 0.535)]
    out = [tube('l', loop, 0.0165, orange(), 4, 8), box('l', (0, -1.02, 0.528), (0.60, 0.52, 0.010), grey(), 0.003)]
    for x, f in ((0.325, -1.12), (-0.325, -1.12), (0.2, -1.375), (-0.2, -1.375)): out.append(rod('l', (x * 0.94, f + 0.02, 0.50), (x, f, 0.59), 0.009, orange(), 0.001, 10))
    # caisse étanche, sangles et croix
    out += [box('c', (0, -1.05, 0.665), (0.50, 0.40, 0.25), red(), 0.025), box('c', (0, -1.05, 0.795), (0.525, 0.425, 0.045), red(), 0.018), rod('c', (-0.08, -1.05, 0.835), (0.08, -1.05, 0.835), 0.010, black())]
    out += [box('c', (x, -1.05, 0.668), (0.030, 0.432, 0.302), black(), 0.004) for x in (-0.17, 0.17)] + [box('c', (0, -1.2535, 0.665), (a, 0.006, b), white(), 0.001) for a, b in ((0.13, 0.042), (0.042, 0.13))]
    for s in (-1, 1): out += [box('c', (s * 0.2535, -1.05, 0.665), (0.006, a, b), white(), 0.001) for a, b in ((0.13, 0.042), (0.042, 0.13))]
    out.append(tube('a', [(0.305, -0.845, 0.545), (0.262, -0.86, 0.95), (0.215, -0.875, 1.40), (0.17, -0.885, 1.60), (0, -0.89, 1.655), (-0.17, -0.885, 1.60), (-0.215, -0.875, 1.40), (-0.262, -0.86, 0.95), (-0.305, -0.845, 0.545)], 0.019, orange(), 4, 10))
    out += [rod('a', (-0.225, -0.872, 1.33), (0.225, -0.872, 1.33), 0.013, orange()), box('a', (0, -0.885, 1.69), (0.17, 0.12, 0.012), orange(), 0.003), rod('a', (0, -0.885, 1.695), (0, -0.885, 1.715), 0.052, black(), 0.004, 28)]
    # projecteur de travail tourné vers l'arrière
    out += [box('a', (0, -0.915, 1.42), (0.13, 0.05, 0.085), black(), 0.01), box('a', (0, -0.943, 1.42), (0.108, 0.008, 0.063), glow(), 0.002), rod('a', (0, -0.89, 1.34), (0, -0.90, 1.39), 0.009, black())]
    return out
def lamp():
    a = [rod('g', (0, 0, 0), (0, 0, 0.062), 0.046, beacon(), 0.012, 28)]; o = join('Gyrophare', a); o.location = P(0, -0.885, 1.715); return o
def bumpers():
    out = [tube('b', [(s * x, f, h) for s, x, f, h in ((1, 0.27, 1.16, 0.40), (1, 0.285, 1.34, 0.385), (1, 0.23, 1.55, 0.385), (1, 0, 1.63, 0.385), (-1, 0.23, 1.55, 0.385), (-1, 0.285, 1.34, 0.385), (-1, 0.27, 1.16, 0.40))], 0.0165, orange(), 4, 8),
           tube('b', [(0.225, 1.55, 0.385), (0.205, 1.57, 0.47), (0, 1.635, 0.495), (-0.205, 1.57, 0.47), (-0.225, 1.55, 0.385)], 0.0145, orange(), 4, 8)]
    for s in (-1, 1):
        # triangles, amortisseur et son ressort, rotule
        hub = (s * 0.525, 1.10, 0.215)
        for f, h in ((0.97, 0.33), (1.22, 0.33)): out.append(rod('s', (s * 0.20, f, h), hub, 0.0135, black()))
        for f, h in ((1.00, 0.44), (1.18, 0.44)): out.append(rod('s', (s * 0.23, f, h), (s * 0.51, 1.10, 0.335), 0.011, black()))
        a, b = (s * 0.255, 1.07, 0.585), (s * 0.45, 1.095, 0.265); out += [rod('s', a, b, 0.017, steel()), coil(tuple(Vector(a) * 0.9 + Vector(b) * 0.1), tuple(Vector(a) * 0.25 + Vector(b) * 0.75), 0.036, 0.0065, 7, white())]
        out += [rod('s', (s * 0.54, 1.10, 0.19), (s * 0.51, 1.10, 0.36), 0.021, black()), rod('s', (s * 0.10, 0.93, 0.36), (s * 0.50, 1.02, 0.265), 0.009, steel())]
    return out
def ski():
    """Un ski ; origine au pivot de direction, au sol."""
    prof = lambda f: 0.012 + 0.165 * float(ss(f, 0.24, 0.66)) ** 1.6 + 0.03 * float(ss(-f, 0.36, 0.52)) ** 1.5
    out = [board('k', -0.50, 0.63, lambda f: 0.098 - 0.014 * float(ss(f, 0.3, 0.63)), prof, 0.016, decor=shell(), tip=0.16)]
    for s in (-1, 1): out.append(tube('k', [(s * 0.074, f, prof(f) + 0.024) for f in (-0.42, -0.2, 0.05, 0.25, 0.42, 0.53)], 0.0105, shell(), 2, 4))
    out += [box('k', (0, -0.02, 0.0065), (0.016, 0.62, 0.013), steel(), 0.003), box('k', (0, 0, 0.055), (0.066, 0.20, 0.07), black(), 0.012), tube('k', [(0, -0.03, 0.08), (0, -0.045, 0.15), (0, 0, 0.215)], 0.026, black(), 3, 5), rod('k', (-0.05, 0, 0.065), (0.05, 0, 0.065), 0.012, steel())]
    # anse orange pour dégager le ski à la main
    for s in (-1, 1): out.append(tube('k', [(s * 0.062, 0.12, 0.045), (s * 0.060, 0.22, 0.125), (s * 0.056, 0.40, 0.205), (s * 0.052, 0.54, 0.225), (s * 0.044, 0.60, 0.170)], 0.0115, orange(), 3, 6))
    out.append(box('k', (0, 0.535, 0.226), (0.118, 0.045, 0.018), orange(), 0.007, (0.25, 0, 0))); return join('Ski', out)
STEER = (0, 0.565, 0.86)
def handlebar():
    out = [rod('g', (0, 0.60, 0.80), (0, 0.515, 0.985), 0.020, black()), box('g', (0, 0.505, 1.0), (0.13, 0.055, 0.055), black(), 0.014, (-0.4, 0, 0))]
    out.append(tube('g', [(0.385, 0.365, 0.975), (0.24, 0.425, 0.995), (0.12, 0.50, 1.012), (0, 0.51, 1.005), (-0.12, 0.50, 1.012), (-0.24, 0.425, 0.995), (-0.385, 0.365, 0.975)], 0.0115, black(), 3, 6))
    out.append(tube('g', [(0.13, 0.497, 1.012), (0.085, 0.50, 1.085), (0, 0.50, 1.10), (-0.085, 0.50, 1.085), (-0.13, 0.497, 1.012)], 0.0095, red(), 3, 6))
    for s in (-1, 1):
        out += [rod('g', (s * 0.255, 0.418, 0.993), (s * 0.39, 0.363, 0.975), 0.0175, rubber(), 0.004), box('g', (s * 0.225, 0.435, 0.998), (0.05, 0.045, 0.05), black(), 0.01, (0, 0, -s * 0.4))]
        out.append(tube('g', [(s * 0.22, 0.47, 1.0), (s * 0.30, 0.445, 0.995), (s * 0.375, 0.41, 0.985)], 0.005, steel(), 2, 4))
        # protège-mains et rétroviseur
        out.append(sheet('g', lambda u, v, s=s: (s * (0.20 + 0.215 * u), 0.555 - 0.13 * u * u - 0.02 * abs(v - 0.5), 0.925 + 0.15 * v * (1 - 0.35 * u)), 10, 6, 0.008, shell(), 0.002))
    return join('Guidon', out, STEER)

# ------------------------------------------------------------ traîneau de secours
BOW, STERN = -0.92, -3.02
def sled():
    """Coque en fibre, brancards, frein à chaîne ; le blessé voyage tête vers l'amont, côté motoneige."""
    w = lambda f: at(f, [STERN, STERN + 0.25, -2.0, BOW - 0.35, BOW], [0.235, 0.30, 0.325, 0.30, 0.17]); low = lambda f: at(f, [STERN, STERN + 0.3, -1.6, BOW - 0.30, BOW], [0.13, 0.055, 0.05, 0.075, 0.27]); top = lambda f: at(f, [STERN, -2.2, BOW - 0.3, BOW], [0.33, 0.29, 0.315, 0.40])
    def tub(u, v):
        f = STERN + (BOW - STERN) * v; a = (u - 0.5) * 2; k = abs(a); return w(f) * math.copysign(at(k, [0, 0.55, 0.72, 0.93, 1], [0, 0.70, 0.86, 1.0, 1.08]), a), f, low(f) + (top(f) - low(f)) * at(k, [0, 0.55, 0.72, 0.93, 1], [0, 0.0, 0.16, 0.97, 1.0])
    out = [skin('c', tub, 40, 44, orange(), angle=50)]; s = out[0].modifiers.new('s', 'SOLIDIFY'); s.thickness = 0.010; s.offset = -1; bpy.context.view_layer.objects.active = out[0]; bpy.ops.object.modifier_apply(modifier='s')
    # bouts relevés, plat-bord, patins
    for f, g in ((BOW, 0.015), (STERN, -0.015)): out.append(skin('c', lambda u, v, f=f, g=g: (lambda q: (q[0] * (1 - 0.04 * v), f + g * v, q[2] + (top(f) - q[2]) * v))(tub(u, 1 if f == BOW else 0)), 24, 4, orange()))
    out.append(tube('c', [(tub(1, v)[0], tub(1, v)[1], tub(1, v)[2]) for v in np.linspace(0, 1, 9)] + [(0, BOW + 0.03, top(BOW) + 0.01)] + [(tub(0, v)[0], tub(0, v)[1], tub(0, v)[2]) for v in np.linspace(1, 0, 9)] + [(0, STERN - 0.03, top(STERN) + 0.01)], 0.017, black(), 3, 4, cyclic=True))
    for x in (-0.17, 0, 0.17): out.append(tube('c', [(x, f, low(f) - 0.012) for f in (STERN + 0.12, STERN + 0.4, -2.0, -1.5, BOW - 0.35, BOW - 0.12)], 0.014, black(), 2, 6))
    # timon en V jusqu'à la boule, tête d'attelage, brancards arrière
    for s in (-1, 1):
        out += [rod('t', (s * 0.24, BOW - 0.22, 0.31), (s * 0.03, -0.09, 0.43), 0.0155, steel()), rod('t', (s * 0.255, BOW - 0.22, 0.29), (s * 0.255, BOW - 0.22, 0.34), 0.026, black()), tube('t', [(s * 0.27, STERN + 0.30, 0.31), (s * 0.27, STERN - 0.05, 0.36), (s * 0.26, STERN - 0.34, 0.50), (s * 0.25, STERN - 0.52, 0.62)], 0.0145, steel(), 3, 6), rod('t', (s * 0.254, STERN - 0.40, 0.535), (s * 0.249, STERN - 0.54, 0.635), 0.021, rubber(), 0.004)]
    out += [rod('t', (-0.13, BOW + 0.32, 0.157), (0.13, BOW + 0.32, 0.157), 0.012, steel()), box('t', (0, -0.055, 0.440), (0.085, 0.14, 0.05), black(), 0.012), rod('t', (0, 0, 0.412), (0, 0, 0.474), 0.030, steel(), 0.006)]
    # matelas, têtière et sangles rouges
    out.append(skin('m', lambda u, v: (lambda f, q: (q[0], f, q[1]))(STERN + 0.13 + 1.74 * v, ring(0.245 * (1 - 0.1 * abs(2 * v - 1) ** 6), 0.075, 0.150 + 0.008 * math.sin(v * 40), u, 0.45)), 32, 60, mat('Matelas', (0.03, 0.11, 0.30), 0.7), caps='ring'))
    for s in (-1, 1): out.append(words('SECOURS', 0.115, white(), flank(s, 0.336, -1.95, 0.20, -0.22)))
    # fanion, pour être vu derrière une bosse
    out += [rod('d', (-0.285, STERN + 0.10, 0.30), (-0.285, STERN - 0.02, 1.62), 0.006, white(), 0.001, 8), sheet('d', lambda u, v: (-0.285 + 0.018 * math.sin(u * 5), STERN - 0.02 - 0.30 * u, 1.60 - 0.20 * v * (1 - u) - 0.10 * u), 8, 3, 0.003, orange())]
    return join('Traineau', out)
def patient():
    """Le blessé conditionné : couverture bordée, sangles, casque."""
    f0, f1 = STERN + 0.18, BOW - 0.62; shape = lambda v: at(v, [0, 0.07, 0.35, 0.62, 0.85, 1], [0.105, 0.185, 0.125, 0.165, 0.195, 0.12]); foil = mat('Survie', (0.80, 0.52, 0.10), 0.25, 0.85)
    def fn(u, v): a = u * math.pi; f = f0 + (f1 - f0) * v; q = shape(v); return -0.262 * math.cos(a) * (0.92 + 0.08 * v), f, 0.135 + q * math.sin(a) ** 0.75 * (1 + 0.045 * math.sin(a * 5 + v * 22) * math.sin(v * 9)) + 0.018 * math.cos(a * 2) ** 2 * (1 if q > 0.12 else 0.5)
    out = [skin('p', fn, 34, 56, mat('Couverture', (0.42, 0.035, 0.03), 0.92))]; out.append(skin('p', lambda u, v: (lambda q: (q[0] * 1.02, f1 - 0.03 + 0.085 * v, q[2] + 0.004 + 0.012 * math.sin(u * 34)))(fn(u, 0.985)), 60, 4, foil))
    for v in (0.22, 0.52, 0.80): out.append(sheet('p', lambda u, w, v=v: (lambda q: (q[0] * 1.03, q[1], q[2] + 0.006))(fn(u, v + 0.026 * (w - 0.5))), 26, 1, 0.006, black()))
    # tête : visage tourné vers le ciel, casque et masque relevé
    def ball(c, r, m, cut=None, name='h'):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=36, ring_count=24, radius=1); o = bpy.context.object; o.data.transform(Matrix.Translation(P(*c)) @ Matrix.Diagonal((r[0], r[1], r[2], 1)))
        if cut: bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if cut(f.calc_center_median())], context='FACES'); bm.to_mesh(o.data); bm.free()
        return finish(o, m, angle=80)
    h = f1 + 0.155; out += [ball((0, h, 0.225), (0.077, 0.108, 0.092), mat('Peau', (0.62, 0.36, 0.25), 0.6)), ball((0, h - 0.012, 0.318), (0.013, 0.020, 0.018), mat('Peau')), ball((0, h + 0.040, 0.222), (0.112, 0.130, 0.120), mat('Casque', (0.10, 0.32, 0.42), 0.3), lambda c: c.z > 0.262 and -c.y < h + 0.062)]
    out.append(skin('v', lambda u, v: (0.088 * math.sin((u - 0.5) * 2.5), h + 0.045 + 0.055 * v, 0.345 - 0.05 * (1 - math.cos((u - 0.5) * 2.5)) + 0.012 * math.sin(math.pi * v) - 0.028 * v), 18, 5, mat('Ecran', (0.05, 0.22, 0.30), 0.2)))
    out.append(tube('v', [(-0.075, h - 0.05, 0.20), (-0.06, h - 0.095, 0.27), (0, h - 0.11, 0.285), (0.06, h - 0.095, 0.27), (0.075, h - 0.05, 0.20)], 0.028, mat('Couverture'), 3, 5)); return join('Blesse', out)

# ------------------------------------------------------------ matériel posé dans la neige
def marker():
    """Skis en croix plantés en amont du blessé ; origine dans la neige."""
    out = []
    for s in (-1, 1):
        k = board('x', -0.45, 1.18, lambda f: 0.043, lambda f: 0.10 * float(ss(f, 0.92, 1.18)) ** 1.4, 0.012, decor=orange() if s > 0 else white(), tip=0.07, nu=36, nv=4); m = Matrix.Translation(P(0, s * 0.012, 0.42)) @ Matrix.Rotation(s * 0.42, 4, 'Y') @ Matrix.Translation((0, 0, -0.42)) @ Matrix.Rotation(-math.pi / 2, 4, 'X'); k.data.transform(m)
        b = box('x', (0, 0.35, 0.035), (0.06, 0.24, 0.045), black(), 0.01); b.data.transform(m); out += [k, b]
    return join('Croix', out)
def beacon_pole():
    out = [rod('p', (0, 0, -0.3), (0, 0, 1.75), 0.016, orange(), 0.002, 12), box('p', (0, 0.012, 1.45), (0.36, 0.012, 0.36), red(), 0.004)] + [box('p', (0, 0.020, 1.45), (a, 0.008, b), white(), 0.001) for a, b in ((0.24, 0.075), (0.075, 0.24))]
    return join('Balise', out)

glass, trim = windshield()
body = join('Motoneige', bodywork() + [trim] + saddle() + frame() + rack() + bumpers())
parts = [body, glass, track(), lug(), idler(), lamp(), ski(), handlebar(), sled(), patient(), marker(), beacon_pole()]
body['guidon'] = list(STEER); body['attelage'] = [0, -1.345, 0.437]; body['pivots'] = [0.54, 1.10]
bpy.ops.object.select_all(action='DESELECT')
for o in parts: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB', use_selection=True, export_apply=True, export_extras=True, export_yup=True, export_image_format='WEBP', export_animations=False)
print('glb', round(OUT.stat().st_size / 1024), 'Ko')

# ------------------------------------------------------------ scène Blender, et image de contrôle
ob = bpy.data.objects; sk = ob['Ski']; sk.location = P(0.54, 1.10, 0); twin = bpy.data.objects.new('Ski droit', sk.data); twin.location = P(-0.54, 1.10, 0); bpy.context.scene.collection.objects.link(twin)
path = np.array(ob['Chenille']['tour']).reshape(-1, 2); n = 54; pick = lambda t: np.array([np.interp(t % 1 * len(path), np.arange(len(path) + 1), np.append(path[:, k], path[0, k])) for k in (0, 1)])
for i in range(n):
    a, b = pick(i / n), pick(i / n + 0.004); d = (b - a) / np.linalg.norm(b - a); l = bpy.data.objects.new('Crampon posé', ob['Crampon'].data); bpy.context.scene.collection.objects.link(l)
    l.matrix_world = Matrix.Translation(P(0, *a)) @ Matrix.Rotation(-math.atan2(d[1], d[0]), 4, 'X') @ Matrix.Rotation(math.pi, 4, 'Y')
ob['Crampon'].hide_render = ob['Crampon'].hide_viewport = True
for k in ('Traineau', 'Blesse'): ob[k].location = P(0, -1.345, 0)
ob['Croix'].location = P(-1.6, 0.6, 0); ob['Balise'].location = P(-1.6, -0.6, 0)
g = MATS['Verre']; g.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = 0.22; g.surface_render_method = 'BLENDED'
bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'motoneige.blend'), compress=True)
if '--' in sys.argv:
    img, view = sys.argv[sys.argv.index('--') + 1:][:2]; sc = bpy.context.scene; sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x, sc.render.resolution_y = 1100, 760
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.74, 0.9, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.8
    bpy.ops.mesh.primitive_plane_add(size=60); bpy.context.object.data.materials.append(mat('Neige', (0.85, 0.88, 0.93), 0.9)); bpy.ops.object.light_add(type='SUN', rotation=(0.8, 0.25, 0.9)); bpy.context.object.data.energy = 3.4
    look = {'profil': ((-5.4, 0.15, 1.35), (0, 0.13, 0.62), 45), 'avant': ((2.7, 3.6, 1.5), (0, 0.35, 0.62), 42), 'arriere': ((2.3, -3.6, 1.7), (0, -0.5, 0.65), 42), 'traineau': ((3.4, -4.6, 2.1), (0, -2.0, 0.4), 36), 'dessus': ((0.9, 1.9, 4.2), (0, -1.2, 0.3), 32)}
    for v in view.split(','):
        c, t, lens = look[v]; bpy.ops.object.camera_add(location=P(*c)); cam = bpy.context.object; cam.rotation_euler = (P(*t) - cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens; sc.camera = cam; sc.render.filepath = img.replace('%', v); bpy.ops.render.render(write_still=True)
