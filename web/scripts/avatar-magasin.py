# L'avatar du magasin 3D : python3 avatar-magasin.py <dossier des fichiers Rocketbox> <sortie.glb>
# Personnage et mouvements : Microsoft Rocketbox (licence MIT, https://github.com/microsoft/Microsoft-Rocketbox),
# Male_Adult_12.fbx, m_idle_breathe_01, m_idle_look_around_01, m_walk_neutral, et les gestes de la conversation (GESTES).
# La tête seule part dans ce fichier : les tenues viennent de avatar-tenues.py. Les poses « tenir » sont calculées ici ; décrocher et raccrocher sont calculés en direct (src/magasin/corps.ts).
import bpy, sys, math
from mathutils import Matrix, Vector, Quaternion
D, SORTIE = sys.argv[1].rstrip('/') + '/', sys.argv[2]
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; S.render.fps = 30
def importer(f):
    avant = set(bpy.data.objects); bpy.ops.wm.fbx_import(filepath=D + f + '.fbx'); return [o for o in bpy.data.objects if o not in avant]
maj = lambda: bpy.context.view_layer.update()
av = importer('Male_Adult_12'); arm = next(o for o in av if o.type == 'ARMATURE'); corps = next(o for o in av if o.type == 'MESH')
for o in av:
    if o.type == 'EMPTY': bpy.data.objects.remove(o)
arm.animation_data_clear()
# en mètres, sans échelle ni rotation cachées
bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True); corps.select_set(True); bpy.context.view_layer.objects.active = arm; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); maj()
print('taille', corps.dimensions[:], [m.name for m in corps.data.materials])
for p in arm.pose.bones: p.rotation_mode = 'QUATERNION'
ordre = [b.name for b in arm.data.bones]
BASSIN = 'Bip01 Pelvis'
def poser(poses, bassin):
    for n in ordre:
        if n in poses:
            p = arm.pose.bones[n]; tete = bassin if n == BASSIN else p.head.copy(); p.matrix = Matrix.LocRotScale(tete, poses[n], None); maj()
def cle(f, os=None):
    for n in os or ordre:
        p = arm.pose.bones[n]; p.keyframe_insert('rotation_quaternion', frame=f)
        if n == BASSIN: p.keyframe_insert('location', frame=f)
def action(nom):
    a = bpy.data.actions.new(nom); a.use_fake_user = True; arm.animation_data_create(); arm.animation_data.action = a; return a
def pistes():   # chaque mouvement devient une piste : l'export en fait une animation à son nom
    a = arm.animation_data.action; t = arm.animation_data.nla_tracks.new(); t.name = a.name; t.strips.new(a.name, int(a.frame_range[0]), a); t.mute = True; arm.animation_data.action = None
def copier(nom, fichier, pas, duree=1e9):
    src = importer(fichier); o = next(x for x in src if x.type == 'ARMATURE'); aide = next((x for x in src if x.name.startswith('MotionExtraction')), None); d, f = (int(x) for x in o.animation_data.action.frame_range); f = min(f, int(d + duree * 30)); action(nom)
    images = list(range(d, f + 1, pas)); images += [f] if images[-1] != f else []; avant = {}
    for i in images:
        S.frame_set(i); maj(); M = {q.name: o.matrix_world @ q.matrix for q in o.pose.bones}; rot = {k: m.to_quaternion() for k, m in M.items() if k in arm.pose.bones}; b = M[BASSIN].translation - (aide.matrix_world.translation if aide else Vector())
        poser(rot, b)
        for n in ordre:   # pas de saut de signe entre deux images
            p = arm.pose.bones[n]; q = p.rotation_quaternion.copy()
            if n in avant and q.dot(avant[n]) < 0: q.negate(); p.rotation_quaternion = q
            avant[n] = q
        cle(i - d)
    for x in src: bpy.data.objects.remove(x)
    print(nom, (f - d) / 30, 's')
