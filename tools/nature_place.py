"""Implantation des rochers et des arbres ajoutés : public/data/plants.bin et rocks.bin.

Même enregistrement que trees.bin : x, y, z, échelle, type, rotation.
Végétaux : 0 sapin, 1 mélèze, 2 feuillu nu, 3 buisson. Rochers : 0 à 2 blocs, 3 à 5 bancs feuilletés.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

root = Path(__file__).resolve().parents[1]
data = root / 'public/data'
rng = np.random.default_rng(1850)
world = json.loads((data / 'world.json').read_text())
alt = np.fromfile(root/'tools/near.f32', '<f4').reshape(4097, 4097)
N, M = 4097, 10000 / 4096                    # une maille fait 2,44 m
splat = np.stack([ndimage.zoom(np.asarray(Image.open(data / 'splat.png'))[..., k].astype(np.float32) / 255, N / 2048, order=1) for k in range(4)], -1)
grid = lambda v: (np.asarray(v) + 5000) / M
gz, gx = np.gradient(ndimage.gaussian_filter(alt, 1), M)
slope = np.degrees(np.arctan(np.hypot(gx, gz)))
ravine = np.clip((ndimage.gaussian_filter(alt, 9) - ndimage.gaussian_filter(alt, 1.5)) / 2.2, 0, 1)
crest = np.clip((ndimage.gaussian_filter(alt, 1) - ndimage.gaussian_filter(alt, 8)) / 2.5, 0, 1)

# zones à laisser libres : pistes, remontées, bâtiments, routes, snowpark, abords de Rocherousse
mask = Image.new('L', (N, N))
draw = ImageDraw.Draw(mask)
WIDTH = [38, 36, 32, 28, 22]                 # comme src/world/pistes.ts
px = lambda pts: [(float(grid(p[0])), float(grid(p[-1]))) for p in pts]
for p in world['pistes']:
    w = (14 if p['kind'] == 'connection' else WIDTH[p['difficulty']]) + 12
    if len(p['pts']) > 1: draw.line(px(p['pts']), 255, round(w / M), 'curve')
    if p.get('area') and len(p['pts']) > 2: draw.polygon(px(p['pts']), 255)
for l in world['lifts']: draw.line(px(l['pts']), 255, round(20 / M))
for b in world['buildings']: draw.polygon(px(b['pts']), 255)
draw.rectangle([grid(1600), grid(-2015), grid(1890), grid(-1955)], fill=255)
open_ground = ndimage.distance_transform_edt(np.asarray(mask) == 0) * M
free = np.clip((open_ground - 3) / 6, 0, 1) * (splat[..., 3] < .15)
zz, xx = np.mgrid[0:N, 0:N].astype(np.float32) * M - 5000
view = np.hypot(xx - 1560, zz + 1750)
free *= np.clip((view - 45) / 20, 0, 1)
core = np.exp(-(np.hypot(xx - 900, zz + 900) / 2900) ** 2)     # le domaine skiable d'abord


def clumps(sigma, seed):
    n = ndimage.gaussian_filter(np.random.default_rng(seed).standard_normal((N, N)).astype(np.float32), sigma)
    return np.clip(n / n.std() * .5 + .35, 0, 1.6)


def scatter(density, count):
    p = density.ravel().astype(np.float64)
    cells = rng.choice(p.size, count, replace=False, p=p / p.sum())
    j, i = np.divmod(cells, N)
    x = (np.clip(i + rng.uniform(-.5, .5, count), 1, N - 2)) * M - 5000
    z = (np.clip(j + rng.uniform(-.5, .5, count), 1, N - 2)) * M - 5000
    return x, z


def record(x, z, size, kind):
    y = ndimage.map_coordinates(alt, [grid(z), grid(x)], order=1)
    return np.stack([x, y, z, size, kind, rng.uniform(0, 2 * np.pi, x.size)], 1).astype('<f4')


band = lambda a, b, c, d: np.clip((alt - a) / (b - a), 0, 1) * np.clip((d - alt) / (d - c), 0, 1)
sparse = np.clip(1 - splat[..., 1] * 1.6, 0, 1)
steep = np.clip((44 - slope) / 10, 0, 1)
near = .25 + .75 * core
out = []
d = free * steep * near * band(1150, 1250, 1900, 2060) * (.12 + ravine) * clumps(16, 1) * sparse
x, z = scatter(d, 15000); out.append(record(x, z, rng.uniform(.55, 1.15, x.size), np.full(x.size, 2)))
d = free * steep * near * band(1150, 1250, 2150, 2330) * (.15 + ravine) * clumps(7, 2)
x, z = scatter(d, 15000); out.append(record(x, z, rng.uniform(.5, 1.25, x.size), np.full(x.size, 3)))
d = free * steep * near * band(1300, 1450, 2020, 2300) * clumps(11, 3) ** 3 * (.5 + .5 * sparse)
x, z = scatter(d, 19000)
y = ndimage.map_coordinates(alt, [grid(z), grid(x)], order=1)
size = rng.uniform(.5, 1.2, x.size) * np.interp(y, [1500, 2000, 2300], [1, .9, .5])
out.append(record(x, z, size, (rng.random(x.size) < .35).astype(float)))
plants = np.concatenate(out)
plants.tofile(data / 'plants.bin')

bare_rock = np.clip(splat[..., 2] * 1.4 - .25, 0, 1)
d = free * bare_rock * (.25 + crest + .4 * np.clip((slope - 35) / 15, 0, 1)) * (.3 + .7 * core)
x, z = scatter(d, 17000)
s = np.clip(rng.lognormal(.15, .62, x.size), .4, 6.5)
kind = np.where(rng.random(x.size) < .62, rng.integers(3, 6, x.size), rng.integers(0, 3, x.size))
rocks = [record(x, z, s, kind)]
# blocs erratiques qui percent la neige entre les pistes
d = free * band(1500, 1700, 2900, 3200) * np.clip((slope - 8) / 10, 0, 1) * steep * clumps(9, 5) ** 4 * core
x, z = scatter(d, 4000)
rocks.append(record(x, z, np.clip(rng.lognormal(-.25, .5, x.size), .3, 2.6), rng.integers(0, 4, x.size)))
rocks = np.concatenate(rocks)
# éboulis : chaque bloc notable laisse des éclats autour de lui, surtout vers l'aval
parents = np.repeat(rocks[rocks[:, 3] > .9], 3, 0)
i, j = (np.clip(np.rint(grid(parents[:, k])).astype(int), 1, N - 2) for k in (0, 2))
turn = np.arctan2(-gz[j, i], -gx[j, i]) + rng.normal(0, 1.1, len(parents))
gap = parents[:, 3] * rng.uniform(.95, 3.2, len(parents))
x, z = parents[:, 0] + np.cos(turn) * gap, parents[:, 2] + np.sin(turn) * gap
i, j = (np.clip(np.rint(grid(v)).astype(int), 0, N - 1) for v in (x, z))
keep = (free[j, i] > .5) & (np.abs(x) < 4990) & (np.abs(z) < 4990)
chips = record(x, z, np.clip(parents[:, 3] * rng.uniform(.14, .5, len(parents)), .22, 2.2), rng.integers(0, 6, len(parents)))
rocks = np.concatenate([rocks, chips[keep]])
rocks.tofile(data / 'rocks.bin')
print('végétaux', len(plants), 'rochers', len(rocks), 'taille max', rocks[:, 3].max())
