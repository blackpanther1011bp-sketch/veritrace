# La guide (femme) : python3 avatar-femme.py <dossier Microsoft-Rocketbox> <src/magasin/fichiers> [étapes : corps têtes tenues, ou des noms de tenues]
# Modèles et mouvements : Microsoft Rocketbox (licence MIT, https://github.com/microsoft/Microsoft-Rocketbox).
# Toutes les femmes de la bibliothèque partagent le même squelette : chaque coiffure est la tête d'un modèle, chaque tenue le
# corps d'un autre. Leurs cous ne sont pas identiques : près de la coupe, ils sont ramenés sur un même cou (celui du modèle 11).
# Les images deviennent un relief gris, comme celles de l'homme (avatar-textures.py) : 0,5 = la couleur choisie telle quelle.
import bpy, bmesh, cv2, sys, glob, math, numpy as np
from mathutils import Matrix, Vector, Quaternion
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from avatar_ajouts import Surface, bas_du_manteau
R, P = (x.rstrip('/') for x in sys.argv[1:3]); FAIRE = sys.argv[3:] or ['corps', 'têtes', 'tenues']; SEULES = [x for x in FAIRE if x not in ('corps', 'têtes', 'tenues')]; FAIRE += ['tenues'] if SEULES else []; PAR_ILE = {'blazer', 'veston', 'torsade', 'roule', 'ceinture', 'blouson', 'cache', 'sweat', 'jupe'}
TETES = dict(longs=('Female_Adult_08', 'f008'), carre=('Female_Adult_05', 'f005'), courts=('Business_Female_01', 'f014'), chignon=('Female_Adult_11', 'f011'), afro=('Female_Party_02', 'f022'), voile=('Female_Adult_06', 'f202'))
TENUES = dict(tshirt=('Female_Adult_17', 'f006'), chemise=('Female_Adult_15', 'f018'), robe=('Female_Adult_11', 'f011'), gilet=('Female_Adult_09', 'f009'), tailleur=('Business_Female_01', 'f014'),
    blazer=('Female_Adult_05', 'f005'), veston=('Female_Adult_13', 'f019'), torsade=('Female_Adult_02', 'f002'), roule=('Business_Female_02', 'f015'), ceinture=('Female_Adult_07', 'f007'), blouson=('Female_Adult_04', 'f004'), cache=('Female_Adult_14', 'f017'), sweat=('Female_Adult_12', 'f012'), jupe=('Business_Female_03', 'f016'), manteau=('Business_Female_01', 'f014'))
COUPE = 1.487   # hauteur où la tête et le cou se rejoignent, en mètres
doux = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (x - a) / (b - a))))
dossier = lambda n: glob.glob(f'{R}/Assets/Avatars/*/{n}')[0]

# ── images ──────────────────────────────────────────────────────────────────────────────────────────────────────────
N = 1024
lire = lambda n, f, t=N, mode='RGB': np.asarray(Image.open(f'{dossier(n)}/Textures/{f}.tga').convert(mode).resize((t, t), Image.LANCZOS)).astype(np.float32) / 255
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)
lum = lambda c: c @ np.array([.2126, .7152, .0722], np.float32); flou = lambda m, s: nd.gaussian_filter(np.asarray(m).astype(np.float32), s)
Y, X = np.mgrid[0:N, 0:N] / N
def ecrire(a, nom, q, t=None):
    i = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)); i = i.resize((t, t), Image.LANCZOS) if t else i; i.save(f'{P}/{nom}.webp', quality=q, method=6)
def relief(c, m, force=1., teinte=0.):
    """la matière sans sa couleur : chaque point comparé à la moyenne de la zone"""
    g = (lum(c) / lum(c)[m].mean())[..., None]; return np.clip(np.maximum(g * (1 - teinte) + c / c[m].mean(0) * teinte, 1e-3) ** force * .5, 0, 1)
def couverture(faces):
    m = Image.new('L', (N, N)); d = ImageDraw.Draw(m)
    for uv in faces: d.polygon([(x * N, y * N) for x, y in uv], fill=255, outline=255)
    return np.asarray(m) > 0
etendre = lambda vu: nd.distance_transform_edt(~vu, return_indices=True)[1]   # hors des morceaux, la couleur du bord
def gros(m, n):
    lab, k = nd.label(m); t = nd.sum(m, lab, range(1, k + 1)); return np.isin(lab, [i + 1 for i in range(k) if t[i] > n])

