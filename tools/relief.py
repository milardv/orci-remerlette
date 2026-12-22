"""Compresse tools/near.f32 pour la mise en ligne : centimètres, écarts entre voisins, octets séparés, gzip."""
import gzip
from pathlib import Path
import numpy as np

root = Path(__file__).resolve().parents[1]
h = np.fromfile(root / 'tools/near.f32', '<f4')
n = round(len(h) ** 0.5)
base = float(np.floor(h.min()))
q = np.round((h.reshape(n, n) - base) * 100).astype(np.int32)
d = np.diff(q, axis=1, prepend=0)
d = np.diff(d, axis=0, prepend=0)
z = ((d << 1) ^ (d >> 31)).astype(np.uint32)
assert z.max() < 1 << 16 or z.flat[0] == z.max()
z = np.minimum(z, 65535).astype(np.uint16)

back = np.cumsum(np.cumsum((z.astype(np.int64) >> 1) ^ -(z.astype(np.int64) & 1), axis=0), axis=1) / 100 + base
print('écart maximal', np.abs(back - h.reshape(n, n)).max(), 'm')
head = np.array([base], '<f4').tobytes()
out = root / 'public/data/near.relief'
out.write_bytes(gzip.compress(head + (z & 255).astype(np.uint8).tobytes() + (z >> 8).astype(np.uint8).tobytes(), 9, mtime=0))
print(out.name, round(out.stat().st_size / 1e6, 1), 'Mo')
