"""Matériel des activités : dameuse, traîneau à chiens, bouée, luge en convoi, chariot de tyrolienne, flambeau, jalon.

blender -b --python-exit-code 1 --python tools/activites.py [-- image.png]
Écrit public/data/activites.glb et tools/activites.blend. Repères et outils de tools/engins.py et tools/motoneige.py.
Dameuse : chenilles de 1,5 m, 4,2 m hors tout, lame et fraise de 5,4 m, cotes courantes d'une machine de piste ; sans marque.
"""
import sys, math
from pathlib import Path
SRC = (Path(__file__).resolve().parent / 'motoneige.py').read_text()
exec(SRC[SRC.index('import sys'):SRC.index('# ------------------------------------------------------------ chenille')])
OUT = HERE.parent / 'public/data/activites.glb'
red, dark, glass = lambda: mat('Rouge machine', (0.62, 0.02, 0.014), 0.32), lambda: mat('Coque', (0.026, 0.028, 0.032), 0.45), lambda: mat('Vitre', (0.02, 0.035, 0.05), 0.06, 0.2)
wood, rope, canvas_, yellow = lambda: mat('Frene', (0.42, 0.22, 0.085), 0.45), lambda: mat('Corde', (0.55, 0.5, 0.4), 0.9), lambda: mat('Toile', (0.05, 0.13, 0.32), 0.85), lambda: mat('Jaune', (0.9, 0.55, 0.02), 0.45)
both = lambda f: [o for s in (-1, 1) for o in f(s)]
parts = []

# ------------------------------------------------------------ dameuse
WHEELS = [(-1.95, 0.52, 0.44), (-1.0, 0.36, 0.31), (-0.2, 0.36, 0.31), (0.6, 0.36, 0.31), (1.4, 0.36, 0.31), (2.05, 0.56, 0.36)]
def hull(n=132):
    """Tour de chenille : enveloppe convexe des roues."""
    p = np.array([(f + r * math.cos(a), h + r * math.sin(a)) for f, h, r in WHEELS for a in np.linspace(0, 2 * math.pi, 60, endpoint=False)]); p = p[np.lexsort((p[:, 1], p[:, 0]))]
    def half(q):
        out = []
        for v in q:
            while len(out) > 1 and np.cross(out[-1] - out[-2], v - out[-2]) <= 0: out.pop()
            out.append(v)
        return out[:-1]
    cross = lambda a, b: a[0] * b[1] - a[1] * b[0]; np.cross = cross
    h = np.array(half(p) + half(p[::-1])); h = np.vstack([h, h[:1]]); s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(h, axis=0).T))]); t = np.linspace(0, s[-1], n + 1)[:-1]; return np.column_stack([np.interp(t, s, h[:, 0]), np.interp(t, s, h[:, 1])]), s[-1]
path, length = hull(); W0, W1 = 0.62, 2.08
def track():
    vs, fs, n = [], [], len(path); d = np.roll(path, -1, 0) - np.roll(path, 1, 0); q = np.column_stack([d[:, 1], -d[:, 0]]); q /= np.linalg.norm(q, axis=1)[:, None]
    bands = [(W0, W0 + 0.22), (1.0, 1.24), (1.44, 1.68), (W1 - 0.22, W1)]
    for a, b in bands:
        at0 = len(vs)
        for (f, h), (u, v) in zip(path, q):
            for x, k in ((a, 0), (b, 0), (b, -0.018), (a, -0.018)): vs.append(P(x, f + u * k, h + v * k))
        fs += [(at0 + i * 4 + k, at0 + i * 4 + (k + 1) % 4, at0 + (i + 1) % n * 4 + (k + 1) % 4, at0 + (i + 1) % n * 4 + k) for i in range(n) for k in range(4)]
    o = mesh('b', vs, fs); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); o = join('Bande', [finish(o, rubber(), angle=30)])
    o['tour'] = [round(float(v), 4) for v in path.ravel()]; o['longueur'] = float(length); return o