# ── modèles ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def ouvrir(n):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.scene.render.fps = 30; bpy.ops.wm.fbx_import(filepath=f'{dossier(n)}/Export/{n}.fbx')
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); corps = next(o for o in bpy.data.objects if o.type == 'MESH')
    for o in list(bpy.data.objects):
        if o.type == 'EMPTY': bpy.data.objects.remove(o)
    arm.animation_data_clear(); bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True); corps.select_set(True); bpy.context.view_layer.objects.active = arm
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); return arm, corps
partie = lambda me, p: me.materials[p.material_index].name.split('_')[1].split('.')[0]   # head, body ou opacity
uvs = lambda me, p: [(me.uv_layers[0].data[l].uv.x % 1.0001, 1 - me.uv_layers[0].data[l].uv.y) for l in p.loop_indices]
pixel = lambda a, x, y: a[min(N - 1, max(0, int(y * N))), min(N - 1, max(0, int(x * N)))]
def morceau(corps, nom, garde, matiere):
    """une copie du modèle qui ne garde que ces faces, avec ses normales et les poids de ses os"""
    o = corps.copy(); o.data = corps.data.copy(); o.name = nom; bpy.context.collection.objects.link(o); me = o.data
    for x in list(me.color_attributes): me.color_attributes.remove(x)
    seuls = [v.index for v in me.vertices if not v.groups]; seuls and o.vertex_groups['Bip01 Head'].add(seuls, 1, 'REPLACE')   # une boucle d'oreille sans os suit la tête
    normales = [tuple(x.vector) for x in me.corner_normals]; a = me.attributes.new('nrm', 'FLOAT_VECTOR', 'CORNER'); a.data.foreach_set('vector', np.array(normales, np.float32).ravel())
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index not in garde], context='FACES'); bm.to_mesh(me); bm.free()
    m = bpy.data.materials.new(matiere); m.use_nodes = True; me.materials.clear(); me.materials.append(m); me.polygons.foreach_set('material_index', [0] * len(me.polygons)); return o
def finir(o, ajuster=None):
    """repose les normales d'origine ; `ajuster` en change certaines : sommet -> (normale, part)"""
    me = o.data; L = [Vector(d.vector) for d in me.attributes['nrm'].data]
    for i, l in enumerate(me.loops):
        if ajuster and l.vertex_index in ajuster: n, k = ajuster[l.vertex_index]; L[i] = L[i].lerp(n, k).normalized()
    me.attributes.remove(me.attributes['nrm']); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.normals_split_custom_set(L)
def exporter(objets, arm, nom, **o):
    bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in [arm, *objets]]
    bpy.ops.export_scene.gltf(filepath=f'{P}/{nom}.glb', export_format='GLB', use_selection=True, export_image_format='NONE', export_tangents=False, export_yup=True, **{'export_animations': False, **o})
class Cou:
    """le cou du modèle 11, pour tous"""
    def __init__(s):
        _, c = ouvrir('Female_Adult_11'); me = c.data; F = [p for p in me.polygons if partie(me, p) == 'head' and all(1.40 < me.vertices[v].co.z < 1.56 and me.vertices[v].co.y < .125 for v in p.vertices)]
        V = sorted({v for p in F for v in p.vertices}); rang = {v: i for i, v in enumerate(V)}; s.co = [me.vertices[v].co.copy() for v in V]; s.n = [Vector() for _ in V]
        for p in F:
            for l in p.loop_indices: s.n[rang[me.loops[l].vertex_index]] += Vector(me.corner_normals[l].vector)
        s.f = [[rang[v] for v in p.vertices] for p in F]; s.b = BVHTree.FromPolygons(s.co, s.f)
    def place(s, q):
        """le point de ce cou, à la même hauteur et dans la même direction, et sa normale"""
        axe = Vector((0, .055, q.z)); d = Vector((q.x, q.y - .055, 0)).normalized(); p, _, i, _ = s.b.ray_cast(axe + d * .2, -d)
        if p is None: return None
        k = [1 / max(1e-5, (s.co[v] - p).length) for v in s.f[i]]; return p, sum((s.n[v].normalized() * w for v, w in zip(s.f[i], k)), Vector()).normalized()
    def ajuster(s, o, part, rentre=0.):
        """ramène les sommets sur ce cou, selon `part(z)` ; rend les normales à reposer"""
        r = {}
        for v in o.data.vertices:
            k = part(v.co); q = k > 0 and s.place(v.co)
            if q: v.co = v.co.lerp(q[0] - q[1] * rentre, k); r[v.index] = (q[1], k)
        return r

