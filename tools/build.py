"""Transforme raw/ en données de jeu dans public/data/ (relief, textures de masques, ombres, arbres, pistes, remontées, bâtiments)."""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch import LAT0, LON0, M_LAT, M_LON, NEAR_SIZE, NEAR_N, FAR_SIZE, FAR_N, RAW, ROOT

OUT = os.path.join(ROOT, "public", "data")
os.makedirs(OUT, exist_ok=True)
N = NEAR_N
CELL = NEAR_SIZE / (N - 1)
HALF = NEAR_SIZE / 2
TEX = 2048  # résolution des masques
rng = np.random.default_rng(1850)

# Soleil : mi-février, 44,7° N, fin de matinée
SUN_AZ, SUN_EL = math.radians(158), math.radians(29)
SUN = np.array([math.sin(SUN_AZ) * math.cos(SUN_EL), math.sin(SUN_EL), -math.cos(SUN_AZ) * math.cos(SUN_EL)])


def xz(lon, lat):
    return (lon - LON0) * M_LON, -(lat - LAT0) * M_LAT


def to_px(x, z, res=TEX):
    return (x + HALF) / NEAR_SIZE * res, (z + HALF) / NEAR_SIZE * res


# ---------------------------------------------------------------- OSM
osm_ski = json.load(open(os.path.join(RAW, "osm-ski.json")))["elements"]
osm_w = json.load(open(os.path.join(RAW, "osm-world.json")))["elements"]
nodes = {}
for e in osm_ski + osm_w:
    if e["type"] == "node":
        nodes[e["id"]] = e
ways = {}
for e in osm_ski + osm_w:
    if e["type"] == "way" and "tags" in e:
        ways[e["id"]] = e


def way_xz(w):
    return [xz(nodes[n]["lon"], nodes[n]["lat"]) for n in w["nodes"] if n in nodes]


def rel_outer_rings(r):
    """Assemble les membres outer d'une relation en anneaux."""
    segs = [way_xz(ways[m["ref"]]) if m["ref"] in ways else None for m in r.get("members", []) if m["type"] == "way" and m.get("role", "outer") in ("outer", "")]
    segs = [s for s in segs if s and len(s) > 1]
    rings = []
    while segs:
        ring = list(segs.pop(0))
        changed = True
        while changed and ring[0] != ring[-1]:
            changed = False
            for i, s in enumerate(segs):
                if s[0] == ring[-1]: ring += s[1:]
                elif s[-1] == ring[-1]: ring += s[::-1][1:]
                elif s[-1] == ring[0]: ring = s[:-1] + ring
                elif s[0] == ring[0]: ring = s[::-1][:-1] + ring
                else: continue
                segs.pop(i); changed = True; break
        rings.append(ring)
    return rings


# ---------------------------------------------------------------- relief
h_raw = np.fromfile(os.path.join(RAW, "lidar-4097.f32"), "<f4").reshape(N, N)
far_raw = np.fromfile(os.path.join(RAW, "far.f32"), "<f4").reshape(FAR_N, FAR_N).astype(np.float64)

# ---------------------------------------------------------------- pistes
rel_names = {}
for e in osm_ski:
    if e["type"] == "relation" and "tags" in e and e["tags"].get("name"):
        for m in e.get("members", []):
            rel_names[m["ref"]] = (e["tags"]["name"], e["tags"].get("piste:difficulty"))

DIFF = {"novice": 0, "easy": 1, "intermediate": 2, "advanced": 3, "expert": 4, "freeride": 4}
pistes = []
for w in ways.values():
    t = w["tags"]
    if t.get("piste:type") not in ("downhill", "connection") and not (t.get("piste:type") == "yes"):
        continue
    name = t.get("piste:name") or t.get("name")
    diff = t.get("piste:difficulty")
    if w["id"] in rel_names:
        name = name or rel_names[w["id"]][0]; diff = diff or rel_names[w["id"]][1]
    pts = way_xz(w)
    if len(pts) < 2:
        continue
    area = t.get("area") == "yes" or (pts[0] == pts[-1] and len(pts) > 3 and t.get("piste:type") == "downhill" and "name" not in t)
    pistes.append({"id": w["id"], "name": name, "difficulty": DIFF.get(diff, 1 if t.get("piste:type") != "connection" else 1),
                   "kind": "connection" if t.get("piste:type") == "connection" else "downhill", "area": bool(area),
                   "grooming": t.get("piste:grooming", "classic"), "pts": [[round(x, 1), round(z, 1)] for x, z in pts]})
