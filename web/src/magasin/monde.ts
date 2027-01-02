// Le magasin 3D, image par image : le décor (lumière calculée d'avance), l'avatar, les vêtements, la caméra qui le suit.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { GRADES } from "../lib/grades";
import type { Grade } from "../lib/types";
import type { Allure, Page } from "./allure";
import { creer, type Apparence } from "./apparence";
import { articlesDe, type Article } from "./articles";
import { auPlusPres, chemin, ecart, glisser, type RayonPlan, type Sol } from "./chemin";
import { Corps } from "./corps";
import { dessinerRue, Ecran, etiquette } from "./dessins";
import { fichier, lireImage as image } from "./fichiers";
import { cintre, gonfler, NOEUD, TIGE } from "./habits";
import type { Geste, Main, Ordre } from "./parole";
import { PLAN } from "./plan";

/** la lumière enregistrée est divisée par cette valeur (scripts/magasin-3d.py) */
const LUMIERE = 6;
const COULEURS: Record<string, [number, number, number]> = {
  sol: [0.6, 0.585, 0.56], creme: [0.8, 0.75, 0.66], vert: [0.018, 0.118, 0.072], chene: [1, 1, 1], noir: [0.02, 0.021, 0.02], laiton: [0.95, 0.62, 0.27], tapis: [0.03, 0.17, 0.105], terre: [0.4, 0.16, 0.08],
  feuille: [0.045, 0.16, 0.06], ecru: [0.66, 0.56, 0.4], garance: [0.36, 0.045, 0.03], indigo: [0.035, 0.07, 0.19], gaude: [0.58, 0.3, 0.035], sauge: [0.17, 0.26, 0.13], blanc: [0.72, 0.69, 0.62], ardoise: [0.09, 0.1, 0.11], noix: [0.18, 0.085, 0.035],
};
const VITESSE = 1.45;
const YEUX = 1.42;
/** distance au portant quand il tend le bras */
const PRES = 0.43;
/** il nous accueille : face à nous, le magasin derrière lui */
const DEPART = { x: 0, z: -3.05, cap: 0 };

export type { Main };
type Tache = Generator<void, void, number>;
interface Piece {
  a: Article;
  rayon: RayonPlan;
  place: [number, number, number, number];
  groupe: THREE.Group;
  main: Main | null;
  /** tourné vers lui : 0 comme sur le portant, 1 comme dans la main */
  suite: number;
  /** écart à rattraper quand il change de place, pour ne jamais sauter */
  residu: THREE.Vector3;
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
  /** il décroche ou raccroche */
  occupe: boolean;
}

