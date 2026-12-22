"""Retire arbres, buissons et rochers tombés sur une piste. À lancer après nature_place.py ou un changement de tools/pistes.json."""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

data = Path(__file__).resolve().parents[1] / 'public/data'
WIDTH = [38, 36, 32, 28, 22]                 # comme src/world/pistes.ts
EDGE = 3                                     # marge libre de chaque côté, en mètres

mask = Image.new('1', (10000, 10000))
draw = ImageDraw.Draw(mask)
for p in json.loads((data / 'world.json').read_text())['pistes']:
    line = [(x + 5000, z + 5000) for x, z in p['pts']]
    if p['area'] and len(line) > 2:
        draw.polygon(line, fill=1)
    elif len(line) > 1:
        draw.line(line, 1, (14 if p['kind'] == 'connection' else WIDTH[p['difficulty']]) + 2 * EDGE, 'curve')
mask = np.asarray(mask)
for name in ('trees', 'plants', 'rocks'):
    f = data / f'{name}.bin'
    items = np.fromfile(f, '<f4').reshape(-1, 6)
    i, j = (np.clip((items[:, k] + 5000).astype(int), 0, 9999) for k in (2, 0))
    keep = ~mask[i, j]
    items[keep].tofile(f)
    print(name, len(items), '->', int(keep.sum()))
