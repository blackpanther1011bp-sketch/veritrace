# Le magasin 3D (#/magasin) : python3 magasin-3d.py <dossier src/magasin/fichiers> <src/magasin/plan.ts> <police.ttf> [échantillons] [taille]
# Construit le décor, calcule sa lumière une fois pour toutes (Cycles) et l'enregistre dans une image : le navigateur n'a plus
# qu'à l'afficher, c'est ce qui le rend à la fois beau et fluide. Écrit magasin.glb, lumiere.webp et plan.ts (rayons, places
# des vêtements, obstacles), dans les axes du navigateur : x à droite, y en haut, z vers l'entrée.
import bpy, sys, math, random, json, os
import numpy as np
from mathutils import Vector
DOS, PLAN, POLICE = sys.argv[1].rstrip('/') + '/', sys.argv[2], sys.argv[3]; SPP = int(sys.argv[4]) if len(sys.argv) > 4 else 256; TAILLE = int(sys.argv[5]) if len(sys.argv) > 5 else 2048
VET = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../public/vetements/')
random.seed(11); bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; C = S.collection
X, Y, Z = 6.0, 18.0, 4.2
TEINTES = dict(sol=(.58, .56, .52), creme=(.80, .75, .66), vert=(.022, .15, .09), chene=(.60, .40, .225), noir=(.02, .021, .02), laiton=(.70, .47, .20), tapis=(.03, .17, .105), terre=(.40, .16, .08), feuille=(.045, .16, .06),
  ecru=(.66, .56, .40), garance=(.36, .045, .03), indigo=(.035, .07, .19), gaude=(.58, .30, .035), sauge=(.17, .26, .13), blanc=(.72, .69, .62), ardoise=(.09, .10, .11), noix=(.18, .085, .035))
M = {}
def mat(k):
    if k not in M:
        m = bpy.data.materials.new(k); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*TEINTES[k], 1); b.inputs['Roughness'].default_value = .85; b.inputs['Specular IOR Level'].default_value = .1; M[k] = m
    return M[k]
fixes, obstacles = [], []
def garder(o, k): o.data.materials.clear(); o.data.materials.append(mat(k)); fixes.append(o); return o
def boite(x, y, z, lx, ly, lz, k, biseau=0., rot=0, seg=2):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z), rotation=(0, 0, rot)); o = bpy.context.object; o.scale = (lx, ly, lz); bpy.ops.object.transform_apply(location=False, rotation=False)
    if biseau: d = o.modifiers.new('b', 'BEVEL'); d.width = biseau; d.segments = seg; bpy.ops.object.modifier_apply(modifier='b'); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(50))
    return garder(o, k)
def tube(a, b, r, k, n=14):
    a, b = Vector(a), Vector(b); d = b - a; bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d.length, location=(a + b) / 2, vertices=n); o = bpy.context.object; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = d.to_track_quat('Z', 'Y'); bpy.ops.object.transform_apply(); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(50)); return garder(o, k)
def texte(t, x, y, z, taille, rot, k, ep=.012, ou=None):
    bpy.ops.object.text_add(location=(x, y, z), rotation=(math.pi / 2, 0, rot)); o = bpy.context.object; o.data.body = t; o.data.align_x = 'CENTER'; o.data.align_y = 'CENTER'; o.data.size = taille; o.data.extrude = ep; o.data.resolution_u = 4; o.data.font = police; bpy.ops.object.convert(target='MESH'); o = bpy.context.object
    if ou is not None: o.data.materials.clear(); ou.append((o, k)); return o
    return garder(o, k)
