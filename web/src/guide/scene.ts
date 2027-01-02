// Le guide en réalité augmentée : il est posé sur le sol de la pièce, à sa vraie taille, et présente le vêtement :
// lui d'un côté, un écran de lumière de l'autre, qu'il manipule de la main et que l'on peut toucher aussi.
// Deux façons de suivre le téléphone : WebXR quand il existe (Android : on peut tourner autour de lui), sinon l'image de la
// caméra et les capteurs d'orientation (iPhone : on reste sur place et on regarde autour de soi).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { GRADE_COLOR, GRADES, LEVEL_COLOR } from "../lib/grades";
import { PHOTOS, teintes } from "../lib/teintes";
import type { Grade, Product } from "../lib/types";
import type { Allure, Page } from "../magasin/allure";
import { creer, type Apparence } from "../magasin/apparence";
import { gain } from "../lib/gain";
import { ecart } from "../magasin/chemin";
import { Corps } from "../magasin/corps";
import { etiquette } from "../magasin/dessins";
import { lireImage } from "../magasin/fichiers";
import { gonfler, NOEUD } from "../magasin/habits";
import type { Geste, Main } from "../magasin/parole";
import { construireBoule } from "./boule";
import type { Suivi } from "./conteur";
import { couper, mesurer, cadre, FACE, feuille, FIN, LUEUR, NUIT, plaque, toile, Vitre } from "./ecran";
import { colonnes, diametreCO2, type Colonne, type Scene } from "./explication";
import { CARRURE, ECRAN, placerBoule, plateau, RETRAIT } from "./plateau";
import { angleVertical, cadrer, HAUTEUR, lacet } from "./regard";
import { Rythme } from "./rythme";

const VITESSE = 1.25;
/** hauteur d'une photo de vêtement entière, en mètres, comme au magasin */
const HAUT: Record<string, number> = { "T-shirt": 1.1, Chemise: 1.16, Pull: 1.12, Sweat: 1.12, Jean: 1.32, Pantalon: 1.34, Robe: 1.36, Veste: 1.16, "Maillot de bain": 0.8, "Sous-vêtement": 1 };
/** debout près de l'écran, il a les pieds tournés vers lui : sa main s'y pose devant lui, pas sur le côté */
const PROFIL = 0.74;
/** le buste finit le mouvement : vers l'écran quand il le touche, vers nous quand il nous parle */
const BUSTE = { ecran: 0.24, nous: -0.24 };

/** ses cheveux et sa barbe en moins de couches qu'au magasin : ici, on est à trois mètres et le téléphone filme en même temps */
const CHEVEUX = { cheveux: 14, barbe: 5 };

interface Anime {
  objet: THREE.Object3D;
  /** de 0 (absent) à 1 (en place) */
  t: number;
  retard: number;
  duree: number;
  /** il s'en va */
  part: boolean;
  /** posé sur l'écran : il attend que l'écran soit ouvert */
  page: boolean;
  /** il attend encore autre chose : un contact, par exemple */
  attend?: () => boolean;
  dessiner: (k: number, temps: number, dt: number) => void;
}
/** Un endroit qu'il peut montrer : la main va de `de` à `a`, dans le repère de `objet`. */
interface Repere {
  objet: THREE.Object3D;
  de: THREE.Vector3;
  a: THREE.Vector3;
  /** il le touche de l'index ; sinon, il le présente de la main ouverte */
  touche: boolean;
}
/** Un mouvement des mains, calculé : ouvrir l'écran, le balayer, écarter les mains. Places dans le repère du lieu. */
interface Elan {
  mains: { main: Main; de: THREE.Vector3; a: THREE.Vector3; paume: THREE.Vector3 }[];
  /** les places sont dans son repère à lui : x vers sa gauche, z devant lui ; son buste se tourne d'autant */
  alui?: number;
  age: number;
  /** le temps de lever la main */
  debut: number;
  duree: number;
}
/** Un vêtement suspendu, que le doigt fait tourner. */
interface Suspendu {
  objet: THREE.Object3D;
  /** sa hauteur, en mètres */
  haut: number;
  angle: number;
  elan: number;
}
/** à partir de là, sa main est sur ce qu'il touche */
const CONTACT = 0.75;

const [DEVANT, ICI, Q] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion()];
const rebond = (t: number) => 1 + 2.1 * (t - 1) ** 3 + 1.1 * (t - 1) ** 2;
const doux = (t: number) => t * t * (3 - 2 * t);

/** Ce qu'il montre en répondant à une question. */
export interface Ardoise {
  titre: string;
  grand: string;
  legende: string;
}

export class SceneGuide {
  readonly mesure = { images: 0 };
  /** points par pixel : baisse si le téléphone ne suit pas */
  private finesse = 2;
  private rythme = new Rythme();
  /** une étape touchée */
  onColonne: (c: Colonne) => void = () => undefined;
  /** la lettre touchée */
  onLettre: () => void = () => undefined;
  /** il est en place, face à nous */
  onArrive: () => void = () => undefined;
  /** il est hors de l'image : de quel côté le chercher */
  onCote: (cote: "gauche" | "droite" | null) => void = () => undefined;
  /** WebXR : le sol est trouvé (true), ou pas encore (false) */
  onSol: (trouve: boolean) => void = () => undefined;
  onFinXR: () => void = () => undefined;
  scene: Scene | "ardoise" | null = null;