parts.append(track())
parts.append(join('Barrette', [box('b', ((W0 + W1) / 2, 0, 0.012), (W1 - W0 + 0.08, 0.07, 0.024), mat('Alu', (0.55, 0.57, 0.6), 0.42, 0.7), 0.006, seg=1), box('b', ((W0 + W1) / 2, 0, 0.045), (W1 - W0 + 0.06, 0.018, 0.06), mat('Alu'), 0.004, seg=1)]))
def wheel(f, h, r):
    x = (W0 + W1) / 2; out = []
    for w in (0.92, 1.34, 1.78): out += [rod('w', (w - 0.08, f, h), (w + 0.08, f, h), r - 0.02, rubber(), 0.02, 28), rod('w', (w - 0.09, f, h), (w + 0.09, f, h), r * 0.62, mat('Jante', (0.72, 0.73, 0.75), 0.4, 0.3), 0.01, 20)]
    return out + [rod('w', (0.5, f, h), (1.95, f, h), 0.05, steel())]
body = [o for w in WHEELS for o in wheel(*w)]; body += [o for w in WHEELS for o in turned(wheel(*w), Matrix.Scale(-1, 4, (1, 0, 0)))]
body += [box('c', (0, 0.05, 0.72), (1.16, 4.5, 0.5), dark(), 0.05), box('c', (0, -0.55, 1.05), (3.3, 2.7, 0.14), dark(), 0.04)]
body += both(lambda s: [box('g', (s * 1.36, 0.1, 1.13), (1.5, 4.0, 0.05), red(), 0.02), box('g', (s * 1.36, 2.14, 1.03), (1.5, 0.3, 0.05), red(), 0.02, (-0.7, 0, 0)), box('g', (s * 1.36, -1.98, 1.03), (1.5, 0.34, 0.05), dark(), 0.02, (0.6, 0, 0)), box('m', (s * 2.09, 1.75, 1.05), (0.03, 0.4, 0.24), rubber(), 0.005)])
# cabine avancée, vitrée sur trois faces, et montants
F0, F1 = 0.42, 2.02
def cab(u, v, grow=0.0):
    h = 1.12 + 1.52 * v; t = v ** 1.5; a = u * 2 * math.pi; c, s = math.cos(a), math.sin(a); p = 0.36; w = 1.12 - 0.17 * t + grow; back, front = F0 + 0.03 * t - grow, F1 + 0.12 * math.sin(math.pi * min(1, v * 1.15)) - 0.42 * t + grow
    return w * math.copysign(abs(c) ** p, c), (back + front) / 2 + (front - back) / 2 * math.copysign(abs(s) ** p, s), h
body += [skin('cab', lambda u, v: cab(u, 0.34 * v, 0.004), 56, 8, red()), skin('cab', lambda u, v: cab(u, 0.9 + 0.1 * v, 0.02), 56, 4, red(), caps=True), skin('cab', lambda u, v: cab(u, 0.0 + 0.02 * v, 0.02), 56, 2, dark(), caps=True)]
for u, m in ((0.09, dark), (0.41, dark), (0.59, dark), (0.91, dark), (0.2, dark)):
    if m is dark and u == 0.2: continue
    body.append(tube('p', [cab(u, v, 0.012) for v in (0.33, 0.5, 0.7, 0.92)], 0.035, dark(), 3, 6))
