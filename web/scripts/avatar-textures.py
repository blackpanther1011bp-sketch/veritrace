# Les images du guide : python3 avatar-textures.py <dossier Rocketbox> <dossier de travail> <src/magasin/fichiers>
# Après avatar-tenues.py. Ce qui se colore (haut, bas, peau, cheveux) est ramené à un simple relief gris : 0,5 = la couleur
# choisie telle quelle (voir allure.ts). Les motifs et le tatouage des modèles d'origine sont effacés.
import sys, json, numpy as np, cv2
from PIL import Image, ImageDraw
from scipy import ndimage as nd
D, T, P = (x.rstrip('/') for x in sys.argv[1:4]); N = 1024
lire = lambda f, n=N: np.asarray(Image.open(f'{D}/{f}.tga').convert('RGB').resize((n, n), Image.LANCZOS)).astype(np.float32) / 255
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)
lum = lambda c: c @ np.array([.2126, .7152, .0722], np.float32); flou = lambda m, s: nd.gaussian_filter(m.astype(np.float32), s)
ecrire = lambda a, nom, q: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{P}/{nom}.webp', quality=q, method=6)
def relief(c, m, force=1., teinte=0.):
    """la matière sans sa couleur : chaque point comparé à la moyenne de la zone"""
    l = lum(c); moy = l[m].mean(); g = (l / moy)[..., None]; k = c / c[m].mean(0); r = g * (1 - teinte) + k * teinte
    return np.clip(np.maximum(r, 1e-3) ** force * .5, 0, 1)
def effacer(c, zones, rayon=5):
    m = np.zeros((N, N), np.uint8)
    for x0, y0, x1, y1 in zones: m[int(y0 * N):int(y1 * N), int(x0 * N):int(x1 * N)] = 255
    lisse = cv2.inpaint((c * 255).astype(np.uint8), m, rayon, cv2.INPAINT_TELEA).astype(np.float32) / 255; lisse = np.stack([flou(lisse[..., i], 6) for i in range(3)], -1)
    bord = nd.binary_dilation(m > 0, iterations=14) & (m == 0); fin = c - np.stack([flou(c[..., i], 3) for i in range(3)], -1); force = np.median(abs(fin[bord])) * 1.4
    grain = np.random.default_rng(1).normal(0, force, (N, N, 1)); k = np.clip(flou(m > 0, 4) * 1.6, 0, 1)[..., None]; return c * (1 - k) + (lisse + grain) * k