print("pistes", len(pistes), "nommées", sum(1 for p in pistes if p["name"]))

# masque damé
WID = {0: 38, 1: 36, 2: 32, 3: 28, 4: 22}
mask_img = Image.new("L", (TEX, TEX), 0)
dr = ImageDraw.Draw(mask_img)
px_per_m = TEX / NEAR_SIZE
for p in pistes:
    pts = [to_px(x, z) for x, z in p["pts"]]
    if p["area"]:
        dr.polygon(pts, fill=255)
    else:
        w = (14 if p["kind"] == "connection" else WID[p["difficulty"]]) * px_per_m
        dr.line(pts, fill=255, width=max(2, int(round(w))), joint="curve")
        r = w / 2
        for x, y in pts:
            dr.ellipse([x - r, y - r, x + r, y + r], fill=255)
groom = np.asarray(mask_img.filter(ImageFilter.GaussianBlur(2.0)), np.float64) / 255.0

# ---------------------------------------------------------------- lissage neige + damage
def resize(a, n):
    return np.asarray(Image.fromarray(a.astype(np.float32)).resize((n, n), Image.BILINEAR), np.float64)

groom_n = np.clip(resize(groom, N), 0, 1)
natural = ndimage.gaussian_filter(h_raw, 2.2 / CELL)
packed = ndimage.gaussian_filter(h_raw, 5.5 / CELL)
h = (natural + (packed - natural) * groom_n).astype(np.float32)
del natural, packed, h_raw, groom_n

# ---------------------------------------------------------------- bâtiments (IGN BD TOPO)
def sample_h(x, z):
    c = (np.asarray(x) + HALF) / CELL; r = (np.asarray(z) + HALF) / CELL
    return ndimage.map_coordinates(h, [np.atleast_1d(r), np.atleast_1d(c)], order=1, mode="nearest")

bat = json.load(open(os.path.join(RAW, "ign-batiments.json")))["features"]
buildings = []
foot_img = Image.new("L", (N, N), 0)
fd = ImageDraw.Draw(foot_img)
for f in bat:
    p = f["properties"]
    if p.get("etat_de_l_objet") != "En service":
        continue
    geom = f["geometry"]
    polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
    for poly in polys:
        ring = [xz(c[0], c[1]) for c in poly[0]]
        if len(ring) < 4:
            continue
        xs = np.array([q[0] for q in ring]); zs = np.array([q[1] for q in ring])
        if abs(xs).max() > HALF - 50 or abs(zs).max() > HALF - 50:
            continue
        area = 0.5 * abs(np.dot(xs[:-1], zs[1:]) - np.dot(xs[1:], zs[:-1]))
        if area < 12:
            continue
        g = sample_h(xs, zs)
        hw = p.get("hauteur") or ((p.get("nombre_d_etages") or 0) * 2.9) or 5.5
        tmin, tmax = p.get("altitude_minimale_toit"), p.get("altitude_maximale_toit")
        roof = float(np.clip((tmax - tmin), 0, 9)) if tmin and tmax else (2.5 if area < 250 else 0.0)
        if roof < 0.8: roof = 0.0
        wall = max(2.5, float(hw) - roof * 0.15) if hw else 5.5
        buildings.append({"pts": [[round(a, 2), round(b, 2)] for a, b in ring[:-1]], "base": round(float(g.min()) - 1.0, 2),
                          "ground": round(float(g.max()), 2), "wall": round(wall, 1), "roof": round(roof, 1),
                          "floors": p.get("nombre_d_etages"), "use": p.get("usage_1"), "light": bool(p.get("construction_legere")),
                          "mat": p.get("materiaux_des_murs")})
        fd.polygon([((a + HALF) / CELL, (b + HALF) / CELL) for a, b in ring], fill=255)
