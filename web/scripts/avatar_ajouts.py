# Les pièces ajoutées à la main aux tenues du guide : le col roulé et le bas du manteau long (voir avatar-tenues.py et
# avatar-femme.py). Elles suivent le corps : chaque point prend les os de la surface la plus proche.
import bpy, bmesh, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree
class Surface:
    """une partie d'un modèle, gardée pour plus tard : ses points, ses faces, et l'os qui commande chacun"""
    def __init__(s, corps, partie, bas=-9, haut=9):
        me = corps.data; g = {q.index: q.name for q in corps.vertex_groups}; s.co = [v.co.copy() for v in me.vertices]; s.w = [{g[q.group]: q.weight for q in v.groups} for v in me.vertices]
        s.f = [tuple(p.vertices) for p in me.polygons if partie in me.materials[p.material_index].name and all(bas < s.co[v].z < haut for v in p.vertices)]; s.b = BVHTree.FromPolygons(s.co, s.f); s.n = [v.normal.copy() for v in me.vertices]
    def normale(s, q):
        p, _, i, _ = s.b.find_nearest(q); return sum((s.n[v] / max(1e-4, (s.co[v] - p).length) for v in s.f[i]), Vector()).normalized()
    def poids(s, q):
        p, _, i, _ = s.b.find_nearest(q); k = [1 / max(1e-4, (s.co[v] - p).length) for v in s.f[i]]; t = sum(k); w = {}
        for v, x in zip(s.f[i], k):
            for n, y in s.w[v].items(): w[n] = w.get(n, 0) + y * x / t
        return w
def coudre(corps, V, F, U, W, N):
    """ajoute ces faces au vêtement ; `U` et `N` : l'image et la normale de chaque coin de chaque face"""
    me = corps.data; L = [Vector(x.vector) for x in me.corner_normals]; n = bpy.data.meshes.new('ajout'); n.from_pydata(V, [], F); o = bpy.data.objects.new('ajout', n); bpy.context.collection.objects.link(o); l = n.uv_layers.new(name=me.uv_layers[0].name)
    for p, u, m in zip(n.polygons, U, N):
        for q, a, b in zip(p.loop_indices, u, m): l.data[q].uv = a; L.append(b)
    n.materials.append(next((m for m in me.materials if 'body' in m.name), me.materials[0]))
    for g in corps.vertex_groups: o.vertex_groups.new(name=g.name)
    for i, w in enumerate(W): [o.vertex_groups[g].add([i], x, 'REPLACE') for g, x in w.items() if x > 1e-4]
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); corps.select_set(True); bpy.context.view_layer.objects.active = corps; bpy.ops.object.join(); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.normals_split_custom_set(L)
def oter(corps, lesquelles):
    """enlève ces faces, sans toucher aux normales des autres"""
    me = corps.data; a = me.attributes.new('nrm2', 'FLOAT_VECTOR', 'CORNER'); a.data.foreach_set('vector', [x for n in me.corner_normals for x in n.vector]); bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in lesquelles], context='FACES'); bm.to_mesh(me); bm.free(); me.normals_split_custom_set([Vector(x.vector).normalized() for x in me.attributes['nrm2'].data]); me.attributes.remove(me.attributes['nrm2'])