police = bpy.data.fonts.load(POLICE); brillants = []   # (objet, matière) : lumineux ou sans lumière calculée
def lumineux(x, y, z, lx, ly, lz, k): o = boite(x, y, z, lx, ly, lz, 'noir'); fixes.remove(o); brillants.append((o, k)); return o
def obstacle(x, y, lx, ly): obstacles.append([round(x - lx / 2, 3), round(-(y + ly / 2), 3), round(x + lx / 2, 3), round(-(y - ly / 2), 3)])
# ── murs, sol, plafond
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, Y / 2, 0)); o = bpy.context.object; o.scale = (2 * X, Y, 1); bpy.ops.object.transform_apply(location=False); garder(o, 'sol')
def paroi(x, y, lx, rot, k):   # une seule face, vers la salle : rien de caché ne prend de place dans l'image de lumière
    bpy.ops.mesh.primitive_plane_add(size=1, location=(x, y, Z / 2), rotation=(math.pi / 2, 0, rot)); o = bpy.context.object; o.scale = (lx, Z, 1); bpy.ops.object.transform_apply(location=False); return garder(o, k)
paroi(-X, Y / 2, Y, math.pi / 2, 'creme'); paroi(X, Y / 2, Y, -math.pi / 2, 'creme'); paroi(0, Y, 2 * X, 0, 'vert')
boite(0, -.05, Z - .35, 2 * X, .12, .7, 'noir')            # façade vitrée : bandeau et montants
for x in (-6, -3.6, -1.2, 1.2, 3.6, 6): boite(x, -.05, (Z - .7) / 2, .07, .12, Z - .7, 'noir')
boite(0, -.05, .05, 2 * X, .12, .1, 'noir')
for s in (-1, 1): boite(s * (X - .012), Y / 2, .06, .025, Y, .12, 'noir')
boite(0, Y - .012, .06, 2 * X, .025, .12, 'noir')
plafond = []
for i in range(29):
    o = boite(-X + .12 + i * .42, Y / 2, Z - .06, .045, Y, .2, 'noir'); fixes.remove(o); plafond.append(o)
o = boite(0, Y / 2, Z + .09, 2 * X, Y, .06, 'noir'); fixes.remove(o); plafond.append(o)
for x in (-3.5, 0, 3.5): lumineux(x, Y / 2, Z - .18, .06, Y - 1.2, .025, 'led')
for x in (-4.75, 4.75, -1.75, 1.75):                        # projecteurs
    for y in range(2, 18, 2): o = tube((x, y, Z - .16), (x + (.05 if x > 0 else -.05), y, Z - .34), .045, 'noir', 12); fixes.remove(o); plafond.append(o); lumineux(x + (.052 if x > 0 else -.052), y, Z - .345, .05, .05, .006, 'led')
# ── rayons
RAIL, ECART, NB, PAS = 2.02, .46, 6, .70
HAUT = {'T-shirt': 1.10, 'Pull': 1.12, 'Chemise': 1.16, 'Robe': 1.36, 'Veste': 1.16, 'Jean': 1.32, 'Pantalon': 1.34}   # hauteur de la photo entière, en mètres
PHOTO = {'T-shirt': 't-shirt', 'Pull': 'pull', 'Chemise': 'chemise', 'Robe': 'robe', 'Veste': 'veste', 'Jean': 'jean', 'Pantalon': 'pantalon'}
RAYONS = [('T-shirt', 'T-shirts', -1, 3.7), ('Chemise', 'Chemises', -1, 8.7), ('Pull', 'Pulls', -1, 13.7), ('Jean', 'Jeans', 1, 3.7), ('Pantalon', 'Pantalons', 1, 8.7), ('Robe', 'Robes', 1, 13.7), ('Veste', 'Vestes', 0, Y)]
faux, rayons = [], []
def pile(x, y, z, n, rot=0, l=.33, p=.36):
    for _ in range(n):
        h = random.uniform(.034, .05); boite(x + random.uniform(-.006, .006), y + random.uniform(-.006, .006), z + h / 2, l * random.uniform(.95, 1.03), p, h, random.choice(['ecru', 'garance', 'indigo', 'gaude', 'sauge', 'blanc', 'ardoise', 'noix']), h * .44, rot + random.uniform(-.03, .03)); z += h * .97
