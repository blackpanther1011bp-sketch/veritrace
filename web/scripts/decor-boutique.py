import bpy, sys, math, random
from mathutils import Vector
L, H, SPP, SORTIE = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene; C = bpy.context.collection
VUE = 1.6            # hauteur vue au niveau de la barre, en mètres
HAUT = 2.05          # cote du haut de l'image
RAIL = HAUT - 0.088 * VUE
def mat(nom, couleur, rug=0.6, metal=0.0, bruit=None, bosse=0.0, echelle=6, detail=6, etire=(1,1,1)):
    m = bpy.data.materials.new(nom); m.use_nodes = True; n = m.node_tree.nodes; l = m.node_tree.links
    b = n['Principled BSDF']; b.inputs['Base Color'].default_value = (*couleur, 1); b.inputs['Roughness'].default_value = rug; b.inputs['Metallic'].default_value = metal
    if bruit or bosse:
        co = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = etire; l.new(co.outputs['Object'], mp.inputs['Vector'])
        t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = echelle; t.inputs['Detail'].default_value = detail; l.new(mp.outputs['Vector'], t.inputs['Vector'])
        if bruit:
            r = n.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .3; r.color_ramp.elements[1].position = .72
            r.color_ramp.elements[0].color = (*bruit, 1); r.color_ramp.elements[1].color = (*couleur, 1); l.new(t.outputs['Fac'], r.inputs['Fac']); l.new(r.outputs['Color'], b.inputs['Base Color'])
        if bosse:
            p = n.new('ShaderNodeBump'); p.inputs['Strength'].default_value = bosse; p.inputs['Distance'].default_value = .01; l.new(t.outputs['Fac'], p.inputs['Height']); l.new(p.outputs['Normal'], b.inputs['Normal'])
    return m
def boite(x, y, z, lx, ly, lz, m, biseau=0.0, rot=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z), rotation=(0, 0, rot)); o = bpy.context.object; o.scale = (lx, ly, lz); bpy.ops.object.transform_apply(location=False, rotation=False)
    if biseau:
        d = o.modifiers.new('b', 'BEVEL'); d.width = biseau; d.segments = 4; bpy.ops.object.shade_smooth()
    o.data.materials.append(m); return o
def tube(a, b, r, m):
    a, b = Vector(a), Vector(b); d = b - a
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d.length, location=(a + b) / 2, vertices=40); o = bpy.context.object; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = d.to_track_quat('Z', 'Y'); bpy.ops.object.shade_smooth(); o.data.materials.append(m); return o
def spot(x, y, z, vers, puissance, angle, couleur=(1, .8, .56), taille=.05, flou=.55):
    d = bpy.data.lights.new('s', 'SPOT'); d.energy = puissance; d.color = couleur; d.spot_size = math.radians(angle); d.spot_blend = flou; d.shadow_soft_size = taille
    o = bpy.data.objects.new('s', d); C.objects.link(o); o.location = (x, y, z); o.rotation_euler = (Vector(vers) - o.location).to_track_quat('-Z', 'Y').to_euler(); return o

# Derrière la personne : un grand panneau clair, uni et bien éclairé. Il tranche avec les cheveux, la peau et les habits foncés ;
# un panneau de lattes brunes, essayé d'abord, se confondait avec elle.
vert = mat('mur', (.075, .36, .225), .7, bruit=(.052, .285, .175), bosse=.3, echelle=3.2, detail=9)
clair = mat('clair', (.90, .82, .69), .8, bruit=(.84, .75, .61), bosse=.16, echelle=3, detail=7)
chene = mat('chene', (.80, .58, .36), .5, bruit=(.60, .39, .21), bosse=.18, echelle=9, detail=8, etire=(9, 9, .55))
chene_h = mat('chene_h', (.74, .50, .29), .45, bruit=(.58, .36, .19), bosse=.12, echelle=9, detail=8, etire=(.55, 9, 9))
fonce = mat('fond', (.20, .12, .065), .8)
laiton = mat('laiton', (.88, .58, .24), .2, 1.0)
P = .80
boite(0, .06, 1.2, 9, .1, 4, vert)
boite(0, -.02, 1.2, 2 * P, .05, 4, clair, .004)
for s in (-1, 1): boite(s * (P + .010), -.03, 1.2, .016, .07, 4, laiton, .002)
# barre en laiton et ses pattes
tube((-4, -.34, RAIL), (4, -.34, RAIL), .0115, laiton)
for x in (-2.2, -.6, .6, 2.2):
    tube((x, .02, RAIL), (x, -.34, RAIL), .007, laiton); tube((x, .012, RAIL), (x, -.002, RAIL), .03, laiton)