body += [tube('p', [cab(u, 0.345, 0.012) for u in np.linspace(0, 1, 41)[:-1]], 0.02, dark(), 2, 3, True), tube('p', [cab(u, 0.9, 0.012) for u in np.linspace(0, 1, 41)[:-1]], 0.024, dark(), 2, 3, True)]
body += [box('t', (0, 1.02, 2.66), (1.5, 0.9, 0.05), red(), 0.02), *both(lambda s: [box('r', (s * 1.32, 1.72, 2.0), (0.06, 0.2, 0.42), dark(), 0.03), rod('r', (s * 1.0, 1.7, 2.18), (s * 1.3, 1.72, 2.12), 0.016, dark()), box('po', (s * 1.131, 0.95, 1.55), (0.012, 0.75, 0.05), dark(), 0.004), box('ma', (s * 1.36, 1.1, 1.18), (0.42, 0.5, 0.05), mat('Alu'), 0.01)])]
# compartiment moteur, échappement, benne
body += [box('mo', (0, -0.42, 1.5), (2.0, 1.5, 0.86), red(), 0.09), box('gr', (0, -0.42, 1.95), (1.4, 1.0, 0.03), dark(), 0.01), *[box('gr', (0, -0.82 + i * 0.13, 1.975), (1.3, 0.05, 0.03), black(), 0.008) for i in range(7)], *both(lambda s: [box('gr', (s * 1.006, -0.45, 1.58), (0.02, 1.0, 0.42), dark(), 0.01), *[box('gr', (s * 1.02, -0.45, 1.42 + i * 0.075), (0.02, 0.94, 0.03), black(), 0.006) for i in range(5)]]), rod('ec', (0.78, -0.95, 1.9), (0.78, -0.95, 2.72), 0.065, steel()), rod('ec', (0.78, -0.95, 2.70), (0.78, -1.06, 2.84), 0.06, steel())]
body += [box('be', (0, -1.62, 1.24), (3.0, 1.05, 0.08), dark(), 0.02), *both(lambda s: [box('be', (s * 1.5, -1.62, 1.42), (0.05, 1.05, 0.34), dark(), 0.015)]), box('be', (0, -2.13, 1.42), (3.0, 0.05, 0.34), dark(), 0.015)]
# rampe de phares, gyrophare
body += [tube('ra', [(-0.9, 1.32, 2.72), (-0.88, 1.32, 2.86), (0.88, 1.32, 2.86), (0.9, 1.32, 2.72)], 0.022, dark(), 3, 6)]
for x in (-0.72, -0.43, 0.43, 0.72): body += [rod('ph', (x, 1.27, 2.9), (x, 1.4, 2.88), 0.1, dark(), 0.012, 20), rod('ph', (x, 1.395, 2.881), (x, 1.408, 2.879), 0.085, glow(), 0.002, 20)]
body += both(lambda s: [box('ph', (s * 0.86, 2.06, 1.28), (0.34, 0.06, 0.15), dark(), 0.02), box('ph', (s * 0.86, 2.093, 1.28), (0.29, 0.02, 0.1), glow(), 0.008), box('fe', (s * 1.42, -2.16, 1.42), (0.1, 0.03, 0.2), tail(), 0.006)])
body += [box('nu', (0, 2.075, 1.3), (0.5, 0.03, 0.17), white(), 0.01), rod('gy', (0, 0.72, 2.68), (0, 0.72, 2.76), 0.07, dark()), rod('gy', (0, 0.72, 2.76), (0, 0.72, 2.9), 0.062, beacon(), 0.02)]
body += [box('si', (x, 0.95, 1.42), (0.5, 0.5, 0.14), seat(), 0.05) for x in (-0.4, 0.42)] + [box('si', (x, 0.72, 1.76), (0.48, 0.13, 0.62), seat(), 0.05, (-0.12, 0, 0)) for x in (-0.4, 0.42)] + [box('co', (0, 1.72, 1.5), (1.5, 0.24, 0.16), dark(), 0.05), box('ec', (0.32, 1.62, 1.7), (0.26, 0.03, 0.18), mat('Ecran', (0.03, 0.2, 0.28), 0.2), 0.01, (0.3, 0, 0))]
parts.append(join('Dameuse', body)); parts.append(join('DameuseVitres', [skin('v', lambda u, v: cab(u, 0.34 + 0.56 * v), 56, 10, glass())]))
# lame : bouclier creux, ailes et vérins ; origine à l'axe
def blade(u, v):
    a = (u - 0.5) * 2; k = max(0, (abs(a) - 0.72) / 0.28); h = -0.62 + 1.06 * v; return a * 2.72, 1.32 + 0.6 * k - 0.24 * math.sin(math.pi * (0.1 + 0.8 * v)) + 0.1 * v, h
