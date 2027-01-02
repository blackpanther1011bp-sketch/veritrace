# Lumière calculée par magasin-3d.py → src/magasin/fichiers/lumiere.webp : grain retiré, bords des morceaux prolongés, puis sRGB.
# python3 scripts/lumiere-magasin.py /tmp/lumiere.npy src/magasin/fichiers/lumiere.webp
import sys
import cv2, numpy as np
from scipy.ndimage import distance_transform_edt, label
ECHELLE = 6.  # même valeur que LUMIERE dans src/magasin/monde.ts
a = np.load(sys.argv[1]); plein = a[..., 3] > .5; l = np.maximum(a[..., :3], 0)
def prolonger(x, p):
    i = distance_transform_edt(~p, return_distances=False, return_indices=True); return x[i[0], i[1]]
# le grain se retire dans chaque morceau séparément : la lumière d'un meuble ne bave pas sur son voisin
n, _ = label(plein); n = prolonger(n[..., None], plein)[..., 0].astype(np.float32)
x = np.log1p(prolonger(l, plein) * 8).astype(np.float32); med = cv2.medianBlur(x, 3); x = np.where(np.abs(x - med) > .25, med, x)
R, s2, c2 = 3, 2 * 1.7 ** 2, 2 * .16 ** 2; g = cv2.GaussianBlur(x, (0, 0), 1.); som, pds = np.zeros_like(x), np.zeros(x.shape[:2], np.float32)
for dy in range(-R, R + 1):
    for dx in range(-R, R + 1):
        d = lambda t: np.roll(t, (dy, dx), (0, 1)); w = np.exp(-(dx * dx + dy * dy) / s2 - ((g - d(g)) ** 2).sum(-1) / c2) * (d(n) == n); som += d(x) * w[..., None]; pds += w
x = np.expm1(som / pds[..., None]) / 8; x = np.clip(prolonger(x, plein) / ECHELLE, 0, 1)
s = np.where(x <= .0031308, 12.92 * x, 1.055 * x ** (1 / 2.4) - .055); h = np.random.default_rng(1).random(s.shape) - .5
cv2.imwrite(sys.argv[2], np.clip(s[..., ::-1] * 255 + h[..., ::-1] * .8 + .5, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 90])
print('part blanchie', float((x[plein] >= 1).mean()))
