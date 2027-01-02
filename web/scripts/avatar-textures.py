# Les images du guide : python3 avatar-textures.py <dossier Rocketbox> <dossier de travail> <src/magasin/fichiers> [tenues]
# Après avatar-tenues.py. Ce qui se colore (haut, bas, peau, cheveux) est ramené à un simple relief gris : 0,5 = la couleur
# choisie telle quelle (voir allure.ts). Les motifs et le tatouage des modèles d'origine sont effacés ; les mailles (torsades,
# côtes) sont calculées ici. Zones : rouge le haut, vert le bas, bleu la peau, rouge et vert ensemble ce qui se porte dessous.
import sys, json, numpy as np, cv2
from PIL import Image, ImageDraw
from scipy import ndimage as nd
D, T, P = (x.rstrip('/') for x in sys.argv[1:4]); SEULES = sys.argv[4:]; N = 1024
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
TENUES = dict(tshirt=('Male_Adult_09/m017', 1.), chemise=('Male_Adult_08/m014', 1.), pull=('Male_Adult_02/m003', 1.), veste=('a12/m007', .55), costume=('Business_Male_02/m008', .6), tunique=('Male_Adult_15/m204', 1.),
    col=('Male_Adult_03/m004', .5), gilet=('Business_Male_04/m015', .75), torsade=('Male_Adult_06/m011', .8), roule=('Male_Adult_06/m011', .8), polo=('Male_Adult_14/m012', .8), rentree=('Male_Adult_14/m012', 1.), chemisette=('Male_Adult_11/m001', .8), laine=('Male_Adult_07/m013', .8), sweat=('Male_Adult_20/m027', .8), manteau=('Male_Adult_03/m004', .5))
NOUVELLES = {'col', 'gilet', 'torsade', 'roule', 'polo', 'rentree', 'chemisette', 'laine', 'sweat', 'manteau'}
def carte(nom):
    """quel os commande chaque point de l'image : 3 la main, 4 le pied, 2 la jambe, 5 l'avant-bras, 1 le reste, 0 rien"""
    m = Image.new('L', (N, N)); d = ImageDraw.Draw(m)
    for os, uv in json.load(open(f'{T}/{nom}.json')): k = 3 if 'Hand' in os or 'Finger' in os else 4 if 'Foot' in os or 'Toe' in os else 2 if 'Calf' in os or 'Thigh' in os else 5 if 'Forearm' in os else 1; d.polygon([(x * N, y * N) for x, y in uv], fill=k, outline=k)
    return np.asarray(m)
def zones(nom, c):
    os_ = carte(nom); iles, n = nd.label(os_ > 0); zone = np.zeros((N, N), int); l = flou(lum(c), 1.5); chaud = flou(c[..., 0] - c[..., 2], 1.5)
    for i, s in enumerate(nd.find_objects(iles), 1):
        q = iles == i; x0, x1, y0, y1 = s[1].start / N, s[1].stop / N, s[0].start / N, s[0].stop / N; x = (x0 + x1) / 2; coin = x < .3 or x > .7; pied = (os_[q] == 4).mean()
        zone[q] = 2 if coin and y1 < .47 and x1 - x0 > .2 else 4 if pied > .9 and y0 > .6 else 3 if coin and y1 > .9 else 1
        if nom in ('col', 'manteau') and x0 > .245 and x1 < .36 and .4 < y0 < .6: zone[q] = 5
        if nom == 'gilet' and x0 > .43 and x1 < .57 and .5 < y0 < .8 and l[q].mean() > .12: zone[q] = 5
        elif nom == 'gilet' and zone[s][q[s]][0] == 1 and (coin or l[q].mean() > (.2 if y0 > .8 else .165)) and not (x0 > .33 and x1 < .67 and y1 < .5) and not (.4 < y0 < .5 and y1 > .7 and not coin): zone[q] = 4 if y0 > .8 else 5
    if nom in ('col', 'manteau'): zone[(flou(nd.binary_closing((chaud > .13) & (c[..., 1] < .25) & (zone == 1) & (Y > .44) & (Y < .64) & (abs(X - .5) < .06), iterations=4), 4) > .5) & (zone == 1)] = 5; zone[(zone == 3) & (Y < .868)] = 5
    if nom in ('torsade', 'roule'): zone[(zone == 3) & (Y < .858)] = 1
    if nom == 'laine': q = (chaud > .09) & (zone == 1); zone[nd.binary_opening(nd.binary_closing(q, iterations=4), iterations=2) & (zone == 1)] = 5
    if nom in ('polo', 'rentree', 'laine'): zone[(zone == 2) & (Y < (.026 if nom == 'laine' else .03)) & (l < .3)] = 4   # la ceinture
    return os_, zone
