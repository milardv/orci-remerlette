"""Skieur et garde-robe : volumes implicites (champs de distance) maillés par OpenVDB, liés au squelette.

Repère du jeu : x vers la gauche du skieur, y en haut, z devant. Les bras sont modelés écartés puis rabattus le long du corps.
"""
import json
import pathlib
import struct
import sys

import bmesh
import bpy
import numpy as np
import openvdb

root = pathlib.Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
rng = np.random.default_rng(1850)

OPEN = np.radians(36)                       # écartement des bras pendant le modelage
SX, SY, ARM = 0.19, 1.47, 0.3               # épaule, longueur du bras et de l'avant-bras
HIP, KNEE, LEG = 0.98, 0.52, 0.12
SIDES = [(-1, 'Right'), (1, 'Left')]
BONES = [('Bank', None, (0, 0, 0)), ('Pelvis', 'Bank', (0, HIP, 0)), ('Spine', 'Pelvis', (0, HIP, 0)), ('Helmet', 'Spine', (0, 1.7, 0))]
for s, l in SIDES:
    BONES += [('Hip' + l, 'Bank', (s * LEG, HIP, 0)), ('Knee' + l, 'Hip' + l, (s * LEG, KNEE, 0)), ('Boot' + l, None, (s * LEG, 0, 0)),
              ('Shoulder' + l, 'Spine', (s * SX, SY, 0)), ('Elbow' + l, 'Shoulder' + l, (s * SX, SY - ARM, 0)),
              ('Grip' + l, 'Elbow' + l, (s * SX, SY - 2 * ARM, 0)), ('Hand' + l, 'Elbow' + l, (s * SX, SY - 2 * ARM, 0))]
INDEX = {b[0]: i for i, b in enumerate(BONES)}


# ------------------------------------------------------------------ champs
class Field:
    """Grille de points d'une boîte ; `x`, `y`, `z` en mètres."""
    def __init__(self, lo, hi, step):
        self.lo, self.step = np.array(lo, float), step
        axes = [np.arange(a, b + step, step, dtype=np.float32) for a, b in zip(lo, hi)]
        self.x, self.y, self.z = np.meshgrid(*axes, indexing='ij')


def at(points):
    f = Field.__new__(Field)
    f.x, f.y, f.z = [points[:, i].astype(np.float32) for i in range(3)]
    return f


def clamp(v, a=0, b=1): return np.minimum(np.maximum(v, a), b)
def ss(v, a, b): t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * t


def join(*ds, k=0.03):
    out = ds[0]
    for d in ds[1:]:
        h = np.maximum(k - np.abs(out - d), 0) / k
        out = np.minimum(out, d) - h * h * k * 0.25
    return out


def cut(a, b, k=0.01): return -join(-a, b, k=k)


def ball(f, c, r):
    r = (r, r, r) if np.isscalar(r) else r
    p = [(v - m) for v, m in zip((f.x, f.y, f.z), c)]
    k0 = np.sqrt(sum((v / a) ** 2 for v, a in zip(p, r)))
    k1 = np.sqrt(sum((v / a ** 2) ** 2 for v, a in zip(p, r))) + 1e-6
    return k0 * (k0 - 1) / k1


def rod(f, a, b, ra, rb=None, flat=1):
    """Cône arrondi de `a` à `b` ; `flat` aplatit en profondeur."""
    rb = ra if rb is None else rb
    d = np.subtract(b, a)
    px, py, pz = f.x - a[0], f.y - a[1], (f.z - a[2]) / flat
    dz = d[2] / flat
    t = clamp((px * d[0] + py * d[1] + pz * dz) / (d[0] ** 2 + d[1] ** 2 + dz ** 2 + 1e-9))
    return np.sqrt((px - d[0] * t) ** 2 + (py - d[1] * t) ** 2 + (pz - dz * t) ** 2) - mix(ra, rb, t)


def brick(f, c, size, r=0.01, tilt=0):
    """Pavé arrondi, basculé de `tilt` autour de l'axe latéral."""
    y, z = f.y - c[1], f.z - c[2]
    y, z = y * np.cos(tilt) + z * np.sin(tilt), z * np.cos(tilt) - y * np.sin(tilt)
    q = [np.abs(v) - s / 2 + r for v, s in zip((f.x - c[0], y, z), size)]
    return np.sqrt(sum(np.maximum(v, 0) ** 2 for v in q)) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r


def tower(f, rows, n=2.3, x=0):
    """Volume de révolution aplati : rangs (hauteur, demi-largeur, demi-profondeur, décalage avant)."""
    rows = sorted(rows)
    h = [r[0] for r in rows]
    w, d, o = [np.interp(f.y, h, [r[i] for r in rows]).astype(np.float32) for i in (1, 2, 3)]
    q = (np.abs((f.x - x) / w) ** n + np.abs((f.z - o) / d) ** n) ** (1 / n)
    side = (q - 1) * np.minimum(w, d) * 0.92
    cap = np.maximum(h[0] - f.y, f.y - h[-1])
    return np.maximum(side, cap)


def noise(f, scale, seed=0):
    """Bruit lisse à trois dimensions, -1..1."""
    table = np.random.default_rng(seed).uniform(-1, 1, 4096).astype(np.float32)
    p = [np.asarray(v / scale + 57.3, np.float32) for v in (f.x, f.y, f.z)]
    i = [np.floor(v).astype(np.int32) for v in p]
    t = [(v - n) for v, n in zip(p, i)]
    t = [v * v * (3 - 2 * v) for v in t]
    out = 0
    for k in range(8):
        o = [(k >> b) & 1 for b in range(3)]
        w = 1
        for v, b in zip(t, o): w = w * (v if b else 1 - v)
        out = out + w * table[((i[0] + o[0]) * 73 + (i[1] + o[1]) * 1621 + (i[2] + o[2]) * 379) & 4095]
    return out


def moved(f, up):
    g = Field.__new__(Field)
    g.x, g.y, g.z = f.x, f.y - up, f.z
    return g


def ridge(v): return (1 - np.abs(np.sin(v))) ** 1.6


# ------------------------------------------------------------------ repère du bras écarté
def down(s): return np.array([s * np.sin(OPEN), -np.cos(OPEN), 0])
def shoulder(s): return np.array([s * SX, SY, 0])
def along(f, s):
    """Distance à l'épaule le long du bras, et rayon."""
    d, o = down(s), shoulder(s)
    return (f.x - o[0]) * d[0] + (f.y - o[1]) * d[1]


def limb(f, s, t0, t1, r0, r1, z0=0, z1=0, flat=1):
    a, b = shoulder(s) + down(s) * t0, shoulder(s) + down(s) * t1
    a[2], b[2] = z0, z1
    return rod(f, a, b, r0, r1, flat)


# ------------------------------------------------------------------ anatomie
def arms_(f, fat=0):
    out = None
    for s, _ in SIDES:
        d = join(limb(f, s, -0.01, 0.06, 0.063 + fat, 0.058 + fat), limb(f, s, 0.06, 0.28, 0.05 + fat, 0.04 + fat), limb(f, s, 0.12, 0.19, 0.046 + fat, 0.044 + fat, 0.012, 0.012),
                 limb(f, s, 0.29, 0.4, 0.042 + fat, 0.041 + fat), limb(f, s, 0.4, 0.58, 0.039 + fat, 0.026 + fat), k=0.03)
        out = d if out is None else np.minimum(out, d)
    return out


def torso_(f, fat=0):
    d = join(ball(f, (0, 0.965, -0.01), (0.172 + fat, 0.125, 0.12 + fat)), ball(f, (0, 1.12, 0.004), (0.142 + fat, 0.19, 0.1 + fat)),
             ball(f, (0, 1.32, -0.006), (0.165 + fat, 0.2, 0.122 + fat)), k=0.09)
    for s in (-1, 1):
        d = join(d, ball(f, (s * 0.076, 1.375, 0.076), (0.085 + fat, 0.062, 0.046 + fat)), k=0.03)
        d = join(d, ball(f, (s * 0.11, 1.3, -0.055), (0.072 + fat, 0.15, 0.062 + fat)), k=0.04)
        d = join(d, ball(f, (s * 0.072, 0.93, -0.058), (0.092 + fat, 0.105, 0.076 + fat)), k=0.03)
        d = join(d, rod(f, (s * 0.03, 1.555, -0.025), (s * 0.17, 1.495, -0.008), 0.045 + fat, 0.05 + fat), k=0.05)
    return d


def neck(f, fat=0): return rod(f, (0, 1.46, -0.03), (0, 1.63, 0), 0.062 + fat, 0.056 + fat)


def legs_(f, fat=0):
    out = None
    for s in (-1, 1):
        x = s * LEG
        d = join(rod(f, (s * 0.098, 0.93, -0.005), (x, 0.56, 0.01), 0.092 + fat, 0.058 + fat), rod(f, (x, 0.55, 0.012), (x, 0.48, 0.012), 0.055 + fat, 0.052 + fat),
                 rod(f, (x, 0.42, -0.018), (x, 0.32, -0.02), 0.056 + fat, 0.054 + fat), rod(f, (x, 0.5, 0), (x, 0.12, -0.005), 0.05 + fat, 0.038 + fat), k=0.04)
        out = d if out is None else np.minimum(out, d)
    return out


def fist(f, s, fat=0):
    """Main fermée sur un manche dirigé vers l'avant ; le coude est au-dessus."""
    ox, oy = s * SX, SY - 2 * ARM
    d = join(ball(f, (ox + s * 0.022, oy + 0.022, 0), (0.021 + fat, 0.045, 0.042 + fat)), rod(f, (ox + s * 0.006, oy + 0.1, 0), (ox + s * 0.012, oy + 0.05, 0), 0.027 + fat, 0.03 + fat), k=0.03)
    for i in range(4):
        z = 0.03 - i * 0.02
        path = [(0.027, 0.0), (0.024, -0.022), (0.004, -0.033), (-0.017, -0.022), (-0.021, -0.003)]
        for a, b in zip(path, path[1:]):
            d = join(d, rod(f, (ox + s * a[0], oy + a[1], z), (ox + s * b[0], oy + b[1], z), 0.0098 + fat * 0.75), k=0.006 + fat * 0.4)
    return join(d, rod(f, (ox + s * 0.012, oy + 0.035, 0.035), (ox - s * 0.012, oy + 0.008, 0.052), 0.013 + fat * 0.8), rod(f, (ox - s * 0.012, oy + 0.008, 0.052), (ox - s * 0.024, oy - 0.016, 0.034), 0.0115 + fat * 0.8), k=0.012)


# ------------------------------------------------------------------ maillage
def trilinear(values, field, points):
    g = (points - field.lo) / field.step
    g = np.clip(g, 0, np.array(values.shape) - 1.001)
    i = g.astype(int)
    t = g - i
    out = 0
    for k in range(8):
        o = np.array([(k >> b) & 1 for b in range(3)])
        w = np.prod(np.where(o, t, 1 - t), axis=1)
        out = out + w * values[i[:, 0] + o[0], i[:, 1] + o[1], i[:, 2] + o[2]]
    return out