print("bâtiments", len(buildings))
foot = np.asarray(foot_img, np.float64) / 255.0
# aplanir doucement le sol sous les bâtiments pour éviter les façades flottantes
foot_d = ndimage.binary_dilation(foot > 0.5, iterations=2)
h = np.where(foot_d, h * 0.4 + ndimage.gaussian_filter(h, 2) * 0.6, h)

# ---------------------------------------------------------------- normales
gz, gx = np.gradient(h, CELL)
nrm = np.dstack([-gx, np.ones_like(h), -gz])
nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
slope = np.degrees(np.arccos(nrm[..., 1]))

# ---------------------------------------------------------------- ombre portée du soleil + occlusion du ciel
far_cell = FAR_SIZE / (FAR_N - 1)

def heights_at(x, z):
    """Altitude combinée : grille fine dans la zone, grille large autour."""
    inside = (np.abs(x) < HALF - CELL) & (np.abs(z) < HALF - CELL)
    out = ndimage.map_coordinates(far_raw, [(z + FAR_SIZE / 2) / far_cell, (x + FAR_SIZE / 2) / far_cell], order=1, mode="nearest")
    if inside.any():
        out[inside] = ndimage.map_coordinates(h, [(z[inside] + HALF) / CELL, (x[inside] + HALF) / CELL], order=1, mode="nearest")
    return out

def horizon(res, d, steps):
    """Angle d'horizon (tan) dans la direction horizontale d pour une grille res x res de la zone proche."""
    g = np.linspace(-HALF, HALF, res)
    X, Z = np.meshgrid(g, g)
    X = X.ravel(); Z = Z.ravel()
    H0 = heights_at(X, Z) + 1.5
    best = np.full(X.shape, -10.0)
    for dist in steps:
        hh = heights_at(X + d[0] * dist, Z + d[1] * dist)
        best = np.maximum(best, (hh - H0) / dist)
    return best.reshape(res, res)

steps = np.geomspace(6, 22000, 150)
sd = np.array([SUN[0], SUN[2]]); sd /= np.linalg.norm(sd)
tan_sun = math.tan(SUN_EL)
print("ombre soleil…")
hz = horizon(TEX, sd, steps)
ang = np.degrees(np.arctan(hz)); sun_vis = np.clip((math.degrees(SUN_EL) - ang + 1.2) / 2.4, 0, 1)
print("occlusion ciel…")
ao = np.zeros((1024, 1024))
steps_ao = np.geomspace(8, 6000, 40)
for k in range(8):
    a = k * math.pi / 4
    t = horizon(1024, (math.cos(a), math.sin(a)), steps_ao)
    ao += 1 - np.sin(np.arctan(np.clip(t, 0, None)))
ao = resize(ao / 8, TEX)

# ---------------------------------------------------------------- forêts, rochers, routes
def raster_polys(polys, res=TEX, blur=1.5):
    im = Image.new("L", (res, res), 0); d = ImageDraw.Draw(im)
    for ring in polys:
        if len(ring) > 2: d.polygon([to_px(x, z, res) for x, z in ring], fill=255)
    return np.asarray(im.filter(ImageFilter.GaussianBlur(blur)), np.float64) / 255.0

def raster_lines(lines, width_m, res=TEX):
    im = Image.new("L", (res, res), 0); d = ImageDraw.Draw(im)
    for l in lines:
        if len(l) > 1: d.line([to_px(x, z, res) for x, z in l], fill=255, width=max(1, int(width_m * res / NEAR_SIZE)), joint="curve")
    return np.asarray(im.filter(ImageFilter.GaussianBlur(0.8)), np.float64) / 255.0

forest_polys, rock_polys, water_polys, roads, streams = [], [], [], [], []
for w in ways.values():
    t = w["tags"]
    if t.get("landuse") == "forest" or t.get("natural") == "wood":
        forest_polys.append(way_xz(w))
    elif t.get("natural") in ("bare_rock", "scree"):
        rock_polys.append(way_xz(w))
    elif t.get("natural") == "water":
        water_polys.append(way_xz(w))
    elif "highway" in t:
        roads.append(way_xz(w))