# ── le squelette et ses mouvements ──────────────────────────────────────────────────────────────────────────────────
def corps_et_mouvements():
    arm, corps = ouvrir('Female_Adult_11'); S = bpy.context.scene; maj = bpy.context.view_layer.update
    for p in arm.pose.bones: p.rotation_mode = 'QUATERNION'
    ordre = [b.name for b in arm.data.bones]; BASSIN = 'Bip01 Pelvis'
    def cle(f, os=None):
        for n in os or ordre:
            p = arm.pose.bones[n]; p.keyframe_insert('rotation_quaternion', frame=f)
            if n == BASSIN: p.keyframe_insert('location', frame=f)
    def action(nom): a = bpy.data.actions.new(nom); a.use_fake_user = True; arm.animation_data_create(); arm.animation_data.action = a
    def piste(): a = arm.animation_data.action; t = arm.animation_data.nla_tracks.new(); t.name = a.name; t.strips.new(a.name, int(a.frame_range[0]), a); t.mute = True; arm.animation_data.action = None
    def copier(nom, fichier, pas, duree=1e9):
        avant_ = set(bpy.data.objects); bpy.ops.wm.fbx_import(filepath=glob.glob(f'{R}/Assets/Animations/*/{fichier}.max.fbx')[0]); src = [x for x in bpy.data.objects if x not in avant_]
        o = next(x for x in src if x.type == 'ARMATURE'); aide = next((x for x in src if x.name.startswith('MotionExtraction')), None); d, f = (int(x) for x in o.animation_data.action.frame_range); f = min(f, int(d + duree * 30)); action(nom)
        images = list(range(d, f + 1, pas)); images += [f] if images[-1] != f else []; avant = {}
        for i in images:
            S.frame_set(i); maj(); M = {q.name: o.matrix_world @ q.matrix for q in o.pose.bones}; b = M[BASSIN].translation - (aide.matrix_world.translation if aide else Vector())
            for n in ordre:
                if n in M: p = arm.pose.bones[n]; p.matrix = Matrix.LocRotScale(b if n == BASSIN else p.head.copy(), M[n].to_quaternion(), None); maj()
            for n in ordre:   # pas de saut de signe entre deux images
                p = arm.pose.bones[n]; q = p.rotation_quaternion.copy()
                if n in avant and q.dot(avant[n]) < 0: q.negate(); p.rotation_quaternion = q
                avant[n] = q
            cle(i - d)
        for x in src: bpy.data.objects.remove(x)
        print(nom, (f - d) / 30, 's')
    S.frame_set(0); copier('attente', 'f_idle_breathe_01', 3); base = {p.name: (p.rotation_quaternion.copy(), p.location.copy()) for p in arm.pose.bones}; piste()
    for nom, fichier, pas, duree in (('regarder', 'f_idle_look_around_01', 3, 99), ('marche', 'f_walk_neutral', 1, 99), ('parler', 'f_gestic_talk_neutral_01', 3, 14), ('expliquer', 'f_gestic_talk_relaxed_01', 3, 11), ('oui', 'f_gestic_listen_accept_01', 3, 9), ('non', 'f_gestic_listen_deny_01', 3, 9), ('hausser', 'f_gestic_shrug_01', 3, 9), ('saluer', 'f_wave_01', 3, 9), ('reflechir', 'f_gestic_thoughtful_01', 3, 5)): copier(nom, fichier, pas, duree); piste()
    # tenir un cintre devant soi, comme l'homme : le bras est placé par le calcul, les doigts se ferment
    for cote, s in (('R', -1), ('L', 1)):
        for p in arm.pose.bones: p.rotation_quaternion, p.location = base[p.name]
        maj(); H, A, M_ = (arm.pose.bones[f'Bip01 {cote} {k}'] for k in ('UpperArm', 'Forearm', 'Hand')); epaule, coude, main = H.head.copy(), A.head.copy(), M_.head.copy(); cible = Vector((s * .39, -.2, 1.31)); vers = Vector((s * .55, .25, -1))
        l1, l2 = (coude - epaule).length, (main - coude).length; d = cible - epaule; k = min(d.length, .995 * (l1 + l2)); d.normalize(); x = (l1 * l1 - l2 * l2 + k * k) / (2 * k); lat = (vers - d * vers.dot(d)).normalized(); coude2 = epaule + d * x + lat * math.sqrt(max(0, l1 * l1 - x * x)); main2 = epaule + d * k
        def tourner(p, a, b): q = a.rotation_difference(b); m = p.matrix; p.matrix = Matrix.LocRotScale(m.translation, q @ m.to_quaternion(), None); maj()
        tourner(H, coude - epaule, coude2 - epaule); tourner(A, M_.head - A.head, main2 - A.head); print('tenir', cote, 'écart', (M_.head - cible).length)
        os = [n for n in ordre if f' {cote} ' in n and any(k in n for k in ('UpperArm', 'Forearm', 'Hand', 'Finger'))]
        for n in os:
            if 'Finger' in n: f = n.split('Finger')[1]; j = len(f) - 1; arm.pose.bones[n].rotation_quaternion = Quaternion((0, 0, 1), math.radians((12, 30, 40)[j] if f[0] == '0' else (62, 92, 50)[j]))
        maj(); action('tenir' + cote); cle(0, os); cle(1, os); piste()
    for p in arm.pose.bones: p.rotation_quaternion, p.location = Quaternion(), Vector()
    o = morceau(corps, 'vide', {0}, 'vide'); finir(o)   # un seul triangle : il ne sert qu'à porter les os
    exporter([o], arm, 'femme', export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=False, export_optimize_animation_size=True)