TENUES = dict(tshirt=('Male_Adult_09/m017', 1.), chemise=('Male_Adult_08/m014', 1.), pull=('Male_Adult_02/m003', 1.), veste=('a12/m007', .55), costume=('Business_Male_02/m008', .6), tunique=('Male_Adult_15/m204', 1.))
mains = lire('a12/m007_body_color'); mainsR = lire('a12/m007_body_normal'); Y, X = np.mgrid[0:N, 0:N] / N
for nom, (f, force) in TENUES.items():
    c, r = lire(f + '_body_color'), lire(f + '_body_normal')
    if nom == 'tshirt':
        # le dessin du torse et de l'ourlet, le tatouage de l'avant-bras ; un pantalon uni à la place du jean
        motifs = [(.435, .535, .585, .675), (.535, .775, .615, .835)]; c, r = effacer(c, motifs), effacer(r, motifs); g = (X < .285) & (Y > .575) & ~((X > .24) & (Y > .7)); c[g] = c[:, ::-1][g]
        ch, chR = lire('Male_Adult_08/m014_body_color'), lire('Male_Adult_08/m014_body_normal'); j = ((X < .285) | (X > .715)) & (Y < .4355); c[j], r[j] = ch[j], chR[j]
    faces = json.load(open(f'{T}/{nom}.json')); m = Image.new('L', (N, N)); d = ImageDraw.Draw(m)
    for _, uv in faces: d.polygon([(x * N, y * N) for x, y in uv], fill=255, outline=255)
    iles, n = nd.label(np.asarray(m) > 0); zone = np.zeros((N, N), int)   # 1 haut, 2 bas, 3 peau, 4 tel quel
    for i, s in enumerate(nd.find_objects(iles), 1):
        x, y = (s[1].start + s[1].stop) / 2 / N, (s[0].start + s[0].stop) / 2 / N; cote = x < .3 or x > .7
        if s[0].stop / N < (.47 if nom == 'tunique' else .44) and cote: z = 2
        elif (.2 < x < .4 or .6 < x < .8) and .64 < y < .96 and s[1].stop - s[1].start < .2 * N: z = 4   # chaussures
        elif cote and s[0].start / N > (.79 if nom in ('costume', 'tunique') else .84): z = 3
        else: z = 1
        if nom == 'veste' and s[0].stop / N < .09: z = 4            # le maillot blanc sous la veste
        if nom == 'chemise' and y > .92 and .4 < x < .6: z = 4      # le col blanc sous la chemise
        if nom == 'costume' and z == 1 and lum(c)[iles == i].mean() > .36: z = 4   # la chemise
        if nom == 'tunique' and z == 4 and s[0].stop / N < .77: z = 1
        zone[iles == i] = z
    if nom == 'costume':   # la cravate, comme la chemise, garde ses couleurs
        zone[(X > .34) & (X < .64) & (Y > .865) & (zone > 0)] = 4
    if nom in ('tshirt', 'chemise'):   # le bras nu sort de la manche : la limite se voit à la couleur
        b = ((X < .3) | (X > .7)) & (Y > .44) & (zone == 1); peau = (c[..., 0] - c[..., 2] > .12); peau = nd.binary_opening(nd.binary_closing(peau, iterations=3), iterations=3)
        zone[b & peau] = 3
    if nom == 'pull':   # la peau dans l'encolure en V
        v = (abs(X - .5) < .06) & (abs(Y - .455) < .07) & (flou(lum(c), 2) < .3) & (zone == 1); zone[nd.binary_dilation(nd.binary_closing(v, iterations=6), iterations=4) & (zone == 1)] = 3
    vide = zone == 0; k = nd.distance_transform_edt(vide, return_indices=True)[1]; zone = zone[k[0], k[1]]; vu = ~vide
    C = lin(c); sortie = C.copy()
    for z, p, t in ((1, force, 0.), (2, .8, 0.)): q = zone == z; sortie[q] = relief(C, q & vu, p, t)[q]
    # la peau : les mains du modèle 12, paumes plus claires, se prolongent sur l'avant-bras
    M = lin(mains); dos = (Y > .86) & (Y < .92) & (((X > .09) & (X < .15)) | ((X > .85) & (X < .91))); main = np.clip((M / M[dos].mean(0)) ** .55 * .5, 0, 1); q = zone == 3
    if nom != 'veste': bras = np.stack([relief(C, q & vu & (Y < .84) if nom not in ('pull', 'costume', 'tunique') else q & vu & (Y > .8), .9)[..., 0]] * 3, -1)
    a = np.clip((Y - .845) / .05, 0, 1)[..., None] if nom in ('tshirt', 'chemise') else np.ones((N, N, 1)); mel = main if nom == 'veste' else bras * (1 - a) + main * a; sortie[q] = mel[q]
    if nom == 'pull': v = q & (Y < .6); g = np.clip(flou(relief(C, v, .5)[..., 0], 3), .38, .54); sortie[v] = g[v][:, None]
    if nom != 'veste': r = np.where((q & (Y > .86))[..., None], mainsR, r)
    # hors des morceaux, la couleur du bord : rien ne bave quand l'image rapetisse
    sortie = sortie[k[0], k[1]]; ecrire(srgb(sortie), f'tenue-{nom}', 84); ecrire(r[k[0], k[1]], f'tenue-{nom}-relief', 82)
    Z = np.stack([flou(zone == i, .8) for i in (1, 2, 3)], -1)[::2, ::2]; ecrire(Z, f'tenue-{nom}-zones', 90); print(nom, n, [round(float((zone[vu] == i).mean()), 2) for i in (1, 2, 3, 4)])

