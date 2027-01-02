# Les tenues du guide : python3 avatar-tenues.py <dossier Rocketbox> <dossier de travail> <src/magasin/fichiers> [tenues]
# Modèles Microsoft Rocketbox (MIT) : les hommes de la bibliothèque partagent le même squelette, leurs corps sont donc
# interchangeables. Chaque tenue sort en .glb (maillage et os, sans mouvement) ; les zones (haut, bas, peau) vont à avatar-textures.py.
# Deux pièces sont ajoutées à la main : le col roulé et le bas du manteau long.
# Une encolure plus large que la veste du modèle 12 laisserait voir un vide autour du cou : un raccord de peau le comble.
import bpy, bmesh, sys, json, math
from mathutils import Vector
from avatar_ajouts import RAS, ROULE, Surface, col_roule, bas_du_manteau, manche_miroir, oter
D, T, P = (x.rstrip('/') for x in sys.argv[1:4]); SEULES = sys.argv[4:]
TENUES = dict(tshirt=('Male_Adult_09', 'm017'), chemise=('Male_Adult_08', 'm014'), pull=('Male_Adult_02', 'm003'), veste=('a12', 'm007'), costume=('Business_Male_02', 'm008'), tunique=('Male_Adult_15', 'm204'),
    col=('Male_Adult_03', 'm004'), gilet=('Business_Male_04', 'm015'), torsade=('Male_Adult_06', 'm011'), roule=('Male_Adult_06', 'm011'), polo=('Male_Adult_14', 'm012'), rentree=('Male_Adult_14', 'm012'), chemisette=('Male_Adult_11', 'm001'), laine=('Male_Adult_07', 'm013'), sweat=('Male_Adult_20', 'm027'), manteau=('Male_Adult_03', 'm004'))
def anneau(corps, partie):
    """le bord du cou d'un morceau (head ou body), trié en tournant : place, normale, uv, poids des os"""
    me = corps.data; faces = [p for p in me.polygons if partie in me.materials[p.material_index].name]; n = {}
    for p in faces:
        for k in p.edge_keys: n[k] = n.get(k, 0) + 1
    bord = {v for k, c in n.items() if c == 1 for v in k if 1.40 < me.vertices[v].co.z < 1.62 and abs(me.vertices[v].co.x) < .16}
    uv = {}; [uv.setdefault(me.loops[l].vertex_index, me.uv_layers[0].data[l].uv.copy()) for p in faces for l in p.loop_indices]; g = {q.index: q.name for q in corps.vertex_groups}
    pts = [(math.atan2(me.vertices[v].co.x, -me.vertices[v].co.y), me.vertices[v].co.copy(), me.vertices[v].normal.copy(), uv[v], {g[q.group]: q.weight for q in me.vertices[v].groups}) for v in bord]
    return sorted(pts, key=lambda p: p[0])
def en(A, t):
    """un point de l'anneau à l'angle t, entre ses deux voisins ; l'uv garde celui du plus proche (couture derrière)"""
    i = next((k for k, p in enumerate(A) if p[0] > t), 0); a, b = A[i - 1], A[i]; e = (b[0] - a[0]) % (2 * math.pi) or 1; k = ((t - a[0]) % (2 * math.pi)) / e; w = {n: a[4].get(n, 0) * (1 - k) + b[4].get(n, 0) * k for n in {*a[4], *b[4]}}
    u = a[3].lerp(b[3], k) if (a[3] - b[3]).length < .2 else (a if k < .5 else b)[3]; return a[1].lerp(b[1], k), a[2].lerp(b[2], k).normalized(), u, w
def raccord(arm, A, B, os):
    C = 48; T_ = [-math.pi + (i + .5) * 2 * math.pi / C for i in range(C)]; V, N, U, W = [], [], [], []
    for rang in range(3):
        for t in T_:
            a, b = en(A, t), en(B, t); d = b[0] - a[0]; k = (-.0, .5, 1.)[rang]; p = a[0].lerp(b[0], k)
            if rang == 0: p = p - a[1] * .0012 + Vector((0, 0, .006))                                 # glisse sous la peau du cou
            if rang == 2: r = Vector((b[0].x, b[0].y, 0)).normalized(); p = p + r * .004 - Vector((0, 0, .004))                                 # et sous l'encolure
            V.append(p); N.append((a[1].lerp(b[1], k * .6) + Vector((0, 0, .35 * k))).normalized()); U.append(a[2] + Vector((0, .022 + .02 * k))); W.append({n: a[3].get(n, 0) * (1 - k) + b[3].get(n, 0) * k for n in {*a[3], *b[3]}})
    F = [(r * C + i, (r + 1) * C + i, (r + 1) * C + (i + 1) % C, r * C + (i + 1) % C) for r in range(2) for i in range(C)]
    me = bpy.data.meshes.new('cou'); me.from_pydata(V, [], F); me.update(); o = bpy.data.objects.new('cou', me); bpy.context.collection.objects.link(o)
    c = sum(f.normal.dot(N[v]) for f in me.polygons for v in f.vertices)
    if c < 0: me.flip_normals()
    l = me.uv_layers.new(name='uv')
    for q in me.loops: l.data[q.index].uv = U[q.vertex_index]
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.normals_split_custom_set_from_vertices(N); m = bpy.data.materials.new('cou'); me.materials.append(m)
    for n in os: o.vertex_groups.new(name=n)
    for i, w in enumerate(W): [o.vertex_groups[n].add([i], x, 'REPLACE') for n, x in w.items() if x > 1e-4]
    o.parent = arm; o.modifiers.new('os', 'ARMATURE').object = arm; return o