  private rendu: THREE.WebGLRenderer;
  private monde = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.05, 40);
  private ciel = new THREE.HemisphereLight(0xfff8ee, 0x9a9184, 1.9);
  private soleil = new THREE.DirectionalLight(0xfff2e2, 1.5);
  private appoint = new THREE.DirectionalLight(0xfff4e8, 1.15);
  private corps!: Corps;
  private apparence!: Apparence;
  private sexe = "";
  /** on prépare les scènes : les calculs faits sont gardés */
  private repetition = false;
  /** les photos déjà gonflées en vêtements */
  private habits = new Map<string, { carte: THREE.Texture; forme: THREE.BufferGeometry }>();
  private miroir: { page: Page; x: number; y: number } | null = null;
  /** où va la caméra du miroir ; `proche` : elle y est tout de suite */
  private vers: { oeil: THREE.Vector3; proche: boolean } | null = null;
  private tour = 0;
  private gltf = new GLTFLoader();

  /** l'endroit choisi dans la pièce ; +z y regarde vers nous */
  private lieu = new THREE.Group();
  private sens = 0;
  private distance = 2.8;
  /** écran large : il se place à gauche, le texte est à droite */
  private biais = 0;
  /** la moitié de la largeur visible à sa distance, en mètres */
  private demi = 0.9;
  private plan = plateau(0.9, 2.8);
  private vitre: Vitre | null = null;
  private lampe = new THREE.PointLight(0x7dffcb, 0, 1.7, 1.2);
  private feuillets: { g: THREE.Group; but: number; part: boolean }[] = [];
  private elan: Elan | null = null;
  private suspendus: Suspendu[] = [];
  /** ce que le doigt tient : un vêtement, ou la page */
  private tenu: { quoi: Suspendu | "page"; dx: number } | null = null;
  private reperes = new Map<string, Repere>();
  private visee: { nom: string; age: number } | null = null;
  /** ce qu'il a déjà touché dans cette partie */
  private touches = new Set<string>();
  private age = 0;
  private mains: Record<Main, { force: number; cible: THREE.Vector3; paume: THREE.Vector3; index: number }> = {
    D: { force: 0, cible: new THREE.Vector3(), paume: new THREE.Vector3(0, 1, 0), index: 0 },
    G: { force: 0, cible: new THREE.Vector3(), paume: new THREE.Vector3(0, 1, 0), index: 0 },
  };
  private lueur: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private montrant: [Scene | Ardoise, Product, Product | null] | null = null;
  /** le geste à faire dès qu'il est arrêté */
  private geste: Geste | null = null;
  private pos = new THREE.Vector3();
  /** le buste, par rapport aux pieds */
  private buste = 0;
  /** il pivote sur place : ses pieds font de petits pas */
  private pivot = 0;
  private cap = 0;
  private vitesse = 0;
  private but: THREE.Vector3 | null = null;
  private arrive = true;
  private present = false;

  private decor: Anime[] = [];
  private cibles: { objet: THREE.Object3D; colonne?: Colonne; lettre?: boolean; vetement?: Suspendu }[] = [];
  private repere: THREE.Mesh;

  private regardVoulu: THREE.Quaternion | null = null;
  private video: { l: number; h: number } | null = null;
  /** sans image de la pièce, le fond est sombre : on l'éclaire un peu plus */
  private lumiere = { voulue: 1.3, ici: 1.3 };
  private temps = 0;
  private avant = 0;
  private cote: "gauche" | "droite" | null = null;
  private session: XRSession | null = null;
  private sonde: XRHitTestSource | null = null;
  private sol = false;
  private photos = new Map<string, Promise<HTMLImageElement>>();

  static async ouvrir(toileDom: HTMLCanvasElement, allure: Allure): Promise<SceneGuide> {
    await document.fonts.load('700 100px "IBM Plex Sans"');
    const s = new SceneGuide(toileDom);
    await s.habiller(allure);
    s.corps.mur.relief = (p) => s.epaisseur(p);
    s.taille();
    s.placer(0);
    return s;
  }

  /** Il ou elle change d'allure ; rejette si un fichier n'a pas pu être téléchargé : l'allure d'avant reste. */
  async habiller(a: Allure): Promise<void> {
    const tour = ++this.tour;
    if (a.sexe === this.sexe) return this.apparence.appliquer(a);
    const { modele, apparence } = await creer(a.sexe, this.gltf, lireImage, CHEVEUX);
    await apparence.appliquer(a);
    // entre-temps, un autre choix : c'est lui qui compte
    if (tour !== this.tour) return;
    const corps = new Corps(modele);
    corps.vif = true;
    // l'image est transparente : un bord de cheveu à moitié couvert laisserait voir la pièce à travers la tête
    corps.groupe.traverse((o) => {
      if (o instanceof THREE.Mesh) (o.material as THREE.Material).alphaToCoverage = false;
    });
    // prêt à être dessiné : l'image ne s'arrête pas quand il apparaît
    await this.rendu.compileAsync(corps.groupe, this.camera, this.monde).catch(() => undefined);
    if (tour !== this.tour) return;
    if (this.corps) {
      corps.reprendre(this.corps);
      this.corps.groupe.removeFromParent();
    }
    this.monde.add(corps.groupe);
    const change = !!this.corps;
    [this.corps, this.apparence, this.sexe] = [corps, apparence, a.sexe];
    if (!change) return;
    // le nouveau venu salue ; l'écran se remet à portée de sa main
    if (this.miroir?.page === "tenue") corps.jouer("saluer");
    this.taille();
  }
  /** Avant la visite, la caméra s'approche de son visage ou montre toute sa tenue, dans la place que laisse le panneau ; null : elle revient. */
  mirer(page: Page | null, place = { x: 0, y: 0 }) {
    // de près, une main qui salue cacherait le visage
    if (page && !this.miroir) this.corps.calmer();
    this.miroir = page && { page, ...place };
    if (!page) {
      this.vers = null;
      this.camera.position.set(0, HAUTEUR, 0);
      this.camera.rotation.set(0, 0, 0);
      this.tournee = false;
    }
    this.taille();
  }
  /** Cadre le miroir : ce qu'on regarde tient dans la place libre, au-dessus du panneau ou à côté. */
  private cadrerMiroir(l: number, h: number) {
    const { page, x, y } = this.miroir!;
    const femme = this.sexe === "femme";
    const [milieu, haut, large] = page === "visage" ? [femme ? 1.6 : 1.68, 0.46, 0.42] : [femme ? 0.89 : 0.94, femme ? 2 : 2.1, 1.1];
    const [libreL, libreH] = [l - x, h - y - 64];
    this.camera.fov = 26;
    const t = Math.tan(THREE.MathUtils.degToRad(13));
    const d = Math.max((haut * h) / libreH, (large * h) / libreL) / (2 * t);
    this.camera.setViewOffset(l, h, x / 2, y / 2 - 32, l, h);
    this.camera.updateProjectionMatrix();
    const devant = new THREE.Vector3(Math.sin(this.sens), 0, Math.cos(this.sens));
    this.vers = { oeil: this.pos.clone().addScaledVector(devant, d).setY(milieu), proche: !this.vers };
  }

  private constructor(private dom: HTMLCanvasElement) {
    this.rendu = new THREE.WebGLRenderer({ canvas: dom, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.rendu.setClearColor(0, 0);
    this.rendu.toneMapping = THREE.ACESFilmicToneMapping;
    this.rendu.toneMappingExposure = 0.6;
    this.rendu.shadowMap.enabled = true;
    this.rendu.shadowMap.autoUpdate = false;
    this.rendu.shadowMap.needsUpdate = true;
    this.rendu.shadowMap.type = THREE.PCFShadowMap;
    this.soleil.castShadow = true;
    this.soleil.shadow.mapSize.set(1024, 1024);
    this.soleil.shadow.radius = 8;
    this.soleil.shadow.bias = -0.0004;
    Object.assign(this.soleil.shadow.camera, { left: -1.9, right: 1.9, top: 1.9, bottom: -1.9, near: 0.5, far: 7 });
    const ombre = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.36, depthWrite: false }));
    ombre.rotation.x = -Math.PI / 2;
    ombre.receiveShadow = true;
    this.repere = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.25, 48), new THREE.MeshBasicMaterial({ color: 0x3ddc97, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    this.repere.rotation.x = -Math.PI / 2;
    // la lumière au bout de son doigt
    this.lueur = plaque(toile(128, 128, (c) => {
      const d = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      d.addColorStop(0, "rgba(235,255,246,1)");
      d.addColorStop(0.22, "rgba(120,255,200,.75)");
      d.addColorStop(1, "rgba(61,220,151,0)");
      c.fillStyle = d;
      c.fillRect(0, 0, 128, 128);
    }), 0.15, 0.15);
    this.lueur.renderOrder = 6;
    this.lueur.material.depthTest = false;
    // toujours là, même éteinte : sinon tout serait recalculé quand l'écran s'ouvre
    this.lieu.add(this.lampe);
    this.camera.position.set(0, HAUTEUR, 0);
    this.monde.add(this.lueur, this.ciel, this.soleil, this.soleil.target, this.appoint, this.appoint.target, ombre, this.repere, this.lieu);
  }

  // ── où il est ───────────────────────────────────────────────────────────────────────────────────────────────────
  private get carrure() {
    return this.sexe === "femme" ? 0.22 : CARRURE;
  }
  /** Choisit sa place devant nous. */
  private placer(vers: number) {
    const direction = vers + (this.session ? 0 : this.biais);
    const [x, z] = [this.camera.position.x - Math.sin(direction) * this.distance, this.camera.position.z - Math.cos(direction) * this.distance];
    this.poserLieu(x, z);
  }
  private poserLieu(x: number, z: number) {
    this.sens = Math.atan2(this.camera.position.x - x, this.camera.position.z - z);
    this.lieu.position.set(x, 0, z);
    this.lieu.rotation.y = this.sens;
    this.lieu.updateMatrixWorld(true);
  }
  private place(cote: number, devant = 0): THREE.Vector3 {
    return this.lieu.localToWorld(new THREE.Vector3(cote, 0, devant));
  }
  /** Sa place à côté de l'écran. */
  private poste(): THREE.Vector3 {
    return this.place(this.plan.lui, -RETRAIT);
  }
  /** Il entre dans l'image en marchant, s'arrête devant nous et se retourne. */
  entrer() {
    this.placer(this.direction());
    this.present = true;
    this.corps.groupe.visible = true;
    // il salue au milieu ; l'écran arrive ensuite, et il se range à côté
    const but = this.place(0);
    this.pos.copy(this.place(-1.15 - this.plan.libre[1], -0.3));
    this.cap = Math.atan2(but.x - this.pos.x, but.z - this.pos.z);
    this.aller(but);
  }
  /** Devant nous, tout de suite : l'écran d'accueil. */
  attendre() {
    this.placer(0);
    this.present = true;
    this.pos.copy(this.place(0));
    this.cap = this.sens;
    this.corps.jouer("saluer");
  }
  cacher() {
    this.present = false;
    this.corps.groupe.visible = false;
    this.ranger();
  }
  private aller(but: THREE.Vector3) {
    this.but = but;
    this.arrive = false;
  }
  /** On le perd de vue, ou on a changé de pièce : il revient devant nous. */
  recentrer() {
    this.placer(this.direction());
    this.aller(this.scene ? this.poste() : this.place(0));
  }
  private direction(): number {
    return lacet(this.camera.getWorldQuaternion(new THREE.Quaternion()));
  }

  // ── ce qu'il montre ─────────────────────────────────────────────────────────────────────────────────────────────
  private ranger() {
    for (const a of this.decor) a.part = true;
    for (const q of this.feuillets) q.part = true;
    this.cibles = [];
    this.suspendus = [];
    this.tenu = null;
    this.reperes.clear();
    this.touches.clear();
    this.visee = null;
    this.elan = null;
    this.age = 0;
  }
  private animer(objet: THREE.Object3D, retard: number, duree: number, dessiner: Anime["dessiner"], page?: THREE.Object3D, attend?: () => boolean) {
    dessiner(0, 0, 0);
    (page ?? this.lieu).add(objet);
    this.decor.push({ objet, t: 0, retard, duree, part: false, page: !!page, attend, dessiner });
  }
  private reperer(nom: string, objet: THREE.Object3D, de: [number, number, number], a: [number, number, number] = de, touche = false) {
    this.reperes.set(nom, { objet, de: new THREE.Vector3(...de), a: new THREE.Vector3(...a), touche });
  }
  /** Sa main est-elle arrivée là ? Après `secours` secondes, on n'attend plus. */
  private quand(nom: string, secours: number) {
    return () => this.touches.has(nom) || this.age > secours;
  }
  /** Change de partie. `sens` : 1, la suivante, -1, celle d'avant ; `seul` : on a balayé l'écran soi-même, il ne le refait pas. */
  montrer(quoi: Scene | Ardoise, fiche: Product, mieux: Product | null, sens = 1, seul = false) {
    const scene = typeof quoi === "string" ? quoi : "ardoise";
    const ouvert = !!this.vitre && this.vitre.t > 0.5 && !!this.scene && this.scene !== "climat";
    this.ranger();
    this.scene = scene;
    this.montrant = [quoi, fiche, mieux];
    this.aller(this.poste());
    // deux vêtements du même type n'ont jamais la même couleur
    const couleurs = teintes(mieux ? [fiche, mieux] : [fiche]);
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    // les places de sa main gauche, du côté de l'écran
    const epaule = this.plan.lui + 0.13;
    if (scene === "climat" && fiche.climate_kg) {
      for (const q of this.feuillets) q.but = 0;
      // les mains partent l'une contre l'autre et s'écartent : la boule grandit entre elles
      this.elan = { age: 0, debut: 0.45, duree: 1.15, alui: -0.12, mains: [{ main: "G", de: v(0.08, 1.2, 0.4), a: v(0.36, 1.27, 0.38), paume: v(-1, 0.1, 0) }, { main: "D", de: v(-0.08, 1.2, 0.4), a: v(-0.36, 1.27, 0.38), paume: v(1, 0.1, 0) }] };
      return this.boule(fiche.climate_kg);
    }
    const vitre = this.dresser();
    const g = new THREE.Group();
    vitre.pages.add(g);
    this.feuillets.push({ g, but: 0, part: false });
    if (ouvert) {
      // la page d'avant sort d'un côté, la nouvelle entre de l'autre
      for (const q of this.feuillets) if (q.part) q.but = -0.5 * sens * vitre.l;
      g.position.x = 0.5 * sens * vitre.l;
      const [loin, pres] = [v(epaule + 0.64, 1.4, -0.06), v(epaule + 0.32, 1.38, 0.1)];
      if (!seul) this.elan = { age: 0, debut: 0.4, duree: 0.5, mains: [{ main: "G", de: sens > 0 ? loin : pres, a: sens > 0 ? pres : loin, paume: v(-0.6 * sens, 0.1, -0.8) }] };
      // l'écran fermé, il l'ouvre : tourné vers lui, la main devant la taille, paume vers le haut, et il la lève
    } else this.elan = { age: 0, debut: 0.55, duree: 0.95, alui: 0.16, mains: [{ main: "G", de: v(0.13, 1, 0.37), a: v(0.24, 1.47, 0.42), paume: v(0.15, 1, -0.1) }] };
    const { l } = vitre;
    if (typeof quoi !== "string") this.ardoise(g, l, quoi);
    else if (scene === "note") this.note(g, l, fiche, couleurs[0].nom);
    else if (scene === "etapes") this.etapes(g, l, colonnes(fiche));
    else if (mieux) this.mieux(g, l, fiche, mieux, couleurs.map((c) => c.nom));
  }

  /** L'écran, à sa place à côté de lui ; refait si l'image a changé de forme. */
  private dresser(): Vitre {
    const { l, x, z } = this.plan.ecran;
    if (this.vitre && Math.abs(this.vitre.l - l) > 0.02) {
      this.vitre.groupe.removeFromParent();
      this.jeter(this.vitre.groupe);
      this.decor = this.decor.filter((a) => !a.page);
      this.feuillets = [];
      this.vitre = null;
    }
    if (!this.vitre) {
      this.vitre = new Vitre(l);
      this.vitre.groupe.visible = false;
      this.lieu.add(this.vitre.groupe);
    }
    this.vitre.groupe.position.set(x, 0, z);
    this.vitre.groupe.rotation.y = ECRAN.angle;
    this.lampe.position.set(x - l * 0.5, ECRAN.bas + ECRAN.haut * 0.5, z + 0.16);
    return this.vitre;
  }
  /** Une feuille de dessin sur toute la page, qui apparaît doucement. */
  private page(groupe: THREE.Group, l: number, titre: string, dessiner: Parameters<typeof feuille>[2]) {
    const f = feuille(l, ECRAN.haut, (k) => {
      k.texte(titre, 0.07, ECRAN.haut - 0.15, 0.105, { gras: 700, large: l - 0.14 });
      dessiner(k);
    });
    f.position.set(0, ECRAN.bas + ECRAN.haut / 2, FACE);
    this.animer(f, 0, 0.5, (k) => (f.material.opacity = doux(k)), groupe);
  }
  /** La lettre, en relief : elle arrive en tournant sur elle-même, depuis l'étiquette s'il l'a tirée de là. */
  private medaille(groupe: THREE.Group, grade: Grade, r: number, x: number, y: number, retard: number, depuis?: [number, number], attend?: () => boolean) {
    const c = new THREE.Color(GRADE_COLOR[grade]);
    const disque = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.03, 64), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.45, roughness: 0.45 }));
    disque.rotation.x = Math.PI / 2;
    const texte = toile(256, 256, (q) => {
      q.fillStyle = NUIT;
      q.font = '700 190px "IBM Plex Sans", sans-serif';
      q.textAlign = "center";
      q.fillText(grade, 128, 196);
    });
    const devant = plaque(texte, r * 1.75, r * 1.75);
    devant.position.z = 0.017;
    devant.renderOrder = 4;
    const derriere = devant.clone();
    derriere.position.z = -0.017;
    derriere.rotation.y = Math.PI;
    // un anneau de lumière autour
    const anneau = new THREE.Mesh(new THREE.TorusGeometry(r * 1.13, 0.004, 8, 72), new THREE.MeshBasicMaterial({ color: LUEUR, toneMapped: false }));
    const g = new THREE.Group();
    g.add(disque, devant, derriere, anneau);
    const [x0, y0] = depuis ?? [x, y];
    let tour = 0;
    this.animer(g, retard, depuis ? 1.15 : 0.8, (k, t, dt) => {
      const q = doux(k);
      // touchée, elle refait un tour
      tour += ((this.touches.has("encore") ? Math.PI * 2 : 0) - tour) * Math.min(1, dt * 3.5);
      g.scale.setScalar(Math.max(0.001, rebond(k)));
      g.position.set(x0 + (x - x0) * q, y0 + (y - y0) * q + Math.sin(t * 1.1) * 0.008, FACE + 0.1 + 0.16 * Math.sin(Math.PI * q) * (depuis ? 1 : 0));
      g.rotation.y = (1 - q) * -Math.PI * 2 + tour + Math.sin(t * 0.9) * 0.1;
    }, groupe, attend);
    return g;
  }
  /** Un vêtement suspendu devant la page, qui se balance encore un peu. */
  private async pendre(groupe: THREE.Group, p: Product, couleur: string, haut: number, x: number, y: number, retard: number, nom: "seul" | "avant" | "mieux") {
    const sorte = PHOTOS[p.category];
    if (!sorte) return;
    const pour = this.montrant;
    const src = `/vetements/${sorte.photo}-${couleur}.webp`;
    if (!this.photos.has(src)) this.photos.set(src, lireImage(src));
    const photo = await this.photos.get(src)!.catch(() => null);
    if (!photo || this.montrant !== pour) return;
    const cle = `${src} ${haut}`;
    if (!this.habits.has(cle)) {
      const carte = new THREE.Texture(photo);
      carte.colorSpace = THREE.SRGBColorSpace;
      carte.anisotropy = 4;
      carte.needsUpdate = true;
      this.habits.set(cle, { carte, forme: gonfler(photo, p.category, haut) });
    }
    const { carte: m, forme } = this.habits.get(cle)!;
    const tissu = new THREE.Mesh(forme, new THREE.MeshStandardMaterial({ map: m, alphaTest: 0.5, roughness: 0.95 }));
    tissu.userData.garde = true;
    tissu.castShadow = true;
    const carte = new THREE.Mesh(new THREE.PlaneGeometry(0.136 * haut, 0.204 * haut), new THREE.MeshBasicMaterial({ map: etiquette(p.global_grade), alphaTest: 0.5, color: 0xf2efe8, toneMapped: false }));
    carte.position.set(0.036 * haut, -(sorte.pinces ? NOEUD.pinces : NOEUD.cintre) * haut - 0.136 * haut, 0.085 * haut + 0.01);
    carte.rotation.set(-0.06, 0, -0.08);
    // ni cintre ni crochet : le vêtement flotte devant l'écran
    const g = new THREE.Group();
    g.add(tissu, carte);
    const tourne: Suspendu = { objet: g, haut, angle: 0, elan: 0 };
    this.suspendus.push(tourne);
    const prise = new THREE.Mesh(new THREE.PlaneGeometry(0.6 * haut, 0.92 * haut), new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
    prise.position.y = -0.46 * haut;
    g.add(prise);
    this.cibles.push({ objet: prise, vetement: tourne });
    let [age, avance] = [0, 0];
    this.animer(g, retard, 0.7, (k, _, dt) => {
      age += k > 0 ? dt : 0;
      // il tire vers nous celui qui est mieux ; l'autre recule
      const but = this.scene === "mieux" && this.visee?.nom === "mieux" && this.visee.age > CONTACT ? (nom === "mieux" ? 1 : -1) : 0;
      avance += (but - avance) * Math.min(1, dt * 4.5);
      if (this.tenu?.quoi !== tourne) {
        // lâché, il finit son tour et se remet de face
        tourne.angle += tourne.elan * dt;
        tourne.elan *= Math.exp(-dt * 1.6);
        if (Math.abs(tourne.elan) < 2.2) tourne.angle += (Math.round(tourne.angle / (2 * Math.PI)) * 2 * Math.PI - tourne.angle) * Math.min(1, dt * 2.6);
      }
      g.scale.setScalar(Math.max(0.001, rebond(k) * (1 + (avance > 0 ? 0.16 : 0.3) * avance)));
      g.position.set(x * (nom === "mieux" ? 1 - 0.3 * avance : 1), y + Math.max(0, avance) * 0.03, FACE + 0.06 + Math.max(0, avance) * 0.2);
      g.rotation.set(0, tourne.angle + Math.sin(this.temps * 0.8) * 0.06, 0.16 * Math.exp(-age * 0.9) * Math.sin(age * 4.2));
    }, groupe);
  }

  /** Une réponse : un chiffre ou un mot en grand, et sa légende. Sa main souligne le grand mot. */
  private ardoise(groupe: THREE.Group, l: number, { titre, grand, legende }: Ardoise) {
    const large = l - 0.14;
    let trait = 0.8;
    this.page(groupe, l, titre, (k) => {
      // un chiffre court s'écrit très grand ; une phrase, sur deux lignes
      const long = mesurer(k, grand, 0.2, 700);
      const haut = long > large * 1.45 ? couper(k, grand, 0.17, large, 2) : [grand];
      const taille = haut.length > 1 ? 0.17 : Math.min(0.3, (0.2 * large) / long);
      let y = 0.98;
      for (const t of haut) {
        k.texte(t, 0.07, y, taille, { gras: 700, couleur: LUEUR, large });
        y -= taille * 1.08;
      }
      trait = y + taille * 0.72;
      k.bloc(0.07, trait - 0.035, 0.22, 0.012, 0.006, LUEUR);
      y = trait - 0.15;
      for (const t of couper(k, legende, 0.088, large, 4)) {
        k.texte(t, 0.07, y, 0.088, { large });
        y -= 0.112;
      }
    });
    this.reperer("ardoise", groupe, [-l / 2 + 0.1, ECRAN.bas + trait - 0.05, FACE], [-l / 2 + 0.3, ECRAN.bas + trait - 0.05, FACE], true);
  }

  /** La note : il touche l'étiquette du vêtement et en tire la lettre ; dessous, l'échelle de A à E. */
  private note(groupe: THREE.Group, l: number, p: Product, couleur: string) {
    const sorte = PHOTOS[p.category];
    const r = Math.min(0.19, l * 0.16);
    const x = sorte ? l / 4 : 0;
    const centre = ECRAN.bas + 0.88;
    const pas = (l - 0.14) / 5;
    this.page(groupe, l, "La note", (k) => {
      if (p.eco_cost) {
        k.texte(Math.round(p.eco_cost).toLocaleString("fr-FR").replace(/\u202f/g, " "), l / 2 + x, 0.49, 0.135, { gras: 700, cale: "center", large: r * 2.5 });
        k.texte("points d'impact", l / 2 + x, 0.39, 0.072, { couleur: "#a9e6cb", cale: "center", large: r * 2.6 });
      }
      GRADES.forEach((g, i) => {
        k.c.globalAlpha = g === p.global_grade ? 1 : 0.5;
        k.bloc(0.07 + i * pas + 0.012, 0.09, pas - 0.024, 0.18, 0.03, GRADE_COLOR[g]);
        k.c.globalAlpha = 1;
        k.texte(g, 0.07 + (i + 0.5) * pas, 0.132, 0.13, { gras: 700, couleur: NUIT, cale: "center" });
      });
    });
    const haut = Math.min((HAUT[p.category] ?? 1.1) * 0.74, (l / 2 + 0.03) / 0.75);
    const crochet = ECRAN.bas + ECRAN.haut - 0.23;
    const carte: [number, number] = sorte ? [-l / 4 + 0.036 * haut, crochet - (sorte.pinces ? NOEUD.pinces : NOEUD.cintre) * haut - 0.13 * haut] : [x, centre];
    const lettre = this.medaille(groupe, p.global_grade, r, x, centre, 0, sorte ? carte : undefined, this.quand("lettre", 5));
    const zone = new THREE.Mesh(new THREE.CircleGeometry(r * 1.2, 24), new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
    lettre.add(zone);
    this.cibles.push({ objet: zone, lettre: true });
    const q = cadre(pas + 0.014, 0.226, 0.014);
    const rang = GRADES.indexOf(p.global_grade);
    this.animer(q, 0.3, 1.5, (k) => {
      q.position.set(-l / 2 + 0.07 + (0.5 + rang * doux(k)) * pas, ECRAN.bas + 0.18, FACE + 0.02);
      q.scale.setScalar(Math.max(0.001, Math.min(1, k * 6)));
    }, groupe, this.quand("lettre", 5));
    this.reperer("lettre", groupe, [carte[0] - (sorte ? 0 : r), carte[1], FACE + 0.15], [carte[0] + (sorte ? 0.1 : -r), carte[1] + 0.02, FACE + 0.17], true);
    this.reperer("points", groupe, [x - r, ECRAN.bas + 0.47, FACE]);
    this.reperer("echelle", groupe, [-l / 2 + 0.2, ECRAN.bas + 0.2, FACE], [-l / 2 + 0.4, ECRAN.bas + 0.2, FACE], true);
    if (!sorte) return;
    this.reperer("vetement", groupe, [-l / 4 + 0.1, crochet - 0.42 * haut, FACE + 0.15], [-l / 4 - 0.1, crochet - 0.42 * haut, FACE + 0.15], true);
    void this.pendre(groupe, p, couleur, haut, -l / 4, crochet, 0.1, "seul");
  }

  /** Mieux : les deux vêtements côte à côte, et la différence. */
  private mieux(groupe: THREE.Group, l: number, p: Product, m: Product, couleurs: string[]) {
    const r = Math.min(0.105, l * 0.09);
    const haut = Math.min(0.86, (l / 2 - 0.03) / 0.75);
    const g = gain(p, m);
    const [x, y] = [l / 4, ECRAN.bas + ECRAN.haut - 0.21];
    this.page(groupe, l, "Mieux", (k) => {
      k.bloc(0.07, 0.07, l - 0.14, 0.18, 0.05, LUEUR);
      if (g) k.texte(`${g.pourcent} % d'impact en moins`, l / 2, 0.127, 0.095, { gras: 700, couleur: NUIT, cale: "center", large: l - 0.22 });
      // une flèche, de l'un vers l'autre
      const q = k.c;
      q.strokeStyle = LUEUR;
      q.lineWidth = 0.02 * FIN;
      q.lineCap = q.lineJoin = "round";
      q.beginPath();
      const [cx, cy] = [(l / 2) * FIN, (ECRAN.haut - 0.41) * FIN];
      q.moveTo(cx - 0.08 * FIN, cy);
      q.lineTo(cx + 0.08 * FIN, cy);
      q.moveTo(cx + 0.03 * FIN, cy - 0.05 * FIN);
      q.lineTo(cx + 0.08 * FIN, cy);
      q.lineTo(cx + 0.03 * FIN, cy + 0.05 * FIN);
      q.stroke();
    });
    this.medaille(groupe, p.global_grade, r, -x, ECRAN.bas + 0.41, 0.1);
    this.medaille(groupe, m.global_grade, r, x, ECRAN.bas + 0.41, 1);
    void this.pendre(groupe, p, couleurs[0], haut, -x, y, 0, "avant");
    void this.pendre(groupe, m, couleurs[1], haut, x, y, 0.8, "mieux");
    // il le tire vers nous
    this.reperer("mieux", groupe, [l * 0.1, y - haut * 0.45, FACE + 0.1], [-l * 0.14, y - haut * 0.45, FACE + 0.2]);
    this.reperer("gain", groupe, [-l / 2 + 0.2, ECRAN.bas + 0.16, FACE], [-l / 2 + 0.42, ECRAN.bas + 0.16, FACE], true);
  }

  /** La place que prend vraiment ce gaz : la boule naît entre ses mains, puis va se poser, à sa vraie taille, plus loin. */
  private boule(kg: number) {
    const r = diametreCO2(kg) / 2;
    const { x, z } = placerBoule(r, this.distance, this.plan.libre);
    // plus elle est loin, plus ses mots sont grands : on les lit toujours aussi bien
    const loin = (this.distance - z) / 3;
    // trop grande pour l'image : ses mots restent au milieu de ce que l'on voit d'elle
    const vue = Math.min(r, (this.plan.libre[1] / this.distance) * (this.distance - z) - x);
    const milieu = (vue - r) / 2;
    const { objet: g, boule, ombre, mot, regle, temps } = construireBoule(kg, r, loin, milieu);
    const sommet = Math.min(2 * r + 0.26, ECRAN.bas + ECRAN.haut + 0.04);
    const petite = Math.min(0.3, r);
    const main = new THREE.Vector3();
    g.position.set(x, 0, z);
    this.animer(g, 0.45, 2.9, (k, t) => {
      temps.value = t;
      // d'abord entre ses mains, puis vers sa place
      const [nait, va] = [doux(Math.min(1, k / 0.4)), doux(THREE.MathUtils.clamp((k - 0.42) / 0.58, 0, 1))];
      const q = Math.max(0.001, nait * petite + va * (r - petite));
      boule.scale.set(q * (1 + 0.012 * Math.sin(t * 1.3)), q * (1 - 0.012 * Math.sin(t * 1.3)), q);
      if (va < 1) this.lieu.worldToLocal(main.copy(this.pos).add(new THREE.Vector3(Math.sin(this.cap + this.buste), 0, Math.cos(this.cap + this.buste)).multiplyScalar(0.42))).setY(1.24).sub(g.position);
      boule.position.set(main.x * (1 - va), main.y * (1 - va) + (r + 0.03) * va, main.z * (1 - va));
      ombre.scale.setScalar(Math.max(0.001, q * va));
      ombre.position.set(boule.position.x, 0.006, boule.position.z);
      const fin = doux(THREE.MathUtils.clamp((k - 0.72) / 0.28, 0, 1));
      mot.position.set(milieu, sommet, r * 0.3);
      mot.scale.setScalar(Math.max(0.001, fin) * loin);
      // au sol, devant elle, mais pas plus près de nous que lui
      regle.position.set(0, 0.04, Math.min(r, -0.05 - z));
      regle.scale.x = Math.max(0.001, fin);
      regle.material.opacity = fin;
    });
    this.reperer("kilos", g, [milieu - 0.36 * loin, sommet - 0.06, r * 0.3]);
    this.reperer("boule", g, [-r * 0.98, r * 1.05, 0], [-r * 0.35, r * 1.55, r * 0.5]);
  }

  /** Les étapes, comme les prévisions des jours à venir : une ligne chacune, la plus lourde en haut. */
  private etapes(groupe: THREE.Group, l: number, liste: Colonne[]) {
    const plus = Math.max(...liste.map((c) => c.part));
    const ligne = Math.min(0.28, (ECRAN.haut - 0.28) / liste.length);
    const [bord, large] = [0.07, l - 0.14];
    this.page(groupe, l, "D'où vient l'impact", (k) => liste.forEach((_, i) => k.bloc(bord, ECRAN.haut - 0.23 - (i + 1) * ligne + 0.03, large, 0.05, 0.025, "rgba(190,255,226,.16)")));
    liste.forEach((c, i) => {
      const g = new THREE.Group();
      const long = Math.max(0.06, (c.part / plus) * large);
      const couleur = new THREE.Color(LEVEL_COLOR[c.niveau]);
      const m = new THREE.MeshStandardMaterial({ color: couleur, emissive: couleur, emissiveIntensity: 0.6, roughness: 0.4, transparent: true });
      const geo = new THREE.CapsuleGeometry(0.025, 1, 8, 20);
      geo.rotateZ(Math.PI / 2);
      const barre = new THREE.Mesh(geo, m);
      const mot = feuille(large, 0.14, (k) => {
        k.texte(`${c.part} %`, large, 0.035, 0.115, { gras: 700, cale: "right", large: 0.34 });
        k.texte(c.court, 0, 0.035, 0.092, { large: large - 0.36 });
      });
      // toute la ligne, pour le doigt
      const zone = new THREE.Mesh(new THREE.PlaneGeometry(l, ligne), new THREE.MeshBasicMaterial({ visible: false }));
      zone.position.set(0, ligne / 2 - 0.025, 0.03);
      g.add(barre, mot, zone);
      const y = ECRAN.bas + ECRAN.haut - 0.23 - (i + 1) * ligne + 0.055;
      // la barre : deux bouts ronds qui gardent leur forme, et un milieu qui s'allonge
      const base = (geo.attributes.position.array as Float32Array).slice();
      const allonger = (longueur: number) => {
        const a = geo.attributes.position as THREE.BufferAttribute;
        for (let j = 0; j < a.count; j++) a.setX(j, base[j * 3] < 0 ? base[j * 3] + 0.5 + 0.025 : base[j * 3] - 0.5 + Math.max(0.032, longueur - 0.025));
        a.needsUpdate = true;
      };
      let [force, vue] = [0, -1];
      this.animer(g, i * 0.16, 0.8, (k) => {
        force += ((this.choisie === c ? 1 : 0) - force) * 0.18;
        const autre = this.choisie && this.choisie !== c;
        if (k !== vue) allonger(long * doux((vue = k)));
        barre.position.x = -large / 2;
        barre.scale.set(1, 1 + 0.35 * force, 1 + 0.35 * force);
        m.emissiveIntensity = 0.6 + 0.35 * force;
        m.opacity += ((autre ? 0.5 : Math.min(1, k * 5)) - m.opacity) * 0.2;
        mot.position.set(0, 0.095 + 0.008 * force, 0.004);
        mot.material.opacity += ((autre ? 0.6 : doux(k)) - mot.material.opacity) * 0.2;
        // celle qu'il touche sort de l'écran
        g.position.set(0, y, FACE + 0.02 + 0.07 * force);
      }, groupe);
      this.cibles.push({ objet: zone, colonne: c });
      this.reperer(`etape${i}`, g, [-large / 2 + 0.12, 0, 0.02], [-large / 2 + 0.26, 0, 0.02], true);
    });
    this.choisie = null;
  }
  private choisie: Colonne | null = null;

  // ── parler ──────────────────────────────────────────────────────────────────────────────────────────────────────
  parler(actif: boolean, geste?: Geste) {
    this.corps.parle = actif;
    if (!actif) this.corps.dire("");
    this.geste = actif ? (geste ?? null) : null;
  }
  /** Il montre de la main ce dont il parle ; rien : il baisse le bras et nous parle. */
  viser(nom?: string) {
    this.visee = nom && this.reperes.has(nom) ? { nom, age: 0 } : null;
    // l'étape qu'il montre s'éclaire, les autres attendent
    if (this.scene === "etapes") this.choisie = nom?.startsWith("etape") ? (this.cibles.filter((c) => c.colonne)[Number(nom.slice(5))]?.colonne ?? null) : null;
  }
  /** Il commence ce morceau. `suivi` : les vrais sons de l'enregistrement et l'heure de ce qu'on entend ; sinon il les devine. */
  levres(texte: string, duree?: number, suivi?: Suivi) {
    if (suivi) this.corps.suivre(suivi.sons, suivi.heure);
    else this.corps.dire(texte, duree);
  }
  mot(caractere: number) {
    this.corps.caler(caractere);
  }

  // ── le doigt ────────────────────────────────────────────────────────────────────────────────────────────────────
  /** Où le rayon traverse la vitre ouverte, dans son repère. */
  private surVitre(r: THREE.Raycaster): THREE.Vector3 | null {
    const v = this.vitre;
    if (!v || v.t < 0.6) return null;
    const t = r.intersectObject(v.zone)[0];
    return t ? v.groupe.worldToLocal(t.point.clone()) : null;
  }
  /** Le doigt se pose, de -1 à 1 : tient-il un vêtement, ou la page de l'écran ? */
  saisir(x: number, y: number): boolean {
    this.tenu = null;
    if (!this.present) return false;
    const r = new THREE.Raycaster();
    r.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const c = r.intersectObjects(this.cibles.filter((q) => q.vetement).map((q) => q.objet))[0];
    const vetement = c && this.cibles.find((q) => q.objet === c.object)!.vetement!;
    // devant la boule, il n'y a pas d'écran : on balaie dans l'air
    const boule = this.scene === "climat" && r.intersectObjects(this.decor.filter((a) => !a.part).map((a) => a.objet), true).length > 0;
    if (vetement || boule || this.surVitre(r)) this.tenu = { quoi: vetement ?? "page", dx: 0 };
    return !!this.tenu;
  }
  /** Le doigt glisse, en part de la largeur de l'image, pendant `dt` secondes. */
  glisser(dx: number, dt: number) {
    const { tenu } = this;
    if (!tenu) return;
    tenu.dx += dx;
    if (tenu.quoi !== "page") {
      tenu.quoi.angle += dx * 7;
      tenu.quoi.elan = THREE.MathUtils.clamp((dx * 7) / Math.max(0.008, dt), -14, 14);
      return;
    }
    const q = this.feuillets.find((p) => !p.part);
    if (q) q.g.position.x = q.but = tenu.dx * 2 * this.demi * 0.8;
  }
  /** Le doigt se lève : 1, on veut la partie suivante, -1, celle d'avant. */
  lacher(): -1 | 0 | 1 {
    const { tenu } = this;
    this.tenu = null;
    const q = this.feuillets.find((p) => !p.part);
    if (q) q.but = 0;
    return tenu?.quoi === "page" && Math.abs(tenu.dx) > 0.12 ? (tenu.dx < 0 ? 1 : -1) : 0;
  }
  /** Touche l'image, de -1 à 1 : l'écran, lui, ou le sol où il doit venir. */
  toucher(x: number, y: number): "ecran" | "guide" | "sol" | null {
    if (!this.present) return null;
    const r = new THREE.Raycaster();
    r.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const c = r.intersectObjects(this.cibles.map((q) => q.objet))[0];
    const verre = this.surVitre(r);
    if (verre) this.vitre!.toucher(verre.x, verre.y);
    if (c) {
      const { colonne, lettre, vetement } = this.cibles.find((q) => q.objet === c.object)!;
      if (colonne) this.onColonne((this.choisie = colonne));
      else if (lettre) this.onLettre();
      else if (vetement) vetement.elan = 7.5;
      return "ecran";
    }
    if (verre) return "ecran";
    const { origin: o, direction: d } = r.ray;
    // distance du rayon à l'axe du corps
    const k = ((this.pos.x - o.x) * d.x + (this.pos.z - o.z) * d.z) / (d.x * d.x + d.z * d.z);
    const h = o.y + d.y * k;
    if (k > 0 && Math.hypot(o.x + d.x * k - this.pos.x, o.z + d.z * k - this.pos.z) < 0.3 && h > 0 && h < 1.85) {
      if (this.arrive && !this.corps.parle) this.corps.jouer("saluer");
      return "guide";
    }
    if (d.y > -0.05) return null;
    const s = -o.y / d.y;
    const but = new THREE.Vector3(o.x + d.x * s, 0, o.z + d.z * s);
    const loin = Math.hypot(but.x - o.x, but.z - o.z);
    if (loin > 7) return null;
    // jamais dans nos pieds
    if (loin < 1.3) but.set(o.x + ((but.x - o.x) / loin) * 1.3, 0, o.z + ((but.z - o.z) / loin) * 1.3);
    this.repere.position.set(but.x, 0.01, but.z);
    (this.repere.material as THREE.MeshBasicMaterial).opacity = 1;
    this.poserLieu(but.x, but.z);
    this.aller(this.poste());
    return "sol";
  }

  // ── le téléphone ────────────────────────────────────────────────────────────────────────────────────────────────
  orienter(q: THREE.Quaternion) {
    const premier = !this.regardVoulu;
    this.regardVoulu = (this.regardVoulu ?? new THREE.Quaternion()).copy(q);
    if (!premier) return;
    this.camera.quaternion.copy(q);
    // les capteurs se sont fait attendre : il est entré sans savoir où l'on regardait
    if (this.present && this.video) this.recentrer();
  }
  /** Sans capteurs : le doigt ou la souris fait tourner la vue, en part de l'écran. */
  private tournee = false;
  tourner(dx: number, dy: number) {
    if (this.regardVoulu || this.session) return;
    this.camera.rotation.order = "YXZ";
    this.tournee = true;
    this.camera.rotation.y += dx * 1.1;
    this.camera.rotation.x = THREE.MathUtils.clamp(this.camera.rotation.x + dy * 0.8, -0.9, 0.5);
  }
  /** Taille de l'image de la caméra : l'angle de vue de la 3D doit être le même. */
  filmer(video: { l: number; h: number } | null) {
    this.video = video;
    this.taille();
  }
  /** Lumière de la pièce, de 0 (noir) à 1 (blanc), lue dans l'image de la caméra. */
  eclairer(clarte: number, chaleur: number) {
    this.lumiere.voulue = THREE.MathUtils.clamp(0.5 + clarte * 1.15, 0.6, 1.35);
    const c = THREE.MathUtils.clamp(chaleur, -0.12, 0.12);
    this.ciel.color.setRGB(1 + c, 0.97, 0.93 - c);
  }
  taille() {
    const { clientWidth: l, clientHeight: h } = this.dom;
    if (!l || !h || this.session) return;
    this.rendu.setPixelRatio(Math.min(window.devicePixelRatio, this.finesse));
    this.rendu.setSize(l, h, false);
    this.camera.aspect = l / h;
    if (this.miroir) return this.cadrerMiroir(l, h);
    this.camera.fov = this.video ? angleVertical(this.video, { l, h }) : l < h ? 62 : 46;
    this.camera.updateProjectionMatrix();
    const haut = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const demi = haut * this.camera.aspect;
    // écran large : le texte occupe la droite (guide.css), lui et son décor tiennent dans ce qui reste
    const libre = l < h ? 1 : 1 - (Math.min(400, 0.44 * l) + 40) / l;
    // assez loin pour que lui et ce qu'il montre tiennent dans la largeur, puis dans la hauteur : écran debout, le texte est en bas
    const large = THREE.MathUtils.clamp(0.95 / (demi * libre), 2.6, 3.4);
    const cadre = cadrer(haut, l < h ? -1 + 360 / h : -0.97, l < h ? 1 - 150 / h : 0.94, large);
    this.distance = cadre.distance;
    if (!this.regardVoulu && !this.tournee) this.camera.rotation.x = -cadre.penche;
    // sans l'image de la pièce, on décale le dessin : il reste vu de face ; avec elle, on tourne vers la gauche
    this.biais = this.video ? Math.atan(demi * (1 - libre)) : 0;
    if (!this.video && libre < 1) this.camera.setViewOffset(l, h, ((1 - libre) * l) / 2, 0, l, h);
    else this.camera.clearViewOffset();
    this.demi = demi * libre;
    const avant = this.plan.ecran.l;
    this.plan = plateau(this.demi * this.distance, this.distance, this.carrure);
    // le téléphone a tourné : tout reprend sa place
    if (this.montrant && Math.abs(this.plan.ecran.l - avant) > 0.05) {
      this.recentrer();
      this.montrer(...this.montrant);
    }
  }

  // ── WebXR ───────────────────────────────────────────────────────────────────────────────────────────────────────
  static async saitXR(): Promise<boolean> {
    try {
      return !!(await navigator.xr?.isSessionSupported("immersive-ar"));
    } catch {
      return false;
    }
  }
  /** À appeler pendant un appui : le téléphone suit vraiment la pièce, le guide y est posé. */
  async ouvrirXR(par_dessus: HTMLElement): Promise<void> {
    const session = await navigator.xr!.requestSession("immersive-ar", { requiredFeatures: ["hit-test", "dom-overlay"], domOverlay: { root: par_dessus } } as XRSessionInit);
    this.session = session;
    session.addEventListener("end", () => {
      this.sonde = null;
      this.session = null;
      this.rendu.xr.enabled = false;
      this.camera.position.set(0, HAUTEUR, 0);
      this.camera.rotation.set(0, 0, 0);
      this.tournee = false;
      this.taille();
      this.onFinXR();
    });
    this.rendu.xr.enabled = true;
    this.rendu.xr.setReferenceSpaceType("local");
    await this.rendu.xr.setSession(session);
    const vue = await session.requestReferenceSpace("viewer");
    this.sonde = (await session.requestHitTestSource!({ space: vue })) ?? null;
    this.sol = false;
    this.onSol(false);
  }
  /** Cherche le sol : une surface à plat, bien plus basse que le téléphone. */
  private chercherSol(image: XRFrame) {
    const espace = this.rendu.xr.getReferenceSpace();
    if (!this.sonde || !espace) return;
    for (const touche of image.getHitTestResults(this.sonde)) {
      const pose = touche.getPose(espace);
      if (!pose) continue;
      const { position: p, orientation: o } = pose.transform;
      const droite = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(o.x, o.y, o.z, o.w)).y;
      const oeil = this.camera.position;
      if (droite < 0.95 || oeil.y - p.y < 0.7) continue;
      // le sol devient la hauteur zéro
      this.rendu.xr.setReferenceSpace(espace.getOffsetReferenceSpace(new XRRigidTransform({ x: 0, y: p.y, z: 0 })));
      this.camera.position.y -= p.y;
      this.sol = true;
      const loin = Math.hypot(p.x - oeil.x, p.z - oeil.z);
      this.distance = THREE.MathUtils.clamp(loin, 2.7, 3.4);
      this.plan = plateau(1, this.distance, this.carrure);
      this.onSol(true);
      return;
    }
  }

  // ── chaque image ────────────────────────────────────────────────────────────────────────────────────────────────
  tourne(oui: boolean) {
    this.avant = 0;
    this.rendu.setAnimationLoop(oui ? (t, image) => this.boucle(t, image) : null);
  }
  private boucle(t: number, image?: XRFrame) {
    const dt = this.avant ? Math.min(0.1, (t - this.avant) / 1000) : 0;
    this.avant = t;
    if (image && !this.sol) this.chercherSol(image);
    this.avancer(dt);
    // son ombre est redessinée une image sur deux : personne ne le voit, et c'est le quart du travail en moins
    this.rendu.shadowMap.needsUpdate = this.mesure.images % 2 === 0;
    // avant de dessiner : changer de finesse efface l'image
    const finesse = this.session || !dt ? null : this.rythme.image(dt, this.rendu.getPixelRatio());
    if (finesse) this.rendu.setPixelRatio((this.finesse = finesse));
    this.dessiner();
    this.mesure.images++;
  }
  /**
   * three.js ne transmet la pose du corps qu'une fois par numéro d'image, et l'ombre, quand elle est dessinée, prend déjà le
   * numéro suivant. Comme elle ne l'est qu'une image sur deux, une image sur deux montrait la pose d'avant : gestes saccadés,
   * lèvres en retard. Un numéro de plus, et chaque image a sa pose.
   */
  private dessiner() {
    this.rendu.info.render.frame++;
    this.rendu.render(this.monde, this.camera);
  }
  /**
   * Avant la visite, tout ce qu'il montrera est construit une fois, hors de l'image : le téléphone prépare ses calculs de
   * lumière et reçoit les photos. Sinon, chaque nouvel objet arrêterait le mouvement un instant.
   */
  async preparer(scenes: Scene[], fiche: Product, mieux: Product | null) {
    const [pos, present] = [this.pos.clone(), this.present];
    this.repetition = true;
    for (const s of scenes) {
      this.montrer(s, fiche, mieux);
      await Promise.all(this.photos.values()).catch(() => undefined);
      // les photos arrivées s'accrochent à l'écran
      await new Promise((ok) => window.setTimeout(ok));
      if (this.vitre) this.vitre.groupe.visible = true;
      this.lueur.visible = true;
      for (const a of this.decor) a.dessiner(1, 0, 0);
      await this.rendu.compileAsync(this.monde, this.camera).catch(() => undefined);
      this.monde.traverse((o) => o instanceof THREE.Mesh && (o.material as THREE.MeshStandardMaterial).map && this.rendu.initTexture((o.material as THREE.MeshStandardMaterial).map!));
      this.ranger();
      for (const a of this.decor.splice(0)) {
        a.objet.removeFromParent();
        this.jeter(a.objet);
      }
      this.feuillets.splice(0).forEach((q) => q.g.removeFromParent());
    }
    this.repetition = false;
    if (this.vitre) this.vitre.groupe.visible = false;
    Object.assign(this, { scene: null, montrant: null, but: null, arrive: true, present });
    this.pos.copy(pos);
  }
  avancer(dt: number) {
    this.temps += dt;
    if (this.arrive) this.age += dt;
    if (this.regardVoulu && !this.session) this.camera.quaternion.slerp(this.regardVoulu, Math.min(1, dt * 22));
    if (this.vers) {
      this.camera.position.lerp(this.vers.oeil, this.vers.proche ? 1 : Math.min(1, dt * 7));
      this.vers.proche = false;
      this.camera.lookAt(this.pos.x, this.camera.position.y, this.pos.z);
    }
    this.camera.updateMatrixWorld();
    const oeil = this.camera.getWorldPosition(new THREE.Vector3());
    if (this.present) this.marcher(dt, oeil);
    this.presenter(dt, oeil);
    this.corps.aimable = this.arrive;
    this.corps.vitesse = Math.max(this.vitesse, this.pivot * 0.24);
    this.corps.cap = this.cap;
    this.corps.groupe.position.copy(this.pos);
    this.corps.image(dt);
    this.eclairerDoigt();

    for (const a of [...this.decor]) {
      if (a.part) a.t = Math.max(0, a.t - (dt / Math.min(0.8, a.duree)) * 2.6);
      else if (a.page && (this.vitre?.t ?? 0) < 0.72) a.dessiner(0, this.temps, 0);
      else if (a.attend && !a.attend()) a.dessiner(0, this.temps, 0);
      else if (a.retard > 0) a.retard -= dt;
      else a.t = Math.min(1, a.t + dt / a.duree);
      if (a.part && a.t <= 0) {
        a.objet.removeFromParent();
        this.decor.splice(this.decor.indexOf(a), 1);
        this.jeter(a.objet);
      } else a.dessiner(a.t, this.temps, dt);
    }
    if (this.vitre) {
      // elle attend son geste pour s'ouvrir
      const geste = this.elan && this.elan.age < this.elan.debut;
      const ouverte = this.present && !!this.scene && this.scene !== "climat" && (this.vitre.t > 0.5 || !geste);
      this.vitre.avancer(dt, this.temps, ouverte);
      this.vitre.groupe.visible = this.vitre.t > 0;
      this.lampe.intensity = 0.6 * this.vitre.eclat * Math.min(1, this.lumiere.ici);
      for (const q of [...this.feuillets]) {
        if (!geste && this.tenu?.quoi !== "page") q.g.position.x += (q.but - q.g.position.x) * Math.min(1, dt * 7);
        if (!q.part || q.g.children.length) continue;
        q.g.removeFromParent();
        this.feuillets.splice(this.feuillets.indexOf(q), 1);
      }
    }
    const r = this.repere.material as THREE.MeshBasicMaterial;
    r.opacity = Math.max(0, r.opacity - dt * 0.9);
    this.repere.visible = r.opacity > 0.01;

    // la lumière de la pièce, doucement
    this.lumiere.ici += (this.lumiere.voulue - this.lumiere.ici) * Math.min(1, dt * 2);
    this.ciel.intensity = 1.9 * this.lumiere.ici;
    this.soleil.intensity = 1.5 * this.lumiere.ici;
    this.appoint.intensity = (this.video || this.session ? 1.15 : 2.1) * this.lumiere.ici;
    const c = this.lieu.position;
    this.soleil.position.set(c.x + 0.7, 4.2, c.z + 0.4).add(new THREE.Vector3(Math.sin(this.sens), 0, Math.cos(this.sens)).multiplyScalar(0.8));
    this.soleil.target.position.set(c.x, 0.6, c.z);
    this.appoint.position.copy(oeil).setY(oeil.y + 0.5);
    this.appoint.target.position.set(this.pos.x, 1.3, this.pos.z);
    this.chercher();
  }
  private marcher(dt: number, oeil: THREE.Vector3) {
    let voulue = 0;
    let tourne = 0;
    const pivoter = (but: number, vif: number) => {
      const a = THREE.MathUtils.clamp(ecart(this.cap, but) * Math.min(1, dt * vif), -4 * dt, 4 * dt);
      this.cap += a;
      tourne = dt ? Math.min(1, Math.abs(a / dt) / 1.6) : 0;
    };
    if (this.but) {
      const d = Math.hypot(this.but.x - this.pos.x, this.but.z - this.pos.z);
      if (d < 0.03) this.but = null;
      else {
        const vers = Math.atan2(this.but.x - this.pos.x, this.but.z - this.pos.z);
        // un petit pas de côté se fait sans se retourner
        const court = d < 0.75 && this.vitesse < 0.3;
        pivoter(court ? this.cap + ecart(this.cap, vers) * 0.6 : vers, 8);
        const e = Math.abs(ecart(this.cap, vers));
        voulue = Math.min(VITESSE, 0.3 + d * 2.1) * Math.max(court ? 0.45 : 0.12, Math.cos(Math.min(1.45, e)));
        const pas = Math.min(d, this.vitesse * dt);
        this.pos.x += Math.sin(vers) * pas;
        this.pos.z += Math.cos(vers) * pas;
      }
    }
    if (!this.but) {
      const face = Math.atan2(oeil.x - this.pos.x, oeil.z - this.pos.z) + (this.scene ? PROFIL : 0);
      // il nous suit des yeux, et ne tourne le corps que si l'on se déplace vraiment
      if (!this.arrive || Math.abs(ecart(this.cap, face)) > 0.5) pivoter(face, 7);
      if (!this.arrive && Math.abs(ecart(this.cap, face)) < 0.06) {
        this.arrive = true;
        this.onArrive();
      }
    }
    this.vitesse += (voulue - this.vitesse) * Math.min(1, dt * 9);
    this.pivot += (tourne - this.pivot) * Math.min(1, dt * 10);
  }
  /** Un coup d'œil vers ce qu'il montre, le buste et la main y vont, puis il se retourne vers nous. */
  private presenter(dt: number, oeil: THREE.Vector3) {
    const { corps, visee, elan } = this;
    if (this.geste && this.arrive && !elan && Math.abs(this.vitesse) < 0.1) {
      corps.jouer(this.geste);
      this.geste = null;
    }
    const q = visee && this.reperes.get(visee.nom);
    const voulues: Partial<Record<Main, { ou: THREE.Vector3; paume: THREE.Vector3; index: number }>> = {};
    let vu: THREE.Vector3 | null = null;
    if (elan) {
      // il est d'abord à sa place, tourné vers l'écran : avant, sa main passerait dans son dos
      if (this.arrive || elan.age > 0) elan.age += dt;
      const k = doux(THREE.MathUtils.clamp((elan.age - elan.debut) / elan.duree, 0, 1));
      if (elan.age > 0) for (const m of elan.mains) voulues[m.main] = { ou: elan.alui !== undefined ? this.devantLui(m.de.clone().lerp(m.a, k)) : this.lieu.localToWorld(m.de.clone().lerp(m.a, k)), paume: elan.alui !== undefined ? m.paume.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.cap + this.buste - this.sens) : m.paume, index: 0 };
      vu = voulues.G?.ou.clone() ?? null;
      if (elan.age > elan.debut + elan.duree + 0.12) this.elan = null;
    } else if (visee && q && this.arrive) {
      const avant = visee.age;
      visee.age += dt;
      const { age } = visee;
      const p = new THREE.Vector3().lerpVectors(q.de, q.a, doux(THREE.MathUtils.clamp((age - CONTACT - 0.1) / (q.touche ? 0.8 : 1.5), 0, 1)));
      q.objet.updateWorldMatrix(true, false);
      q.objet.localToWorld(p);
      if (avant < CONTACT && age >= CONTACT) {
        this.touches.add(visee.nom);
        // il le fait tourner, pour montrer le vêtement entier
        if (visee.nom === "vetement" && this.suspendus[0]) this.suspendus[0].elan = -8;
        if (q.touche && this.vitre) {
          const c = this.vitre.groupe.worldToLocal(p.clone());
          this.vitre.toucher(c.x, c.y);
        }
      }
      if (age < 1.1 || (age > 2.9 && age < 3.3)) vu = p.clone();
      if (corps.parle && age < (q.touche ? 3.4 : 5)) {
        // la main s'arrête, pour notre œil, juste sur l'objet ; si l'objet est loin, elle reste pourtant près de lui
        const [e, o] = [this.lieu.worldToLocal(oeil.clone()), this.lieu.worldToLocal(p)];
        const epaule = this.lieu.worldToLocal(corps.epaule("G", new THREE.Vector3()));
        const z = Math.max(epaule.z + (q.touche ? -0.1 : 0.1), o.z + (q.touche ? 0.11 : 0.015));
        e.lerp(o, THREE.MathUtils.clamp((z - e.z) / (o.z - e.z || -1), 0, 1));
        // trop près de lui, il tendrait un bras plié : il le tend toujours franchement
        if (q.touche) e.x += 0.03;
        else e.x = Math.max(e.x, epaule.x + 0.56);
        voulues.G = { ou: this.lieu.localToWorld(e), paume: q.touche ? new THREE.Vector3(-0.15, -0.8, -0.6) : new THREE.Vector3(0, 0.8, 0.9), index: q.touche ? 1 : 0 };
      }
    }
    corps.regard = vu ?? (this.arrive || corps.parle ? oeil : null);
    for (const main of ["D", "G"] as const) {
      const [m, v] = [this.mains[main], voulues[main]];
      if (v) {
        const paume = v.paume.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.sens);
        if (m.force < 0.03) {
          m.cible.copy(v.ou);
          m.paume.copy(paume);
        } else {
          m.cible.lerp(v.ou, Math.min(1, dt * (elan ? 14 : 7)));
          m.paume.lerp(paume, Math.min(1, dt * 7));
        }
      }
      m.index += ((v?.index ?? 0) - m.index) * Math.min(1, dt * 8);
      m.force += ((v ? 1 : 0) - m.force) * Math.min(1, dt * (v ? (elan ? 8 : 5.5) : 3));
      Object.assign(corps.montre[main], { force: doux(m.force), index: m.index });
      // d'un endroit à l'autre, la main se décolle de l'écran, puis s'y repose
      const reste = v && !elan ? m.cible.distanceTo(v.ou) : 0;
      corps.montre[main].cible.copy(m.cible).addScaledVector(DEVANT.set(Math.sin(this.sens), 0, Math.cos(this.sens)), Math.min(0.1, reste * 0.35));
      corps.montre[main].paume.copy(m.paume);
    }
    // ses pieds restent en place ; c'est le buste qui va de l'écran à nous
    const buste = !this.scene || !this.arrive ? 0 : elan?.alui !== undefined ? elan.alui : voulues.G ? BUSTE.ecran : BUSTE.nous;
    this.buste += (buste - this.buste) * Math.min(1, dt * 3.2);
    corps.torsion = this.buste;
    // ses mains restent toujours devant la vitre
    const { mur } = corps;
    mur.force = this.vitre ? doux(Math.min(1, this.vitre.t * 2)) : 0;
    if (!this.vitre || !mur.force) return;
    this.vitre.groupe.getWorldPosition(mur.point);
    mur.vers.set(0, 0, 1).applyQuaternion(this.vitre.groupe.getWorldQuaternion(Q));
  }
  /** L'épaisseur des vêtements suspendus devant la vitre, à cet endroit du monde : sa main passe devant eux aussi. */
  private epaisseur(p: THREE.Vector3): number {
    let e = 0;
    for (const { objet: g, haut } of this.suspendus) {
      if (!this.vitre || !g.parent) continue;
      g.parent.worldToLocal(ICI.copy(p)).sub(g.position);
      const k = g.scale.x;
      // un bord doux : la main monte sur le vêtement au lieu de sauter
      const [x, y] = [1 - (Math.abs(ICI.x) - 0.36 * haut * k) / 0.1, 1 - (Math.abs(ICI.y + 0.5 * haut * k) - 0.46 * haut * k) / 0.1];
      e = Math.max(e, (g.position.z + 0.1 * haut * k) * doux(THREE.MathUtils.clamp(x, 0, 1)) * doux(THREE.MathUtils.clamp(y, 0, 1)));
    }
    return e;
  }
  /** Un endroit devant lui : x vers sa gauche, z vers l'avant, selon son buste. */
  private devantLui(v: THREE.Vector3): THREE.Vector3 {
    // elle est un peu plus petite que lui
    if (this.sexe === "femme") v.multiplyScalar(0.94);
    return v.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.cap + this.buste).add(this.pos);
  }
  /** La lumière au bout de son doigt, et l'écran qui la sent venir. */
  private eclairerDoigt() {
    const { index, force } = this.mains.G;
    const bout = this.corps.doigt("G", this.lueur.position);
    const k = force * index * (this.vitre?.t ?? 0);
    this.lueur.visible = k > 0.05;
    this.lueur.material.opacity = k * 0.9;
    this.lueur.quaternion.copy(this.camera.quaternion);
    if (!this.vitre) return;
    const c = this.vitre.groupe.worldToLocal(bout.clone());
    this.vitre.sentir(c.x, c.y, force * this.vitre.t * THREE.MathUtils.clamp(1.3 - Math.abs(c.z) * 3, 0, 1));
  }
  /** Est-il dans l'image ? Sinon, de quel côté ? */
  private chercher() {
    let cote: typeof this.cote = null;
    if (this.present && this.arrive) {
      const v = this.corps.bouche(new THREE.Vector3()).setY(1.2).applyMatrix4(this.camera.matrixWorldInverse);
      const demi = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect;
      if (v.z > -0.1 || Math.abs(v.x / v.z) > demi * 1.15) cote = v.x < 0 ? "gauche" : "droite";
    }
    if (cote !== this.cote) this.onCote((this.cote = cote));
  }

  private jeter(objet: THREE.Object3D) {
    objet.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = o.material as THREE.MeshBasicMaterial;
      if (!o.userData.garde) {
        o.geometry.dispose();
        m.map?.dispose();
      }
      // pendant la répétition, le calcul préparé resservira
      if (!this.repetition) m.dispose();
    });
  }

  /** Pour les essais automatiques. */
  etat() {
    const e = this.corps.bouche(new THREE.Vector3()).project(this.camera);
    return { sexe: this.sexe, tenue: this.apparence.tenue, devant: this.vitre?.t === 1 ? this.corps.devantMur() : null, scene: this.scene, arrive: this.arrive, present: this.present, tete: [e.x, e.y] as const, ouvert: this.vitre?.t ?? 0, colonnes: this.cibles.flatMap(({ objet, colonne }) => { const v = objet.getWorldPosition(new THREE.Vector3()).project(this.camera); return colonne ? [{ nom: colonne.court, x: v.x, y: v.y }] : []; }), montre: this.mains.G.force > 0.6 && !this.elan ? (this.visee?.nom ?? null) : null, pos: this.pos.toArray(), xr: !!this.session, sol: this.sol };
  }
  fermer() {
    this.tourne(false);
    void this.session?.end().catch(() => undefined);
    this.rendu.dispose();
    this.rendu.forceContextLoss();
  }
}