def surface(shape, lo, hi, step, faces):
    """Maille la surface d'un champ, l'allège à `faces` triangles ; renvoie points, triangles et creux (occlusion)."""
    field = Field(lo, hi, step)
    d = np.asarray(shape(field), np.float32)
    grid = openvdb.FloatGrid(1.0)
    grid.copyFromArray(d)
    points, quads = grid.convertToQuads(0.0)
    points = points * step + field.lo
    mesh = bpy.data.meshes.new('tmp')
    mesh.from_pydata(points.tolist(), [], quads[:, ::-1].tolist())
    obj = bpy.data.objects.new('tmp', mesh)
    bpy.context.collection.objects.link(obj)
    if len(quads) * 2 > faces:
        mod = obj.modifiers.new('d', 'DECIMATE')
        mod.ratio = faces / (len(quads) * 2)
    graph = bpy.context.evaluated_depsgraph_get()
    done = obj.evaluated_get(graph).to_mesh()
    bm = bmesh.new(); bm.from_mesh(done)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.verts.ensure_lookup_table()
    v = np.array([p.co for p in bm.verts]); n = np.array([p.normal for p in bm.verts]); t = np.array([[q.index for q in face.verts] for face in bm.faces])
    bm.free(); bpy.data.objects.remove(obj)
    # l'orientation doit sortir du volume
    if np.mean(trilinear(d, field, v + n * step * 1.5)) < 0: t = t[:, ::-1]; n = -n
    ao = (clamp(trilinear(d, field, v + n * 0.02) / 0.02) + clamp(trilinear(d, field, v + n * 0.05) / 0.05)) / 2
    return v, t, clamp(0.25 + 0.75 * ao)


def lathe(rings, segments, center, flat=1):
    """Pièce tournée autour de la verticale : rangs (hauteur, rayon)."""
    v, t = [], []
    for y, r in rings:
        for k in range(segments):
            a = 2 * np.pi * k / segments
            v.append((center[0] + np.sin(a) * r, center[1] + y, center[2] + np.cos(a) * r * flat))
    for i in range(len(rings) - 1):
        for k in range(segments):
            a, b = i * segments + k, i * segments + (k + 1) % segments
            t += [(a, b, b + segments), (a, b + segments, a + segments)]
    return np.array(v), np.array(t), np.ones(len(v))

# ------------------------------------------------------------------ corps réels, ramenés aux articulations du jeu
CORPS = np.load(root / 'tools/corps.npz')
EYE, EYES = np.array([0.0349, 1.7205, 0.0693]), 1.06


def bend(rows, v): return np.interp(v, *np.array(rows).T)


def turn(a, b):
    """Rotation qui amène la direction a sur b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    c = np.cross(a, b); k = np.array([[0, -c[2], c[1]], [c[2], 0, -c[0]], [-c[1], c[0], 0]])
    return np.eye(3) + k + k @ k / (1 + a @ b)


def chain(v, joints, targets, soft, thick):
    """Suit une chaîne d'articulations d'une pose à l'autre, en fondant les rotations aux jointures."""
    out, weight = 0, 0
    joints, targets = np.array(joints, float), np.array(targets, float)
    ends = []
    for i in range(len(joints) - 1):
        d, e = joints[i + 1] - joints[i], targets[i + 1] - targets[i]
        u, long = d / np.linalg.norm(d), np.linalg.norm(e) / np.linalg.norm(d)
        q = v - joints[i]; t = (q @ u)[:, None]
        w = (q - t * u) * thick + t * u * long
        ends.append((w @ turn(d, e).T + targets[i], (t[:, 0] - np.linalg.norm(d))))
    out = ends[0][0]
    for i in range(1, len(ends)):
        k = ss(ends[i - 1][1], -soft, soft)[:, None]
        out = out * (1 - k) + ends[i][0] * k
    return out


def posed(key):
    """Corps du paquet dans la pose de modelage : bras écartés de OPEN, jambes droites."""
    v, eye = CORPS[key].astype(float), CORPS[key + '_oeil'].astype(float)
    low = eye[1] - 1.5737
    y, x, z = v[:, 1] - low, np.abs(v[:, 0]), v[:, 2]
    side = np.where(v[:, 0] < 0, -1.0, 1.0)
    p = np.stack([x, y, z], 1)
    head = (p - eye - [0, -low, 0]) * EYES + EYE
    # la tête garde le milieu du visage
    head[:, 0] = x * EYES
    trunk = np.stack([x * bend([(0.8, 1.12), (1.3, 1.1), (1.42, 1.06)], y),
                      bend([(0, 0.12), (0.86, 0.955), (1.3, 1.402), (1.36, 1.468), (1.41, 1.532), (1.4655, 1.606), (1.7, 1.854)], y),
                      (z - bend([(0.8, 0.018), (1.15, 0.03), (1.35, 0.006), (1.4, 0.012), (1.4655, 0.04), (1.6, 0.0585)], y)) * 1.08 + bend([(0.8, -0.012), (1.2, 0.002), (1.4, -0.012), (1.5, -0.012)], y)], 1)
    top = ss(y, 1.43, 1.475)[:, None]
    out = trunk * (1 - top) + head * top
    d = down(1); o = shoulder(1)
    if key == 'homme': arm = [(0.168, 1.345, -0.008), (0.284, 1.1, -0.006), (0.362, 0.885, 0.056)]
    else: arm = [(0.152, 1.345, -0.01), (0.226, 1.12, -0.029), (0.318, 0.925, 0.012)]
    limbs = chain(p, arm, [o, o + d * 0.3, o + d * 0.555], 0.05, 1.08)
    a = np.array(arm[0]); u = np.array(arm[1]) - a; u /= np.linalg.norm(u)
    reach = (p - a) @ u
    share = ss(reach, -0.03, 0.075) * ss(x - bend([(0.86, 0.245), (1.0, 0.205), (1.15, 0.17), (1.25, 0.155), (1.35, 0.13)], y), -0.02, 0.02)
    hand = (y < 1.0) & (y > 0.6) & (x > 0.245)
    # mollets et cuisses ne suivent pas le bras
    share = np.where(hand, 1, share * (y > 0.6))[:, None]
    out = out * (1 - share) + limbs * share
    leg = [(0.085, 0.86, 0.02), (0.13, 0.48, -0.008), (0.171, 0.09, -0.056)] if key == 'homme' else [(0.082, 0.86, 0.006), (0.106, 0.48, -0.01), (0.123, 0.09, -0.04)]
    legs_ = chain(p, leg, [(0.106, 0.955, -0.004), (LEG, 0.53, 0.004), (LEG, 0.1, -0.004)], 0.06, 1.08)
    legs_[:, 0] = np.maximum(legs_[:, 0], 0.003)
    share = (ss(0.86 - y, 0, 0.14) * (1 - share[:, 0]))[:, None]
    out = out * (1 - share) + legs_ * share
    out[:, 0] *= side
    return out


BODY = {k: posed(k) for k in ('homme', 'femme')}


def child(v):
    """Visage d'enfant tiré du visage féminin : grands yeux, nez court, joues rondes, menton menu."""
    x, y, z, side = np.abs(v[:, 0]), v[:, 1] - EYE[1], v[:, 2], np.sign(v[:, 0])
    face = ss(z, 0.0, 0.05)
    # le bas du visage remonte, sans toucher au cou ni aux épaules
    hold = ss(y, -0.2, -0.125)
    ny = y - np.minimum(y, 0) * 0.15 * hold
    nz = z + (0.007 * np.exp(-((y - 0.05) / 0.035) ** 2) - 0.004 * np.exp(-(x / 0.03) ** 2 - ((y - 0.012) / 0.014) ** 2)) * face
    nose = np.exp(-(x / 0.019) ** 2 - ((y + 0.036) / 0.021) ** 2) * face
    nz = nz - nose * np.maximum(z - 0.09, 0) * 0.3
    ny = ny + nose * 0.004
    jaw = ss(-y, 0.05, 0.1) * hold
    nx = x * (1 - 0.1 * jaw) * (1 - 0.17 * np.exp(-(x / 0.024) ** 2 - ((y + 0.04) / 0.02) ** 2) * face)
    cheek = np.exp(-((x - 0.045) / 0.024) ** 2 - ((y + 0.05) / 0.026) ** 2) * face
    nx, nz = nx + 0.0045 * cheek, nz + 0.0045 * cheek
    e = np.exp(-(((x - EYE[0]) / 0.021) ** 2 + (y / 0.017) ** 2) ** 1.5) * face
    nx, ny = nx + (x - EYE[0]) * 0.17 * e, ny + y * 0.22 * e
    neck_ = ss(-y, 0.09, 0.13) * ss(y, -0.21, -0.16)
    nx = nx * (1 - 0.1 * neck_)
    return np.stack([nx * side, ny + EYE[1], nz], 1)


def level(points, faces, step=0.004, band=22):
    """Distance signée à un maillage fermé."""
    grid = openvdb.FloatGrid.createLevelSetFromPolygons(np.asarray(points / step, np.float32), triangles=np.asarray(faces, np.uint32), halfWidth=band)
    lo, hi = [np.array(b) for b in grid.evalActiveVoxelBoundingBox()]
    values = np.zeros(hi - lo + 1, np.float32); grid.copyToArray(values, ijk=tuple(int(a) for a in lo))
    box = Field.__new__(Field); box.lo, box.step = lo * step, step
    def run(f):
        p = np.stack([np.ravel(f.x), np.ravel(f.y), np.ravel(f.z)], 1)
        inside = np.all((p > box.lo) & (p < box.lo + (np.array(values.shape) - 1) * step), 1)
        out = np.full(len(p), band * step, np.float32)
        out[inside] = trilinear(values, box, p[inside]) * step
        return out.reshape(f.x.shape)
    return run


HEADS = {'homme': BODY['homme'], 'femme': BODY['femme'], 'enfant': child(BODY['femme'])}
flesh = level(BODY['homme'], CORPS['homme_t'])
SKULLS = [level(HEADS[k], CORPS[('femme' if k == 'enfant' else k) + '_t'], 0.003) for k in HEADS]


def near(d, rough, slack): return np.maximum(d, rough - slack)
def arms(f, fat=0): return near(flesh(f) - fat, arms_(f, fat), 0.03)
def torso(f, fat=0):
    # bassin lissé
    k = ss(1.0 - f.y, 0, 0.09)
    return mix(near(flesh(f) - fat, torso_(f, fat), 0.05), torso_(f, fat), k)
def legs(f, fat=0):
    k = ss(f.y, 0.7, 0.84)
    return mix(near(flesh(f) - fat, legs_(f, fat), 0.05), legs_(f, fat), k)
def skull(f):
    """Volume commun aux trois têtes : coiffures et couvre-chefs vont à toutes."""
    d = SKULLS[0](f)
    for s in SKULLS[1:]: d = np.minimum(d, s(f))
    return d


# ------------------------------------------------------------------ liaison au squelette
def pack_weights(n, table):
    """Garde les quatre os les plus influents."""
    names = list(table)
    w = np.stack([np.broadcast_to(np.asarray(table[k], float), (n,)) for k in names], 1)
    order = np.argsort(-w, 1)[:, :4]
    ids = np.array([INDEX[k] for k in names])[order]
    w = np.take_along_axis(w, order, 1)
    if ids.shape[1] < 4:
        pad = 4 - ids.shape[1]
        ids = np.pad(ids, ((0, 0), (0, pad))); w = np.pad(w, ((0, 0), (0, pad)))
    return ids, w / np.maximum(w.sum(1, keepdims=True), 1e-6)