# la tête : où poussent les cheveux (modèle 12), le bouc (17) et la barbe (04)
c = lire('a12/m007_head_color'); C = lin(c); L = lum(c); visage = ~((X < .36) & (Y > .592 + np.maximum(0, X - .12) * .52))   # le reste : yeux, dents, langue (même limite dans allure.ts)
def dessin(points, s=4):   # moitié droite du visage, en pixels depuis son axe ; l'autre moitié en miroir
    m = Image.new('L', (N, N)); d = ImageDraw.Draw(m)
    for k in (1, -1): d.polygon([(511 + k * x, y) for x, y in points], fill=255)
    return flou(np.asarray(m) / 255., s)
front = dessin([(0, 122), (55, 124), (105, 138), (136, 168), (148, 210), (156, 260), (166, 335), (194, 335), (200, 303), (228, 296), (290, 306), (290, 480), (0, 480)], 1) > .5
nuque = (flou(c[..., 0] - c[..., 2], 3) < .105) & (flou(L, 3) < .25) & (Y < .48); nuque |= (Y < .28); ch = np.where(abs(X * N - 511) < 288, ~front & (Y * N < 336), nuque)
lab, n = nd.label(ch); ch = np.isin(lab, [i for i in range(1, n + 1) if (lab == i).sum() > 9000]); ch = nd.binary_closing(np.pad(ch, 60, mode='edge'), iterations=9)[60:-60, 60:-60]; ch = np.clip((flou(ch, 5) - .25) / .5, 0, 1)
levres = dessin([(0, 397), (30, 394), (52, 408), (56, 412), (48, 422), (22, 431), (0, 433)], 2); moustache = dessin([(0, 374), (26, 372), (48, 382), (66, 404), (74, 430), (60, 430), (52, 408), (30, 394), (0, 397)], 4)
menton = dessin([(0, 446), (20, 442), (44, 436), (60, 426), (75, 426), (82, 470), (74, 520), (48, 552), (0, 562)], 5); machoire = dessin([(0, 446), (44, 436), (60, 424), (74, 424), (106, 436), (146, 412), (166, 372), (170, 330), (192, 330), (204, 430), (196, 500), (128, 562), (0, 584)], 6)
filet = 1 - .6 * dessin([(0, 372), (10, 372), (12, 398), (0, 398)], 4)   # le creux sous le nez est moins fourni
bouc = np.maximum(moustache * .8 * filet, menton) * (1 - levres); barbe = np.maximum(moustache, machoire) * (1 - levres)
s = C.copy(); peau = visage & (ch < .1) & (Y < .58) & (Y > .15) & (abs(X - .5) < .2)
g = relief(C, peau, 1., .35) / np.clip(flou(np.where(visage, L, L[peau].mean()), 90) / L[peau].mean(), .5, 1.5)[..., None] ** 1.2; h = relief(C, (ch > .9), .8, 0.); s = np.where(visage[..., None], g * (1 - ch[..., None]) + h * ch[..., None], s)
v = Image.new('L', (N, N)); k = nd.distance_transform_edt(lum(c) < .012, return_indices=True)[1]; s = np.where(((L < .012) & (Y < .75) & visage)[..., None], s[k[0], k[1]], s)
ecrire(srgb(s), 'avatar-tete', 86); ecrire(np.stack([ch, bouc, barbe], -1)[::2, ::2], 'avatar-poils', 88); ecrire(lire('a12/m007_head_normal'), 'avatar-tete-relief', 82)
print('peau', (c[peau].mean(0) * 255).round(), 'cheveux', (c[ch > .9].mean(0) * 255).round())