for e in osm_w:
    if e["type"] == "relation" and "tags" in e:
        t = e["tags"]
        if t.get("landuse") == "forest" or t.get("natural") == "wood":
            forest_polys += rel_outer_rings(e)
        elif t.get("natural") == "water":
            water_polys += rel_outer_rings(e)

forest_osm = raster_polys(forest_polys)
rock_osm = raster_polys(rock_polys, blur=2)
water = raster_polys(water_polys, blur=1)
road = raster_lines(roads, 6)

ortho = np.asarray(Image.open(os.path.join(RAW, "ortho-near.jpg")).resize((TEX, TEX), Image.LANCZOS), np.float64) / 255.0
R, G, B = ortho[..., 0], ortho[..., 1], ortho[..., 2]
lum = 0.3 * R + 0.59 * G + 0.11 * B
greenness = G - (R + B) / 2
loc_var = ndimage.uniform_filter(lum ** 2, 5) - ndimage.uniform_filter(lum, 5) ** 2
# arbres visibles sur l'orthophoto : sombres, verts, texturés
tree_ortho = np.clip((0.33 - lum) * 6, 0, 1) * np.clip(greenness * 25 + 0.4, 0, 1) * np.clip(loc_var * 900, 0, 1)
tree_ortho = ndimage.gaussian_filter(tree_ortho, 1.2)

slope_t = resize(slope, TEX)
alt_t = resize(h, TEX)
treeline = np.clip((2380 - alt_t) / 180, 0, 1)
print("forêt osm %.3f ortho %.3f" % (forest_osm.mean(), tree_ortho.mean()))
forest = np.clip(np.maximum(forest_osm * (0.45 + 0.8 * tree_ortho), tree_ortho * 0.85), 0, 1) * treeline
forest *= np.clip((48 - slope_t) / 8, 0, 1) * (1 - np.clip(groom * 1.6, 0, 1)) * (1 - water)
rock = np.clip(np.maximum(rock_osm * np.clip((slope_t - 28) / 10, 0, 1), np.clip((slope_t - 40) / 9, 0, 1)), 0, 1)
rock *= 1 - groom * 0.9

print("forêt finale %.3f roche %.3f" % (forest.mean(), rock.mean()))
# ---------------------------------------------------------------- remontées
SPEED = {"chair_lift": 2.4, "mixed_lift": 5.0, "gondola": 5.0, "drag_lift": 3.0, "t-bar": 3.0, "platter": 2.8, "rope_tow": 1.6, "magic_carpet": 0.9}
lifts = []
for w in ways.values():
    t = w["tags"]
    typ = t.get("aerialway")
    if typ not in SPEED:
        continue
    pts = way_xz(w)
    if len(pts) < 2:
        continue
    gnd = sample_h([p[0] for p in pts], [p[1] for p in pts])
    if gnd[0] > gnd[-1]:
        pts = pts[::-1]; gnd = gnd[::-1]; ids = w["nodes"][::-1]
    else:
        ids = w["nodes"]
    pyl = [bool(nodes.get(i, {}).get("tags", {}).get("aerialway") == "pylon") or (0 < k < len(ids) - 1) for k, i in enumerate(ids)]
    length = float(sum(math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1)))
    speed = SPEED[typ]
    if typ == "chair_lift" and (t.get("aerialway:detachable") == "yes" or t.get("name") in ("Muande",)):
        speed = 5.0
    occ = t.get("aerialway:occupancy")
    lifts.append({"id": w["id"], "name": t.get("name") or "Remontée", "type": typ, "speed": speed, "length": round(length, 1),
                  "occupancy": int(occ) if occ and occ.isdigit() else (6 if t.get("name") == "Muande" else 4 if typ in ("chair_lift", "mixed_lift") else 1),
                  "pts": [[round(p[0], 2), round(float(g), 2), round(p[1], 2)] for p, g in zip(pts, gnd)], "pylon": pyl,
                  "rise": round(float(gnd[-1] - gnd[0]), 1)})