# ── les mailles ───────────────────────────────────────────────────────────────────────────────────────────────────────
px = np.arange(N)
def torsade(dx, y, P=58, A=8.5, w=7.5):
    """trois brins qui se croisent ; `dx` : l'écart à l'axe, `y` : le long du bras ou du buste, en pixels"""
    h = np.full(dx.shape, -.25)
    for i in range(3): f = 2 * np.pi * (y / P + i / 3); e = dx - A * np.sin(f); brin = np.sqrt(np.clip(1 - (e / w) ** 2, 0, 1)) * .62 + .38 * np.cos(f) + .07 * np.sin(2 * np.pi * (y - abs(e) * .9) / 5); h = np.maximum(h, np.where(abs(e) < w, brin, -9))
    return h
def maille(nom):
    """la hauteur du tricot en chaque point, à peu près entre -0,5 et 1"""
    Xp, Yp = X * N, Y * N; buste = (X > .33) & (X < .67) & (Y < .88)
    if nom == 'polo': return .32 * np.cos(2 * np.pi * Xp / 5.2) + .12 * np.cos(2 * np.pi * (Yp + abs((Xp % 5.2) - 2.6)) / 4)
    h = .2 * np.cos(np.pi * Xp / 3) * np.cos(np.pi * Yp / 3)
    if nom == 'roule': h = .26 * np.cos(2 * np.pi * Xp / 7) + .08 * np.cos(2 * np.pi * (Yp + abs((Xp % 7) - 3.5)) / 4)
    else:
        for k in (0, -66, 66, -124, 124) if nom == 'torsade' else (): e = Xp - .5 * N - k; h = np.where(buste & (abs(e) < 20), torsade(e, Yp + k * 3), h); h = np.where(buste & (abs(abs(e) - 22.5) < 2.6), -.45, h)
        for axe in (.137, .863):
            for k in (0, -44, 44): e = Xp - axe * N - k; m = (abs(X - axe) < .14) & (Y > .44) & (Y < .87); h = np.where(m & (abs(e) < 18), torsade(e, Yp + k * 2, 52, 7.5, 6.8), h); h = np.where(m & (abs(abs(e) - 20.5) < 2.4), -.45, h)
    cotes = .5 * np.cos(2 * np.pi * Xp / 11); bord = ((buste & ((Y > .815) | (Y < .098))) | ((abs(X - .5) > .22) & (Y > .80) & (Y < .88)) | (((X - .5) ** 2 + ((Y - .472) * 1.25) ** 2) ** .5 < .052)); h = np.where(bord, cotes, h)
    return np.where((Y > .88) & (X > .38) & (X < .62), .6 * np.cos(2 * np.pi * (X - .415) / .17 * 46), h)   # le tube du col : 46 côtes
def sens_vert(r):
    """le vert de l'image de relief monte-t-il ou descend-il ? un vrai relief se referme sur lui-même"""
    p, q = [(r[..., i] - .5) / np.maximum(r[..., 2] - .5, .1) for i in (0, 1)]; p, q = flou(p, 1.5), flou(q, 1.5); a = np.gradient(p, axis=0); b = np.gradient(q, axis=1); return 1 if np.abs(a - b)[60:-60, 60:-60].mean() < np.abs(a + b)[60:-60, 60:-60].mean() else -1
def tricoter(c, r, m, nom, force=1.5, ombre=.34):
    """pose le tricot sur la zone m : il creuse la lumière et fonce les creux"""
    h = flou(maille(nom), .6); s = sens_vert(r); gy, gx = np.gradient(h); n = r * 2 - 1; n[..., 0] -= force * gx; n[..., 1] -= s * force * gy; n /= np.linalg.norm(n, axis=-1, keepdims=True); k = flou(m, 1.)[..., None]
    return c * (1 - k) + c * (1 - ombre + 2 * ombre * np.clip(h[..., None] * .6 + .5, 0, 1)) * k, r * (1 - k) + (n * .5 + .5) * k
mains = lire('a12/m007_body_color'); mainsR = lire('a12/m007_body_normal'); Y, X = np.mgrid[0:N, 0:N] / N
def bloc(a, x0, x1, y0, y1): return a[int(y0 * N):int(y1 * N), int(x0 * N):int(x1 * N)]
def reporter(vers, de, v, d):
    """copie un morceau d'image d'un modèle sur un autre, à sa taille"""
    b = bloc(vers, *v); b[:] = cv2.resize(bloc(de, *d), (b.shape[1], b.shape[0]), interpolation=cv2.INTER_AREA)