const charger = <T>(p: Promise<T>, fini: () => void) => p.then((x) => (fini(), x));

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
  /** suit la caméra : un visage ou un vêtement tourné vers nous n'est jamais dans l'ombre */
  private appoint = new THREE.DirectionalLight(0xfff4e8, 1.15);
  private corps!: Corps;
  private apparence!: Apparence;
  private sexe = "homme";
  private gltf!: GLTFLoader;
  private tour = 0;
  /** devant le miroir : on choisit son allure ; `x` et `y`, la place que prend le panneau, en points */
  private miroir: { page: Page; x: number; y: number } | null = null;
  private decale = { x: 0, y: 0 };
  /** ce qu'il a à faire, dans l'ordre ; `fini` est appelé à la fin (true) ou si un autre ordre le coupe (false) */
  private file: Tache[] = [];
  private fini: ((ok: boolean) => void) | null = null;
  /** il a la main sur un cintre : il va au bout de son geste */
  private occupe = false;
  /** il s'occupe d'un vêtement : son étiquette se ferme */
  private affaire = false;
  /** quelqu'un lui parle : il écoute */
  ecoute = false;
  private prise = new THREE.Vector3();
  private pos: Sol = { x: DEPART.x, z: DEPART.z };
  private cap = DEPART.cap;
  private vitesse = 0;
  private route: Sol[] = [];
  private auBout: number | null = null;
  private vise: string | null = null;
  /** il est tourné vers la caméra, qui se place devant lui */
  private montre = true;
  private ouvert: string | null = null;
  private pres = { y: YEUX, recul: 3.4 };
  private vue = { cap: DEPART.cap + Math.PI, haut: 0.08, recul: 3.4, libre: 0, face: 1 };
  private oeil = new THREE.Vector3();
  private temps = 0;
  private signature = "";
  private repere: THREE.Mesh;

  static async ouvrir(toile: HTMLCanvasElement, allure: Allure, progres: (part: number) => void): Promise<Magasin> {
    await document.fonts.load('700 100px "IBM Plex Sans"');
    const m = new Magasin(toile);
    const types = PLAN.rayons.map((r) => articlesDe(r.type));
    const photos = [...new Set(types.flat().map((a) => a.photo))];
    let [faits, total] = [0, photos.length + 7];
    const fini = () => progres(++faits / total);
    const gltf = new GLTFLoader();
    const [salle, guide, lumiere, beton, chene, ...habits] = await Promise.all([
      charger(gltf.loadAsync(fichier("magasin.glb")), fini),
      charger(creer(allure.sexe, gltf, image), fini),
      ...["lumiere", "beton", "chene"].map((n) => charger(image(fichier(`${n}.webp`)), fini)),
      ...photos.map((n) => charger(image(`/vetements/${n}.webp`), fini)),
    ] as const) as [Awaited<ReturnType<GLTFLoader["loadAsync"]>>, Awaited<ReturnType<typeof creer>>, ...HTMLImageElement[]];
    m.poserSalle(salle.scene, { lumiere, beton, chene });
    m.gltf = gltf;
    m.sexe = allure.sexe;
    m.apparence = guide.apparence;
    await charger(m.apparence.appliquer(allure), fini);
    m.corps = new Corps(guide.modele);
    m.scene.add(m.corps.groupe);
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
    this.scene.add(this.appoint, this.appoint.target);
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
        const p: Piece = { a, rayon, place: [place[0], place[1] + 2 * k, place[2], place[3]], groupe, main: null, suite: 0, residu: new THREE.Vector3(), avance: 0, balance: 0, elan: 0 };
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
  /** Fait ces ordres l'un après l'autre. Un nouvel ordre remplace les précédents, mais il finit toujours son geste. */
  executer(ordres: Ordre[], fini: ((ok: boolean) => void) | null = null) {
    this.interrompre();
    this.file.push(...ordres.map((o) => this.tache(o)));
    this.fini = fini;
  }
  private interrompre() {
    const { fini } = this;
    this.fini = null;
    this.file = this.occupe ? this.file.slice(0, 1) : [];
    this.route = [];
    this.auBout = null;
    if (!this.occupe) this.affaire = false;
    fini?.(false);
  }
  allerRayon(type: string) {
    this.executer([{ fais: "rayon", type }]);
  }
  allerVetement(ean: string) {
    this.executer([{ fais: "aller", ean }]);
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
    if (sol && Math.abs(sol.x) < PLAN.largeur / 2 && sol.z < 0 && sol.z > -PLAN.longueur) {
      this.executer([]);
      this.file.push(this.marcherA({ x: sol.x, z: sol.z }, null));
    }
  }

  // ── ce qu'il sait faire ───────────────────────────────────────────────────────────────────────────────────────────
  private piece(ean: string): Piece {
    const p = this.pieces.find((x) => x.a.ean === ean);
    if (!p) throw new Error(`vêtement inconnu : ${ean}`);
    return p;
  }
  private *tache(o: Ordre): Tache {
    if (o.fais === "rayon") {
      const r = PLAN.rayons.find((x) => x.type === o.type)!;
      yield* this.marcherA({ x: r.devant[0], z: r.devant[1] }, r.vers);
    } else if (o.fais === "aller") {
      const p = this.piece(o.ean);
      if (p.main) return;
      const ici = this.devant(p, "D").loin;
      yield* this.marcherA(ici, Math.atan2(p.place[0] - ici.x, p.place[2] - ici.z), o.ean);
    } else if (o.fais === "prendre") yield* this.decrocher(this.piece(o.ean));
    else if (o.fais === "poser") yield* this.raccrocher(this.piece(o.ean));
    else if (o.fais === "montrer" || o.fais === "regarder") yield* this.faireFace(o.fais === "montrer");
    else if (o.fais === "entree") yield* this.marcherA({ x: DEPART.x, z: DEPART.z }, null);
    else if (o.fais === "pas") {
      const a = this.vue.cap + { avant: 0, gauche: Math.PI / 2, arriere: Math.PI, droite: -Math.PI / 2 }[o.sens];
      yield* this.marcherA(auPlusPres(PLAN, { x: this.pos.x + Math.sin(a) * 1.7, z: this.pos.z + Math.cos(a) * 1.7 }), null);
    }
  }
  private *marcherA(but: Sol, cap: number | null, ean: string | null = null): Tache {
    this.aller(but, cap, ean);
    while (this.route.length || (cap !== null && Math.abs(ecart(this.cap, cap)) > 0.03)) yield;
  }
  /** `f` reçoit de 0 à 1, en douceur, pendant `duree` secondes. */
  private *pendant(duree: number, f: (t: number) => void): Tache {
    let t = 0;
    while (t < 1) {
      t = Math.min(1, t + (yield) / duree);
      f(t * t * (3 - 2 * t));
    }
  }
  /** Où se tenir pour ce vêtement : assez loin pour passer, puis tout près, l'épaule en face du cintre. */
  private devant(p: Piece, main: Main): { loin: Sol; pres: Sol; cap: number } {
    const cap = p.rayon.vers;
    const [ux, uz, s] = [Math.sin(cap), Math.cos(cap), main === "D" ? 0.17 : -0.17];
    const [x, z] = [p.place[0] + Math.cos(cap) * s, p.place[2] - Math.sin(cap) * s];
    return { loin: auPlusPres(PLAN, { x: x - ux * 1.05, z: z - uz * 1.05 }), pres: { x: x - ux * PRES, z: z - uz * PRES }, cap };
  }
  private glisser(de: Sol, a: Sol, t: number) {
    this.pos = { x: de.x + (a.x - de.x) * t, z: de.z + (a.z - de.z) * t };
  }
  /** Il s'approche, tend le bras, ferme la main sur le cintre, le soulève de la barre et recule avec. */
  private *decrocher(p: Piece): Tache {
    const { D, G } = this.mains();
    const main: Main | null = !D ? "D" : !G ? "G" : null;
    if (!main || p.main) return;
    this.affaire = true;
    const { loin, pres, cap } = this.devant(p, main);
    yield* this.marcherA(loin, cap);
    this.occupe = true;
    const { corps } = this;
    const b = corps.bras[main];
    const [ux, uz] = [Math.sin(cap), Math.cos(cap)];
    const prise = new THREE.Vector3(p.place[0], p.place[1] - TIGE * p.rayon.haut, p.place[2]);
    const leve = prise.clone().add(new THREE.Vector3(-ux * 0.15, 0.075, -uz * 0.15));
    this.prise.copy(prise);
    const ici = this.pos;
    yield* this.pendant(0.75, (t) => {
      this.glisser(ici, pres, t);
      this.vitesse = 0.9 * Math.sin(Math.PI * t);
    });
    b.cible.copy(prise);
    yield* this.pendant(0.6, (t) => (b.tendre = corps.penche = t));
    yield* this.pendant(0.18, (t) => (b.poing = t));
    p.main = main;
    p.residu.copy(p.groupe.position).sub(this.dansLaMain(p));
    yield* this.pendant(0.45, (t) => b.cible.lerpVectors(prise, leve, t));
    yield* this.pendant(0.95, (t) => {
      this.glisser(pres, loin, t);
      this.vitesse = -0.8 * Math.sin(Math.PI * t);
      b.tendre = corps.penche = 1 - t;
      b.tenir = p.suite = t;
    });
    this.occupe = this.affaire = false;
  }
  /** Le même geste à l'envers : le cintre retrouve sa place exacte. */
  private *raccrocher(p: Piece): Tache {
    const { main } = p;
    if (!main) return;
    this.affaire = true;
    const { loin, pres, cap } = this.devant(p, main);
    yield* this.marcherA(loin, cap);
    this.occupe = true;
    const { corps } = this;
    const b = corps.bras[main];
    const [ux, uz] = [Math.sin(cap), Math.cos(cap)];
    const prise = new THREE.Vector3(p.place[0], p.place[1] - TIGE * p.rayon.haut, p.place[2]);
    const leve = prise.clone().add(new THREE.Vector3(-ux * 0.15, 0.075, -uz * 0.15));
    this.prise.copy(prise);
    b.cible.copy(leve);
    const ici = this.pos;
    yield* this.pendant(1.05, (t) => {
      this.glisser(ici, pres, t);
      this.vitesse = 0.9 * Math.sin(Math.PI * t);
      b.tendre = corps.penche = t;
      b.tenir = p.suite = 1 - t;
    });
    yield* this.pendant(0.4, (t) => b.cible.lerpVectors(leve, prise, t));
    p.residu.copy(p.groupe.position).sub(new THREE.Vector3(p.place[0], p.place[1], p.place[2]));
    p.main = null;
    yield* this.pendant(0.18, (t) => (b.poing = 1 - t));
    yield* this.pendant(0.7, (t) => {
      this.glisser(pres, loin, t);
      this.vitesse = -0.8 * Math.sin(Math.PI * t);
      b.tendre = corps.penche = 1 - t;
    });
    this.occupe = this.affaire = false;
  }
  /** Il se tourne vers nous. Avec deux vêtements, il se place dos au rayon, un de chaque côté. */
  private *faireFace(deux: boolean): Tache {
    const { D, G } = this.mains();
    const p = deux && D && G ? this.piece(G) : null;
    this.auBout = p && Math.hypot(p.place[0] - this.pos.x, p.place[2] - this.pos.z) < 2.5 ? p.rayon.vers + Math.PI : Math.atan2(this.oeil.x - this.pos.x, this.oeil.z - this.pos.z);
    this.montre = true;
    this.vue.libre = 0;
    const but = this.auBout;
    while (Math.abs(ecart(this.cap, but)) > 0.05) yield;
  }
  /** Où est accroché ce vêtement quand il le tient : la tige du crochet passe dans son poing. */
  private dansLaMain(p: Piece): THREE.Vector3 {
    const v = this.corps.poing(p.main!, new THREE.Vector3());
    v.y += TIGE * p.rayon.haut;
    return v;
  }
  parle(): boolean {
    return this.corps.parle;
  }
  /** il commence cette phrase ; puis il en est à ce caractère */
  levres(texte: string) {
    this.corps.dire(texte);
  }
  mot(caractere: number) {
    this.corps.caler(caractere);
  }
  parler(actif: boolean, geste?: Geste) {
    this.corps.parle = actif;
    if (!actif) this.corps.dire("");
    if (geste && !this.occupe) this.corps.jouer(geste);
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
  prendre(fini: ((ok: boolean) => void) | null = null): boolean {
    const { D, G } = this.mains();
    if (!this.ouvert || (D && G)) return false;
    this.executer([{ fais: "prendre", ean: this.ouvert }, { fais: "montrer" }], fini);
    return true;
  }
  /** le vêtement dont l'étiquette est ouverte */
  etiquette(): string | null {
    return this.ouvert;
  }
  /** Va raccrocher ce qu'il tient dans cette main, ou dans les deux. */
  poser(main?: Main, fini: ((ok: boolean) => void) | null = null) {
    const { D, G } = this.mains();
    const liste = (main ? [main === "D" ? D : G] : [D, G]).filter((x): x is string => !!x);
    if (liste.length) this.executer(liste.map((ean) => ({ fais: "poser", ean })), fini);
  }
  mains(): Etat["mains"] {
    const de = (m: Main) => this.pieces.find((p) => p.main === m)?.a.ean ?? null;
    return { D: de("D"), G: de("G") };
  }

  /** Le vêtement à portée, dans la direction du regard. */
  private proche(): string | null {
    let [mieux, bas]: [string | null, number] = [null, 1.75];
    for (const p of this.pieces) {
      if (p.main) continue;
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
  /** Sa tête à l'écran (0 à 1), pour y accrocher sa bulle. */
  tete(): { x: number; y: number } | null {
    const v = this.corps.bouche(new THREE.Vector3()).project(this.camera);
    return v.z > 1 ? null : { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }
  /** Il change d'allure ; rejette si sa tenue n'a pas pu être téléchargée. */
  async habiller(a: Allure): Promise<void> {
    const tour = ++this.tour;
    if (a.sexe === this.sexe) return this.apparence.appliquer(a);
    const { modele, apparence } = await creer(a.sexe, this.gltf, image);
    await apparence.appliquer(a);
    // entre-temps, un autre choix : c'est lui qui compte
    if (tour !== this.tour) return;
    const corps = new Corps(modele);
    corps.reprendre(this.corps);
    this.scene.remove(this.corps.groupe);
    this.scene.add(corps.groupe);
    [this.corps, this.apparence, this.sexe] = [corps, apparence, a.sexe];
  }
  /** Il s'arrête face à nous et la caméra s'approche : de son visage, ou de toute sa tenue. null : la visite reprend. */
  mirer(page: Page | null, place = { x: 0, y: 0 }) {
    if (page && !this.miroir && !this.occupe) this.executer([{ fais: "montrer" }]);
    this.miroir = page && { page, ...place };
    this.vue.libre = 0;
  }
  /** Pour les essais automatiques. */
  tenue(): string {
    return this.apparence.tenue;
  }
  ou(): { x: number; z: number; cap: number; route: number; taches: number } {
    return { ...this.pos, cap: this.cap, route: this.route.length, taches: this.file.length };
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
    if (Math.hypot(this.commande.x, this.commande.y) > 0.12 && this.file.length && !this.occupe) this.interrompre();
    if (this.file.length && this.file[0].next(dt).done) {
      this.file.shift();
      if (!this.file.length) {
        const { fini } = this;
        this.fini = null;
        fini?.(true);
      }
    }
    this.marcher(dt);
    this.animer(dt);
    this.porter(dt);
    this.filmer(dt);
    const r = this.repere.material as THREE.MeshBasicMaterial;
    r.opacity = this.route.length ? 0.55 + 0.3 * Math.sin(this.temps * 6) : Math.max(0, r.opacity - dt * 3);
    this.repere.visible = r.opacity > 0.01;
    this.ouvert = this.affaire || this.montre ? null : this.proche();
    const e: Etat = { proche: this.ouvert, mains: this.mains(), rayon: this.rayonIci(), marche: this.vitesse > 0.2, occupe: this.affaire };
    const signature = JSON.stringify(e);
    if (signature !== this.signature) {
      this.signature = signature;
      this.onEtat(e);
    }
  }

  rayonIci(): string | null {
    const r = PLAN.rayons.map((x) => ({ x, d: Math.hypot(x.devant[0] - this.pos.x, (x.devant[1] - this.pos.z) * (x.type === "Veste" ? 1 : 0.7)) })).sort((a, b) => a.d - b.d)[0];
    return r.d < 1.9 ? r.x.type : null;
  }

  /** Il se retourne vite, mais jamais d'un coup : un demi-tour prend une bonne demi-seconde. */
  private pivoter(but: number, dt: number, vif: number) {
    const e = ecart(this.cap, but) * Math.min(1, dt * vif);
    this.cap += THREE.MathUtils.clamp(e, -5.5 * dt, 5.5 * dt);
  }

  private marcher(dt: number) {
    const { x, y, vite } = this.commande;
    // pendant un geste, c'est le geste qui le déplace
    const force = this.occupe ? 0 : Math.min(1, Math.hypot(x, y));
    let voulue = this.occupe ? this.vitesse : 0;
    if (force > 0.12) {
      this.route = [];
      this.vise = null;
      this.auBout = null;
      const but = this.vue.cap + Math.atan2(-x, y);
      this.pivoter(but, dt, 9);
      voulue = VITESSE * force * (vite ? 1.75 : 1);
      // la caméra revient doucement derrière lui ; à peine s'il part de côté, sinon il tournerait en rond
      if (this.vue.libre <= 0) this.vue.cap += ecart(this.vue.cap, this.cap) * Math.min(1, dt * (0.3 + 1.2 * Math.max(0, y)));
    } else if (this.route.length) {
      const q = this.route[0];
      const d = Math.hypot(q.x - this.pos.x, q.z - this.pos.z);
      if (d < (this.route.length > 1 ? 0.18 : 0.05)) this.route.shift();
      else {
        const e = ecart(this.cap, Math.atan2(q.x - this.pos.x, q.z - this.pos.z));
        this.pivoter(this.cap + e, dt, 8);
        const reste = this.route.length > 1 ? 9 : d;
        voulue = Math.min(VITESSE * 1.5, 0.35 + reste * 2.2) * Math.max(0.15, Math.cos(Math.min(1.4, Math.abs(e))));
      }
      if (this.vue.libre <= 0) this.vue.cap += ecart(this.vue.cap, this.cap) * Math.min(1, dt * 2.2);
    } else if (this.auBout !== null) {
      const e = ecart(this.cap, this.auBout);
      this.pivoter(this.cap + e, dt, 7);
      const biais = this.auBout + 0.42;
      if (this.vue.libre <= 0 && !this.montre) this.vue.cap += ecart(this.vue.cap, biais) * Math.min(1, dt * 2.6);
      if (Math.abs(e) < 0.02 && (this.montre || Math.abs(ecart(this.vue.cap, biais)) < 0.03)) this.auBout = null;
    }
    this.vue.libre = Math.max(0, this.vue.libre - dt);
    this.vitesse += (voulue - this.vitesse) * Math.min(1, dt * 9);
    if (this.vitesse > 0.02 && !this.occupe) {
      const suite = this.route.length ? this.route[0] : null;
      const pas = this.vitesse * dt;
      // sur un chemin, on vise le point suivant ; à la main, on suit le regard et on glisse le long des meubles
      const d = suite ? Math.hypot(suite.x - this.pos.x, suite.z - this.pos.z) : 0;
      const v = suite && d > 0 ? { x: ((suite.x - this.pos.x) / d) * Math.min(pas, d), z: ((suite.z - this.pos.z) / d) * Math.min(pas, d) } : { x: Math.sin(this.cap) * pas, z: Math.cos(this.cap) * pas };
      this.pos = suite ? { x: this.pos.x + v.x, z: this.pos.z + v.z } : glisser(PLAN, this.pos, v);
    }
    this.corps.groupe.position.set(this.pos.x, 0, this.pos.z);
    this.soleil.position.set(this.pos.x + 0.5, 4, this.pos.z + 0.7);
    this.soleil.target.position.set(this.pos.x, 0, this.pos.z);
  }

  private animer(dt: number) {
    const { corps } = this;
    corps.cap = this.cap;
    corps.vitesse = this.vitesse;
    const vu = this.ouvert ? this.pieces.find((p) => p.a.ean === this.ouvert) : null;
    if (this.occupe) corps.regard = this.prise;
    else if (this.montre || corps.parle || this.ecoute) corps.regard = this.oeil;
    else if (vu && this.vitesse < 0.3) corps.regard = this.prise.set(vu.place[0], vu.place[1] - 0.45, vu.place[2]);
    else corps.regard = null;
    corps.aimable = this.montre || corps.parle;
    corps.image(dt);
  }

  private porter(dt: number) {
    const v = new THREE.Vector3();
    for (const p of this.pieces) {
      const tire = p.a.ean === this.ouvert ? 1 : 0;
      if (!p.main && Math.abs(p.avance - tire) < 0.002 && p.residu.lengthSq() < 1e-7) continue;
      p.avance += (tire - p.avance) * Math.min(1, dt * 7);
      p.residu.multiplyScalar(Math.max(0, 1 - dt * 9));
      // sur son cintre, son ombre est déjà dans la lumière calculée
      (p.groupe.userData.tissu as THREE.Mesh).castShadow = !!p.main;
      if (p.main) v.copy(this.dansLaMain(p));
      else v.set(p.place[0] + Math.sin(p.place[3]) * 0.05 * p.avance, p.place[1], p.place[2] + Math.cos(p.place[3]) * 0.05 * p.avance);
      const avant = p.groupe.position.clone();
      p.groupe.position.copy(v).add(p.residu);
      p.groupe.scale.setScalar(1 + 0.05 * p.avance);
      const cote = p.main === "D" ? 1 : -1;
      p.groupe.rotation.y = p.place[3] + ecart(p.place[3], this.cap - cote * 0.16) * p.suite;
      // balancement : le bas du vêtement reste en arrière quand on démarre
      const pousse = dt > 0 ? ((p.groupe.position.x - avant.x) * Math.sin(this.cap) + (p.groupe.position.z - avant.z) * Math.cos(this.cap)) / dt : 0;
      p.elan += (-(p.balance - THREE.MathUtils.clamp(pousse, -2, 2) * 0.1) * 40 - p.elan * 6) * Math.min(0.05, dt);
      p.balance += p.elan * dt;
      p.groupe.rotation.x = p.balance * p.suite;
      if (!p.main) p.balance = p.elan = 0;
    }
  }

  private filmer(dt: number) {
    // il nous fait face : la caméra reste devant, jusqu'à ce qu'il reparte
    if (this.route.length || this.occupe || this.vitesse > 0.1) this.montre = false;
    if (this.miroir && !this.montre && !this.file.length) this.miroir = null;
    const devant = this.montre;
    this.vue.face += ((devant ? 1 : 0) - this.vue.face) * Math.min(1, dt * 3);
    if (devant && this.vue.libre <= 0) {
      const but = (this.auBout ?? this.cap) + Math.PI;
      this.vue.cap += ecart(this.vue.cap, but) * Math.min(1, dt * 2);
      this.vue.haut += (0.08 - this.vue.haut) * Math.min(1, dt * 2);
    }
    const { cap, haut, recul, face } = this.vue;
    const vers = (de: number, a: number) => de + (a - de) * Math.min(1, dt === 0 ? 1 : dt * 5);
    const m = this.miroir;
    this.pres.y = vers(this.pres.y, m ? (m.page === "visage" ? (this.sexe === "femme" ? 1.6 : 1.665) : 0.98) : YEUX - 0.2 * face);
    this.pres.recul = vers(this.pres.recul, m ? ((m.page === "visage" ? 0.82 : 2.55) * (this.camera.aspect < 1 ? 1.2 : 1)) : (recul + (2.75 - recul) * face) * (this.camera.aspect < 1 ? 1.15 : 1));
    // un peu décalé : l'avatar ne cache pas ce qu'il regarde
    const cote = m ? 0 : 0.42 * (1 - face);
    const cible = new THREE.Vector3(this.pos.x - Math.cos(cap) * cote, this.pres.y, this.pos.z + Math.sin(cap) * cote);
    let r = this.pres.recul;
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
    this.appoint.position.set(this.oeil.x, this.oeil.y + 0.9, this.oeil.z);
    this.appoint.target.position.set(this.pos.x, 1.3, this.pos.z);
    this.camera.lookAt(cible.x, cible.y - (m ? 0 : 0.06), cible.z);
    // à côté du panneau, pas dessous
    const { decale } = this;
    [decale.x, decale.y] = [vers(decale.x, m?.x ?? 0), vers(decale.y, m?.y ?? 0)];
    const { clientWidth: l, clientHeight: h } = this.toile;
    if (Math.abs(decale.x) + Math.abs(decale.y) > 0.5) this.camera.setViewOffset(l, h, decale.x / 2, decale.y / 2, l, h);
    else if (this.camera.view?.enabled) this.camera.clearViewOffset();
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