S.frame_set(0)
copier('attente', 'm_idle_breathe_01', 3); base = {p.name: (p.rotation_quaternion.copy(), p.location.copy()) for p in arm.pose.bones}; pistes()
copier('regarder', 'm_idle_look_around_01', 3); pistes()
copier('marche', 'm_walk_neutral', 1); pistes()
GESTES = dict(parler=('m_gestic_talk_neutral_01', 14), expliquer=('m_gestic_talk_relaxed_01', 11), oui=('m_gestic_listen_accept_01', 9), non=('m_gestic_listen_deny_01', 9), hausser=('m_gestic_shrug_01', 9), saluer=('m_wave_01', 9), reflechir=('m_gestic_thoughtful_01', 5))
for nom, (fichier, duree) in GESTES.items(): copier(nom, fichier, 3, duree); pistes()
# tenir un cintre devant soi, main droite puis main gauche : le bras est placé par le calcul, les doigts se ferment
for cote, s in (('R', -1), ('L', 1)):
    for p in arm.pose.bones: p.rotation_quaternion, p.location = base[p.name]
    maj(); H, A, M_ = (arm.pose.bones[f'Bip01 {cote} {k}'] for k in ('UpperArm', 'Forearm', 'Hand'))
    epaule, coude, main = H.head.copy(), A.head.copy(), M_.head.copy(); cible = Vector((s * .43, -.27, 1.36)); vers = Vector((s * .55, .25, -1))   # où va la main, de quel côté part le coude
    l1, l2 = (coude - epaule).length, (main - coude).length; d = cible - epaule; k = min(d.length, .995 * (l1 + l2)); d.normalize()
    x = (l1 * l1 - l2 * l2 + k * k) / (2 * k); lat = (vers - d * vers.dot(d)).normalized(); coude2 = epaule + d * x + lat * math.sqrt(max(0, l1 * l1 - x * x)); main2 = epaule + d * k
    def tourner(p, a, b, pivot):   # tourne l'os pour que sa direction a devienne b
        q = a.rotation_difference(b); m = p.matrix; p.matrix = Matrix.LocRotScale(m.translation, q @ m.to_quaternion(), None); maj()
    tourner(H, coude - epaule, coude2 - epaule, epaule); tourner(A, M_.head - A.head, main2 - A.head, A.head); print('tenir', cote, 'écart', (M_.head - cible).length)
    os = [n for n in ordre if f' {cote} ' in n and any(k in n for k in ('UpperArm', 'Forearm', 'Hand', 'Finger'))]
    for n in os:
        if 'Finger' in n:
            f = n.split('Finger')[1]; j = len(f) - 1   # doigt (0 : le pouce) et phalange
            arm.pose.bones[n].rotation_quaternion = Quaternion((0, 0, 1), math.radians((12, 30, 40)[j] if f[0] == '0' else (62, 92, 50)[j]))
    maj(); action('tenir' + cote); cle(0, os); cle(1, os); pistes(); print(cote, os[:4], len(os))
for p in arm.pose.bones: p.rotation_quaternion, p.location = Quaternion(), Vector()
import bmesh
bm = bmesh.new(); bm.from_mesh(corps.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if 'head' not in corps.data.materials[f.material_index].name], context='FACES'); bm.to_mesh(corps.data); bm.free(); corps.name = 'tete'
for m in corps.data.materials:
    m.use_nodes = True
    for n in list(m.node_tree.nodes):
        if n.type == 'TEX_IMAGE': m.node_tree.nodes.remove(n)
bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True); corps.select_set(True)
bpy.ops.export_scene.gltf(filepath=SORTIE, export_format='GLB', use_selection=True, export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=False, export_optimize_animation_size=True, export_image_format='NONE', export_tangents=False, export_yup=True)
if len(sys.argv) > 3: bpy.ops.wm.save_as_mainfile(filepath=sys.argv[3])