for nom, (f, force) in TENUES.items():
    if SEULES and nom not in SEULES: continue
    c, r = lire(f + '_body_color'), lire(f + '_body_normal')
    if nom in ('col', 'manteau'):   # le prince-de-galles devient un drap uni : les plis restent
        q = (X > .345) & (X < .655) & (Y < .88) | (abs(X - .5) > .22) & (Y > .435) & (Y < .84); g = lum(c); base = flou(g, 5) + 1e-3; large = flou(g, 26) + 1e-3; doux = base * np.clip(g / base, .5, 2) ** .12 * (large / base) ** .35; sombre = flou(g, 1.2) < base * .62; k = doux / np.maximum(g, 1e-3); c = np.where((q & ~sombre & (c[..., 0] - c[..., 2] < .14))[..., None], c * k[..., None], c)
    if nom in ('torsade', 'roule', 'polo'):   # ni boutonnage, ni faux plis de chemise sous la maille
        q = [(.47, .5, .53, .645)] if nom != 'polo' else [(.486, .69, .514, .86)]; c, r = effacer(c, q), effacer(r, q)
        if nom != 'polo':
            av, a, ar = (-1, lire('Male_Adult_03/m004_body_color'), lire('Male_Adult_03/m004_body_normal'))
            for x0, x1 in ((.004, .272), (.728, .996)):
                for u, v in ((c, a), (r, ar)): reporter(u, v, (x0, x1, .066, .456), (x0, x1, .07, .424))
            a, ar = lire('Male_Adult_14/m012_body_color'), lire('Male_Adult_14/m012_body_normal')
            for x0, x1 in ((.2, .392), (.608, .8)):
                for u, v in ((c, a), (r, ar)): reporter(u, v, (x0, x1, .725, .995), (x0, x1, .725, .995))
            q = (X > .73) & (Y > .79) & (Y < .858); c[q] = bloc(c, .76, .94, .58, .69).mean((0, 1)); r[q] = (.5, .5, 1)   # le bracelet de la montre
            q = np.s_[int(.43 * N):int(.858 * N), :int(.3 * N)]; c[q], r[q] = c[:, ::-1][q], r[:, ::-1][q]; r[q][..., 0] = 1 - r[q][..., 0]   # les deux manches sont longues (voir manche_miroir)
    if nom == 'tshirt':
        # le dessin du torse et de l'ourlet, le tatouage de l'avant-bras ; un pantalon uni à la place du jean
        motifs = [(.435, .535, .585, .675), (.535, .775, .615, .835)]; c, r = effacer(c, motifs), effacer(r, motifs); g = (X < .285) & (Y > .575) & ~((X > .24) & (Y > .7)); c[g] = c[:, ::-1][g]
        ch, chR = lire('Male_Adult_08/m014_body_color'), lire('Male_Adult_08/m014_body_normal'); j = ((X < .285) | (X > .715)) & (Y < .4355); c[j], r[j] = ch[j], chR[j]
    faces = json.load(open(f'{T}/{nom}.json')); m = Image.new('L', (N, N)); d = ImageDraw.Draw(m)
    for _, uv in faces: d.polygon([(x * N, y * N) for x, y in uv], fill=255, outline=255)
    iles, n = nd.label(np.asarray(m) > 0); zone = np.zeros((N, N), int)   # 1 haut, 2 bas, 3 peau, 4 tel quel, 5 dessous
    if nom in NOUVELLES: os_, zone = zones(nom, c)
    for i, s in enumerate(nd.find_objects(iles) if nom not in NOUVELLES else [], 1):
        x, y = (s[1].start + s[1].stop) / 2 / N, (s[0].start + s[0].stop) / 2 / N; cote = x < .3 or x > .7
        if s[0].stop / N < (.47 if nom == 'tunique' else .44) and cote: z = 2
        elif (.2 < x < .4 or .6 < x < .8) and .64 < y < .96 and s[1].stop - s[1].start < .2 * N: z = 4   # chaussures
        elif cote and s[0].start / N > (.79 if nom in ('costume', 'tunique') else .84): z = 3
        else: z = 1
        if nom == 'veste' and s[0].stop / N < .09: z = 5            # le maillot blanc sous la veste
        if nom == 'chemise' and y > .92 and .4 < x < .6: z = 5      # le col blanc sous la chemise
        if nom == 'costume' and z == 1 and lum(c)[iles == i].mean() > .36: z = 5   # la chemise
        if nom == 'tunique' and z == 4 and s[0].stop / N < .77: z = 1
        zone[iles == i] = z
    if nom == 'costume':   # la cravate, comme la chemise, garde ses couleurs
        zone[(X > .34) & (X < .64) & (Y > .865) & (zone > 0)] = 4
    if nom in ('tshirt', 'chemise'):   # le bras nu sort de la manche : la limite se voit à la couleur
        b = ((X < .3) | (X > .7)) & (Y > .44) & (zone == 1); peau = (c[..., 0] - c[..., 2] > .12); peau = nd.binary_opening(nd.binary_closing(peau, iterations=3), iterations=3)
        zone[b & peau] = 3
    if nom == 'pull':   # la peau dans l'encolure en V
        v = (abs(X - .5) < .06) & (abs(Y - .455) < .07) & (flou(lum(c), 2) < .3) & (zone == 1); zone[nd.binary_dilation(nd.binary_closing(v, iterations=6), iterations=4) & (zone == 1)] = 3
    if nom in ('torsade', 'roule'): tube = (X > .4) & (X < .6) & (Y > .9) & (Y < .995); zone[tube] = 1; c[tube] = c[(zone == 1) & (abs(X - .5) < .1) & (Y < .4)].mean(0); r[tube] = (.5, .5, 1); creux = flou(((X - .5) ** 2 + ((Y - .472) * 1.25) ** 2) ** .5 < .075, 5)[..., None] * (zone == 1)[..., None]; c = c * (1 - creux) + c[(zone == 1) & (abs(X - .5) < .1) & (Y < .4)].mean(0) * creux; r = r * (1 - creux) + np.array([.5, .5, 1]) * creux
    if nom in ('col', 'manteau'):   # le bord du décolleté, flou dans l'image d'origine : une ligne nette, et de chaque côté la bonne matière
        v = (zone == 5) & (abs(X - .5) < .08) & (Y > .46) & (Y < .7); L = [(y, *np.flatnonzero(v[y])[[0, -1]]) for y in range(N) if v[y].sum() > 6]; y, a, b = np.array(L).T; fa, fb = [np.polyval(np.polyfit(y, nd.median_filter(t, 21), 3), px) for t in (a, b)]; v2 = (X * N > fa[:, None] + 3) & (X * N < fb[:, None] - 3) & (Y * N >= y[0]) & (Y * N <= y[-1]); zone[v] = 1; zone[v2 & (zone > 0)] = 5
        d = nd.distance_transform_edt(v2) + nd.distance_transform_edt(~v2)
        for dedans in (v2, ~v2 & (zone == 1)): bande = dedans & (d < 9); i = nd.distance_transform_edt(~(dedans & (d >= 9)), return_indices=True)[1]; c[bande] = c[i[0], i[1]][bande]
    vide = zone == 0; k = nd.distance_transform_edt(vide, return_indices=True)[1]; zone = zone[k[0], k[1]]; vu = ~vide
    C = lin(c); sortie = C.copy()
    for z, p, t in ((1, force, 0.), (2, .45 if nom in ('col', 'manteau', 'gilet', 'roule', 'torsade') else .8, 0.), (5, .8, 0.)):
        q = zone == z
        if q.any(): sortie[q] = relief(C, q & vu, p, t)[q]
    if nom in ('torsade', 'roule', 'polo'): q = zone == 1; lisse = np.stack([flou(r[..., i], 2.2) for i in range(3)], -1); r = np.where(q[..., None], lisse, r); sortie, r = tricoter(sortie, r, q, nom, *((1.5, .34) if nom == 'torsade' else (.9, .2)))
    # la peau : les mains du modèle 12, paumes plus claires, se prolongent sur l'avant-bras
    M = lin(mains); dos = (Y > .86) & (Y < .92) & (((X > .09) & (X < .15)) | ((X > .85) & (X < .91))); main = np.clip((M / M[dos].mean(0)) ** .55 * .5, 0, 1); q = zone == 3
    if nom != 'veste': bras = np.stack([relief(C, q & vu & (Y < .84) if nom in ('tshirt', 'chemise', 'chemisette', 'sweat') else q & vu & (Y > .8), .9)[..., 0]] * 3, -1)
    a = np.clip((Y - .845) / .05, 0, 1)[..., None] if nom in ('tshirt', 'chemise', 'chemisette', 'sweat') else np.ones((N, N, 1)); mel = main if nom == 'veste' else bras * (1 - a) + main * a; sortie[q] = mel[q]
    if nom == 'pull': v = q & (Y < .6); g = np.clip(flou(relief(C, v, .5)[..., 0], 3), .38, .54); sortie[v] = g[v][:, None]
    if nom != 'veste': r = np.where((q & (Y > .86))[..., None], mainsR, r)
    # hors des morceaux, la couleur du bord : rien ne bave quand l'image rapetisse
    sortie = sortie[k[0], k[1]]; ecrire(srgb(sortie), f'tenue-{nom}', 84); ecrire(r[k[0], k[1]], f'tenue-{nom}-relief', 82)
    Z = np.stack([flou(np.isin(zone, i), .8) for i in ((1, 5), (2, 5), (3,))], -1)[::2, ::2]; ecrire(Z, f'tenue-{nom}-zones', 90); print(nom, n, [round(float((zone[vu] == i).mean()), 2) for i in (1, 2, 3, 4, 5)])
if SEULES: sys.exit()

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