# ── les têtes ───────────────────────────────────────────────────────────────────────────────────────────────────────
_ = Image.new('L', (N, N)); ImageDraw.Draw(_).polygon([(0, 652), (35, 632), (85, 625), (126, 655), (138, 740), (168, 800), (205, 868), (262, 866), (318, 886), (352, 940), (345, 1000), (325, 1024), (0, 1024)], fill=1)
INTERIEUR = np.asarray(_) > 0   # dents, langue, yeux : même place pour toutes
def peau_et_cheveux(n, code):
    """l'image de la tête, et ce qui y est cheveux, peau, tissu ou bijou"""
    c = lire(n, f'{code}_head_color'); l = lum(c); ecart = c[..., 0] - c[..., 2]; voile = code == 'f202'
    or_ = (c[..., 2] < .42 * c[..., 0]) & (c[..., 1] > .6 * c[..., 0]) & (l > .2) & (Y < .16) & (code == 'f011') if code != 'f022' else (X > .4) & (X < .5) & (Y > .7) & (Y < .84)
    or_ = gros(nd.binary_closing(or_, iterations=3), 1200) & ~INTERIEUR
    # le tissu touche les dents et les yeux dans l'image : on les sépare à la couleur
    if voile: visage = gros(nd.binary_opening((flou(ecart, 1.5) > .1) & (l > .12), iterations=3), 9000); visage |= (abs(X - .5) < .17) & (Y > .17) & (Y < .5); tissu = ~nd.binary_dilation(visage, iterations=2) & (~INTERIEUR | nd.binary_dilation((l > .33) & (ecart < .09) & ~((X < .145) & (Y > .7) & (Y < .92)) & ((X - .265) ** 2 + (Y - .935) ** 2 > .062 ** 2), iterations=2)); return c, np.zeros_like(tissu), tissu, or_
    peau = (flou(ecart, 2.5) > .135) & (flou(l, 2.5) > .3); ch = gros(~peau & ~INTERIEUR & ~or_ & ~((abs(X - .5) < .2) & (Y > .4) & (Y < .62)), 9000); ch = ~gros(~ch, 2500); return c, ch & ~or_ & ~INTERIEUR, np.zeros_like(ch), or_
def hauteurs(me, F):
    """la hauteur de chaque point de l'image, pour effacer le grain près de la coupe du cou"""
    z = np.full((N, N), 9., np.float32)
    for p in F:
        co = [me.vertices[v].co.z for v in p.vertices]
        if min(co) > 1.56: continue
        U = [(x * N, y * N) for x, y in uvs(me, p)]
        for i in range(1, len(U) - 1):
            (x0, y0), (x1, y1), (x2, y2) = U[0], U[i], U[i + 1]; a, b = max(0, int(min(x0, x1, x2)) - 1), min(N, int(max(x0, x1, x2)) + 2); e, f = max(0, int(min(y0, y1, y2)) - 1), min(N, int(max(y0, y1, y2)) + 2); det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
            if abs(det) < 1e-6 or a >= b or e >= f: continue
            gy, gx = np.mgrid[e:f, a:b]; u = ((y1 - y2) * (gx - x2) + (x2 - x1) * (gy - y2)) / det; v = ((y2 - y0) * (gx - x2) + (x0 - x2) * (gy - y2)) / det; w = 1 - u - v; m = (u > -.05) & (v > -.05) & (w > -.05); z[e:f, a:b][m] = (u * co[0] + v * co[i] + w * co[i + 1])[m]
    return z