def bind_boot(l):
    """Coque sur le pied, collier sur le tibia."""
    def run(v):
        k = ss(v[:, 1], 0.08, 0.18)
        return v, pack_weights(len(v), {'Boot' + l: 1 - k, 'Knee' + l: k}), np.zeros(len(v))
    return run


def rigid(bone): return lambda v: (v, pack_weights(len(v), {bone: 1}), np.zeros(len(v)))


def fold(v, share):
    """Rabat les bras le long du corps selon leur part."""
    out = v.copy()
    for s, _ in SIDES:
        m = np.sign(v[:, 0]) == s
        a = -s * OPEN * share[m]
        x, y = v[m, 0] - s * SX, v[m, 1] - SY
        out[m, 0], out[m, 1] = s * SX + x * np.cos(a) - y * np.sin(a), SY + x * np.sin(a) + y * np.cos(a)
    return out


def bind_top(body, sleeve, skirt=True, pull=1):
    """Haut du corps : bassin, buste, bras ; les pans suivent les cuisses."""
    def run(v):
        f, n = at(v), len(v)
        share = ss(body(f) - sleeve(f), -0.035, 0.045)
        share = np.maximum(share, 0) * pull
        t = np.where(v[:, 0] > 0, along(f, 1), along(f, -1))
        low = ss(t, ARM - 0.055, ARM + 0.055)
        side = ss(v[:, 0], -0.09, 0.09)
        hip = ss(1.1 - v[:, 1], 0, 0.2)
        flap = ss(0.99 - v[:, 1], 0, 0.15) * (0.92 if skirt else 0)
        w = {'Spine': (1 - share) * (1 - hip), 'Pelvis': (1 - share) * hip * (1 - flap), 'HipLeft': (1 - share) * hip * flap * side, 'HipRight': (1 - share) * hip * flap * (1 - side)}
        for s, l in SIDES:
            here = share * (v[:, 0] * s > 0)
            w['Shoulder' + l], w['Elbow' + l] = here * (1 - low), here * low
        return fold(v, share), pack_weights(n, w), share
    return run


def bind_bottom(v):
    n, y = len(v), v[:, 1]
    top, low, side = ss(y, 0.86, 1.0), ss(KNEE + 0.07 - y, 0, 0.14), ss(v[:, 0], -0.035, 0.035)
    w = {'Pelvis': top}
    for s, l in SIDES:
        k = (side if s > 0 else 1 - side) * (1 - top)
        w['Hip' + l], w['Knee' + l] = k * (1 - low), k * low
    return v, pack_weights(n, w), np.zeros(n)


PARTS = []


def part(name, material, mesh, bind, tint=None):
    """Range une pièce : `tint` donne les canaux libres du matériau (0..1) selon la position d'origine."""
    v, t, ao = mesh
    zone = np.zeros((len(v), 2)) if tint is None else np.stack([np.broadcast_to(c, (len(v),)) for c in tint(at(v))], 1)
    moved, weights, share = bind(v)
    # normales recalculées après avoir rabattu les bras
    tri = moved[t]
    fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    n = np.zeros_like(moved)
    for k in range(3): np.add.at(n, t[:, k], fn)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    PARTS.append(dict(name=name, material=material, v=moved, n=n, t=t, w=weights, c=np.concatenate([ao[:, None], share[:, None], zone], 1)))
    print(f'{name:14s} {material:10s} {len(v):6d} points {len(t):6d} triangles')


def pair(name, material, shape, lo, hi, step, faces, bone, tint=None):
    """Pièce droite et son symétrique, chacune rigide sur son os."""
    v, t, ao = surface(lambda f: shape(f, 1), lo, hi, step, faces)
    for s, l in SIDES:
        w = v * [s, 1, 1]
        part(name, material, (w, t if s > 0 else t[:, ::-1], ao), bind_boot(l) if bone == 'Boot' else rigid(bone + l), tint)


def single(name, material, shape, lo, hi, step, faces, bone, tint=None):
    part(name, material, surface(shape, lo, hi, step, faces), rigid(bone), tint)


# ================================================================== corps
def bind_head(v):
    k = ss(v[:, 1], 1.52, 1.64)
    return v, pack_weights(len(v), {'Spine': 1 - k, 'Helmet': k}), np.zeros(len(v))


def crop(v, t, keep):
    """Garde les triangles dont un sommet au moins est retenu."""
    t = t[keep[t].any(1)]
    used, inverse = np.unique(t, return_inverse=True)
    return v[used], inverse.reshape(t.shape), used