COU = TETE = TUNIQUE = None
for nom, (dossier, code) in sorted(TENUES.items(), key=lambda t: {'veste': 0, 'tunique': 1}.get(t[0], 2)):
    if SEULES and nom not in SEULES and nom not in ('veste', 'tunique'): continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.fbx_import(filepath=f'{D}/{dossier}/{"Male_Adult_12" if dossier == "a12" else dossier}.fbx')
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); corps = next(o for o in bpy.data.objects if o.type == 'MESH')
    for o in list(bpy.data.objects):
        if o.type == 'EMPTY': bpy.data.objects.remove(o)
    arm.animation_data_clear(); bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True); corps.select_set(True); bpy.context.view_layer.objects.active = arm
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if nom == 'veste': COU, TETE = anneau(corps, 'head'), Surface(corps, 'head', 1.4, 1.66)
    else: BORD = anneau(corps, 'body'); cou = raccord(arm, COU, BORD, [g.name for g in corps.vertex_groups])
    if nom == 'tunique': TUNIQUE = Surface(corps, 'body', .2, 1.1)
    if SEULES and nom not in SEULES: continue
    me = corps.data; bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.delete(bm, geom=[f for f in bm.faces if 'body' not in me.materials[f.material_index].name], context='FACES'); bm.to_mesh(me); bm.free()
    if nom in ('torsade', 'roule'):   # sans la montre ; la manche relevée redescend jusqu'au poignet
        u = me.uv_layers[0].data; montre = [p.index for p in me.polygons if all(1 - u[l].uv.y > .88 and .38 < u[l].uv.x < .62 for l in p.loop_indices)]; oter(corps, montre); manche_miroir(corps); me = corps.data; u = me.uv_layers[0].data
        # la patte de boutonnage s'aplatit sur la poitrine
        uv_ = {v: (u[l].uv.x, 1 - u[l].uv.y) for p in me.polygons for l, v in zip(p.loop_indices, p.vertices)}; patte = [v for v, (x, y) in uv_.items() if .488 < x < .512 and .4985 < y < .632]
        cotes = sorted((me.vertices[v].co.z, me.vertices[v].co.y) for v in patte if abs(me.vertices[v].co.x) > .0175 and uv_[v][1] < .612); f = lambda z: next((a[1] + (b[1] - a[1]) * (z - a[0]) / max(1e-6, b[0] - a[0]) for a, b in zip(cotes, cotes[1:]) if a[0] <= z <= b[0]), cotes[0][1] if z < cotes[0][0] else cotes[-1][1])
        normales = [Vector(x.vector) for x in me.corner_normals]; plat = {}
        for v in patte: q = me.vertices[v].co; q.y = max(q.y, f(q.z) + .0015 * ((q.x / .0196) ** 2 - 1)); plat[v] = Vector((q.x * 7.8, -1, (f(q.z + .02) - f(q.z - .02)) / .04)).normalized()
        for i, l in enumerate(me.loops): normales[i] = plat.get(l.vertex_index, normales[i])
        me.normals_split_custom_set(normales)
    groupes = {g.index: g.name for g in corps.vertex_groups}; uv = me.uv_layers[0].data; faces = []
    for p in me.polygons:   # l'os qui commande la face, et où elle est dans l'image
        n = {}
        for i in p.vertices:
            for g in me.vertices[i].groups: n[groupes[g.group]] = n.get(groupes[g.group], 0) + g.weight
        faces.append([max(n, key=n.get).replace('Bip01 ', ''), [[round(uv[l].uv.x, 5), round(1 - uv[l].uv.y, 5)] for l in p.loop_indices]])
    json.dump(faces, open(f'{T}/{nom}.json', 'w'))
    if nom in ('roule', 'torsade'): col_roule(corps, TETE, lambda t: en(BORD, t)[0], ROULE if nom == 'roule' else RAS)
    if nom == 'manteau': bas_du_manteau(corps, TUNIQUE)
    for m in me.materials:
        m.use_nodes = True
        for q in list(m.node_tree.nodes):
            if q.type == 'TEX_IMAGE': m.node_tree.nodes.remove(q)
    corps.name = 'tenue'; bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in (arm, corps, *([cou] if nom != 'veste' else []))]
    bpy.ops.export_scene.gltf(filepath=f'{P}/tenue-{nom}.glb', export_format='GLB', use_selection=True, export_animations=False, export_image_format='NONE', export_yup=True)
    print(nom, len(me.polygons))