def tetes(cou):
    for nom, (n, code) in TETES.items():
        arm, corps = ouvrir(n); me = corps.data; c, ch, tissu, or_ = peau_et_cheveux(n, code); tete, meches, cils, bijou = set(), set(), set(), set()
        for p in me.polygons:
            q = partie(me, p); z = [me.vertices[v].co.z for v in p.vertices]; U = uvs(me, p); mx, my = sum(u[0] for u in U) / len(U), sum(u[1] for u in U) / len(U); co = [me.vertices[v].co for v in p.vertices]
            if q == 'opacity':
                if max(z) < 1.626 and min(z) > 1.598 and max(a.y for a in co) < -.03: cils.add(p.index)
                elif code == 'f022' and len(p.vertices) >= 3 and max(z) < 1.58 and max(abs(a.x) for a in co) < .075 and max(a.x for a in co) - min(a.x for a in co) < .012 and mx > .89: bijou.add(p.index)
                else: meches.add(p.index)
            elif q == 'head':
                if code == 'f014' and mx < .22 and .68 < my < .82 and min(a.y for a in co) > .1: continue   # une pince à cheveux
                if code == 'f022' and pixel(or_, mx, my) and min(abs(a.x) for a in co) < .05: continue   # le bord du décolleté, pris pour un bijou
                peau = not (pixel(ch, mx, my) or pixel(tissu, mx, my) or pixel(or_, mx, my))
                if nom != 'voile' and peau and max(z) < COUPE and not pixel(INTERIEUR, mx, my): continue
                tete.add(p.index)
        F = [p for p in me.polygons if p.index in tete]; z = hauteurs(me, F); vu = couverture([uvs(me, p) for p in F]); k = etendre(vu)
        o = morceau(corps, 'tete', tete, 'tete'); part = (lambda q: 0) if nom == 'voile' else (lambda q: (1 - doux(COUPE + .006, COUPE + .038, q.z)) if abs(q.x) < .075 and q.y < .125 else 0)
        if nom == 'voile':   # un peu d'ampleur sur les épaules : il passe aussi par-dessus une veste ou un gilet
            for v in o.data.vertices: v.co += v.normal * .02 * (1 - doux(1.40, 1.50, v.co.z))
        cheveu = {v for p in o.data.polygons if pixel(ch, *np.mean(uvs(o.data, p), 0)) for v in p.vertices}
        finir(o, cou.ajuster(o, lambda q: part(q)) if not cheveu else ajuster_sauf(cou, o, part, cheveu)); objets = [o]
        for quoi, faces in (('meches', meches), ('cils', cils), ('bijou', bijou)):
            if not faces: continue
            o = morceau(corps, quoi, faces, quoi)
            if nom == 'voile' and quoi == 'meches':   # les franges suivent
                for v in o.data.vertices: q = Vector((v.co.x, v.co.y - .05, 0)); v.co += q.normalized() * .018
            finir(o); objets.append(o)
        bpy.data.objects.remove(corps); exporter(objets, arm, f'femme-tete-{nom}')
        # l'image : la peau sans ses ombres peintes, les cheveux et le tissu en relief gris
        C = lin(c); L = lum(C); visage = vu & ~INTERIEUR & ~ch & ~tissu & ~or_; centre = visage & (L > .02)
        moy = L[centre].mean(); fond = flou(np.where(visage, L, 0), 70) / np.maximum(flou(visage, 70), 1e-3); g = relief(C, centre, 1., .55) / np.clip(fond / moy, .55, 1.5)[..., None]; g *= .5 / np.median(lum(g)[centre])
        plat = np.clip((z - COUPE - .002) / .03, 0, 1)[..., None]; g = .5 + (g - .5) * (flou(plat[..., 0], 2)[..., None] if nom != 'voile' else 1); s = C.copy(); s[visage] = g[visage]
        for m, f in ((ch, .62), (tissu, .9)):
            if m.any(): s[m] = relief(C, m & vu, f)[m]
        mch, mt, mk = flou(ch, 1.6), flou(tissu, 1.), flou((INTERIEUR & ~tissu) | or_, .6)
        if ch.any():   # la naissance des cheveux : un fondu qui suit les mèches dessinées, sans liseré clair
            d = nd.distance_transform_edt(ch) - nd.distance_transform_edt(~ch); bande = (abs(d) < 20) & ~INTERIEUR & ~or_; clair, sombre = np.percentile(L[centre], 30), np.median(L[ch & vu]); w = np.clip((clair - flou(L, .7)) / (clair - sombre), 0, 1); force = np.clip((20 - abs(d)) / 9, 0, 1)
            w = np.where(d > 0, np.maximum(w, np.clip((d - 9) / 9, 0, 1)), np.minimum(w, np.clip((16 + d) / 11, 0, 1))); mch = np.where(bande, w * force + mch * (1 - force), mch); s = np.where(bande[..., None], .5 * force[..., None] + np.minimum(s, .62) * (1 - force[..., None]), s)
        s = s[k[0], k[1]]; ecrire(srgb(s), f'femme-tete-{nom}', 84); ecrire(np.stack([a[k[0], k[1]] for a in (mch, mt, mk)], -1)[::2, ::2], f'femme-tete-{nom}-zones', 88); ecrire(lire(n, f'{code}_head_normal')[k[0], k[1]], f'femme-tete-{nom}-relief', 80, 768)
        # les mèches : leur découpe, et le même relief
        q = lire(n, f'{code}_opacity_color', 1024, 'RGBA'); a = q[..., 3]; B = lin(q[..., :3]); plein = a > .5; h = relief(B, plein, .62); i = etendre(plein); h = h[i[0], i[1]]; h[flou(a, 3) < .02] = .5; Image.fromarray((np.clip(np.dstack([srgb(h), a]), 0, 1) * 255 + .5).astype(np.uint8), 'RGBA').resize((768, 768), Image.LANCZOS).save(f'{P}/femme-tete-{nom}-meches.webp', quality=80, alpha_quality=85, method=6)
        print(nom, 'tête', len(tete), 'mèches', len(meches), 'cils', len(cils), 'bijou', len(bijou), 'cheveux %.2f tissu %.2f' % (ch.mean(), tissu.mean()))
def ajuster_sauf(cou, o, part, sauf): return cou.ajuster(o, type('', (), {'__call__': lambda s, q: 0 if tuple(q) in s.non else part(q), 'non': {tuple(o.data.vertices[v].co) for v in sauf}})())