def normals(v, t):
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); n = np.zeros_like(v)
    for k in range(3): np.add.at(n, t[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def sample(shape, p): return shape(at(p))


def settle(v, shape, k):
    """Pose des points sur une surface, à la mesure de `k`."""
    for _ in range(4):
        e = 0.002
        g = np.stack([sample(shape, v + np.eye(3)[i] * e) - sample(shape, v - np.eye(3)[i] * e) for i in range(3)], 1) / (2 * e)
        v = v - g * (sample(shape, v) * k)[:, None]
    return v


# bouche (hauteur, demi-largeur, lèvre du haut, lèvre du bas) et sourcils (hauteur, épaisseur, longueur), autour des yeux
FACES = {'homme': ('Head', (-0.0752, 0.03, 0.0088, 0.0108), (0.0185, 0.0058, 0.0245)), 'femme': ('HeadFemme', (-0.0722, 0.0262, 0.0122, 0.0122), (0.0205, 0.0038, 0.0235)),
         'enfant': ('HeadEnfant', (-0.0612, 0.0252, 0.0098, 0.0104), (0.0205, 0.0036, 0.021))}
EYEBALL = 0.0127
def face_zones(f, mouth, brow):
    """Lèvres, sourcils ; le trait des cils passe par le canal des bras, libre sur une tête."""
    x, y = np.abs(f.x), f.y - EYE[1]
    level_, half, up, low = mouth
    u = clamp(x / half); dy = y - level_ - 0.0012 * u ** 2
    edge = np.where(dy > 0, up * (1 - u ** 2) ** 0.7 * (1 - 0.16 * np.exp(-(x / 0.0035) ** 2)), low * np.sqrt(1 - u ** 2))
    lips = ss(edge - np.abs(dy), -0.0012, 0.0014) * ss(f.z, 0.055, 0.065) * (x < half)
    height, thick, length = brow
    w = x - EYE[0]; arch = height + 0.0022 - 9.0 * (w - 0.004) ** 2 - 0.05 * np.maximum(-w, 0)
    along_ = np.abs(w - 0.0015) / length
    brows = clamp(1 - np.abs(y - arch) / (thick * mix(1.15, 0.45, ss(w, -0.015, 0.024)) * 1.5)) * ss(1 - along_, 0, 0.18) * ss(f.z, 0.03, 0.045)
    return lips, brows
for key, (name, mouth, brow) in FACES.items():
    v = HEADS[key].copy(); t = CORPS[('femme' if key == 'enfant' else key) + '_t'].astype(int)
    v = settle(v, flesh, ss(1.565 - v[:, 1], 0, 0.045) * (np.abs(v[:, 0]) < 0.2) * (v[:, 1] > 1.4)) if key != 'homme' else v
    # le fond des orbites et la bouche restent derrière l'œil et les lèvres
    keep = (v[:, 1] > 1.5) & (np.hypot(v[:, 0], v[:, 2]) < 0.095 + ss(v[:, 1], 1.56, 1.6))
    v, t, _ = crop(v, t, keep)
    n = normals(v, t); shape = SKULLS[list(FACES).index(key)]
    ao = clamp(0.3 + 0.7 * (clamp(sample(shape, v + n * 0.007) / 0.007) + clamp(sample(shape, v + n * 0.022) / 0.022) + clamp(sample(shape, v + n * 0.05) / 0.05)) / 3)
    big = 1.17 if key == 'enfant' else 1.0
    part(name, 'Peau', (v, t, ao), bind_head, lambda f: face_zones(f, mouth, brow))
    # bord des paupières : au ras du globe, au-dessus surtout
    d = np.min([np.linalg.norm(v - EYE * [s, 1, 1], axis=1) for s in (-1, 1)], 0)
    y = v[:, 1] - EYE[1]
    PARTS[-1]['c'][:, 1] = ss(EYEBALL * big + 0.0032 - d, 0, 0.0014) * ss(v[:, 2], 0.055, 0.07) * mix(0.35, 1.0, ss(y, -0.001, 0.003))
    # globes : calotte avant, l'iris au pôle
    rings, seg, cv, ct = 11, 24, [], []
    for s in (-1, 1):
        base = len(cv)
        for i in range(rings + 1):
            a = 1.45 * (i / rings) ** 0.8
            for k in range(seg):
                b = 2 * np.pi * k / seg
                bulge = 1 + 0.045 * np.exp(-(a / 0.36) ** 4)
                cv.append((s * EYE[0] + EYEBALL * np.sin(a) * np.cos(b), EYE[1] + EYEBALL * np.sin(a) * np.sin(b), EYE[2] - 0.0002 + EYEBALL * np.cos(a) * bulge))
        for i in range(rings):
            for k in range(seg): a, b = base + i * seg + k, base + i * seg + (k + 1) % seg; ct += [(a, a + seg, b + seg), (a, b + seg, b)]
    cv = np.array(cv); mid = EYE * [1, 1, 1]
    # ombre des paupières sur l'œil
    shadow = clamp(sample(shape, cv + [0, 0.0015, 0.0045]) / 0.0035)
    part(name, 'Oeil', ((cv - [0, EYE[1], EYE[2]]) * [1, big, big] + [0, EYE[1], EYE[2] - (big - 1) * EYEBALL * 0.8], np.array(ct), clamp(0.25 + 0.75 * shadow)), rigid('Helmet'), lambda f: (clamp(np.hypot(np.abs(f.x) - EYE[0], f.y - EYE[1]) / EYEBALL / big), 0))
pair('Gloves', 'Gants', lambda f, s: join(fist(f, s, 0.008), tower(f, [(0.93, 0.036, 0.036, 0), (0.965, 0.045, 0.045, 0), (1.03, 0.049, 0.05, 0)], 2, s * SX), k=0.02) + 0.0016 * noise(f, 0.02, 3),
     (0.12, 0.79, -0.07), (0.28, 1.04, 0.09), 0.005, 3600, 'Hand', lambda f: (ss(f.y, 0.985, 0.99), ss(0.02 - np.abs(f.y - 0.95), 0, 0.004)))
pair('Hands', 'Peau', lambda f, s: fist(f, s), (0.12, 0.79, -0.07), (0.28, 1.0, 0.09), 0.0045, 3000, 'Hand')
def bare(keep, bind, wrist=None):
    v = BODY['homme'].copy(); t = CORPS['homme_t'].astype(int)
    v, t, _ = crop(v, t, keep(v)); n = normals(v, t)
    ao = clamp(0.4 + 0.6 * (clamp(sample(flesh, v + n * 0.02) / 0.02) + clamp(sample(flesh, v + n * 0.05) / 0.05)) / 2)
    return (v, t, ao), bind
def shown(v):
    """Bras jusqu'au poignet, épaules, haut du buste et cou : le reste est sous le débardeur."""
    t = np.where(v[:, 0] > 0, along(at(v), 1), along(at(v), -1))
    out = np.abs(v[:, 0]) - 0.13 - 0.35 * np.maximum(1.36 - v[:, 1], 0)
    return (t < 0.545) & (v[:, 1] > 0.9) & (v[:, 1] < 1.56) & ((out > 0) | (v[:, 1] > 1.36))
part('Arms', 'Peau', *bare(shown, bind_top(torso, arms, False)))
part('Legs', 'Peau', *bare(lambda v: (v[:, 1] < 0.72) & (v[:, 1] > 0.16) & (np.abs(v[:, 0]) < 0.3), bind_bottom))

# ================================================================== hauts
def wrinkles(f, s, size=1.0):
    """Plis d'une manche : anneaux obliques, serrés au coude."""
    t = along(f, s)
    warp = noise(f, 0.07, 5 + s)
    tight = np.exp(-((t - ARM) / 0.09) ** 2) + 0.45 * np.exp(-((t - 0.52) / 0.07) ** 2) + 0.35 * np.exp(-((t - 0.08) / 0.06) ** 2)
    return size * (0.0085 * tight * ridge(t * 52 + f.z * 14 * s + warp * 2.1) + 0.0032 * ridge(t * 27 + warp * 3.2))


def sleeves(r, end=0.565, folds=1.0, cuff=0.0):
    def run(f):
        out = None
        for s in (-1, 1):
            d = join(limb(f, s, 0.0, 0.11, r[0] - 0.019, r[0]), limb(f, s, 0.11, 0.28, r[0], r[1]), limb(f, s, 0.28, end, r[1], r[2]), k=0.02)
            t = along(f, s)
            if cuff: d = d - cuff * ss(0.022 - np.abs(t - end + 0.01), 0, 0.012)
            if folds: d = d - wrinkles(f, s, folds) + 0.004 * folds
            d = np.maximum(d, t - end - 0.02)
            out = d if out is None else np.minimum(out, d)
        return out
    return run


JACKET = [(0.845, 0.206, 0.158, 0.0), (0.9, 0.208, 0.162, 0.0), (0.98, 0.2, 0.158, 0.0), (1.06, 0.19, 0.148, 0.002), (1.14, 0.19, 0.147, 0.004), (1.25, 0.2, 0.152, 0.004),
          (1.36, 0.208, 0.153, 0.0), (1.43, 0.2, 0.142, -0.004), (1.49, 0.158, 0.122, -0.008), (1.54, 0.105, 0.1, -0.006), (1.585, 0.088, 0.095, 0.0), (1.63, 0.085, 0.096, 0.004)]
def loose_body(f): return tower(f, JACKET, 2.35)
loose_arms = sleeves((0.082, 0.072, 0.061), folds=1.45, cuff=0.004)
def torso_folds(f):
    warp = noise(f, 0.11, 9)
    waist = np.exp(-((f.y - 1.07) / 0.07) ** 2)
    return 0.0095 * waist * ridge(f.y * 58 + warp * 2.6 + np.abs(f.x) * 9) + 0.0062 * ridge(f.y * 21 + warp * 3.4 + f.x * 7) + 0.004 * ss(1.0 - f.y, 0, 0.12) * ridge(np.arctan2(f.x, f.z) * 5 + warp * 1.7)
def jacket(f):
    d = join(loose_body(f) - torso_folds(f) + 0.003, loose_arms(f), k=0.045)
    # capuche roulée derrière la nuque, col montant ouvert sous le menton
    hood = join(ball(f, (0, 1.545, -0.105), (0.135, 0.075, 0.078)), ball(f, (0, 1.5, -0.125), (0.1, 0.07, 0.055)), k=0.05)
    for s in (-1, 1): hood = join(hood, rod(f, (s * 0.085, 1.57, -0.07), (s * 0.07, 1.545, 0.075), 0.036, 0.026), k=0.04)
    hood = hood - 0.007 * ridge(f.y * 45 + noise(f, 0.06, 4) * 2.5 + np.abs(f.x) * 18)
    d = join(d, hood, k=0.022)
    d = cut(d, ball(f, (0, 1.662, 0.022), (0.078, 0.082, 0.098)), k=0.012)
    # fermeture, rabat, poches, taille, ourlet
    front = ss(f.z, 0.05, 0.09)
    d = d - 0.0045 * front * ss(0.013 - np.abs(f.x), 0, 0.005) * ss(f.y, 0.85, 0.87)
    for s in (-1, 1):
        line = np.abs((f.x - s * 0.115) * 0.97 + (f.y - 1.0) * 0.22 * s)
        d = d + 0.004 * front * ss(0.005 - line, 0, 0.003) * ss(0.075 - np.abs(f.y - 1.0), 0, 0.01)
    d = d - 0.004 * ss(0.012 - np.abs(f.y - 0.862), 0, 0.006)
    return d
part('TopVeste', 'Haut', surface(jacket, (-0.66, 0.83, -0.22), (0.66, 1.66, 0.21), 0.0082, 17000), bind_top(loose_body, loose_arms),
     lambda f: (ss(join(ball(f, (0, 1.545, -0.105), (0.145, 0.085, 0.088)), ball(f, (0, 1.58, 0.0), (0.12, 0.055, 0.12)), k=0.03), 0.012, -0.004), 0))

def puffer(f):
    def quilt(v, h): return 0.017 * np.abs(np.sin(np.pi * v / h)) ** 0.55 - 0.006
    body = loose_body(f) + 0.006 - quilt(f.y + 0.004 * noise(f, 0.08, 6), 0.078)
    out = None
    for s in (-1, 1):
        t = along(f, s)
        a = join(limb(f, s, 0, 0.11, 0.064, 0.08), limb(f, s, 0.11, 0.28, 0.08, 0.076), limb(f, s, 0.28, 0.555, 0.076, 0.064), k=0.02) + 0.003 - quilt(t, 0.072)
        a = np.maximum(a, t - 0.575)
        out = a if out is None else np.minimum(out, a)
    d = join(body, out, k=0.03)
    collar = tower(f, [(1.49, 0.115, 0.115, -0.008), (1.62, 0.108, 0.115, 0.0)], 2.1) - quilt(f.y - 1.488, 0.066)
    d = join(d, collar, k=0.012)
    d = cut(d, ball(f, (0, 1.66, 0.008), (0.078, 0.075, 0.088)), k=0.01)
    return d - 0.004 * ss(f.z, 0.05, 0.09) * ss(0.01 - np.abs(f.x), 0, 0.004)
part('TopDoudoune', 'Haut', surface(puffer, (-0.66, 0.83, -0.21), (0.66, 1.67, 0.21), 0.0085, 17000), bind_top(loose_body, loose_arms), lambda f: (ss(f.y, 1.485, 1.495) * ss(0.13 - np.abs(f.x), 0, 0.02), 0))

FITTED = [(0.9, 0.183, 0.142, -0.006), (0.97, 0.182, 0.146, -0.008), (1.08, 0.158, 0.122, 0.002), (1.2, 0.168, 0.126, 0.004), (1.36, 0.188, 0.14, 0.0), (1.43, 0.18, 0.13, -0.004), (1.49, 0.14, 0.108, -0.01),
          (1.535, 0.082, 0.08, -0.01), (1.56, 0.072, 0.073, -0.006), (1.62, 0.07, 0.073, 0.0)]
def fitted_body(f): return tower(f, FITTED, 2.2)
fitted_arms = sleeves((0.069, 0.054, 0.042), end=0.57, folds=0.55, cuff=0.005)
def fitted(f):
    d = join(fitted_body(f) - 0.5 * torso_folds(f) + 0.002, fitted_arms(f), k=0.04)
    d = join(d, torso(f, 0.012), k=0.03)
    d = d - 0.006 * ss(0.02 - np.abs(f.y - 0.915), 0, 0.01) - 0.005 * ss(0.014 - np.abs(f.y - 1.6), 0, 0.008)
    d = np.maximum(d, 0.895 - f.y)
    return cut(d, ball(f, (0, 1.67, 0.008), (0.062, 0.062, 0.066)), k=0.006)
part('TopAjuste', 'Haut', surface(fitted, (-0.62, 0.88, -0.2), (0.62, 1.64, 0.2), 0.008, 13000), bind_top(fitted_body, fitted_arms), lambda f: (ss(f.y, 1.53, 1.54) * ss(0.12 - np.abs(f.x), 0, 0.02), 0))

def tank(f):
    d = torso(f, 0.011 + 0.007 * ss(1.02 - f.y, 0, 0.08)) - 0.35 * torso_folds(f)
    d = np.maximum(join(d, tower(f, [(0.86, 0.186, 0.143, -0.008), (1.02, 0.176, 0.135, -0.004)], 2.2), k=0.03), 0.875 + 0.045 * ss(f.z, -0.06, 0.08) - f.y)
    for s in (-1, 1): d = cut(d, ball(f, (s * 0.215, 1.44, 0), (0.085, 0.14, 0.2)), k=0.006)
    d = cut(d, ball(f, (0, 1.57, 0.07), (0.088, 0.15, 0.12)), k=0.006)
    return cut(d, ball(f, (0, 1.6, -0.08), (0.088, 0.09, 0.1)), k=0.006)
part('TopDebardeur', 'Haut', surface(tank, (-0.24, 0.85, -0.2), (0.24, 1.6, 0.18), 0.0075, 7000), bind_top(torso, arms, False, 0.3))

# ================================================================== bas
def trousers(f):
    out = tower(f, [(0.8, 0.19, 0.142, -0.008), (0.9, 0.197, 0.15, -0.01), (1.0, 0.186, 0.14, -0.006), (1.07, 0.172, 0.128, 0)], 2.3)
    warp = noise(f, 0.09, 12)
    for s in (-1, 1):
        x = s * LEG
        d = join(rod(f, (s * 0.103, 0.88, -0.006), (x, 0.55, 0.012), 0.103, 0.092), rod(f, (x, 0.55, 0.012), (x, 0.3, -0.004), 0.09, 0.092), rod(f, (x, 0.3, -0.004), (x, 0.13, -0.004), 0.092, 0.11), k=0.03)
        knee = np.exp(-((f.y - 0.5) / 0.07) ** 2)
        fold_ = 0.0085 * knee * ridge(f.y * 55 + warp * 2.4 + f.z * 9) + 0.0085 * np.exp(-((f.y - 0.2) / 0.075) ** 2) * ridge(f.y * 62 + warp * 2.8 + f.x * 10) + 0.0036 * ridge(f.y * 24 + warp * 3.2 + f.z * 12)
        d = d - fold_ + 0.004
        # renfort de genou, soufflet du bas
        d = d - 0.004 * ss(ball(f, (x, 0.51, 0.1), (0.075, 0.13, 0.08)), 0.004, -0.004)
        out = join(out, d, k=0.026)
    gap = brick(f, (0, 0.42, 0), (0.012, 0.76, 0.5), 0.004)
    out = cut(out, gap, k=0.02)
    return np.maximum(out, 0.118 - f.y)
part('BasLarge', 'Bas', surface(trousers, (-0.25, 0.1, -0.19), (0.25, 1.09, 0.17), 0.008, 13000), bind_bottom)

def tights(f):
    d = join(legs(f, 0.013), torso(f, 0.013), k=0.03)
    d = d - 0.35 * 0.0085 * np.exp(-((f.y - 0.5) / 0.07) ** 2) * ridge(f.y * 55 + noise(f, 0.09, 12) * 2.4)
    return np.maximum(np.maximum(d, f.y - 1.08), 0.13 - f.y)
part('BasFuseau', 'Bas', surface(tights, (-0.24, 0.11, -0.18), (0.24, 1.1, 0.17), 0.008, 8000), bind_bottom)

def shorts(f):
    out = tower(f, [(0.8, 0.188, 0.143, -0.01), (0.92, 0.192, 0.15, -0.012), (1.02, 0.17, 0.13, -0.004), (1.05, 0.166, 0.127, 0)], 2.3)
    for s in (-1, 1):
        d = rod(f, (s * 0.103, 0.88, -0.008), (s * 0.128, 0.5, 0.004), 0.1, 0.102)
        d = d - 0.006 * ridge(np.arctan2(f.x - s * LEG, f.z) * 4 + noise(f, 0.1, 15) * 2) * ss(0.85 - f.y, 0, 0.2)
        out = join(out, d, k=0.03)
    out = cut(out, brick(f, (0, 0.5, 0), (0.016, 0.62, 0.5), 0.004), k=0.02)
    # la cuisse reste dessous
    out = np.maximum(join(out, np.maximum(legs(f, 0.02), f.y - 0.98), k=0.02), 0.6 - f.y)
    # le bas est creux autour des cuisses
    return cut(out, np.maximum(legs(f, 0.011), f.y - 0.645), k=0.004)
part('BasShort', 'Bas', surface(shorts, (-0.25, 0.58, -0.19), (0.25, 1.07, 0.17), 0.008, 7000), bind_bottom)
part('Socks', 'Chaussettes', surface(lambda f: np.maximum(legs(f, 0.007 + 0.003), np.maximum(f.y - 0.45, 0.16 - f.y)) - 0.004 * ss(0.015 - np.abs(f.y - 0.435), 0, 0.005), (-0.22, 0.14, -0.1), (0.22, 0.47, 0.09), 0.0075, 2600), bind_bottom)

# ================================================================== coiffures et pilosité
def cap(f, fat): return ball(f, (0, 1.747, -0.0145), (0.08 + fat, 0.094 + fat, 0.1035 + fat))
def hairline(f): return f.z * 0.85 - (f.y - 1.752) * 0.95 - 0.027 + 0.004 * noise(f, 0.02, 21)
def roots(f):
    """Distance au bord de l'implantation, pour l'éclaircir ; les longueurs restent pleines."""
    return np.maximum(clamp(-hairline(f) / 0.022), np.maximum(ss(skull(f), 0.014, 0.022), ss(1.735 - f.y, 0, 0.03))), 0
def scalp(f, fat):
    """Cheveux plaqués au crâne, sans les oreilles."""
    return join(cap(f, fat), np.maximum(skull(f) - fat * 0.7, 1.752 - f.y), k=0.01)
def strands(f, k=1.0): return k * (0.0042 * ridge(np.arctan2(f.x, f.z + 0.03) * 13 + noise(f, 0.03, 8) * 2.4 + f.y * 22))
def short_hair(f):
    # court sur les côtés, du volume et des mèches désordonnées dessus
    top = ss(f.y, 1.775, 1.83)
    lock = noise(f, 0.03, 31) * 0.006 + 0.005 * ridge(f.x * 95 + f.z * 38 + noise(f, 0.04, 8) * 3.2)
    d = scalp(f, 0.0065) - top * (0.011 + 0.008 * ss(f.z, -0.03, 0.07) + lock) - (1 - top) * strands(f, 0.35)
    return np.maximum(d, np.maximum(hairline(f) - 0.012 * top * ss(f.z, 0.04, 0.09), 1.69 - f.y + 0.6 * np.maximum(f.z + 0.05, 0)))
HAIR = ((-0.14, 1.3, -0.24), (0.14, 1.9, 0.13), 0.006)
single('HairCourt', 'Cheveux', short_hair, (-0.12, 1.66, -0.16), (0.12, 1.89, 0.12), 0.005, 4600, 'Helmet', roots)
def long_hair(f):
    part_ = 0.005 * np.exp(-((f.x - 0.022) / 0.007) ** 2) * ss(f.y, 1.77, 1.81)
    d = np.maximum(scalp(f, 0.014) - strands(f) + 0.002 + part_ - 0.004 * noise(f, 0.05, 32), hairline(f))
    for s in (-1, 1): d = join(d, rod(f, (s * 0.075, 1.73, 0.01), (s * 0.085, 1.58, -0.02), 0.02, 0.018) - strands(f, 0.8), k=0.03)
    back = join(ball(f, (0, 1.68, -0.075), (0.085, 0.12, 0.05)), ball(f, (0, 1.55, -0.11), (0.09, 0.13, 0.042)), ball(f, (0, 1.43, -0.155), (0.075, 0.1, 0.034)), k=0.06)
    return join(d, back - strands(f, 1.3), k=0.03)
single('HairLong', 'Cheveux', long_hair, *HAIR, 6000, 'Helmet', roots)
def tail_hair(f):
    d = np.maximum(scalp(f, 0.009) - strands(f, 0.6) + 0.002, np.maximum(hairline(f), 1.665 - f.y + 0.5 * np.maximum(f.z + 0.05, 0)))
    tail = join(rod(f, (0, 1.72, -0.115), (0, 1.66, -0.165), 0.021, 0.03), rod(f, (0, 1.66, -0.165), (0.01, 1.48, -0.185), 0.032, 0.026), rod(f, (0.01, 1.48, -0.185), (0.02, 1.37, -0.17), 0.026, 0.006), k=0.03)
    return join(d, tail - 0.005 * ridge(np.arctan2(f.x, f.z + 0.17) * 5 + noise(f, 0.05, 2) * 2), k=0.012)
single('HairQueue', 'Cheveux', tail_hair, *HAIR, 5200, 'Helmet', roots)
def mullet(f):
    back = join(ball(f, (0, 1.665, -0.082), (0.08, 0.08, 0.045)), ball(f, (0, 1.575, -0.115), (0.075, 0.07, 0.036)), k=0.04) - strands(f, 1.6)
    return join(short_hair(f) - 0.006 * ss(f.y, 1.78, 1.83), back, k=0.025)
single('HairNuque', 'Cheveux', mullet, *HAIR, 5000, 'Helmet', roots)
def braids(f):
    d = np.maximum(scalp(f, 0.01) - strands(f, 0.6) + 0.002 + 0.005 * np.exp(-(f.x / 0.006) ** 2) * ss(f.y, 1.74, 1.78), np.maximum(hairline(f), 1.665 - f.y + 0.5 * np.maximum(f.z + 0.05, 0)))
    for s in (-1, 1):
        for i in range(9):
            t = i / 8
            d = join(d, ball(f, (s * (0.092 + 0.02 * np.sin(t * 2.6)), 1.655 - t * 0.27, -0.03 + 0.075 * t), (0.021 - 0.007 * t, 0.024, 0.02 - 0.006 * t)), k=0.007)
    return d
single('HairTresses', 'Cheveux', braids, (-0.16, 1.34, -0.17), (0.16, 1.9, 0.12), 0.0055, 5600, 'Helmet', roots)
def moustache(f):
    x = np.abs(f.x); line = 1.6645 - 0.55 * np.maximum(x - 0.02, 0) - 6 * np.maximum(x - 0.02, 0) ** 2
    d = np.maximum(np.maximum(skull(f) - 0.0062 * ss(0.04 - x, 0, 0.014), np.abs(f.y - line) - 0.0085 + 0.1 * np.maximum(x - 0.012, 0)), np.maximum(x - 0.039, 0.05 - f.z))
    return d - 0.001 * ridge(f.x * 260 + f.y * 60)
single('BeardMoustache', 'Cheveux', moustache, (-0.06, 1.62, 0.05), (0.06, 1.7, 0.12), 0.0032, 1400, 'Helmet', lambda f: (1, 0))
def beard(f):
    # la ligne des joues remonte vers les pattes
    d = np.maximum(skull(f) - 0.0085 - 0.0045 * ss(1.632 - f.y, 0, 0.03) - 0.002 * noise(f, 0.012, 7), f.y - 1.652 - 0.62 * np.maximum(0.066 - f.z, 0))
    d = cut(np.maximum(d, -0.004 - f.z), ball(f, (0, 1.6455, 0.1), (0.028, 0.0125, 0.03)), k=0.006)
    return join(np.maximum(d, 1.585 - f.y), moustache(f), k=0.006)
single('BeardBarbe', 'Cheveux', beard, (-0.09, 1.57, -0.03), (0.09, 1.74, 0.13), 0.0045, 3000, 'Helmet', lambda f: (np.maximum(clamp((skull(f) - 0.004) / 0.008), 0.25), 0))

# ================================================================== couvre-chefs, lunettes
def shell(f, fat): return ball(f, (0, 1.757, -0.012), (0.107 + fat, 0.12 + fat, 0.131 + fat))
def helmet(f):
    d = np.maximum(shell(f, 0), np.minimum(1.735 - f.y + np.maximum(f.z, 0) * 0.33, 9))
    ears = np.maximum(ball(f, (0, 1.7, -0.024), (0.1, 0.092, 0.108)), np.maximum(f.z - 0.04 + 0.2 * (1.76 - f.y), 1.628 - f.y + 0.7 * np.maximum(-f.z - 0.03, 0)))
    d = join(d, ears, k=0.012)
    # nervures de la coque et aérations
    d = d - 0.004 * ss(0.021 - np.abs(np.abs(f.x) - 0.047), 0, 0.012) * ss(f.y, 1.77, 1.8)
    for s in (-1, 1):
        for z in (-0.06, 0.0, 0.055): d = cut(d, rod(f, (s * 0.022, 1.88 - 9 * z * z, z - 0.018), (s * 0.022, 1.88 - 9 * z * z, z + 0.018), 0.0065), k=0.004)
    return cut(d, join(skull(f) - 0.004, ball(f, (0, 1.66, 0.09), (0.07, 0.085, 0.09)), k=0.02), k=0.005)
single('HatCasque', 'Casque', helmet, (-0.14, 1.6, -0.17), (0.14, 1.9, 0.15), 0.005, 7000, 'Helmet',
       lambda f: (ss(1.742 - f.y + 0.3 * np.maximum(f.z, 0), 0, 0.003), ss(0.014 - np.abs(f.y - 1.752 + 0.25 * np.minimum(f.z, 0) * 0.2), 0, 0.002)))
def beanie(f):
    d = np.maximum(cap(f, 0.019) - 0.02 * ss(f.y, 1.82, 1.87) * ss(0.06 - np.abs(f.x), 0, 0.05), 1.752 - f.y + np.maximum(f.z, 0) * 0.02 - np.maximum(-f.z, 0) * 0.3)
    rib = 0.0024 * np.cos(np.arctan2(f.x, f.z) * 34)
    d = d - rib * 0.6
    level = f.y - 1.772 + np.maximum(-f.z, 0) * 0.3
    return join(d, np.maximum(cap(f, 0.026) - rib, np.abs(level) - 0.026), k=0.006)
single('HatBonnet', 'Bonnet', beanie, (-0.13, 1.68, -0.16), (0.13, 1.9, 0.13), 0.0055, 5000, 'Helmet', lambda f: (ss(0.03 - np.abs(f.y - 1.772 + np.maximum(-f.z, 0) * 0.3), 0, 0.003), 0))
single('HatBonnet', 'Bonnet', lambda f: ball(f, (0, 1.915, -0.02), 0.036) - 0.009 * np.abs(noise(f, 0.009, 3)), (-0.06, 1.85, -0.08), (0.06, 1.97, 0.04), 0.0045, 1800, 'Helmet', lambda f: (0, 1))
def bob(f):
    f = moved(f, 0.02)
    crown = np.maximum(tower(f, [(1.755, 0.1, 0.118, -0.012), (1.82, 0.091, 0.108, -0.012), (1.858, 0.078, 0.094, -0.012), (1.866, 0.062, 0.078, -0.012)], 2.2), 1.752 - f.y)
    r = np.sqrt((f.x / 0.1) ** 2 + ((f.z + 0.012) / 0.118) ** 2)
    brim = np.maximum(np.abs(f.y - 1.764 + 0.085 * (r - 1) - 0.007 * np.sin(np.arctan2(f.x, f.z) * 3)) - 0.004, np.maximum((r - 1.5) * 0.1, (0.93 - r) * 0.1))
    return cut(join(crown, brim, k=0.008), ball(f, (0, 1.72, -0.012), (0.09, 0.105, 0.108)), k=0.004)
single('HatBob', 'Bob', bob, (-0.18, 1.7, -0.22), (0.18, 1.88, 0.2), 0.0052, 5000, 'Helmet')
def headband(f): return np.maximum(cap(f, 0.0165) - 0.002 * np.abs(np.sin(f.y * 300)), np.abs(f.y - 1.778 + np.maximum(-f.z, 0) * 0.28) - 0.0215)
single('HatBandeau', 'Bonnet', headband, (-0.12, 1.7, -0.15), (0.12, 1.83, 0.13), 0.005, 2400, 'Helmet', lambda f: (0, 0))
def ballcap(f):
    crown = np.maximum(cap(f, 0.018), 1.764 - f.y)
    peak = np.maximum(np.abs(f.y - 1.772 + 0.16 * np.maximum(f.z - 0.08, 0) + 1.6 * f.x ** 2) - 0.0042, np.maximum(np.hypot(f.x / 0.86, f.z - 0.085) - 0.098, 0.05 - f.z))
    return join(cut(crown, cap(f, 0.006), k=0.004), peak, ball(f, (0, 1.868, -0.016), 0.008), k=0.006)
single('HatCasquette', 'Casquette', ballcap, (-0.12, 1.73, -0.15), (0.12, 1.89, 0.2), 0.005, 3800, 'Helmet', lambda f: (ss(f.z, 0.095, 0.1) * ss(1.8 - f.y, 0, 0.01), ss(f.z, 0.03, 0.05)))

def visor(f, fat=0): return np.maximum(ball(f, (0, 1.722, 0.018), (0.094 + fat, 0.075 + fat, 0.114 + fat)), np.maximum(np.abs(f.y - 1.724) - 0.041 - fat, 0.045 - f.z))
def goggle_frame(f):
    d = np.maximum(visor(f, 0.004), -np.maximum(np.maximum(np.abs(f.y - 1.725) - 0.034, np.abs(f.x) - 0.076), 0.085 - f.z))
    strap = np.maximum(shell(f, 0.007), np.abs(f.y - 1.738 - 0.12 * np.maximum(-f.z, 0)) - 0.0165)
    strap = np.maximum(strap, f.z - 0.07)
    return cut(np.minimum(cut(d, ball(f, (0, 1.685, 0.115), (0.02, 0.018, 0.03)), k=0.008), strap), skull(f) - 0.002, k=0.004)
single('EyesMasque', 'Monture', goggle_frame, (-0.13, 1.66, -0.16), (0.13, 1.79, 0.15), 0.0046, 4200, 'Helmet')
single('EyesMasque', 'Ecran', lambda f: np.maximum(cut(visor(f, 0.0015), ball(f, (0, 1.683, 0.118), (0.021, 0.019, 0.034)), k=0.008), 0.055 - f.z), (-0.11, 1.67, 0.04), (0.11, 1.78, 0.15), 0.0042, 2600, 'Helmet')
def glasses(shape):
    def frame(f):
        z = 0.1 - 2.4 * f.x ** 2
        rim = np.maximum(np.abs(shape(f)) - 0.0034, np.abs(f.z - z) - 0.0034)
        bridge = rod(f, (-0.012, 1.727, 0.102), (0.012, 1.727, 0.102), 0.003)
        out = np.minimum(rim, bridge)
        for s in (-1, 1): out = np.minimum(out, rod(f, (s * 0.062, 1.729, 0.091), (s * 0.083, 1.722, -0.005), 0.0034))
        return out
    return frame, lambda f: np.maximum(shape(f), np.abs(f.z - 0.1 + 2.4 * f.x ** 2) - 0.0022)
square = lambda f: np.sqrt(np.maximum(np.abs(np.abs(f.x) - 0.035) - 0.015, 0) ** 2 + np.maximum(np.abs(f.y - 1.72) - 0.009, 0) ** 2) - 0.01 - 0.1 * (f.y - 1.72)
round_ = lambda f: np.hypot(np.abs(f.x) - 0.034, f.y - 1.72) - 0.0235
for name, shape in (('EyesSoleil', square), ('EyesRondes', round_)):
    frame, lens = glasses(shape)
    single(name, 'Monture', frame, (-0.095, 1.68, -0.015), (0.095, 1.76, 0.112), 0.0026, 3000, 'Helmet')
    single(name, 'Verre', lens, (-0.07, 1.685, 0.075), (0.07, 1.755, 0.112), 0.0026, 1200, 'Helmet')

# ================================================================== sac, banane, écharpe
def backpack(f):
    bag = brick(f, (0, 1.24, -0.235), (0.3, 0.5, 0.15), 0.06, -0.06)
    bag = join(bag, brick(f, (0, 1.17, -0.305), (0.225, 0.29, 0.075), 0.03, -0.06), k=0.01)
    bag = join(bag, brick(f, (0, 1.46, -0.235), (0.27, 0.075, 0.165), 0.035, -0.1), k=0.008)
    return bag - 0.0022 * noise(f, 0.045, 14)
def straps(f):
    d = None
    for s in (-1, 1):
        path = [(0.085, 1.44, -0.165), (0.1, 1.525, -0.09), (0.105, 1.525, 0.02), (0.112, 1.45, 0.135), (0.12, 1.32, 0.162), (0.135, 1.18, 0.15), (0.185, 1.09, 0.03), (0.15, 1.06, -0.15)]
        for a, b in zip(path, path[1:]):
            r = rod(f, (s * a[0], a[1], a[2]), (s * b[0], b[1], b[2]), 0.021 if a[1] > 1.2 else 0.011)
            d = r if d is None else join(d, r, k=0.01)
    chest = rod(f, (-0.11, 1.365, 0.166), (0.11, 1.365, 0.166), 0.008)
    belt = np.maximum(np.abs(tower(f, [(0.9, 0.201, 0.158, 0.002), (1.3, 0.201, 0.158, 0.002)], 2.3)) - 0.007, np.abs(f.y - 1.055) - 0.019)
    return np.minimum(np.minimum(d, chest), belt)
def bag_zones(f):
    flap = ss(f.z, -0.31, -0.318) * ss(0.1 - np.abs(f.x), 0, 0.004) * ss(f.y, 1.035, 1.04) * ss(1.31 - f.y, 0, 0.004)
    clip = np.maximum(ss(0.055 - np.abs(np.abs(f.x) - 0.1), 0.03, 0.034) * ss(0.026 - np.abs(f.y - 1.415), 0, 0.003), ss(0.029 - np.abs(f.x), 0, 0.002) * ss(0.026 - np.abs(f.y - 1.115), 0, 0.002)) * ss(f.z, -0.27, -0.29)
    return flap, clip
single('Pack', 'Sac', backpack, (-0.18, 0.95, -0.36), (0.18, 1.54, -0.12), 0.0075, 5000, 'Spine', bag_zones)
def bind_spine(v): return v, pack_weights(len(v), {'Spine': 1 - ss(1.08 - v[:, 1], 0, 0.1) * 0.6, 'Pelvis': ss(1.08 - v[:, 1], 0, 0.1) * 0.6}), np.zeros(len(v))
part('Pack', 'Sangles', surface(straps, (-0.24, 1.02, -0.2), (0.24, 1.56, 0.2), 0.0068, 5200), bind_spine)
def bumbag(f):
    pouch = brick(f, (0, 1.015, 0.185), (0.2, 0.095, 0.075), 0.035)
    belt = np.maximum(np.abs(tower(f, [(0.9, 0.206, 0.163, 0.002), (1.2, 0.196, 0.153, 0.002)], 2.3)) - 0.005, np.abs(f.y - 1.03) - 0.014)
    return join(pouch - 0.002 * noise(f, 0.03, 1), belt, k=0.006)
part('ExtraBanane', 'Banane', surface(bumbag, (-0.24, 0.94, -0.19), (0.24, 1.09, 0.24), 0.007, 3000), bind_spine, lambda f: (ss(0.0035 - np.abs(f.y - 1.03), 0, 0.001) * ss(f.z, 0.17, 0.18), 0))
def scarf(f):
    ring = np.sqrt((np.hypot(f.x, (f.z + 0.01) * 0.95) - 0.108) ** 2 + ((f.y - 1.555 + 0.16 * f.z) * 0.75) ** 2) - 0.034
    d = join(ring, rod(f, (0.045, 1.53, 0.12), (0.075, 1.26, 0.185), 0.036, 0.042, 0.42), rod(f, (0.03, 1.53, 0.12), (-0.02, 1.33, 0.18), 0.034, 0.04, 0.42), k=0.012)
    return d - 0.005 * ridge(f.y * 38 + noise(f, 0.05, 11) * 2 + f.x * 20)
single('ExtraEcharpe', 'Echarpe', scarf, (-0.17, 1.2, -0.16), (0.17, 1.63, 0.22), 0.0072, 4600, 'Spine')
def bib(f): return np.maximum(np.abs(tower(f, [(1.05, 0.206, 0.162, 0.004), (1.36, 0.217, 0.163, 0.002), (1.43, 0.205, 0.15, -0.004)], 2.35)) - 0.004, np.maximum(np.maximum(1.1 - f.y, f.y - 1.42), np.abs(f.x) - 0.15))
part('ExtraDossard', 'Dossard', surface(bib, (-0.2, 1.08, -0.19), (0.2, 1.44, 0.19), 0.0065, 2600), bind_spine)

# ================================================================== chaussures
def sole(f, s): return brick(f, (s * LEG, 0.027, 0.045), (0.082, 0.032, 0.33), 0.008)
def modern(f, s):
    x = s * LEG
    foot = join(ball(f, (x, 0.062, 0.05), (0.057, 0.058, 0.158)), brick(f, (x, 0.05, 0.035), (0.092, 0.06, 0.29), 0.028), rod(f, (x, 0.085, -0.055), (x, 0.1, 0.03), 0.055, 0.052), k=0.035)
    cuff = rod(f, (x, 0.13, -0.028), (x, 0.325, 0.004), 0.062, 0.069, 1.12)
    cuff = np.maximum(cuff, (f.y - 0.325) - 0.35 * (-f.z))
    d = join(foot, cuff, k=0.03)
    d = d - 0.005 * ss(0.006 - np.abs(f.y - 0.155 - 0.25 * f.z), 0, 0.004)        # recouvrement du collier
    d = join(d, sole(f, s), k=0.006)
    return cut(d, rod(f, (x, 0.3, 0), (x, 0.42, 0.02), 0.05), k=0.008)
def buckles(f, s):
    x, d = s * LEG, None
    for y, z, w in ((0.1, 0.105, 0.05), (0.125, 0.06, 0.056), (0.215, 0.03, 0.066), (0.275, 0.042, 0.071)):
        lever = brick(f, (x + s * (w + 0.002), y, z - 0.022), (0.013, 0.018, 0.06), 0.004, 0.25)
        teeth = rod(f, (x + s * w * 0.95, y + 0.004, z + 0.005), (x - s * w * 0.55, y + 0.014, z + 0.048 if y > 0.2 else z + 0.03), 0.0065)
        k = np.minimum(lever, teeth)
        d = k if d is None else np.minimum(d, k)
    return np.minimum(d, brick(f, (x, 0.293, 0.02), (0.146, 0.026, 0.155), 0.012, -0.15) if False else d)
BOOT = ((0.02, 0.0, -0.15), (0.225, 0.37, 0.24))
def boot_zones(f): return ss(0.026 - f.y, 0, 0.003), np.maximum(ss(f.y - 0.31 - 0.35 * -f.z, 0, 0.003), 0)
pair('BootsModerne', 'Chaussure', modern, *BOOT, 0.0058, 4200, 'Boot', boot_zones)
pair('BootsModerne', 'Boucles', buckles, *BOOT, 0.004, 1800, 'Boot')
def rear(f, s):
    x = s * LEG
    foot = join(ball(f, (x, 0.066, 0.05), (0.06, 0.066, 0.162)), rod(f, (x, 0.09, -0.05), (x, 0.12, 0.03), 0.06, 0.057), k=0.04)
    cuff = np.maximum(rod(f, (x, 0.13, -0.03), (x, 0.36, 0.006), 0.068, 0.077, 1.18), f.y - 0.36)
    d = join(foot, cuff, k=0.045)
    d = d + 0.005 * ss(0.004 - np.abs(f.z + 0.045 + 0.06 * (f.y - 0.2)), 0, 0.002) * ss(f.y, 0.08, 0.1)
    return cut(join(d, sole(f, s), k=0.006), rod(f, (x, 0.33, 0), (x, 0.44, 0.02), 0.056), k=0.008)
def latch(f, s):
    x = s * LEG
    return np.minimum(brick(f, (x, 0.27, -0.09), (0.05, 0.1, 0.02), 0.007, -0.08), np.maximum(np.abs(rod(f, (x, 0.13, -0.03), (x, 0.36, 0.006), 0.068, 0.077, 1.18)) - 0.005, np.abs(f.y - 0.26) - 0.012))
pair('BootsRetro', 'Chaussure', rear, *BOOT, 0.0058, 4000, 'Boot', lambda f: (ss(0.026 - f.y, 0, 0.003), ss(0.018 - np.abs(f.y - 0.325), 0, 0.002)))
pair('BootsRetro', 'Boucles', latch, *BOOT, 0.0045, 1600, 'Boot')
def leather(f, s):
    x = s * LEG
    d = join(ball(f, (x, 0.06, 0.05), (0.05, 0.05, 0.15)), rod(f, (x, 0.07, -0.055), (x, 0.09, 0.03), 0.052, 0.046), rod(f, (x, 0.1, -0.035), (x, 0.24, -0.012), 0.05, 0.055, 1.08), k=0.04)
    d = np.maximum(d, f.y - 0.25) - 0.0035 * np.exp(-((f.y - 0.13) / 0.03) ** 2) * ridge(f.y * 120 + noise(f, 0.04, 2) * 2)
    return cut(join(d, brick(f, (x, 0.024, 0.045), (0.092, 0.03, 0.31), 0.01), k=0.004), rod(f, (x, 0.22, -0.01), (x, 0.32, 0), 0.042), k=0.006)
def laces(f, s):
    x, d = s * LEG, None
    for i in range(7):
        y, z = 0.105 + i * 0.02, 0.062 - i * 0.0075 if i > 1 else 0.092 - i * 0.02
        for m in (-1, 1):
            r = rod(f, (x - m * 0.02, y, z - 0.006), (x + m * 0.02, y + 0.012, z - 0.009), 0.0033)
            d = r if d is None else np.minimum(d, r)
    return np.minimum(d, np.maximum(np.abs(rod(f, (x, 0.1, -0.035), (x, 0.24, -0.012), 0.05, 0.055, 1.08)) - 0.007, np.abs(f.y - 0.238) - 0.012))
pair('BootsCuir', 'Chaussure', leather, *BOOT, 0.0056, 3600, 'Boot', lambda f: (ss(0.036 - f.y, 0, 0.003), 0))
pair('BootsCuir', 'Boucles', laces, *BOOT, 0.0038, 1800, 'Boot')

# ================================================================== skis et bâtons
def ski(length, waist, tip, tail, nose, end, twin=0.0, n=56):
    """Planche : demi-largeurs au patin, en spatule et au talon ; hauteur de la spatule et du talon relevé."""
    v, t, c = [], [], []
    front = 0.56 * length
    for i in range(n + 1):
        u = i / n
        z = front - u * length + 0.02
        a = 1 - 2 * u
        w = waist + (tip if a > 0 else tail - 0) * abs(a) ** 1.9 - (0 if a > 0 else 0)
        for edge, r in ((u * length, 0.17 if nose > 0.05 else 0.09), ((1 - u) * length, 0.14 if twin else 0.035)):
            if edge < r: w *= np.sqrt(max(0.0, 1 - (1 - edge / r) ** 2)) * 0.97 + 0.03
        up = 0.008 + nose * max(0, (0.24 - u) / 0.24) ** 2.2 + end * max(0, (u - 0.8) / 0.2) ** 2
        thick = 0.0045 + 0.011 * (1 - abs(a) ** 1.5)
        for x, y in ((-w, -0.003), (-w, thick * 0.35), (-w * 0.86, thick), (0, thick + 0.0015), (w * 0.86, thick), (w, thick * 0.35), (w, -0.003)):
            v.append((x, up + y, z)); c.append((1 - u, 0.5 + x / 0.16))
    m = 7
    for i in range(n):
        for k in range(m):
            a, b = i * m + k, i * m + (k + 1) % m
            t += [(a, b, b + m), (a, b + m, a + m)]
    for i in (0, n):
        t += [(i * m, i * m + k + (i > 0), i * m + k + (i == 0)) for k in range(1, m - 1)]
    return np.array(v), np.array(t), np.array(c)


def binding(f):
    toe = join(brick(f, (0, 0.045, 0.235), (0.062, 0.05, 0.085), 0.016), brick(f, (0, 0.068, 0.2), (0.078, 0.018, 0.035), 0.007), k=0.01)
    heel = join(brick(f, (0, 0.05, -0.155), (0.058, 0.06, 0.09), 0.018), brick(f, (0, 0.088, -0.135), (0.05, 0.03, 0.05), 0.01), rod(f, (0, 0.085, -0.175), (0, 0.115, -0.215), 0.014, 0.011), k=0.012)
    d = np.minimum(np.minimum(toe, heel), brick(f, (0, 0.022, 0.04), (0.066, 0.014, 0.36), 0.005))
    for s in (-1, 1): d = np.minimum(d, rod(f, (s * 0.043, 0.03, -0.11), (s * 0.043, 0.024, -0.25), 0.0055))
    return d
PLATE = surface(binding, (-0.055, 0.008, -0.26), (0.055, 0.14, 0.29), 0.0046, 3000)
def cable(f):
    d = np.minimum(brick(f, (0, 0.03, 0.17), (0.075, 0.03, 0.05), 0.008), brick(f, (0, 0.026, 0.27), (0.03, 0.022, 0.05), 0.006))
    for s in (-1, 1): d = np.minimum(d, np.minimum(rod(f, (s * 0.045, 0.034, 0.24), (s * 0.05, 0.05, -0.05), 0.0045), rod(f, (s * 0.05, 0.05, -0.05), (0, 0.075, -0.13), 0.0055)))
    return np.minimum(d, brick(f, (0, 0.02, 0.04), (0.06, 0.008, 0.3), 0.003))
CABLE = surface(cable, (-0.065, 0.008, -0.15), (0.065, 0.1, 0.31), 0.0042, 2200)

for name, shape, plate in (('SkisPiste', ski(1.74, 0.038, 0.026, 0.02, 0.085, 0.022), PLATE), ('SkisFreeride', ski(1.84, 0.051, 0.022, 0.017, 0.12, 0.075, 1), PLATE),
                           ('SkisDroits', ski(2.0, 0.034, 0.009, 0.006, 0.15, 0.012), CABLE), ('SkisCourse', ski(1.9, 0.033, 0.018, 0.012, 0.06, 0.01), PLATE)):
    v, t, c = shape
    for s, l in SIDES:
        side = [s, 1, 1]
        flip = t if s > 0 else t[:, ::-1]
        tint = lambda f, c=c, s=s: (c[:, 0], 0.5 + (c[:, 1] - 0.5) * s)
        part(name, 'Ski', (v * side + [s * LEG, 0, 0], flip, np.ones(len(v))), rigid('Boot' + l), tint)
        pv, pt, pa = plate
        part(name, 'Fixation', (pv * side + [s * LEG, 0, 0], pt if s > 0 else pt[:, ::-1], pa), rigid('Boot' + l), lambda f: (ss(f.y, 0.074, 0.078) * ss(-0.12 - f.z, 0, 0.004), 0))

for s, l in SIDES:
    o = (s * SX, SY - 2 * ARM, 0)
    shaft = lathe([(-1.165, 0.0015), (-1.15, 0.0045), (-1.12, 0.0065), (-0.6, 0.0085), (-0.09, 0.0095), (-0.088, 0.0095)], 10, o)
    part('Poles', 'Baton', shaft, rigid('Grip' + l), lambda f: (ss(0.045 - np.abs(f.y - (SY - 2 * ARM) + 0.6), 0, 0.002), ss(f.y - (SY - 2 * ARM) + 0.32, 0, 0.002)))
    grip = lathe([(-0.1, 0.010), (-0.095, 0.0165), (-0.05, 0.0145), (-0.02, 0.0165), (0.02, 0.0145), (0.05, 0.0165), (0.062, 0.022), (0.08, 0.021), (0.09, 0.006)], 12, o)
    part('Poles', 'Poignee', grip, rigid('Grip' + l))
    # rondelle ajourée
    v, t, a = [], [], []
    for k in range(18):
        ang = 2 * np.pi * k / 18
        for r, y in ((0.043, -1.082), (0.05, -1.079), (0.05, -1.073), (0.043, -1.076)): v.append((o[0] + r * np.sin(ang), o[1] + y, r * np.cos(ang)))
        for e in range(4):
            p, q, n = k * 4 + e, k * 4 + (e + 1) % 4, ((k + 1) % 18) * 4
            t += [(p, n + e, n + (e + 1) % 4), (p, n + (e + 1) % 4, q)]
    b = len(v)
    for k in range(6):
        ang = 2 * np.pi * k / 6
        d, e = np.array([np.sin(ang), 0, np.cos(ang)]), np.array([np.cos(ang), 0, -np.sin(ang)]) * 0.004
        for r in (0.006, 0.045):
            for q in (-1, 1): v.append(tuple(np.array(o) + d * r + e * q + [0, -1.077, 0]))
        t += [(b, b + 1, b + 3), (b, b + 3, b + 2), (b, b + 3, b + 1), (b, b + 2, b + 3)]; b += 4
    part('Poles', 'Poignee', (np.array(v), np.array(t), np.ones(len(v))), rigid('Grip' + l))


# ================================================================== figurants : la même silhouette, très allégée
FAR = 'Figurant'
part(FAR, 'Haut', surface(jacket, (-0.66, 0.83, -0.22), (0.66, 1.66, 0.21), 0.013, 1500), bind_top(loose_body, loose_arms))
part(FAR, 'Bas', surface(trousers, (-0.25, 0.1, -0.19), (0.25, 1.09, 0.17), 0.013, 900), bind_bottom)
single(FAR, 'Casque', helmet, (-0.14, 1.6, -0.17), (0.14, 1.9, 0.15), 0.008, 420, 'Helmet')
single(FAR, 'Peau', lambda f: join(ball(f, (0, 1.69, 0.0), (0.066, 0.1, 0.088)), rod(f, (0, 1.725, 0.08), (0, 1.692, 0.104), 0.01)), (-0.08, 1.57, -0.1), (0.08, 1.8, 0.13), 0.008, 160, 'Helmet')
single(FAR, 'Monture', lambda f: visor(f, 0.004), (-0.13, 1.66, 0.03), (0.13, 1.79, 0.15), 0.008, 160, 'Helmet')
pair(FAR, 'Gants', lambda f, s: ball(f, (s * SX, SY - 2 * ARM + 0.02, 0), (0.04, 0.07, 0.05)), (0.12, 0.78, -0.07), (0.28, 1.0, 0.09), 0.011, 90, 'Hand')
pair(FAR, 'Chaussure', modern, *BOOT, 0.011, 220, 'Boot')
v, t, _ = ski(1.7, 0.04, 0.024, 0.018, 0.085, 0.02, n=12)
for s, l in SIDES:
    part(FAR, 'Ski', (v * [s, 1, 1] + [s * LEG, 0, 0], t if s > 0 else t[:, ::-1], np.ones(len(v))), rigid('Boot' + l))
    part(FAR, 'Gants', lathe([(-1.15, 0.005), (-0.09, 0.0095), (0.08, 0.018)], 4, (s * SX, SY - 2 * ARM, 0)), rigid('Grip' + l))


# ================================================================== écriture
SCALE = 8192


def merged():
    """Une primitive par pièce et par matériau."""
    out = {}
    for p in PARTS:
        g = out.setdefault((p['name'], p['material']), dict(v=[], n=[], t=[], j=[], w=[], c=[], base=0))
        g['v'].append(p['v']); g['n'].append(p['n']); g['t'].append(p['t'] + g['base']); g['j'].append(p['w'][0]); g['w'].append(p['w'][1]); g['c'].append(p['c'])
        g['base'] += len(p['v'])
    return {k: {a: np.concatenate(b) for a, b in g.items() if a != 'base'} for k, g in out.items()}


def write(path):
    """glTF binaire quantifié : positions sur 16 bits, le facteur d'échelle est dans les matrices de liaison."""
    data, views, accessors, meshes, nodes, materials = bytearray(), [], [], [], [], []

    def add(array, kind, component, target=None, normalized=False, bounds=False):
        while len(data) % 4: data.append(0)
        views.append(dict(buffer=0, byteOffset=len(data), byteLength=array.nbytes, **({'target': target} if target else {}), **({'byteStride': array.itemsize * array.shape[1]} if target == 34962 else {})))
        data.extend(array.tobytes())
        accessors.append(dict(bufferView=len(views) - 1, componentType=component, count=len(array) if kind != 'SCALAR' else array.size, type=kind, **({'normalized': True} if normalized else {}),
                              **({'min': array.min(0).tolist(), 'max': array.max(0).tolist()} if bounds else {})))
        return len(accessors) - 1

    for name, parent, p in BONES:
        o = next((b[2] for b in BONES if b[0] == parent), (0, 0, 0))
        nodes.append(dict(name=name, translation=[round(a - b, 5) for a, b in zip(p, o)]))
    for i, (name, parent, _) in enumerate(BONES):
        if parent: nodes[INDEX[parent]].setdefault('children', []).append(i)
    inverse = np.zeros((len(BONES), 16), np.float32)
    for i, (_, _, p) in enumerate(BONES):
        inverse[i, [0, 5, 10]] = 1 / SCALE; inverse[i, 15] = 1; inverse[i, 12:15] = [-a for a in p]
    skin = add(inverse, 'MAT4', 5126)
    groups = {}
    for (name, material), g in merged().items():
        if material not in materials: materials.append(material)
        n = len(g['v'])
        pos = np.zeros((n, 4), np.int16); pos[:, :3] = np.round(g['v'] * SCALE)
        nor = np.zeros((n, 4), np.int8); nor[:, :3] = np.round(g['n'] * 127)
        weights = np.round(g['w'] * 255).astype(int); weights[:, 0] += 255 - weights.sum(1)
        views_pos = pos[:, :3].copy()
        prim = dict(material=materials.index(material), attributes={})
        # positions alignées sur 8 octets, normales sur 4
        prim['attributes']['POSITION'] = add(pos, 'VEC3', 5122, 34962); accessors[-1].update(min=views_pos.min(0).tolist(), max=views_pos.max(0).tolist())
        prim['attributes']['NORMAL'] = add(nor, 'VEC3', 5120, 34962, True)
        prim['attributes']['JOINTS_0'] = add(g['j'].astype(np.uint8), 'VEC4', 5121, 34962)
        prim['attributes']['WEIGHTS_0'] = add(weights.astype(np.uint8), 'VEC4', 5121, 34962, True)
        prim['attributes']['COLOR_0'] = add(np.round(np.clip(g['c'], 0, 1) * 255).astype(np.uint8), 'VEC4', 5121, 34962, True)
        idx = g['t'].astype(np.uint16 if n < 65536 else np.uint32).ravel()
        prim['indices'] = add(idx, 'SCALAR', 5123 if n < 65536 else 5125, 34963)
        groups.setdefault(name, []).append(prim)
    top = [i for i, b in enumerate(BONES) if b[1] is None]
    for name, prims in groups.items():
        meshes.append(dict(name=name, primitives=prims)); nodes.append(dict(name=name, mesh=len(meshes) - 1, skin=0)); top.append(len(nodes) - 1)
    doc = dict(asset=dict(version='2.0'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=top)], nodes=nodes, meshes=meshes,
               skins=[dict(joints=list(range(len(BONES))), inverseBindMatrices=skin)], materials=[dict(name=m) for m in materials], accessors=accessors, bufferViews=views, buffers=[dict(byteLength=len(data))])
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    while len(data) % 4: data.append(0)
    path.write_bytes(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(data)) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(data), 0x004E4942) + bytes(data))
    print('total', len(data) // 1024, 'Ko')


model = 'skier'
if '--titine' in sys.argv:
    sys.path.insert(0, str(root / 'tools'))
    import titine
    model = 'titine'
    kit = [p for p in PARTS if p['name'] in ('Gloves', 'Socks', 'BootsModerne', 'SkisPiste', 'Poles')]
    head, eyes = [p for p in PARTS if p['name'] == 'HeadFemme']
    base = BODY['femme']
    keep = (base[:, 1] > 1.541) & (np.hypot(base[:, 0], base[:, 2]) < .087 + ss(base[:, 1], 1.57, 1.6))
    head['v'], head['t'], _ = crop(base, CORPS['femme_t'].astype(int), keep)
    cap = next(p for p in PARTS if p['name'] == 'HairLong')
    PARTS.clear()
    titine.make(BODY['femme'].copy(), CORPS['femme_t'], BONES, INDEX, fold, pack_weights, part, ss, normals)
    titine.portrait(root / 'raw/titine-reference.png', head, eyes, PARTS, bind_head, part, ss)
    titine.waves(cap, BONES, INDEX, pack_weights, part, ss)
write(root / f'public/data/{model}.glb')

# Le jeu réutilise le matériel de skier.glb. Dans Blender, garder une silhouette complète.
if model == 'titine':
    PARTS.extend(kit)
armature = bpy.data.armatures.new('Freeride')
rig = bpy.data.objects.new('Freeride', armature)
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for name, parent, p in BONES:
    b = armature.edit_bones.new(name)
    b.head = (p[0], -p[2], p[1]); b.tail = (p[0], -p[2], p[1] + 0.08)
    if parent: b.parent = armature.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
for (name, material), g in merged().items():
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(a, -c, b) for a, b, c in g['v'].tolist()], [], g['t'].tolist())
    mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    mesh.materials.append(bpy.data.materials.get(material) or bpy.data.materials.new(material))
    if model == 'titine':
        titine.preview(mesh, material, g)
    obj = bpy.data.objects.new(f'{name} {material}', mesh)
    bpy.context.collection.objects.link(obj); obj.parent = rig
    for i, b in enumerate(BONES):
        for k in range(4):
            on = np.nonzero((g['j'][:, k] == i) & (g['w'][:, k] > 0.004))[0]
            if len(on):
                group = obj.vertex_groups.get(b[0]) or obj.vertex_groups.new(name=b[0])
                for v in on: group.add([int(v)], float(g['w'][v, k]), 'ADD')
    obj.modifiers.new('Articulation', 'ARMATURE').object = rig
if model == 'titine':
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            view = area.spaces.active
            view.shading.color_type = 'VERTEX'
            view.overlay.show_overlays = False
            view.region_3d.view_distance = 3.2
            view.region_3d.view_location = (0, 0, .92)
    titine.animate(rig, root / 'tools/titine-motion.npz')
bpy.ops.wm.save_as_mainfile(filepath=str(root / f'tools/{model}.blend'), compress=True)