for i, (cle, titre, cote, c) in enumerate(RAYONS):
    # repère du rayon : u le long du mur, v vers la salle
    if cote: P = lambda u, v, c=c, cote=cote: (cote * (X - v), c + cote * u); rot = math.pi / 2 * (1 if cote > 0 else -1)
    else: P = lambda u, v: (u, Y - v); rot = 0
    L = NB * PAS + .35; fond = 'chene' if i in (1, 5, 6) else 'vert'
    def mur(u, v, z, lu, lv, lz, k, b=0.): x, y = P(u, v); return boite(x, y, z, *((lv, lu) if cote else (lu, lv)), lz, k, b)
    mur(0, .02, 1.62, L, .05, 2.75, fond, .006)
    for u in (-1, 1): mur(u * (L / 2 + .012), .03, 1.62, .018, .07, 2.75, 'laiton')
    x, y = P(0, .075); lumineux(x, y, 3.02, *((.05, L) if cote else (L, .05)), .03, 'led')
    tube((*P(-L / 2 + .1, ECART), RAIL), (*P(L / 2 - .1, ECART), RAIL), .014, 'laiton')
    for u in (-L / 2 + .25, 0, L / 2 - .25): tube((*P(u, ECART), RAIL), (*P(u, 0.03), RAIL), .009, 'laiton', 10)
    mur(0, .27, .40, L - .2, .46, .045, 'chene', .006)
    for k in range(8):
        x, y = P(-L / 2 + .42 + k * (L - .84) / 7, .27); pile(x, y, .423, random.randint(3, 5), rot)
    x, y = P(0, .055); texte(titre, x, y, 2.62, .34, -rot if cote else 0, 'enseigne', .01, brillants)
    places = []
    for k in range(NB):
        x, y = P((k - (NB - 1) / 2) * PAS * (1 if cote >= 0 else -1), ECART); a = (-rot if cote else 0) + math.radians(14) * (1 if cote >= 0 else -1)
        places.append([round(x, 3), RAIL, round(-y, 3), round(a, 3)])
        im = bpy.data.images.load(VET + PHOTO[cle] + ('-indigo' if cle in ('Jean', 'Veste') else '-garance') + '.webp', check_existing=True); m = bpy.data.materials.new('v'); m.use_nodes = True; n = m.node_tree.nodes; t = n.new('ShaderNodeTexImage'); t.image = im; m.node_tree.links.new(t.outputs['Color'], n['Principled BSDF'].inputs['Base Color']); m.node_tree.links.new(t.outputs['Alpha'], n['Principled BSDF'].inputs['Alpha'])
        h = HAUT[cle]; bpy.ops.mesh.primitive_plane_add(size=1, location=(x, y, RAIL - h / 2 + .03), rotation=(math.pi / 2, 0, a)); g = bpy.context.object; g.scale = (h * .75, h, 1); g.data.materials.append(m); faux.append(g)
    x, y = P(0, 1.75); d = P(0, 0); rayons.append(dict(type=cle, titre=titre, places=places, haut=HAUT[cle], devant=[round(x, 3), round(-y, 3)], vers=round(math.atan2(d[0] - x, -(d[1] - y)), 4)))
    x, y = P(0, .3); obstacle(x, y, *((.62, L) if cote else (L, .62)))
# ── centre : deux tables, un écran, un tapis, des plantes
def table(x, y, lx, ly, h):
    boite(x, y, h - .03, lx, ly, .055, 'chene', .008)
    for a in (-1, 1):
        for b in (-1, 1): boite(x + a * (lx / 2 - .06), y + b * (ly / 2 - .06), (h - .055) / 2, .04, .04, h - .055, 'noir')
    boite(x, y, .22, lx - .1, ly - .1, .03, 'chene', .005)
    for i in range(5):
        for j in range(2): pile(x - lx / 2 + (i + .5) * lx / 5, y - ly / 2 + (j + .5) * ly / 2, h - .003, random.randint(2, 6))
    for i in range(4): pile(x - lx / 2 + (i + .5) * lx / 4, y, .236, random.randint(3, 5))
    obstacle(x, y, lx, ly)