print("remontées", len(lifts), [l["name"] for l in lifts])

# couloir des remontées (pas d'arbres)
lift_corr = raster_lines([[(p[0], p[2]) for p in l["pts"]] for l in lifts], 16)
road_corr = raster_lines(roads, 10)
foot_t = resize(foot, TEX)

# ---------------------------------------------------------------- arbres
tree_mask = forest * (1 - np.clip(lift_corr * 3, 0, 1)) * (1 - np.clip(road_corr * 3, 0, 1)) * (1 - np.clip(ndimage.maximum_filter(foot_t, 5) * 2, 0, 1))
SP = 7.5
gx_ = np.arange(-HALF + SP, HALF - SP, SP)
TX, TZ = np.meshgrid(gx_, gx_)
TX = TX.ravel() + rng.uniform(-SP * 0.45, SP * 0.45, TX.size)
TZ = TZ.ravel() + rng.uniform(-SP * 0.45, SP * 0.45, TZ.size)
pi = np.clip(((TZ + HALF) / NEAR_SIZE * TEX).astype(int), 0, TEX - 1)
pj = np.clip(((TX + HALF) / NEAR_SIZE * TEX).astype(int), 0, TEX - 1)
dens = tree_mask[pi, pj]
keep = rng.random(TX.size) < dens ** 1.3 * 0.95
TX, TZ = TX[keep], TZ[keep]
alt = sample_h(TX, TZ)
# mélèzes (nus en février) et pins cembro / à crochets
p_larch = np.clip(0.55 - (alt - 1900) / 900, 0.15, 0.7)
typ = (rng.random(TX.size) < p_larch).astype(np.float32)  # 1 = mélèze
scale = rng.uniform(0.75, 1.25, TX.size) * np.clip(1.15 - (alt - 1700) / 1800, 0.55, 1.15)
trees = np.stack([TX, alt, TZ, scale, typ, rng.uniform(0, 6.283, TX.size)], 1).astype(np.float32)
trees.tofile(os.path.join(OUT, "trees.bin"))
print("arbres", len(trees))

# ---------------------------------------------------------------- export textures
def save_rgba(chs, name):
    a = np.dstack([np.clip(c * 255 + 0.5, 0, 255).astype(np.uint8) for c in chs])
    Image.fromarray(a, "RGBA" if len(chs) == 4 else "RGB").save(os.path.join(OUT, name), optimize=True)

save_rgba([groom, forest, rock, np.clip(road * 1.2 + water * 0, 0, 1)], "splat.png")
save_rgba([sun_vis, np.clip(ao, 0, 1), water], "light.png")
nt = np.dstack([resize(nrm[..., 0], TEX), resize(nrm[..., 1], TEX), resize(nrm[..., 2], TEX)])
nt /= np.linalg.norm(nt, axis=2, keepdims=True)
save_rgba([nt[..., 0] * 0.5 + 0.5, nt[..., 2] * 0.5 + 0.5, slope_t / 90], "normal.png")
Image.open(os.path.join(RAW, "ortho-near.jpg")).resize((TEX, TEX), Image.LANCZOS).save(os.path.join(OUT, "ortho.jpg"), quality=88)
Image.open(os.path.join(RAW, "ortho-far.jpg")).resize((1024, 1024), Image.LANCZOS).save(os.path.join(OUT, "ortho-far.jpg"), quality=88)