teeth = [box('d', (blade((i + 0.5) / 30, 0)[0], blade((i + 0.5) / 30, 0)[1], -0.655), (0.11, 0.03, 0.11), mat('Alu'), 0.006, seg=1) for i in range(30)]
o = join('Lame', [sheet('l', blade, 40, 10, 0.05, red(), 0.0), *teeth, tube('l', [blade(u, 1.0) for u in np.linspace(0.02, 0.98, 13)], 0.045, dark(), 3, 4), *both(lambda s: [tube('br', [(s * 0.5, 0, 0), (s * 0.55, 0.6, -0.08), (s * 0.62, 1.12, -0.2)], 0.075, dark()), rod('ve', (s * 0.3, 0.0, 0.32), (s * 0.4, 0.62, 0.18), 0.055, dark()), rod('ve', (s * 0.4, 0.62, 0.18), (s * 0.45, 1.12, 0.1), 0.032, steel())])]); o.location = P(0, 2.32, 0.72); parts.append(o)
# fraise et peigne de finition ; origine à l'attelage
o = join('Fraise', [tube('b', [(0, 0, 0.25), (0, -0.45, 0.3), (0, -0.85, 0.05)], 0.1, dark()), *both(lambda s: [tube('b', [(s * 0.6, 0, 0.1), (s * 0.7, -0.6, 0.1), (s * 0.9, -0.95, -0.12)], 0.06, dark()), box('fl', (s * 1.37, -1.05, -0.12), (2.66, 0.62, 0.32), dark(), 0.08), box('fl', (s * 1.37, -1.0, 0.055), (2.5, 0.4, 0.03), red(), 0.01), rod('fl', (s * 0.08, -1.02, -0.25), (s * 2.68, -1.02, -0.25), 0.13, mat('Alu'), 0.0, 18), box('pe', (s * 1.37, -1.58, -0.375), (2.66, 0.6, 0.03), rubber(), 0.008, (-0.05, 0, 0)), *[box('pe', (s * (0.1 + i * 0.13), -1.72, -0.39), (0.05, 0.34, 0.035), black(), 0.008, (-0.05, 0, 0), 1) for i in range(20)], box('ga', (s * 2.74, -1.2, -0.2), (0.05, 0.9, 0.34), red(), 0.02)])]); o.location = P(0, -2.2, 0.42); parts.append(o)

# ------------------------------------------------------------ traîneau de musher, 2,6 m, origine au sol sous le musher
def sleigh():
    out = both(lambda s: [tube('pa', [(s * 0.27, -0.62, 0.035), (s * 0.27, 0.2, 0.03), (s * 0.27, 1.5, 0.03), (s * 0.27, 1.85, 0.09), (s * 0.25, 2.05, 0.3), (s * 0.2, 2.02, 0.5)], 0.02, wood(), 3, 8), box('se', (s * 0.27, 0.45, 0.012), (0.05, 2.15, 0.014), black(), 0.004), box('pi', (s * 0.27, -0.28, 0.06), (0.1, 0.5, 0.02), rubber(), 0.008),
        *[rod('mo', (s * 0.27, f, 0.035), (s * 0.25, f - 0.03, 0.24 if f > 0.3 else 0.24), 0.016, wood()) for f in (0.35, 0.9, 1.45)], tube('do', [(s * 0.27, 0.02, 0.04), (s * 0.26, 0.12, 0.55), (s * 0.24, 0.05, 0.95), (s * 0.18, -0.03, 1.03), (0, -0.05, 1.045)], 0.017, wood(), 3, 8), tube('ri', [(s * 0.25, 0.1, 0.6), (s * 0.255, 0.8, 0.52), (s * 0.24, 1.6, 0.38), (s * 0.2, 2.02, 0.42)], 0.014, wood(), 3, 8), tube('bo', [(s * 0.26, 0.28, 0.26), (s * 0.26, 1.0, 0.26), (s * 0.24, 1.75, 0.27)], 0.015, wood(), 3, 6)])
    out += [box('la', (x, 1.02, 0.262), (0.07, 1.5, 0.014), wood(), 0.004) for x in np.linspace(-0.2, 0.2, 5)] + [rod('tr', (-0.26, f, 0.25), (0.26, f, 0.25), 0.015, wood()) for f in (0.35, 0.9, 1.45)]
    out += [tube('br', [(-0.32, 1.72, 0.28), (-0.22, 2.1, 0.34), (0, 2.22, 0.36), (0.22, 2.1, 0.34), (0.32, 1.72, 0.28)], 0.022, wood(), 3, 10), rod('ba', (-0.24, 0.1, 0.72), (0.24, 0.1, 0.72), 0.013, wood())]
    # sac de toile, gonflé, et frein à griffes entre les patins
    bag = lambda u, v: (lambda a, e: (0.235 * e * math.copysign(abs(math.cos(a)) ** 0.6, math.cos(a)), 0.3 + 1.42 * v, 0.44 + (0.17 + 0.07 * (1 - v)) * e * math.copysign(abs(math.sin(a)) ** 0.7, math.sin(a))))(u * 2 * math.pi, min(1, 6 * v + 0.35, 6 * (1 - v) + 0.35))
    out += [skin('sa', bag, 30, 24, canvas_(), caps=True)] + [tube('co', [(-0.25, f, 0.3), (-0.2, f, 0.62 - 0.05 * f), (0.2, f, 0.62 - 0.05 * f), (0.25, f, 0.3)], 0.008, rope(), 2, 6) for f in (0.55, 0.95, 1.35)]
    out += [box('fr', (0, -0.12, 0.13), (0.36, 0.05, 0.03), mat('Alu'), 0.006), *[rod('fr', (x, -0.12, 0.13), (x, -0.16, 0.05), 0.008, steel()) for x in (-0.12, 0, 0.12)], tube('an', [(0, 2.22, 0.36), (0, 2.32, 0.37), (0, 2.38, 0.37)], 0.012, steel())]
    return join('Traineau', out)