table(0, 4.9, 2.2, 1.0, .84); table(0, 13.1, 2.2, 1.0, .84)
bpy.ops.mesh.primitive_cylinder_add(radius=2.0, depth=.012, location=(0, 9, .006), vertices=96); garder(bpy.context.object, 'tapis')
boite(0, 9, 1.42, 1.75, .30, 2.84, 'noir', .02); obstacle(0, 9, 1.75, .30)
for s in (-1, 1): bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 9 - s * .1515, 1.5), rotation=(math.pi / 2, 0, 0 if s > 0 else math.pi)); o = bpy.context.object; o.scale = (1.63, 2.5, 1); bpy.ops.object.transform_apply(location=False); brillants.append((o, 'ecran'))
def plante(x, y, t=1.):
    bpy.ops.mesh.primitive_cone_add(radius1=.17 * t, radius2=.23 * t, depth=.46 * t, location=(x, y, .23 * t), vertices=36); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40)); garder(bpy.context.object, 'terre'); obstacle(x, y, .5 * t, .5 * t)
    for i in range(17):
        a, r, h, p = random.uniform(0, 6.28), random.uniform(.01, .13) * t, random.uniform(.55, 1.15) * t, random.uniform(.05, .32); l = random.uniform(.035, .055) * t; v, f = [], []
        for k in range(7):
            u = k / 6; e = l * (math.sin(math.pi * min(1, u * .82 + .18)) ** .7) * (1 if k < 6 else .05); q = Vector((x + math.cos(a) * (r + p * h * u * u), y + math.sin(a) * (r + p * h * u * u), .42 * t + h * u)); c_ = Vector((-math.sin(a), math.cos(a), 0)) * e; v += [q - c_, q + Vector((math.cos(a), math.sin(a), 0)) * -.012 * t, q + c_]
        for k in range(6): f += [(3 * k, 3 * k + 1, 3 * k + 4, 3 * k + 3), (3 * k + 1, 3 * k + 2, 3 * k + 5, 3 * k + 4)]
        me = bpy.data.meshes.new('f'); me.from_pydata(v, [], f); o = bpy.data.objects.new('f', me); C.objects.link(o); me.shade_smooth(); garder(o, 'feuille')
for x, y, t in ((-5.45, .75, 1.15), (5.45, .75, 1.15), (-4.6, 17.35, 1.25), (4.6, 17.35, 1.25), (-3.55, 17.45, .8), (3.55, 17.45, .8)): plante(x, y, t)
# enseigne du fond
texte('VeriTrace', 0, Y - .03, 3.52, .62, 0, 'enseigne', .03, brillants); 
# ── lumières
def aire(x, y, z, l1, l2, p, c, vers):
    d = bpy.data.lights.new('a', 'AREA'); d.shape = 'RECTANGLE'; d.size = l1; d.size_y = l2; d.energy = p; d.color = c; o = bpy.data.objects.new('a', d); C.objects.link(o); o.location = (x, y, z); o.rotation_euler = (Vector(vers) - o.location).to_track_quat('-Z', 'Y').to_euler(); return o
CH = (1, .93, .83)
for x in (-3.5, 0, 3.5): o = aire(x, Y / 2, Z - .24, .3, Y - 1.2, 330, CH, (x, Y / 2, 0))
o = aire(0, -.4, 1.9, 11.4, 3.4, 420, (.84, .92, 1), (0, 5, 1.6))
for cle, t, cote, c in RAYONS:
    for u in (-1.5, -.5, .5, 1.5):
        if cote: aire(cote * (X - 1.35), c + u * 1.05, 3.75, .22, .5, 34, CH, (cote * (X - .2), c + u * 1.05, 1.35))
        else: aire(u * 1.05, Y - 1.35, 3.75, .5, .22, 34, CH, (u * 1.05, Y - .2, 1.35))