# ── les tenues ──────────────────────────────────────────────────────────────────────────────────────────────────────
def zones(nom, c, os_):
    """1 haut, 2 bas, 3 peau, 4 tel quel ; `os_` : l'os qui commande chaque point de l'image (3 la main, 4 le pied)"""
    l = lum(c); ecart = c[..., 0] - c[..., 2]; z = np.ones((N, N), int); coin = (Y < .29) & ((X < .36) | (X > .64)) & (os_ > 2); z[coin] = os_[coin]; z[(Y < .29) & (((X > .2) & (X < .33)) | ((X < .8) & (X > .67))) & (os_ != 3)] = 4; bord = (X < .305) | (X > .695)
    peau = nd.binary_opening((flou(ecart, 1.5) > .13) & (flou(l, 1.5) > .3), iterations=2); col = (abs(X - .5) < .09) & peau
    if nom == 'tshirt': z[(Y > .29) & (Y < .54) & ((X < .274) | (X > .726))] = 3; z[bord & (Y >= .545)] = 2; z[((X < .335) | (X > .665)) & (Y >= .6)] = 2; z[gros(col & (ecart > .2) & (Y > .42) & (Y < .55), 300)] = 3; z[(X > .33) & (X < .54) & (Y > .865) & (Y < .98) & (ecart > .03)] = 4
    if nom == 'chemise': z[col & (Y > .44) & (Y < .58)] = 3; z[bord & (Y > .495)] = 2; z[bord & (Y > .712)] = 3; z[bord & (Y > .84) & ~nd.binary_erosion(gros(peau, 2000), iterations=2)] = 4
    if nom == 'robe': z[col & (Y > .48) & (Y < .62)] = 3; z[bord & (Y > .61) & (Y < .88) & gros(peau & (l > .33), 2000)] = 3; z[bord & (Y > .84) & (z != 3)] = 4; z[bord & (Y > .255) & (Y < .395)] = 4
    if nom == 'gilet': z[col & (Y > .44) & (Y < .58)] = 3; z[bord & (Y > .52)] = 2; z[gros((ecart < .05) & (l > .22) & (abs(X - .5) < .23) & (Y > .5), 300)] = 5; z[(Y < .29) & (((X > .275) & (X < .365)) | ((X < .725) & (X > .635))) & (ecart < .05)] = 4
    if nom in ('tailleur', 'manteau'): z[bord & (Y > .52)] = 2; z[gros((l > .4) & (ecart < .03), 200) & (z != 3)] = 5
    return z
def zones_par_ile(nom, c, os_, vu):
    """les autres tenues : chaque morceau d'image d'un seul tenant est classé d'après sa place, l'os qui le commande et sa couleur"""
    l, ecart = flou(lum(c), 1.5), flou(c[..., 0] - c[..., 2], 1.5); z = np.ones((N, N), int); iles, n = nd.label(vu); bleu = ecart < -.03; peau = (ecart > .13) & (l > .3)
    for i, s in enumerate(nd.find_objects(iles), 1):
        q = iles == i; x0, x1, y0, y1 = s[1].start / N, s[1].stop / N, s[0].start / N, s[0].stop / N; x, y = (x0 + x1) / 2, (y0 + y1) / 2; coin = x < .32 or x > .68; part = lambda m: m[q].mean(); pied, main = part(os_ == 4), part(os_ == 3); k = 1
        if y1 < .31 and coin and main > .5 and y0 < .05: k = 3
        elif y1 < .31 and coin and (pied > .4 or part(os_ == 2) > .5 or x1 - x0 < .08) and not (nom in ('blazer', 'ceinture', 'veston', 'cache', 'jupe') and .28 < x0 < .72 and pied < .3): k = 3 if part(peau) > .7 else 4
        elif coin and y0 > .5 and (x1 - x0 > .1 or x < .05 or x > .95): k = 3 if part(peau) > .7 else 2
        elif y0 > .9 and x1 - x0 < .25 and nom != 'cache' or main > .9 and x1 - x0 < .07 and nom != 'torsade': k = 4
        elif nom == 'roule' and abs(x - .5) < .1 and y > .5 and part(ecart < .11) > .5: k = 5
        elif nom in ('blazer', 'torsade') and part(bleu) > .5: k = 2 if y0 > .84 and nom != 'blazer' else 5
        elif abs(x - .5) < .08 and y > .4 and y < .56 and x1 - x0 < .17 and part(peau) > .6: k = 3
        elif nom == 'blouson' and (y1 < .08 or y0 > .74 and y1 < .84 and x1 - x0 > .2): k = 5
        elif nom in ('veston', 'cache') and part(l < .215) > .6 and (abs(x - .5) < .2 or nom == 'veston'): k = 5
        elif nom == 'jupe' and (abs(x - .5) < .1 and .4 < y0 and y1 < .65 and x1 - x0 < .12 or y1 < .075 and abs(x - .5) < .2): k = 5
        elif nom == 'ceinture' and abs(x - .5) < .05 and y0 > .5 and y1 < .63: k = 5
        elif nom in ('ceinture', 'blouson') and coin and y0 > .87: k = 4
        z[q] = k
    if nom == 'veston': z[(z != 2) & (z != 4) & gros(peau & vu, 1500)] = 3; z[(z == 1) & gros((l < .2) & vu & (abs(X - .5) < .4), 900)] = 5
    if nom in ('blazer', 'veston'): z[(z == 2) & (Y < (.618 if nom == 'blazer' else .612)) & (l < .33)] = 4   # la ceinture
    if nom in ('ceinture', 'blouson'): z[(z == 2) & (Y > .882)] = 4   # les bottes
    return z
