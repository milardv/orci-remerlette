"""Télécharge les données réelles d'Orcières Merlette dans raw/ (relief IGN, orthophoto IGN, OSM, bâtiments IGN)."""
import json, math, os, sys, time, urllib.parse, urllib.request
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "raw")
os.makedirs(RAW, exist_ok=True)

# Repère : centre de la zone jouable, carré de NEAR_SIZE mètres
LAT0, LON0 = 44.701, 6.314
M_LAT = 110574.0
M_LON = 111320.0 * math.cos(math.radians(LAT0))
NEAR_SIZE, NEAR_N = 10000.0, 4097
LIDAR = "IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93"
FAR_SIZE, FAR_N = 64000.0, 513          # ~125 m
ORTHO_N = 4096
UA = {"User-Agent": "orcieres-ski-research/1.0"}
WMS = "https://data.geopf.fr/wms-r/wms"


def grid_bbox(size, n):
    """Emprise lat/lon des centres d'échantillons d'une grille n x n de côté size (m)."""
    h = size / 2
    return (LAT0 - h / M_LAT, LON0 - h / M_LON, LAT0 + h / M_LAT, LON0 + h / M_LON)


def get(url, data=None, retries=4):
    for i in range(retries):
        try:
            req = urllib.request.Request(url, data=data, headers=UA)
            with urllib.request.urlopen(req, timeout=180) as r:
                return r.read()
        except Exception as e:
            print("  retry", i, e, file=sys.stderr)
            time.sleep(3 * (i + 1))
    raise RuntimeError(url)


def wms(layer, fmt, lat0, lon0, lat1, lon1, w, h):
    q = dict(SERVICE="WMS", VERSION="1.3.0", REQUEST="GetMap", LAYERS=layer, STYLES="",
             CRS="EPSG:4326", BBOX=f"{lat0},{lon0},{lat1},{lon1}", WIDTH=w, HEIGHT=h, FORMAT=fmt)
    return get(WMS + "?" + urllib.parse.urlencode(q))


def elevation(size, n, tile, name, layer="ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES"):
    out = os.path.join(RAW, name)
    if os.path.exists(out):
        return
    la0, lo0, la1, lo1 = grid_bbox(size, n)
    dla, dlo = (la1 - la0) / (n - 1), (lo1 - lo0) / (n - 1)
    grid = np.zeros((n, n), np.float32)  # [row=nord->sud, col=ouest->est]
    for r0 in range(0, n - 1, tile):
        for c0 in range(0, n - 1, tile):
            rows = min(tile + 1, n - r0); cols = min(tile + 1, n - c0)
            top = la1 - r0 * dla
            b = (top - (rows - 1) * dla - dla / 2, lo0 + c0 * dlo - dlo / 2, top + dla / 2, lo0 + (c0 + cols - 1) * dlo + dlo / 2)
            raw = wms(layer, "image/x-bil;bits=32", *b, cols, rows)
            a = np.frombuffer(raw, "<f4").reshape(rows, cols)
            if layer == LIDAR and not np.all((a > 600) & (a < 4000)):
                raise ValueError(f"Altitude LiDAR invalide : {r0},{c0}")
            grid[r0:r0 + rows, c0:c0 + cols] = a
            print(f"  {name} {r0},{c0} {a.min():.0f}-{a.max():.0f}")
    grid.tofile(out)


def ortho(size, n, tile, name):
    out = os.path.join(RAW, name)
    if os.path.exists(out):
        return
    h = size / 2
    la0, lo0, la1, lo1 = LAT0 - h / M_LAT, LON0 - h / M_LON, LAT0 + h / M_LAT, LON0 + h / M_LON
    img = Image.new("RGB", (n, n))
    k = n // tile
    for i in range(k):
        for j in range(k):
            b = (la1 - (i + 1) * (la1 - la0) / k, lo0 + j * (lo1 - lo0) / k, la1 - i * (la1 - la0) / k, lo0 + (j + 1) * (lo1 - lo0) / k)
            raw = wms("ORTHOIMAGERY.ORTHOPHOTOS", "image/jpeg", *b, tile, tile)
            from io import BytesIO
            img.paste(Image.open(BytesIO(raw)).convert("RGB"), (j * tile, i * tile))
            print(f"  {name} {i},{j}")
    img.save(out, quality=92)


def overpass(name, body):
    out = os.path.join(RAW, name)
    if os.path.exists(out):
        return
    la0, lo0, la1, lo1 = grid_bbox(NEAR_SIZE, 2)
    q = f"[out:json][timeout:120];({body.replace('BBOX', f'{la0},{lo0},{la1},{lo1}')});out body;>;out skel qt;"
    body_q = urllib.parse.urlencode({"data": q}).encode()
    for ep in ("https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"):
        try:
            data = get(ep, body_q, retries=2)
            if data.lstrip()[:1] == b"{": break
        except RuntimeError:
            continue
    open(out, "wb").write(data)
    print("  ", name, len(data))


def bdtopo_buildings():
    out = os.path.join(RAW, "ign-batiments.json")
    if os.path.exists(out):
        return
    la0, lo0, la1, lo1 = grid_bbox(NEAR_SIZE, 2)
    feats, start = [], 0
    while True:
        q = dict(SERVICE="WFS", VERSION="2.0.0", REQUEST="GetFeature", TYPENAMES="BDTOPO_V3:batiment",
                 OUTPUTFORMAT="application/json", SRSNAME="EPSG:4326", COUNT=1000, STARTINDEX=start,
                 BBOX=f"{la0},{lo0},{la1},{lo1},urn:ogc:def:crs:EPSG::4326")
        d = json.loads(get("https://data.geopf.fr/wfs/ows?" + urllib.parse.urlencode(q)))
        feats += d["features"]
        print("  batiments", len(feats))
        if len(d["features"]) < 1000:
            break
        start += 1000
    json.dump({"type": "FeatureCollection", "features": feats}, open(out, "w"))


if __name__ == "__main__":
    print("relief proche"); elevation(NEAR_SIZE, NEAR_N, 1024, "lidar-4097.f32", LIDAR)
    print("relief lointain"); elevation(FAR_SIZE, FAR_N, 512, "far.f32")
    print("ortho proche"); ortho(NEAR_SIZE, ORTHO_N, 1024, "ortho-near.jpg")
    print("ortho lointain"); ortho(FAR_SIZE, 2048, 1024, "ortho-far.jpg")
    print("osm")
    overpass("osm-ski.json", 'way["piste:type"](BBOX);relation["piste:type"](BBOX);way["aerialway"](BBOX);node["aerialway"](BBOX);')
    overpass("osm-world.json", 'way["building"](BBOX);way["natural"~"wood|water|cliff|scree|bare_rock|tree_row"](BBOX);way["landuse"="forest"](BBOX);'
             'relation["natural"~"wood|water"](BBOX);relation["landuse"="forest"](BBOX);node["natural"~"peak|tree"](BBOX);'
             'node["place"](BBOX);way["highway"~"primary|secondary|tertiary|residential|unclassified|service"](BBOX);way["waterway"](BBOX);'
             'node["amenity"~"restaurant|bar|cafe"](BBOX);node["tourism"](BBOX);')
    print("bdtopo"); bdtopo_buildings()
    print("ok")