for y in (4.9, 13.1): aire(0, y, 3.7, .6, .6, 45, CH, (0, y, .8))
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.8, .9, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .25
# ── une seule pièce pour la lumière calculée, avec deux dépliages : uv « matière » en mètres, uv « lumière »
bpy.ops.object.select_all(action='DESELECT')
for o in fixes: o.select_set(True)
bpy.context.view_layer.objects.active = fixes[0]; bpy.ops.object.join(); salle = bpy.context.object; salle.name = 'salle'; me = salle.data
while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
uv = me.uv_layers.new(name='matiere')
for p in me.polygons:
    a = max(range(3), key=lambda k: abs(p.normal[k]))
    for li in p.loop_indices: q = me.vertices[me.loops[li].vertex_index].co; uv.data[li].uv = (q.y, q.z) if a == 0 else (q.x, q.z) if a == 1 else (q.x, q.y)
lum = me.uv_layers.new(name='lumiere'); me.uv_layers.active = lum
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.0, area_weight=0, scale_to_bounds=False); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=.0012); bpy.ops.object.mode_set(mode='OBJECT')
print('faces', len(me.polygons), 'matières', len(me.materials)); plan = json.dumps(dict(largeur=2 * X, longueur=Y, hauteur=Z, rayons=rayons, obstacles=obstacles), ensure_ascii=False)
open(PLAN, 'w').write('// Écrit par scripts/magasin-3d.py en même temps que le décor : ne pas modifier à la main.\nimport type { Plan } from "./chemin";\n\nexport const PLAN: Plan = ' + plan.replace('{"type"', '\n  {"type"').replace('"obstacles"', '\n  "obstacles"') + ';\n')
R = S.render; R.engine = 'CYCLES'; cy = S.cycles; cy.device = 'CPU'; cy.samples = SPP; cy.use_adaptive_sampling = False; cy.max_bounces = 6; cy.diffuse_bounces = 5; cy.sample_clamp_indirect = 4; cy.use_denoising = False
if SPP:
    im = bpy.data.images.new('lumiere', TAILLE, TAILLE, float_buffer=True, alpha=True); im.generated_color = (0, 0, 0, 0)
    for m in me.materials: n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = im; m.node_tree.nodes.active = n
    bpy.ops.object.select_all(action='DESELECT'); salle.select_set(True); bpy.context.view_layer.objects.active = salle
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=0, use_clear=True)
    a = np.array(im.pixels[:], dtype=np.float32).reshape(TAILLE, TAILLE, 4)[::-1]; np.save('/tmp/lumiere.npy', a); print('lumière', a[..., :3].max(), np.percentile(a[a[..., 3] > 0][:, :3], [5, 50, 95]))
for o in faux + [x for x in bpy.data.objects if x.type == 'LIGHT']: bpy.data.objects.remove(o)
for m in me.materials:
    for n in [n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE']: m.node_tree.nodes.remove(n)
me.uv_layers.active = me.uv_layers['matiere']; me.uv_layers['matiere'].active_render = True
def fondre(objets, nom):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objets: o.select_set(True)
    bpy.context.view_layer.objects.active = objets[0]
    if len(objets) > 1: bpy.ops.object.join()
    o = bpy.context.object; o.name = nom; o.data.materials.clear(); m = bpy.data.materials.new(nom); o.data.materials.append(m); [setattr(p, 'material_index', 0) for p in o.data.polygons]; return o
sortie = [salle, fondre(plafond, 'plafond')] + [fondre([o for o, k in brillants if k == n], n) for n in ('led', 'enseigne', 'ecran')]
bpy.ops.object.select_all(action='DESELECT')
for o in sortie: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=DOS + 'magasin.glb', export_format='GLB', use_selection=True, export_image_format='NONE', export_animations=False, export_yup=True)