# meuble bas en chêne, posé contre le mur ; dessus à 82 % de la hauteur
Z = HAUT - .885 * VUE
boite(0, -.2, Z - .02, 7, .46, .035, chene_h, .006); boite(0, -.19, Z - .5, 7, .4, .9, chene_h)
for x in [i * .62 - 3.1 for i in range(11)]: boite(x, -.394, Z - .5, .006, .01, .9, fonce)
# piles de vêtements pliés
def tissu(c): return mat('t', c, .95, bosse=.5, echelle=70, detail=3)
T = {k: tissu(v) for k, v in dict(ecru=(.66, .56, .40), garance=(.36, .045, .03), indigo=(.035, .07, .19), gaude=(.58, .30, .035), sauge=(.17, .26, .13), blanc=(.72, .69, .62), noix=(.18, .085, .035), terre=(.42, .13, .06)).items()}
def pile(x, noms, l=.29):
    z = Z
    for n in noms:
        h = random.uniform(.034, .05); boite(x + random.uniform(-.008, .008), -.2 + random.uniform(-.01, .01), z + h / 2, l * random.uniform(.94, 1.03), .27, h, T[n], h * .46, random.uniform(-.035, .035)); z += h * .97
pile(-1.62, ['indigo', 'ecru', 'noix', 'sauge']); pile(-1.2, ['blanc', 'garance', 'ecru']); pile(-.86, ['sauge', 'indigo'], .25)
pile(.88, ['terre', 'ecru', 'indigo'], .27); pile(1.62, ['ecru', 'gaude', 'indigo', 'blanc'])
# vases
def vase(x, profil, m):
    me = bpy.data.meshes.new('v'); n = 64; v = [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z) for z, r in profil for i in range(n)]
    f = [(a * n + i, a * n + (i + 1) % n, (a + 1) * n + (i + 1) % n, (a + 1) * n + i) for a in range(len(profil) - 1) for i in range(n)]
    me.from_pydata(v, [], f); o = bpy.data.objects.new('v', me); C.objects.link(o); o.location = (x, -.21, Z); me.materials.append(m); me.shade_smooth()
    d = o.modifiers.new('s', 'SUBSURF'); d.render_levels = 2
argile = mat('argile', (.50, .20, .10), .8, bosse=.2, echelle=30); creme = mat('creme', (.74, .66, .52), .55, bosse=.1, echelle=24)
vase(1.24, [(0, .001), (0, .05), (.03, .078), (.09, .092), (.15, .07), (.19, .036), (.22, .034), (.235, .045)], argile)
vase(1.40, [(0, .001), (0, .04), (.02, .052), (.07, .055), (.11, .04), (.13, .035)], creme)
vase(-2.0, [(0, .001), (0, .05), (.05, .085), (.13, .08), (.2, .04), (.27, .03), (.28, .04)], creme)
# branches sèches dans le grand vase
for i in range(16):
    a, h = random.uniform(-.5, .5), random.uniform(.2, .36); b = random.uniform(-.25, .25)
    p0 = Vector((1.24, -.21, Z + .2)); p1 = p0 + Vector((a * .22, b * .2, h)); tube(p0, p1, .0014, chene)
    for k in range(9):
        t = .45 + .06 * k; q = p0.lerp(p1, min(1, t)); bpy.ops.mesh.primitive_uv_sphere_add(radius=random.uniform(.006, .012), location=q + Vector((random.uniform(-.014, .014), random.uniform(-.014, .014), 0)), segments=12, ring_count=8); bpy.context.object.data.materials.append(T['ecru'] if i % 3 else T['gaude'])
# lumière : large et chaude sur le panneau, un spot par vêtement sur les côtés
for x in (-1.98, -1.5, -1.08, 1.08, 1.5, 1.98): spot(x, -1.0, 2.95, (x, -.02, 1.42), 135, 34, taille=.12, flou=.8)
spot(0, -2.0, 2.95, (0, 0, 1.36), 470, 64, couleur=(1, .87, .70), taille=.35, flou=1)
for s in (-1, 1):   # filet de lumière le long du panneau
    d = bpy.data.lights.new('f', 'AREA'); d.shape = 'RECTANGLE'; d.size = .012; d.size_y = 3; d.energy = 7; d.color = (1, .72, .42)
    o = bpy.data.objects.new('f', d); C.objects.link(o); o.location = (s * (P + .035), -.05, 1.2); o.rotation_euler = (math.radians(90), 0, math.radians(s * 62)); o.visible_camera = False
d = bpy.data.lights.new('a', 'AREA'); d.size = 5; d.size_y = 2; d.shape = 'RECTANGLE'; d.energy = 30; d.color = (.97, .97, 1); o = bpy.data.objects.new('a', d); C.objects.link(o); o.location = (0, -4.4, 2.6); o.rotation_euler = (math.radians(66), 0, 0)
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.75, .86, .82, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .10
D = 3.3; cam = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', cam); C.objects.link(o); o.location = (0, -.34 - D, HAUT - VUE / 2); o.rotation_euler = (math.radians(90), 0, 0)
cam.sensor_fit = 'VERTICAL'; cam.angle_y = 2 * math.atan(VUE / 2 / D); S.camera = o
R = S.render; R.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = SPP; S.cycles.use_adaptive_sampling = True; S.cycles.adaptive_threshold = .025; S.cycles.use_denoising = True; S.cycles.denoiser = 'OPENIMAGEDENOISE'; S.cycles.max_bounces = 6
R.resolution_x, R.resolution_y, R.resolution_percentage = L, H, 100; R.image_settings.file_format = 'PNG'; R.filepath = SORTIE
S.view_settings.view_transform = 'AgX'
try: S.view_settings.look = 'AgX - Punchy'
except Exception as e: print('look', e)
S.view_settings.exposure = .55
bpy.ops.render.render(write_still=True)