parts.append(sleigh())

# ------------------------------------------------------------ bouée de 1,3 m : boudin, toile de fond, poignées
def ring_(u, v):
    a, b = u * 2 * math.pi, v * 2 * math.pi; r = 0.46 + 0.19 * math.cos(b); return r * math.cos(a), r * math.sin(a), 0.19 + 0.18 * math.sin(b)
def buoy():
    def art(x, y): k = (x * 4) % 1; one_ = k < 0.5; return layer(layer([np.full_like(x, c) for c in (0.02, 0.21, 0.55)], one_, (0.9, 0.38, 0.01)), np.abs(k - 0.5) < 0.03, (0.9, 0.9, 0.9))
    out = [skin('b', ring_, 56, 20, mat('Bouee', image=canvas(1024, 256, art, 2), rough=0.42), uv=True), rod('f', (0, 0, 0.05), (0, 0, 0.075), 0.47, dark(), 0.01, 32)]
    for a in (0.0, math.pi / 2, math.pi, -math.pi / 2):
        for d in (-0.18,): q = [ring_((a + t) / (2 * math.pi), 0.16) for t in (d, d * 0.5, 0, -d * 0.5, -d)]; out.append(tube('p', [(x * (1 + 0.05 * k), y * (1 + 0.05 * k), h + 0.055 * k) for (x, y, h), k in zip(q, (0, 0.8, 1, 0.8, 0))], 0.013, black(), 3, 6))
    return join('Bouee', out + [tube('l', [(0, 0.62, 0.17), (0, 0.72, 0.13), (0, 0.8, 0.12)], 0.014, yellow())])
parts.append(buoy())

# ------------------------------------------------------------ luge du convoi : coque moulée, siège, poignées, attache
def snake():
    top = lambda u, v: (lambda a, f: ((0.29 - 0.07 * v ** 3) * a, f, 0.13 + 0.05 * abs(a) ** 3 + 0.14 * ss(v, 0.72, 1) - 0.035 * (1 - a * a) * ss(v, 0.05, 0.2) * (1 - ss(v, 0.6, 0.75)) + 0.06 * (1 - ss(v, 0, 0.09))))((u - 0.5) * 2, -0.5 + 1.12 * v)
    out = [sheet('c', top, 18, 30, 0.018, red(), 0.004), *both(lambda s: [tube('p', [(s * 0.21, -0.5, 0.03), (s * 0.21, 0.3, 0.025), (s * 0.2, 0.52, 0.1), (s * 0.18, 0.62, 0.24)], 0.024, dark(), 3, 6), *[rod('m', (s * 0.21, f, 0.03), (s * 0.23, f, 0.13), 0.018, dark()) for f in (-0.35, 0.0, 0.32)], tube('h', [(s * 0.27, -0.12, 0.17), (s * 0.31, -0.08, 0.235), (s * 0.31, 0.08, 0.235), (s * 0.27, 0.12, 0.17)], 0.014, black(), 3, 6)]), box('s', (0, -0.18, 0.122), (0.4, 0.46, 0.05), seat(), 0.02), tube('d', [(-0.2, -0.46, 0.14), (-0.19, -0.5, 0.3), (0.19, -0.5, 0.3), (0.2, -0.46, 0.14)], 0.016, dark(), 3, 8), rod('a', (0, 0.6, 0.12), (0, 0.78, 0.1), 0.014, steel())]
    return join('Luge', out)
parts.append(snake())

# ------------------------------------------------------------ chariot de tyrolienne, origine sur le câble ; barre qui porte le harnais et les skis
def trolley():
    out = [*both(lambda s: [box('f', (s * 0.032, 0, -0.03), (0.008, 0.46, 0.15), mat('Alu'), 0.004)]), *[rod('g', (-0.025, f, 0.045), (0.025, f, 0.045), 0.045, dark(), 0.006, 20) for f in (-0.17, 0.17)], *[rod('g', (-0.045, f, 0.045), (0.045, f, 0.045), 0.01, steel()) for f in (-0.17, 0.17)], rod('b', (0, 0, -0.1), (0, 0, -0.32), 0.014, steel()), tube('q', [(0, -0.62, -0.34), (0, 0, -0.32), (0, 0.5, -0.34)], 0.022, mat('Alu'), 4, 6), box('k', (0, 0, -0.055), (0.05, 0.12, 0.06), yellow(), 0.008)]
    return join('Chariot', out)
