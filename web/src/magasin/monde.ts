// Le magasin 3D, image par image : le décor (lumière calculée d'avance), l'avatar, les vêtements, la caméra qui le suit.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { GRADES } from "../lib/grades";
import type { Grade } from "../lib/types";
import { articlesDe, type Article } from "./articles";
import { chemin, devantVetement, ecart, glisser, type RayonPlan, type Sol } from "./chemin";
import { dessinerRue, Ecran, etiquette } from "./dessins";
import { cintre, gonfler, NOEUD } from "./habits";
import { PLAN } from "./plan";

/** la lumière enregistrée est divisée par cette valeur (scripts/magasin-3d.py) */
const LUMIERE = 6;
const COULEURS: Record<string, [number, number, number]> = {
  sol: [0.6, 0.585, 0.56], creme: [0.8, 0.75, 0.66], vert: [0.018, 0.118, 0.072], chene: [1, 1, 1], noir: [0.02, 0.021, 0.02], laiton: [0.95, 0.62, 0.27], tapis: [0.03, 0.17, 0.105], terre: [0.4, 0.16, 0.08],
  feuille: [0.045, 0.16, 0.06], ecru: [0.66, 0.56, 0.4], garance: [0.36, 0.045, 0.03], indigo: [0.035, 0.07, 0.19], gaude: [0.58, 0.3, 0.035], sauge: [0.17, 0.26, 0.13], blanc: [0.72, 0.69, 0.62], ardoise: [0.09, 0.1, 0.11], noix: [0.18, 0.085, 0.035],
};
const VITESSE = 1.45;
const YEUX = 1.42;
const DEPART = { x: -0.5, z: -2.7, cap: Math.PI };

export type Main = "D" | "G";
interface Piece {
  a: Article;
  rayon: RayonPlan;
  place: [number, number, number, number];
  groupe: THREE.Group;
  main: Main | null;
  /** 0 : sur son cintre, 1 : dans la main */
  pris: number;
  /** tiré en avant quand son étiquette est ouverte */
  avance: number;
  balance: number;
  elan: number;
}
export interface Etat {
  /** vêtement dont l'étiquette est ouverte */
  proche: string | null;
  mains: { D: string | null; G: string | null };
  rayon: string | null;
  marche: boolean;
}

const charger = <T>(p: Promise<T>, fini: () => void) => p.then((x) => (fini(), x));
const image = (src: string) =>
  new Promise<HTMLImageElement>((ok, non) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => non(new Error(src));
    i.src = src;
  });

export class Magasin {
  readonly articles = new Map<string, Article>();
  /** commandes : -1 à 1. `avance` et `tourne` viennent du clavier, d'une manette ou, plus tard, du téléphone. */
  readonly commande = { x: 0, y: 0, vite: false };
  onEtat: (e: Etat) => void = () => undefined;
  readonly mesure = { images: 0, duree: 0, reflet: true, densite: 1 };