def manche_miroir(corps):
    """une manche relevée devient longue : c'est l'autre manche, retournée, recousue à l'épaule"""
    me = corps.data; u = me.uv_layers[0].data; g = {q.index: q.name for q in corps.vertex_groups}; autre = lambda n: n.replace(' L ', ' # ').replace(' R ', ' L ').replace(' # ', ' R '); im = lambda p: [(u[l].uv.x, 1 - u[l].uv.y) for l in p.loop_indices]
    bonne = [p for p in me.polygons if all(x > .7 and .43 < y < .856 for x, y in im(p))]; courte = [p for p in me.polygons if all(x < .3 and .43 < y < .856 for x, y in im(p))]; buste = [me.vertices[v].co.copy() for p in me.polygons if all(.33 < x < .67 for x, y in im(p)) for v in p.vertices]
    rang, V, W = {}, [], []
    for p in bonne:
        for v in p.vertices:
            if v in rang: continue
            q = me.vertices[v].co; q = Vector((-q.x, q.y, q.z)); d, b = min(((b - q).length, k) for k, b in enumerate(buste)); rang[v] = len(V); V.append(buste[b] if d < .016 else q); W.append({autre(g[x.group]): x.weight for x in me.vertices[v].groups})
    F, U, N = [], [], []
    for p in bonne: L = list(p.loop_indices)[::-1]; F.append([rang[me.loops[l].vertex_index] for l in L]); U.append([(1 - u[l].uv.x, u[l].uv.y) for l in L]); N.append([Vector((-me.corner_normals[l].vector.x, me.corner_normals[l].vector.y, me.corner_normals[l].vector.z)) for l in L])
    print('manche', len(bonne), 'faces à la place de', len(courte)); oter(corps, [p.index for p in courte]); coudre(corps, V, F, U, W, N)
def nappe(corps, V, U, W, lignes, colonnes, ferme, habit, couture):
    """coud au vêtement une nappe de `lignes` x `colonnes` points ; ses normales suivent sa forme, et près de la couture celles du
    vêtement : `couture` dit pour combien, ligne par ligne"""
    N = []
    for r in range(lignes):
        for c in range(colonnes):
            i = lambda a, b: V[min(lignes - 1, max(0, a)) * colonnes + (((b - 1) % (colonnes - 1)) + (1 if b < 1 else 0) if ferme and (b < 0 or b >= colonnes) else min(colonnes - 1, max(0, b)))]
            a = (i(r, 1) - i(r, colonnes - 2)) if ferme and c in (0, colonnes - 1) else i(r, c + 1) - i(r, c - 1); m = a.cross(i(r + 1, c) - i(r - 1, c)).normalized(); N.append(m.lerp(habit.normale(i(r, c)), couture[r]).normalized() if r < len(couture) else m)
    F = [(r * colonnes + c, r * colonnes + c + 1, (r + 1) * colonnes + c + 1, (r + 1) * colonnes + c) for r in range(lignes - 1) for c in range(colonnes - 1)]
    coudre(corps, V, F, [[U[v] for v in f] for f in F], W, [[N[v] for v in f] for f in F])
ROULE = [(0, .010), (.16, .0085), (.34, .008), (.37, .0118), (.345, .0148), (.42, .0162), (.62, .0158), (.82, .0146), (.95, .0128), (1.0, .0092), (.995, .005), (.93, .001), (.8, -.003)]
RAS = [(0, .0135), (.14, .0145), (.2, .0125), (.215, .009), (.2, .005), (.08, .001)]
def col_roule(corps, tete, bord, profil=ROULE, haut=1.548, axe=.012, base=.013, place=(.415, .585, .91, .985)):
    """un tube de maille autour du cou, replié sur lui-même, ou une simple bande de côtes ; `profil` : part de la hauteur jusqu'à
    `haut`, écart à la peau. Ses côtes sont peintes à une place libre de l'image (voir maille)"""
    habit = Surface(corps, '', 1.25, 1.6); C = 73; V, U, W = [], [], []; n = len(profil)
    for r, (k, e) in enumerate([(None, 0), *profil]):
        for c in range(C):
            t = -math.pi + c * 2 * math.pi / (C - 1); d = Vector((math.sin(t), -math.cos(t), 0)); b = bord((t + math.pi) % (2 * math.pi) - math.pi); fond = (1 - math.cos(t)) / 2   # 0 devant, 1 derrière
            if k is None: q = b + d * base - Vector((0, 0, base * .6)); p, m, _, _ = habit.b.find_nearest(q); p = p + m * .0012
            else:
                z = b.z + .002 + k * (haut + .05 * fond - b.z); o = Vector((0, axe + .02 * fond, z)); h = tete.b.ray_cast(o, d)[0] or b; p = Vector((h.x, h.y, z)) + d * e
            V.append(p); U.append((place[0] + (place[1] - place[0]) * c / (C - 1), 1 - (place[3] - (place[3] - place[2]) * r / n))); W.append(tete.poids(p) if k is None or k > .1 else habit.poids(p))
    nappe(corps, V, U, W, n + 1, C, True, habit, [1., .45])
