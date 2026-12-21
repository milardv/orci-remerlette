"""Corrige les lignes/colonnes décalées du relief WMS : repère les rangées aberrantes et les ré-interpole depuis leurs voisines saines."""
import numpy as np


def _bad(a):
    s = np.abs(np.gradient(a, axis=0)) + 0.05
    dd = np.abs(a[:-2] - 2 * a[1:-1] + a[2:])
    r = np.median(dd / s[1:-1], axis=1)
    bad = np.zeros(a.shape[0], bool)
    bad[1:-1] = r > 0.35
    bad = bad | np.roll(bad, 1) | np.roll(bad, -1)
    bad[0] = bad[-1] = False
    return bad


def _fix_rows(a):
    bad = _bad(a)
    good = np.where(~bad)[0]
    out = a.copy()
    for j in range(a.shape[1]):
        out[bad, j] = np.interp(np.where(bad)[0], good, a[good, j])
    return out, int(bad.sum())


def destripe(a):
    a = a.astype(np.float64)
    a, nr = _fix_rows(a)
    # colonnes : alternance d'un pas sur deux -> filtre [1 2 1] en x
    b = a.copy()
    b[:, 1:-1] = 0.25 * a[:, :-2] + 0.5 * a[:, 1:-1] + 0.25 * a[:, 2:]
    b, nr2 = _fix_rows(b)
    return b, nr, nr2