  private rendu: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.08, 60);
  private pieces: Piece[] = [];
  private notes = new Map<Grade, THREE.Material>();
  private ecran = new Ecran();
  private reflet: Reflector | null = null;
  private sol: THREE.Mesh | null = null;
  private soleil = new THREE.DirectionalLight(0xfff2e2, 1.5);
  private avatar = new THREE.Group();
  private mixeur!: THREE.AnimationMixer;
  private gestes!: Record<"attente" | "marche" | "tenirR" | "tenirL", THREE.AnimationAction>;
  private os!: Record<Main, THREE.Object3D>;
  private pos: Sol = { x: DEPART.x, z: DEPART.z };
  private cap = DEPART.cap;
  private vitesse = 0;
  private route: Sol[] = [];
  private auBout: number | null = null;
  private vise: string | null = null;
  /** il présente les deux vêtements à la caméra */
  private montre = false;
  private ouvert: string | null = null;
  private vue = { cap: DEPART.cap, haut: 0.16, recul: 3.4, libre: 0, face: 0 };
  private oeil = new THREE.Vector3();
  private temps = 0;
  private signature = "";
  private repere: THREE.Mesh;

  static async ouvrir(toile: HTMLCanvasElement, progres: (part: number) => void): Promise<Magasin> {
    await document.fonts.load('700 100px "IBM Plex Sans"');
    const m = new Magasin(toile);
    const types = PLAN.rayons.map((r) => articlesDe(r.type));
    const photos = [...new Set(types.flat().map((a) => a.photo))];
    let [faits, total] = [0, photos.length + 9];
    const fini = () => progres(++faits / total);
    const gltf = new GLTFLoader();
    const [salle, avatar, lumiere, beton, chene, corps, corpsR, tete, teteR, ...habits] = await Promise.all([
      charger(gltf.loadAsync("/magasin/magasin.glb"), fini),
      charger(gltf.loadAsync("/magasin/avatar.glb"), fini),
      ...["lumiere", "beton", "chene", "avatar-corps", "avatar-corps-relief", "avatar-tete", "avatar-tete-relief"].map((n) => charger(image(`/magasin/${n}.webp`), fini)),
      ...photos.map((n) => charger(image(`/vetements/${n}.webp`), fini)),
    ] as const) as [Awaited<ReturnType<GLTFLoader["loadAsync"]>>, Awaited<ReturnType<GLTFLoader["loadAsync"]>>, ...HTMLImageElement[]];
    m.poserSalle(salle.scene, { lumiere, beton, chene });
    m.poserAvatar(avatar, { corps, corpsR, tete, teteR });
    m.poserVetements(types, new Map(photos.map((n, i) => [n, habits[i]])));
    m.taille();
    m.camera.position.set(0, 2, 0);
    m.chauffer();
    return m;
  }

  private constructor(private toile: HTMLCanvasElement) {
    this.rendu = new THREE.WebGLRenderer({ canvas: toile, antialias: true, powerPreference: "high-performance" });
    this.rendu.toneMapping = THREE.ACESFilmicToneMapping;
    this.rendu.toneMappingExposure = 0.6;
    this.rendu.shadowMap.enabled = true;
    this.rendu.shadowMap.type = THREE.PCFShadowMap;
    this.scene.background = new THREE.Color(0xdfeaf0);
    // lumière des seuls objets qui bougent : le décor porte déjà la sienne
    this.scene.add(new THREE.HemisphereLight(0xfff6ea, 0x9a8f80, 1.9), this.soleil, this.soleil.target);
    const appoint = new THREE.DirectionalLight(0xdfeaff, 0.8);
    appoint.position.set(-3, 3, 6);
    this.scene.add(appoint);
    this.soleil.castShadow = true;
    this.soleil.shadow.mapSize.set(1024, 1024);
    this.soleil.shadow.radius = 7;
    this.soleil.shadow.bias = -0.0004;
    Object.assign(this.soleil.shadow.camera, { left: -1.4, right: 1.4, top: 1.4, bottom: -1.4, near: 0.5, far: 6 });
    this.repere = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.22, 40), new THREE.MeshBasicMaterial({ color: 0x4fe39a, transparent: true, opacity: 0, depthWrite: false }));
    this.repere.rotation.x = -Math.PI / 2;
    this.scene.add(this.repere);
  }

  private poserSalle(salle: THREE.Group, t: Record<"lumiere" | "beton" | "chene", HTMLImageElement>) {
    const texture = (i: HTMLImageElement, tours: number) => {
      const x = new THREE.Texture(i);
      x.colorSpace = THREE.SRGBColorSpace;
      x.wrapS = x.wrapT = THREE.RepeatWrapping;
      x.repeat.setScalar(tours);
      x.anisotropy = 8;
      x.needsUpdate = true;
      return x;
    };
    const lumiere = texture(t.lumiere, 1);
    lumiere.flipY = false;
    lumiere.channel = 1;
    const [beton, chene] = [texture(t.beton, 0.42), texture(t.chene, 0.9)];
    const mats = new Map<string, THREE.Material>();
    salle.updateMatrixWorld(true);
    salle.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const nom = (o.material as THREE.Material).name;
      if (!mats.has(nom)) {
        const c = COULEURS[nom];
        mats.set(
          nom,
          nom === "led" || nom === "enseigne"
            ? new THREE.MeshBasicMaterial({ color: new THREE.Color(nom === "led" ? 6 : 3.4, nom === "led" ? 5.6 : 3.4, nom === "led" ? 5 : 3.2) })
            : nom === "ecran"
              ? new THREE.MeshBasicMaterial({ map: this.ecran.texture, toneMapped: false })
              : nom === "plafond"
                ? new THREE.MeshBasicMaterial({ color: 0x101211 })
                : new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), map: nom === "sol" ? beton : nom === "chene" ? chene : null, lightMap: lumiere, lightMapIntensity: Math.PI * LUMIERE, side: nom === "feuille" ? THREE.DoubleSide : THREE.FrontSide }),
        );
      }
      o.material = mats.get(nom)!;
      o.matrixAutoUpdate = false;
      if (nom === "sol") this.sol = o;
    });
    this.scene.add(salle);
    if (this.sol) this.cirer(this.sol);
    // l'ombre de l'avatar se pose par-dessus le sol déjà éclairé
    const ombre = new THREE.Mesh(new THREE.PlaneGeometry(PLAN.largeur, PLAN.longueur), new THREE.ShadowMaterial({ opacity: 0.42, depthWrite: false }));
    ombre.rotation.x = -Math.PI / 2;
    ombre.position.set(0, 0.016, -PLAN.longueur / 2);
    ombre.receiveShadow = true;
    this.scene.add(ombre);
    // dehors, derrière la vitrine : une rue floue, dessinée toute petite puis agrandie, et son trottoir
    const rue = new THREE.Mesh(new THREE.PlaneGeometry(44, 11), new THREE.MeshBasicMaterial({ map: dessinerRue(), toneMapped: false }));
    rue.position.set(0, 4.9, 12);
    rue.rotation.y = Math.PI;
    const trottoir = new THREE.Mesh(new THREE.PlaneGeometry(44, 12), new THREE.MeshBasicMaterial({ color: 0xb9b3a8, toneMapped: false }));
    trottoir.rotation.x = -Math.PI / 2;
    trottoir.position.set(0, -0.02, 6);
    this.scene.add(rue, trottoir);
  }

  /** Sol ciré : le magasin s'y reflète, flou et léger, plus fort quand on regarde au loin. */
  private cirer(sol: THREE.Mesh) {
    const r = new Reflector(new THREE.PlaneGeometry(PLAN.largeur, PLAN.longueur), { textureWidth: 512, textureHeight: 512, clipBias: 0.002, multisample: 0 });
    r.rotation.x = -Math.PI / 2;
    r.position.set(0, 0, -PLAN.longueur / 2);
    r.updateMatrixWorld(true);
    const cible = r.getRenderTarget();
    cible.texture.generateMipmaps = true;
    cible.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.reflet = r;
    const uniformes = { tReflet: { value: cible.texture }, mReflet: (r.material as THREE.ShaderMaterial).uniforms.textureMatrix, force: { value: 1 } };
    const m = sol.material as THREE.MeshBasicMaterial;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniformes);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform mat4 mReflet;varying vec4 vReflet;varying vec3 vMonde;").replace("#include <project_vertex>", "#include <project_vertex>\nvec4 mondeSol=modelMatrix*vec4(transformed,1.);vMonde=mondeSol.xyz;vReflet=mReflet*vec4(mondeSol.x,-mondeSol.z-9.,0.,1.);");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D tReflet;uniform float force;varying vec4 vReflet;varying vec3 vMonde;")
        .replace("#include <opaque_fragment>", "vec2 ur=vReflet.xy/vReflet.w;vec3 rf=vec3(0.);for(int i=0;i<4;i++){float a=float(i)*1.5708+.6;rf+=texture2D(tReflet,ur+vec2(cos(a),sin(a))*.0045,2.2).rgb*.25;}\nfloat rasant=1.-normalize(cameraPosition-vMonde).y;outgoingLight=mix(outgoingLight,min(rf,vec3(3.)),force*(.07+.42*pow(rasant,3.)));\n#include <opaque_fragment>");
    };
    (m as unknown as { force: { value: number } }).force = uniformes.force;
    this.eteindreReflet = () => {
      uniformes.force.value = 0;
      this.reflet = null;
      this.mesure.reflet = false;
    };
  }
  private eteindreReflet: () => void = () => undefined;

  private poserAvatar(g: { scene: THREE.Group; animations: THREE.AnimationClip[] }, t: Record<"corps" | "corpsR" | "tete" | "teteR", HTMLImageElement>) {
    const texture = (i: HTMLImageElement, couleur: boolean) => {
      const x = new THREE.Texture(i);
      if (couleur) x.colorSpace = THREE.SRGBColorSpace;
      x.flipY = false;
      x.anisotropy = 4;
      x.needsUpdate = true;
      return x;
    };
    g.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const tete = /head/.test((o.material as THREE.Material).name);
      o.material = new THREE.MeshStandardMaterial({ map: texture(tete ? t.tete : t.corps, true), normalMap: texture(tete ? t.teteR : t.corpsR, false), roughness: tete ? 0.62 : 0.85, metalness: 0 });
      o.castShadow = true;
      o.frustumCulled = false;
    });
    this.avatar.add(g.scene);
    this.scene.add(this.avatar);
    this.mixeur = new THREE.AnimationMixer(g.scene);
    const clip = (nom: string, filtre?: RegExp) => {
      const c = g.animations.find((x) => x.name === nom);
      if (!c) throw new Error(`animation absente : ${nom}`);
      if (filtre) c.tracks = c.tracks.filter((p) => filtre.test(p.name) && p.name.endsWith("quaternion"));
      const a = this.mixeur.clipAction(c);
      a.play();
      return a;
    };
    const bras = (c: string) => new RegExp(`_${c}_(UpperArm|Forearm|Hand|Finger)`);
    this.gestes = { attente: clip("attente"), marche: clip("marche"), tenirR: clip("tenirR", bras("R")), tenirL: clip("tenirL", bras("L")) };
    const main = (c: string) => {
      const o = g.scene.getObjectByName(`Bip01_${c}_Finger1`);
      if (!o) throw new Error("main introuvable");
      return o;
    };
    this.os = { D: main("R"), G: main("L") };
  }

  private poserVetements(types: Article[][], photos: Map<string, HTMLImageElement>) {
    for (const g of GRADES) this.notes.set(g, new THREE.MeshBasicMaterial({ map: etiquette(g), alphaTest: 0.5, color: 0xf2efe8 }));
    const [acier, bois, fil] = [new THREE.MeshStandardMaterial({ color: 0xb9b4a6, metalness: 0.85, roughness: 0.35 }), new THREE.MeshStandardMaterial({ color: 0xb98250, roughness: 0.6 }), new THREE.MeshBasicMaterial({ color: 0xcbbf9f })];
    const matieres = new Map<string, THREE.Material>();
    PLAN.rayons.forEach((rayon, i) => {
      const k = rayon.haut / 320;
      const pinces = types[i][0].pinces;
      // de A à E en lisant de gauche à droite, sur les deux murs
      const places = rayon.vers > 0.1 && rayon.vers < 3 ? [...rayon.places].reverse() : rayon.places;
      const support = cintre(pinces, rayon.haut);
      const carte = new THREE.PlaneGeometry(0.128, 0.192);
      const ficelle = new THREE.PlaneGeometry(0.004, 0.09);
      const formes = new Map<string, THREE.BufferGeometry>();
      types[i].forEach((a, j) => {
        this.articles.set(a.ean, a);
        const photo = photos.get(a.photo)!;
        if (!formes.has(a.photo)) formes.set(a.photo, gonfler(photo, a.category, rayon.haut));
        if (!matieres.has(a.photo)) {
          const x = new THREE.Texture(photo);
          x.colorSpace = THREE.SRGBColorSpace;
          x.anisotropy = 8;
          x.needsUpdate = true;
          matieres.set(a.photo, new THREE.MeshStandardMaterial({ map: x, alphaTest: 0.5, alphaToCoverage: true, roughness: 0.95, metalness: 0 }));
        }
        const groupe = new THREE.Group();
        const tissu = new THREE.Mesh(formes.get(a.photo)!, matieres.get(a.photo)!);
        // l'étiquette pend au crochet, devant le vêtement
        const y = -(pinces ? NOEUD.pinces : NOEUD.cintre) * rayon.haut;
        const e = new THREE.Mesh(carte, this.notes.get(a.grade)!);
        e.position.set(0.045, y - 0.13, 0.085);
        e.rotation.set(-0.06, 0, -0.1);
        const f = new THREE.Mesh(ficelle, fil);
        f.position.set(0.03, y - 0.005, 0.082);
        f.rotation.z = -0.25;
        groupe.add(tissu, new THREE.Mesh(support.acier, acier), new THREE.Mesh(support.bois, bois), e, f);
        Object.assign(groupe.userData, { ean: a.ean, carte: e, tissu });
        const place = places[j];
        const p: Piece = { a, rayon, place: [place[0], place[1] + 2 * k, place[2], place[3]], groupe, main: null, pris: 0, avance: 0, balance: 0, elan: 0 };
        groupe.position.set(p.place[0], p.place[1], p.place[2]);
        groupe.rotation.y = p.place[3];
        this.pieces.push(p);
        this.scene.add(groupe);
      });
    });
  }

  /** Tout envoyer à la carte graphique avant d'ouvrir, même ce qui n'est pas encore à l'image : sinon les premiers pas saccadent. */
  private chauffer() {
    const caches: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (o.frustumCulled) caches.push(o);
      o.frustumCulled = false;
    });
    for (let i = 0; i < 3; i++) this.image(0);
    caches.forEach((o) => (o.frustumCulled = true));
    const gl = this.rendu.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); // attend que ce soit fini
  }

  /** À appeler quand la fenêtre change de taille. */
  taille() {
    const { clientWidth: l, clientHeight: h } = this.toile;
    if (!l || !h) return;
    this.mesure.densite = Math.min(this.mesure.densite === 1 ? 2 : this.mesure.densite, window.devicePixelRatio, 2);
    this.rendu.setPixelRatio(this.mesure.densite);
    this.rendu.setSize(l, h, false);
    this.camera.aspect = l / h;
    this.camera.fov = l < h ? 68 : 50;
    this.camera.updateProjectionMatrix();
    const [rl, rh] = [Math.max(256, Math.round((l * this.mesure.densite) / 2.5)), Math.max(256, Math.round((h * this.mesure.densite) / 2.5))];
    this.reflet?.getRenderTarget().setSize(rl, rh);
  }

  // ── commandes ─────────────────────────────────────────────────────────────────────────────────────────────────────
  allerRayon(type: string) {
    const r = PLAN.rayons.find((x) => x.type === type);
    if (r) this.aller({ x: r.devant[0], z: r.devant[1] }, r.vers, null);
  }
  allerVetement(ean: string) {
    const p = this.pieces.find((x) => x.a.ean === ean);
    if (!p || p.main) return;
    const ici = devantVetement(PLAN, p.rayon, p.place);
    this.aller(ici, Math.atan2(p.place[0] - ici.x, p.place[2] - ici.z), ean);
  }
  private aller(but: Sol, cap: number | null, ean: string | null) {
    this.route = chemin(PLAN, this.pos, but);
    this.auBout = cap;
    this.vise = ean;
    this.vue.libre = 0;
    const fin = this.route[this.route.length - 1] ?? but;
    this.repere.position.set(fin.x, 0.02, fin.z);
    (this.repere.material as THREE.MeshBasicMaterial).opacity = 0.9;
  }
  /** Clic à l'écran (de -1 à 1) : sur un vêtement on y va, sur le sol aussi. */
  cliquer(x: number, y: number) {
    const rayon = new THREE.Raycaster();
    rayon.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const touche = rayon.intersectObjects(this.pieces.filter((p) => !p.main).map((p) => p.groupe), true)[0];
    const sol = rayon.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    if (touche) {
      let o: THREE.Object3D | null = touche.object;
      while (o && !o.userData.ean) o = o.parent;
      if (o) return this.allerVetement(o.userData.ean as string);
    }
    if (sol && Math.abs(sol.x) < PLAN.largeur / 2 && sol.z < 0 && sol.z > -PLAN.longueur) this.aller({ x: sol.x, z: sol.z }, null, null);
  }
  /** Tourner la tête : la souris glisse, en part de l'écran. */
  regarder(dx: number, dy: number) {
    this.vue.cap -= dx * 4.2;
    this.vue.haut = Math.min(1.1, Math.max(-0.22, this.vue.haut + dy * 2.4));
    this.vue.libre = 2.5;
  }
  zoomer(d: number) {
    this.vue.recul = Math.min(5.2, Math.max(1.7, this.vue.recul * (1 + d)));
  }
  /** Prend le vêtement dont l'étiquette est ouverte : main droite d'abord, puis main gauche. */
  prendre(): boolean {
    const p = this.pieces.find((x) => x.a.ean === this.proche());
    const mains = this.mains();
    const main = !mains.D ? "D" : !mains.G ? "G" : null;
    if (!p || !main) return false;
    p.main = main;
    this.vise = null;
    // les deux mains pleines : il se tourne vers l'allée et la caméra passe devant lui, le rayon dans le dos
    if (this.mains().D && this.mains().G) {
      this.route = [];
      this.auBout = p.rayon.vers + Math.PI;
      this.montre = true;
      this.vue.libre = 0;
    }
    return true;
  }
  poser(main: Main) {
    const p = this.pieces.find((x) => x.main === main);
    if (p) p.main = null;
  }
  mains(): Etat["mains"] {
    const de = (m: Main) => this.pieces.find((p) => p.main === m)?.a.ean ?? null;
    return { D: de("D"), G: de("G") };
  }

  /** Le vêtement à portée, dans la direction du regard. */
  private proche(): string | null {
    let [mieux, bas]: [string | null, number] = [null, 1.75];
    for (const p of this.pieces) {
      if (p.main || p.pris > 0.02) continue;
      const [dx, dz] = [p.place[0] - this.pos.x, p.place[2] - this.pos.z];
      const d = Math.hypot(dx, dz);
      const e = ecart(this.cap, Math.atan2(dx, dz));
      const a = Math.abs(e);
      if (d > 1.9 || a > 1.1) continue;
      // à égalité, celui de droite : l'avatar est à gauche de l'image et cache un peu l'autre
      const c = d + a * 0.9 + (e > 0 ? 0.12 : 0) - (p.a.ean === this.vise ? 1 : 0);
      if (c < bas) [mieux, bas] = [p.a.ean, c];
    }
    return mieux;
  }

  /** La note relue dans la base remplace celle du code, aussi sur l'étiquette suspendue. */
  noter(ean: string, grade: Grade, eco_cost: number, climate_kg: number) {
    const p = this.pieces.find((x) => x.a.ean === ean);
    if (!p) return;
    Object.assign(p.a, { grade, eco_cost, climate_kg });
    (p.groupe.userData.carte as THREE.Mesh).material = this.notes.get(grade)!;
  }

  /** Le bas d'un vêtement à l'écran (0 à 1), là où s'accroche son étiquette ; null s'il est hors de l'image. */
  place(ean: string): { x: number; y: number } | null {
    const p = this.pieces.find((x) => x.a.ean === ean);
    if (!p) return null;
    const v = new THREE.Vector3(0, -0.98 * p.rayon.haut, 0).applyMatrix4(p.groupe.matrixWorld).project(this.camera);
    return v.z > 1 || Math.abs(v.x) > 1.05 || v.y > 1.05 || v.y < -1.6 ? null : { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }
  /** Pour les essais automatiques. */
  ou(): { x: number; z: number; cap: number; route: number } {
    return { ...this.pos, cap: this.cap, route: this.route.length };
  }

  // ── une image ─────────────────────────────────────────────────────────────────────────────────────────────────────
  image(dt: number) {
    const debut = performance.now();
    this.avancer(dt);
    this.ecran.image(this.temps);
    // la première image calcule l'ombre, dont le reflet a besoin
    if (this.reflet && this.sol && this.mesure.images) {
      this.sol.visible = false;
      this.reflet.onBeforeRender(this.rendu, this.scene, this.camera, undefined as never, undefined as never, undefined as never);
      this.sol.visible = true;
    }
    this.rendu.render(this.scene, this.camera);
    this.mesure.images++;
    this.mesure.duree += (performance.now() - debut - this.mesure.duree) * 0.05;
  }

  /** Le temps passe, sans dessiner. */
  avancer(dt: number) {
    this.temps += dt;
    this.marcher(dt);
    this.animer(dt);
    this.porter(dt);
    this.filmer(dt);
    const r = this.repere.material as THREE.MeshBasicMaterial;
    r.opacity = this.route.length ? 0.55 + 0.3 * Math.sin(this.temps * 6) : Math.max(0, r.opacity - dt * 3);
    this.repere.visible = r.opacity > 0.01;
    this.ouvert = this.proche();
    const e: Etat = { proche: this.ouvert, mains: this.mains(), rayon: this.rayonIci(), marche: this.vitesse > 0.2 };
    const signature = JSON.stringify(e);
    if (signature !== this.signature) {
      this.signature = signature;
      this.onEtat(e);
    }
  }

  private rayonIci(): string | null {
    const r = PLAN.rayons.map((x) => ({ x, d: Math.hypot(x.devant[0] - this.pos.x, (x.devant[1] - this.pos.z) * (x.type === "Veste" ? 1 : 0.7)) })).sort((a, b) => a.d - b.d)[0];
    return r.d < 1.9 ? r.x.type : null;
  }

  private marcher(dt: number) {
    const { x, y, vite } = this.commande;
    const force = Math.min(1, Math.hypot(x, y));
    let voulue = 0;
    if (force > 0.12) {
      this.route = [];
      this.vise = null;
      this.auBout = null;
      const but = this.vue.cap + Math.atan2(-x, y);
      this.cap += ecart(this.cap, but) * Math.min(1, dt * 9);
      voulue = VITESSE * force * (vite ? 1.75 : 1);
      // la caméra revient doucement derrière l'avatar
      if (this.vue.libre <= 0) this.vue.cap += ecart(this.vue.cap, this.cap) * Math.min(1, dt * 1.5);
    } else if (this.route.length) {
      const q = this.route[0];
      const d = Math.hypot(q.x - this.pos.x, q.z - this.pos.z);
      if (d < (this.route.length > 1 ? 0.18 : 0.05)) this.route.shift();
      else {
        const e = ecart(this.cap, Math.atan2(q.x - this.pos.x, q.z - this.pos.z));
        this.cap += e * Math.min(1, dt * 8);
        const reste = this.route.length > 1 ? 9 : d;
        voulue = Math.min(VITESSE * 1.5, 0.35 + reste * 2.2) * Math.max(0.15, Math.cos(Math.min(1.4, Math.abs(e))));
      }
      if (this.vue.libre <= 0) this.vue.cap += ecart(this.vue.cap, this.cap) * Math.min(1, dt * 2.2);
    } else if (this.auBout !== null) {
      const e = ecart(this.cap, this.auBout);
      this.cap += e * Math.min(1, dt * 7);
      const biais = this.auBout + 0.42;
      if (this.vue.libre <= 0 && !this.montre) this.vue.cap += ecart(this.vue.cap, biais) * Math.min(1, dt * 2.6);
      if (Math.abs(e) < 0.02 && (this.montre || Math.abs(ecart(this.vue.cap, biais)) < 0.03)) this.auBout = null;
    }
    this.vue.libre = Math.max(0, this.vue.libre - dt);
    this.vitesse += (voulue - this.vitesse) * Math.min(1, dt * 9);
    if (this.vitesse > 0.02) {
      const suite = this.route.length ? this.route[0] : null;
      const pas = this.vitesse * dt;
      // sur un chemin, on vise le point suivant ; à la main, on suit le regard et on glisse le long des meubles
      const d = suite ? Math.hypot(suite.x - this.pos.x, suite.z - this.pos.z) : 0;
      const v = suite && d > 0 ? { x: ((suite.x - this.pos.x) / d) * Math.min(pas, d), z: ((suite.z - this.pos.z) / d) * Math.min(pas, d) } : { x: Math.sin(this.cap) * pas, z: Math.cos(this.cap) * pas };
      this.pos = suite ? { x: this.pos.x + v.x, z: this.pos.z + v.z } : glisser(PLAN, this.pos, v);
    }
    this.avatar.position.set(this.pos.x, 0, this.pos.z);
    this.avatar.rotation.y = this.cap;
    this.soleil.position.set(this.pos.x + 0.5, 4, this.pos.z + 0.7);
    this.soleil.target.position.set(this.pos.x, 0, this.pos.z);
  }

  private animer(dt: number) {
    const m = Math.min(1, this.vitesse / 0.9);
    const { attente, marche, tenirR, tenirL } = this.gestes;
    attente.setEffectiveWeight(1 - m);
    marche.setEffectiveWeight(m);
    marche.timeScale = Math.max(0.5, this.vitesse / 1.4);
    for (const [g, main] of [[tenirR, "D"], [tenirL, "G"]] as const) {
      // le bras se lève quand le vêtement arrive ; un poids énorme efface le balancement de la marche
      const t = Math.min(0.985, Math.max(0, ...this.pieces.filter((p) => p.main === main || (p.pris > 0 && p.groupe.userData.main === main)).map((p) => Math.min(1, p.pris * 1.4))));
      g.setEffectiveWeight(t / (1 - t));
    }
    this.mixeur.update(dt);
  }

  private porter(dt: number) {
    this.avatar.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    for (const p of this.pieces) {
      if (p.main) p.groupe.userData.main = p.main;
      const but = p.main ? 1 : 0;
      const tire = p.a.ean === this.ouvert ? 1 : 0;
      if (p.pris === but && !but && Math.abs(p.avance - tire) < 0.002) continue;
      p.avance += (tire - p.avance) * Math.min(1, dt * 7);
      // sur son cintre, son ombre est déjà dans la lumière calculée
      (p.groupe.userData.tissu as THREE.Mesh).castShadow = p.pris > 0.1;
      p.pris = Math.min(1, Math.max(0, p.pris + Math.sign(but - p.pris) * Math.min(Math.abs(but - p.pris), dt * 1.7)));
      const t = p.pris * p.pris * (3 - 2 * p.pris);
      // le haut du crochet passe dans le poing fermé
      if (p.groupe.userData.main) this.os[p.groupe.userData.main as Main].getWorldPosition(v);
      v.y -= 0.035;
      const avant = p.groupe.position.clone();
      p.groupe.position.set(p.place[0] + Math.sin(p.place[3]) * 0.13 * p.avance, p.place[1], p.place[2] + Math.cos(p.place[3]) * 0.13 * p.avance).lerp(v, t);
      p.groupe.scale.setScalar(1 + 0.05 * p.avance * (1 - t));
      p.groupe.position.y += Math.sin(Math.PI * t) * 0.12;
      const cote = p.groupe.userData.main === "D" ? 1 : -1;
      p.groupe.rotation.y = p.place[3] + ecart(p.place[3], this.cap - cote * 0.16) * t;
      // balancement : le bas du vêtement reste en arrière quand on démarre
      const pousse = dt > 0 ? ((p.groupe.position.x - avant.x) * Math.sin(this.cap) + (p.groupe.position.z - avant.z) * Math.cos(this.cap)) / dt : 0;
      p.elan += (-(p.balance - pousse * 0.1) * 40 - p.elan * 6) * Math.min(0.05, dt);
      p.balance += p.elan * dt;
      p.groupe.rotation.x = p.balance * t;
      if (p.pris === 0) p.groupe.rotation.x = p.balance = p.elan = 0;
    }
  }

  private filmer(dt: number) {
    const { D, G } = this.mains();
    // deux vêtements en main : la caméra reste devant, jusqu'à ce qu'il reparte ou qu'il en repose un
    if (!D || !G || this.route.length || this.vitesse > 0.1) this.montre = false;
    const devant = this.montre;
    this.vue.face += ((devant ? 1 : 0) - this.vue.face) * Math.min(1, dt * 3);
    if (devant && this.vue.libre <= 0) {
      const but = (this.auBout ?? this.cap) + Math.PI;
      this.vue.cap += ecart(this.vue.cap, but) * Math.min(1, dt * 2);
      this.vue.haut += (0.08 - this.vue.haut) * Math.min(1, dt * 2);
    }
    const { cap, haut, recul, face } = this.vue;
    // un peu décalé : l'avatar ne cache pas ce qu'il regarde
    const cote = 0.42 * (1 - face);
    const cible = new THREE.Vector3(this.pos.x - Math.cos(cap) * cote, YEUX - 0.2 * face, this.pos.z + Math.sin(cap) * cote);
    let r = (recul + (2.75 - recul) * face) * (this.camera.aspect < 1 ? 1.15 : 1);
    const dir = new THREE.Vector3(-Math.sin(cap) * Math.cos(haut), Math.sin(haut), -Math.cos(cap) * Math.cos(haut));
    for (let i = 0; i < 24; i++) {
      const [x, y, z] = [cible.x + dir.x * r, cible.y + dir.y * r, cible.z + dir.z * r];
      const dedans = Math.abs(x) < PLAN.largeur / 2 - 0.25 && z < -0.12 && z > 0.25 - PLAN.longueur && y < PLAN.hauteur - 0.45 && y > 0.25;
      // seul l'écran du centre est assez haut pour cacher la vue
      const [x0, z0, x1, z1] = PLAN.obstacles.find((o) => o[3] - o[1] < 0.35)!;
      let cache = false;
      for (let k = 1; k <= 12 && !cache; k++) {
        const [px, pz] = [cible.x + (dir.x * r * k) / 12, cible.z + (dir.z * r * k) / 12];
        cache = px > x0 - 0.15 && px < x1 + 0.15 && pz > z0 - 0.15 && pz < z1 + 0.15;
      }
      if (dedans && !cache) break;
      r *= 0.93;
    }
    const oeil = cible.clone().addScaledVector(dir, r);
    if (dt === 0) this.oeil.copy(oeil);
    else this.oeil.lerp(oeil, Math.min(1, dt * 7));
    this.camera.position.copy(this.oeil);
    this.camera.lookAt(cible.x, cible.y - 0.06, cible.z);
  }

  /** Appareil trop lent : le reflet du sol d'abord, puis la finesse de l'image. */
  alleger() {
    if (this.reflet) this.eteindreReflet();
    else if (this.mesure.densite > 1) {
      this.mesure.densite = Math.max(1.01, this.mesure.densite * 0.75);
      this.taille();
    }
  }

  fermer() {
    this.rendu.dispose();
    this.rendu.forceContextLoss();
  }
}