def bas_du_manteau(corps, tunique, image_veste=(.34, .66), Z=(.885, .868, .85, .82, .79, .75, .70, .64, .58, .53, .495, .49), ourlet=(.81, .825, .84), image=(.40, .60, .05, .35), ouverture=.035):
    """la veste descend jusqu'aux genoux : un pan qui part des hanches, ouvert devant.
    `image_veste` : la bande de l'image où se trouve la veste"""
    habit = Surface(corps, '', ourlet[0] - .1, Z[0] + .1); C = 97; h0 = ourlet[1]
    def rayon(t, z): d = Vector((math.sin(t), -math.cos(t), 0)); h = habit.b.ray_cast(Vector((0, -.01, z)) + d * .34, -d)[0]; return (h - Vector((0, -.01, z))).length if h else 0
    tour = [max(rayon(-math.pi + i * math.pi / 90, z) for z in ourlet) for i in range(180)]; lisse = [sum(tour[(i + j) % 180] for j in range(-4, 5)) / 9 for i in range(180)]
    V, U, W = [], [], []
    for r, z in enumerate(Z):
        for c in range(C):
            k = c / (C - 1); ouvre = ouverture + .16 * max(0, h0 + .015 - z) / .35; t = ouvre + k * (2 * math.pi - 2 * ouvre); i = (t + math.pi) % (2 * math.pi) / (math.pi / 90); a, b = int(i) % 180, (int(i) + 1) % 180; h = lisse[a] + (lisse[b] - lisse[a]) * (i - int(i))
            e = h + .004 + max(0, h0 + .005 - z) * .11 + .006 * math.sin(t * 7 + 1) * min(1, max(0, h0 - .025 - z) / .2); j = min(1, r / 3); e = (rayon(t, z) + .0006) * (1 - j) + max(e, rayon(t, z) + .002) * j if r < 3 else e
            d = Vector((math.sin(t), -math.cos(t), 0)); p = Vector((0, -.01, z)) + d * e; V.append(p); tri = abs((k * 4) % 2 - 1); U.append((image[0] + (image[1] - image[0]) * tri, 1 - (image[2] + (image[3] - image[2]) * r / (len(Z) - 1)))); w = tunique.poids(p); h_ = habit.poids(p); m = min(1, max(0, (h0 + .035 - z) / .12)); W.append({n: h_.get(n, 0) * (1 - m) + w.get(n, 0) * m for n in {*w, *h_}})
    lisse_ = [[W[r * C + min(C - 1, max(0, c + j))] for j in range(-5, 6)] for r in range(len(Z)) for c in range(C)]; W = [{n: sum(q.get(n, 0) for q in L) / len(L) for n in {n for q in L for n in q}} if i // C > 2 else W[i] for i, L in enumerate(lisse_)]
    # la veste est coupée net là où commence le pan
    me = corps.data; a = me.attributes.new('nrm2', 'FLOAT_VECTOR', 'CORNER'); a.data.foreach_set('vector', [x for n in me.corner_normals for x in n.vector]); bm = bmesh.new(); bm.from_mesh(me); u = bm.loops.layers.uv.active
    F = [f for f in bm.faces if all(image_veste[0] < l[u].uv.x < image_veste[1] for l in f.loops)]; E = {e for f in F for e in f.edges}; S = {v for f in F for v in f.verts}; bmesh.ops.bisect_plane(bm, geom=[*F, *E, *S], dist=1e-5, plane_co=(0, 0, Z[0]), plane_no=(0, 0, 1))
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(image_veste[0] < l[u].uv.x < image_veste[1] for l in f.loops) and f.calc_center_median().z < Z[0]], context='FACES'); bm.to_mesh(me); bm.free(); me.normals_split_custom_set([Vector(x.vector).normalized() for x in me.attributes['nrm2'].data]); me.attributes.remove(me.attributes['nrm2'])
    nappe(corps, V, U, W, len(Z), C, False, habit, [])