# relief : float32 brut
h.astype("<f4").tofile(os.path.join(os.path.dirname(os.path.abspath(__file__)), "near.f32"))  # puis tools/relief.py
# lointain : on remplace la zone proche par la grille fine ré-échantillonnée pour des raccords propres
fg = np.linspace(-FAR_SIZE / 2, FAR_SIZE / 2, FAR_N)
FX, FZ = np.meshgrid(fg, fg)
inside = (np.abs(FX) <= HALF) & (np.abs(FZ) <= HALF)
far = far_raw.copy()
far[inside] = ndimage.map_coordinates(h, [((FZ[inside] + HALF) / CELL), ((FX[inside] + HALF) / CELL)], order=1, mode="nearest")
far.astype("<f4").tofile(os.path.join(OUT, "far.f32"))
fgz, fgx = np.gradient(far, far_cell)
fn = np.dstack([-fgx, np.ones_like(far), -fgz]); fn /= np.linalg.norm(fn, axis=2, keepdims=True)
# ombre et occlusion sur la grille lointaine
g = np.linspace(-FAR_SIZE / 2, FAR_SIZE / 2, FAR_N); X, Z = np.meshgrid(g, g); X = X.ravel(); Z = Z.ravel()
H0 = ndimage.map_coordinates(far, [(Z + FAR_SIZE / 2) / far_cell, (X + FAR_SIZE / 2) / far_cell], order=1) + 2
best = np.full(X.shape, -10.0)
for dist in np.geomspace(60, 30000, 90):
    hh = ndimage.map_coordinates(far, [(Z + sd[1] * dist + FAR_SIZE / 2) / far_cell, (X + sd[0] * dist + FAR_SIZE / 2) / far_cell], order=1, mode="nearest")
    best = np.maximum(best, (hh - H0) / dist)
far_sun = np.clip((math.degrees(SUN_EL) - np.degrees(np.arctan(best)) + 1.5) / 3, 0, 1).reshape(FAR_N, FAR_N)
falt = far
far_forest = np.asarray(Image.open(os.path.join(RAW, "ortho-far.jpg")).resize((FAR_N, FAR_N), Image.LANCZOS), np.float64) / 255.0
fl = 0.3 * far_forest[..., 0] + 0.59 * far_forest[..., 1] + 0.11 * far_forest[..., 2]
fgreen = far_forest[..., 1] - (far_forest[..., 0] + far_forest[..., 2]) / 2
ff = np.clip((0.3 - fl) * 5, 0, 1) * np.clip(fgreen * 20 + 0.5, 0, 1) * np.clip((2300 - falt) / 200, 0, 1)
save_rgba([fn[..., 0] * 0.5 + 0.5, fn[..., 2] * 0.5 + 0.5, far_sun, ndimage.gaussian_filter(ff, 0.7)], "far-normal.png")

# ---------------------------------------------------------------- lieux
peaks, places, pois = [], [], []
for e in osm_w:
    if e["type"] != "node" or "tags" not in e:
        continue
    t = e["tags"]; x, z = xz(e["lon"], e["lat"])
    if t.get("natural") == "peak" and t.get("name"):
        peaks.append({"name": t["name"], "ele": float(t.get("ele") or 0), "x": round(x, 1), "z": round(z, 1)})
    elif t.get("place") in ("village", "hamlet", "locality") and t.get("name") and abs(x) < HALF and abs(z) < HALF:
        places.append({"name": t["name"], "x": round(x, 1), "z": round(z, 1)})
    elif t.get("amenity") in ("restaurant", "bar", "cafe") and t.get("name") and abs(x) < HALF and abs(z) < HALF:
        pois.append({"name": t["name"], "kind": t["amenity"], "x": round(x, 1), "z": round(z, 1)})

world = {
    "origin": {"lat": LAT0, "lon": LON0, "mLat": M_LAT, "mLon": M_LON},
    "near": {"size": NEAR_SIZE, "n": N, "file": "near.relief"},
    "far": {"size": FAR_SIZE, "n": FAR_N, "file": "far.f32"},
    "sun": [round(float(v), 4) for v in SUN],
    "pistes": pistes, "lifts": lifts, "buildings": buildings, "peaks": peaks, "places": places, "pois": pois,
    "sources": "IGN Géoplateforme : MNT LiDAR HD proche, RGE ALTI lointain, orthophotos et BD TOPO (Licence Ouverte 2.0), pistes et remontées © contributeurs OpenStreetMap (ODbL), tracés des pistes ajustés d'après le plan de la station (orcieres.com)",
}
from names import fix_world
fix_world(world)
json.dump(world, open(os.path.join(OUT, "world.json"), "w"), ensure_ascii=False, separators=(",", ":"))
print("ok", os.path.getsize(os.path.join(OUT, "world.json")) // 1024, "Ko")