parts.append(trolley())
# ------------------------------------------------------------ flambeau, jalon de piste, panneau
parts.append(join('Flambeau', [rod('m', (0, 0, -0.16), (0, 0, 0.3), 0.017, wood()), rod('c', (0, 0, 0.27), (0, 0, 0.5), 0.028, mat('Cire', (0.75, 0.6, 0.35), 0.6), 0.006), rod('g', (0, 0, 0.255), (0, 0, 0.262), 0.06, mat('Carton', (0.6, 0.5, 0.36), 0.9), 0.0)]))
parts.append(join('Jalon', [rod('m', (0, 0, 0), (0, 0, 1.9), 0.022, mat('Orange jalon', (0.95, 0.2, 0.01), 0.5)), rod('m', (0, 0, 1.45), (0, 0, 1.75), 0.024, white()), rod('d', (0, -0.03, 1.62), (0, 0.03, 1.62), 0.17, mat('Disque', (0.03, 0.2, 0.62), 0.45), 0.004, 28)]))

bpy.ops.object.select_all(action='DESELECT')
for o in parts: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB', use_selection=True, export_apply=True, export_extras=True, export_yup=True, export_image_format='WEBP', export_animations=False); print('glb', round(OUT.stat().st_size / 1024), 'Ko')
ob = bpy.data.objects; n = 74
for s in (1, -1):
    for i in range(n):
        k = i / n * len(path); a, b = path[int(k) % len(path)], path[(int(k) + 1) % len(path)]; q = a + (b - a) * (k % 1); d = (b - a) / np.linalg.norm(b - a); l = bpy.data.objects.new('Barrette posée', ob['Barrette'].data); bpy.context.scene.collection.objects.link(l)
        l.matrix_world = Matrix.Scale(s, 4, (1, 0, 0)) @ Matrix.Translation(P(0, *q)) @ Matrix.Rotation(-math.atan2(d[1], d[0]), 4, 'X') @ Matrix.Rotation(math.pi, 4, 'Y') @ Matrix.Scale(-1, 4, (1, 0, 0))
ob['Barrette'].hide_render = True; t = bpy.data.objects.new('Bande droite', ob['Bande'].data); t.scale.x = -1; bpy.context.scene.collection.objects.link(t)
for name, x, f in (('Traineau', 5.2, 1.5), ('Bouee', 5.6, -1.0), ('Luge', 7.0, 1.2), ('Chariot', 7.2, -0.8), ('Flambeau', 6.4, -1.9), ('Jalon', 7.9, 0.2)): ob[name].location = P(x, f, {'Chariot': 1.0, 'Flambeau': 0.3}.get(name, 0))
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if args:
    s = bpy.context.scene; s.render.engine = 'BLENDER_EEVEE'; s.render.resolution_x, s.render.resolution_y = 760, 500; s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True; s.world.node_tree.nodes['Background'].inputs[0].default_value = (0.6, 0.72, 0.88, 1)
    g = mesh('sol', [P(-30, -30, 0), P(30, -30, 0), P(30, 30, 0), P(-30, 30, 0)], [(0, 1, 2, 3)]); finish(g, mat('Neige', (0.85, 0.88, 0.92), 0.9)); l = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); l.data.energy = 3; l.rotation_euler = (0.8, 0.2, 0.6); s.collection.objects.link(l); cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(cam); s.camera = cam; cam.data.lens = 45
    for i, (eye, to) in enumerate(((P(6.5, 9.0, 3.6), P(0, 0.2, 1.1)), (P(-7.5, -8.5, 3.8), P(0, -0.3, 1.1)), (P(9.0, 5.6, 2.2), P(6.3, 0.2, 0.4)))): cam.location = eye; cam.rotation_euler = (to - eye).to_track_quat('-Z', 'Y').to_euler(); s.render.filepath = args[0].replace('.png', f'-{i}.png'); bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(g)
bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'activites.blend'), compress=True)