def torsader(c, r, m):
    """des torsades calculées sur le buste : elles creusent la lumière"""
    Xp, Yp = X * N, Y * N; buste = (abs(X - .5) < .14) & (Y < .76)
    def brins(dx, y, P_=56, A=8., w=7.):
        h = np.full(dx.shape, -.25)
        for i in range(3): f = 2 * np.pi * (y / P_ + i / 3); e = dx - A * np.sin(f); h = np.maximum(h, np.where(abs(e) < w, np.sqrt(np.clip(1 - (e / w) ** 2, 0, 1)) * .62 + .38 * np.cos(f), -9))
        return h
    h = np.zeros((N, N))
    for k in (-84, 84, 0, -42, 42): e = Xp - .5 * N - k; h = np.where(buste & (abs(e) < 17), brins(e, Yp + k * 3), h); h = np.where(buste & (abs(abs(e) - 19.5) < 2.3), -.45, h)
    h = flou(h, .6); p, q = [flou((r[..., i] - .5) / np.maximum(r[..., 2] - .5, .1), 1.5) for i in (0, 1)]; a, b = np.gradient(p, axis=0), np.gradient(q, axis=1); s = 1 if np.abs(a - b)[60:-60, 60:-60].mean() < np.abs(a + b)[60:-60, 60:-60].mean() else -1
    f, o = 1.5, .3; gy, gx = np.gradient(h); n = r * 2 - 1; n[..., 0] -= f * gx; n[..., 1] -= s * f * gy; n /= np.linalg.norm(n, axis=-1, keepdims=True); k = flou(m, 1.)[..., None]
    return c * (1 - k) + c * (1 - o + 2 * o * np.clip(h[..., None] * .6 + .5, 0, 1)) * k, r * (1 - k) + (n * .5 + .5) * k
def unir(c, nom):
    """efface rayures, dessins et couleurs vives : il reste les plis"""
    if nom == 'blazer':
        q = ((X > .3) & (X < .7) | (Y > .28) & (Y < .5)) & (Y < .78) & (flou(c[..., 0] - c[..., 2], 2) > .03); g = lum(c); base, large = flou(g, 5) + 1e-3, flou(g, 24) + 1e-3; sombre = flou(g, 1.2) < base * .7; k = base * np.clip(g / base, .5, 2) ** .15 * (large / base) ** .3 / np.maximum(g, 1e-3); return np.where((q & ~sombre)[..., None], c * k[..., None], c)
    if nom == 'sweat':
        vif = c.max(-1) - c.min(-1); m = (X > .33) & (X < .67) | (Y > .28) & (Y < .5); vif = nd.binary_dilation((vif > .13) & m & ~((abs(X - .5) < .07) & (Y > .42) & (Y < .57)), iterations=3); t = cv2.inpaint((np.clip(c, 0, 1) * 255).astype(np.uint8), vif.astype(np.uint8) * 255, 5, cv2.INPAINT_TELEA).astype(np.float32) / 255; haut = (Y < .31) & (abs(X - .5) > .15) & ~((c[..., 0] - c[..., 2] > .1) & (c[..., 0] > c[..., 1] * 1.08)); t[haut] = lum(t)[haut][:, None]; return t
    return c
def tenues(cou):
    if {'manteau'} & set(SEULES or ['manteau']): _, q = ouvrir(TENUES['robe'][0]); ROBE = Surface(q, 'body', .2, 1.1)
    for nom, (n, code) in TENUES.items():
        if SEULES and nom not in SEULES: continue
        arm, corps = ouvrir(n); me = corps.data; c, ch, _, or_ = peau_et_cheveux(n, code); g = {q.index: q.name.replace('Bip01 ', '') for q in corps.vertex_groups}
        habit = {p.index for p in me.polygons if partie(me, p) == 'body'}; gorge = {p.index for p in me.polygons if partie(me, p) == 'head' and min(me.vertices[v].co.z for v in p.vertices) < COUPE + .008 and not pixel((INTERIEUR if nom == 'cache' and all(me.vertices[v].co.y < .09 for v in p.vertices) else ch | or_ | INTERIEUR) | ((X < .09) & (Y < .05)), *np.mean(uvs(me, p), 0))}   # son collier, peint sur la peau, n'est pas une mèche
        gorge = {i for i in gorge if max(me.vertices[v].co.z for v in me.polygons[i].vertices) < COUPE + .045 and max(abs(me.vertices[v].co.x) for v in me.polygons[i].vertices) < .2}
        # d'un seul tenant : ni perle de collier, ni bout de mèche
        ou = {}; lien = {}
        def chef(a):
            while lien[a] != a: a = lien[a]
            return a
        for i in gorge:
            q = [tuple(round(x, 5) for x in me.vertices[v].co) for v in me.polygons[i].vertices]; [lien.setdefault(a, a) for a in q]; ou[i] = q[0]
            for a in q[1:]: lien[chef(a)] = chef(q[0])
        tas = {}; [tas.setdefault(chef(a), set()).add(i) for i, a in ou.items()]; gorge = max(tas.values(), key=len)
        # quel os commande chaque morceau d'image
        carte = Image.new('L', (N, N)); d = ImageDraw.Draw(carte); faces = []
        for p in me.polygons:
            if p.index not in habit: continue
            w = {}
            for v in p.vertices:
                for q in me.vertices[v].groups: w[g[q.group]] = w.get(g[q.group], 0) + q.weight
            b = max(w, key=w.get); k = 3 if 'Hand' in b or 'Finger' in b else 4 if 'Foot' in b or 'Toe' in b else 2 if 'Calf' in b or 'Thigh' in b else 1; U = uvs(me, p); faces.append(U); d.polygon([(x * N, y * N) for x, y in U], fill=k, outline=k)
        os_ = np.asarray(carte); vu = couverture(faces); k = etendre(vu); os_ = nd.median_filter(os_[k[0], k[1]], 5)
        # le décolleté : la peau du modèle, ramenée au cou commun en haut ; son relief, adouci, tient dans la couleur des sommets
        C = lin(c); L = lum(C); F = [me.polygons[i] for i in gorge]; m = couverture([uvs(me, p) for p in F]); moy = np.median(L[m]); lisse = nd.median_filter(np.asarray(Image.fromarray(np.where(m, L / moy, 1).astype(np.float32)).resize((256, 256))), 13); lisse = np.clip(flou(lisse, 2), .72, 1.18)
        o = morceau(corps, 'cou', gorge, 'cou'); coul = o.data.color_attributes.new('relief', 'FLOAT_COLOR', 'POINT')
        for p in o.data.polygons:
            for v, (x, y) in zip(p.vertices, uvs(o.data, p)): r = 1 + (float(lisse[min(255, int(y * 256)), min(255, int(x * 256))]) - 1) * (1 - doux(COUPE - .05, COUPE - .005, o.data.vertices[v].co.z)); coul.data[v].color = (r, r, r, 1)
        finir(o, cou.ajuster(o, lambda q: doux(COUPE - .035, COUPE - .008, q.z) if q.y < .125 else 0, .0004)); o.data.color_attributes.active_color = o.data.color_attributes['relief']; t = o.data.materials[0].node_tree; q = t.nodes.new('ShaderNodeVertexColor'); q.layer_name = 'relief'; t.links.new(q.outputs[0], next(x for x in t.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Base Color'])
        h = morceau(corps, 'tenue', habit, 'tenue'); finir(h)
        if nom == 'manteau': bas_du_manteau(h, ROBE, (.33, .67), Z=(.935, .918, .90, .87, .84, .79, .73, .66, .59, .53, .485, .48), ourlet=(.86, .875, .89), image=(.365, .49, .10, .27))
        bpy.data.objects.remove(corps); exporter([h, o], arm, f'femme-tenue-{nom}')
        c, r = lire(n, f'{code}_body_color'), lire(n, f'{code}_body_normal')
        if nom == 'tshirt':   # deux signatures brodées
            for x0, y0, x1, y1 in ((.515, .555, .575, .588), (.585, .76, .65, .79)):
                q = np.s_[int(y0 * N):int(y1 * N), int(x0 * N):int(x1 * N)]; g = np.s_[int(y0 * N) - 30:int(y1 * N) + 30, int(x0 * N) - 30:int(x1 * N) + 30]
                for t in (c, r): t[q] = np.stack([nd.median_filter(t[g][..., i], 31) for i in range(3)], -1)[30:-30, 30:-30][:q[0].stop - q[0].start, :q[1].stop - q[1].start]
        if nom == 'tshirt': c[:, (X[0] > .938) & (X[0] < .965)] = np.where(((Y > .29) & (Y < .5))[:, :1, None], c[:, [int(.93 * N)]], c[:, (X[0] > .938) & (X[0] < .965)])   # un bracelet peint sur le poignet
        c = unir(c, nom); C = lin(c); z = zones_par_ile(nom, c, os_, vu) if nom in PAR_ILE else zones(nom, c, os_); s = C.copy()
        for i, f in ((1, .75 if nom in ('robe', 'tailleur', 'manteau') else .6 if nom == 'blazer' else .5 if nom == 'sweat' else .8 if nom in PAR_ILE else 1.), (2, .7), (5, .3 if nom in ('blouson', 'veston') else .8)):
            q = (z == i) & vu
            if q.any(): s[z == i] = relief(C, q, f)[z == i]
        if nom == 'torsade': s, r = torsader(s, r, z == 1)
        q = z == 3; main = q & vu & (os_ == 3); moy = C[main].mean(0); pe = np.clip((C / moy) ** .7 * .5, 0, 1); autre = q & (os_ != 3)
        if (autre & vu).any():   # bras, jambes, encolure : sans leurs ombres peintes
            q2 = autre & vu; g = lum(C); fond = flou(np.where(q2, g, 0), 14) / np.maximum(flou(q2, 14), 1e-3); pe[autre] = (np.clip(g / np.maximum(fond, 1e-3), .75, 1.25)[..., None] * .5)[autre]
        s[q] = pe[q]; s = s[k[0], k[1]]; ecrire(srgb(s), f'femme-tenue-{nom}', 82); ecrire(r[k[0], k[1]], f'femme-tenue-{nom}-relief', 80, 768)
        ecrire(np.stack([flou(np.isin(z, i)[k[0], k[1]], .8) for i in ((1, 5), (2, 5), (3,))], -1)[::2, ::2], f'femme-tenue-{nom}-zones', 90); print(nom, 'habit', len(habit), 'gorge', len(gorge), [round(float((z[vu] == i).mean()), 2) for i in (1, 2, 3, 4, 5)])
if 'corps' in FAIRE: corps_et_mouvements()
if {'têtes', 'tenues'} & set(FAIRE):
    cou = Cou()
    if 'têtes' in FAIRE: tetes(cou)
    if 'tenues' in FAIRE: tenues(cou)
