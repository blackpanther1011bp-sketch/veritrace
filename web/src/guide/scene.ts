// Le guide en réalité augmentée : il est posé sur le sol de la pièce, à sa vraie taille, et présente le vêtement comme un
// bulletin météo : lui d'un côté, ce qu'il montre de l'autre, la main sur ce dont il parle.
// Deux façons de suivre le téléphone : WebXR quand il existe (Android : on peut tourner autour de lui), sinon l'image de la
// caméra et les capteurs d'orientation (iPhone : on reste sur place et on regarde autour de soi).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { GRADE_COLOR, GRADES, LEVEL_COLOR } from "../lib/grades";
import { PHOTOS, teintes } from "../lib/teintes";
import type { Grade, Product } from "../lib/types";
import type { Allure } from "../magasin/allure";
import { Apparence } from "../magasin/apparence";
import { gain } from "../lib/gain";
import { ecart } from "../magasin/chemin";
import { Corps } from "../magasin/corps";
import { etiquette } from "../magasin/dessins";
import { fichier, lireImage } from "../magasin/fichiers";
import { cintre, gonfler, NOEUD } from "../magasin/habits";
import type { Geste } from "../magasin/parole";
import { cadre, ecran, ENCRE, FACE, feuille, plaque, toile } from "./ecran";
import { colonnes, diametreCO2, type Colonne, type Scene } from "./explication";
import { ECRAN, placerBoule, plateau } from "./plateau";
import { angleVertical, cadrer, HAUTEUR, lacet } from "./regard";

const VITESSE = 1.25;
/** hauteur d'une photo de vêtement entière, en mètres, comme au magasin */
const HAUT: Record<string, number> = { "T-shirt": 1.1, Chemise: 1.16, Pull: 1.12, Sweat: 1.12, Jean: 1.32, Pantalon: 1.34, Robe: 1.36, Veste: 1.16, "Maillot de bain": 0.8, "Sous-vêtement": 1 };
/** debout devant l'écran, il garde le corps un peu tourné vers lui */
const PROFIL = 0.24;

interface Anime {
  objet: THREE.Object3D;
  /** de 0 (absent) à 1 (en place) */
  t: number;
  retard: number;
  duree: number;
  /** il s'en va */
  part: boolean;
  dessiner: (k: number, temps: number, dt: number) => void;
}
/** Un endroit qu'il peut montrer : la main va de `de` à `a`, dans le repère de `objet`. */
interface Repere {
  objet: THREE.Object3D;
  de: THREE.Vector3;
  a: THREE.Vector3;
}

const rebond = (t: number) => 1 + 2.1 * (t - 1) ** 3 + 1.1 * (t - 1) ** 2;
const doux = (t: number) => t * t * (3 - 2 * t);

export class SceneGuide {
  readonly mesure = { images: 0, duree: 0 };
  /** une colonne touchée */
  onColonne: (c: Colonne) => void = () => undefined;
  /** il est en place, face à nous */
  onArrive: () => void = () => undefined;
  /** il est hors de l'image : de quel côté le chercher */
  onCote: (cote: "gauche" | "droite" | null) => void = () => undefined;
  /** WebXR : le sol est trouvé (true), ou pas encore (false) */
  onSol: (trouve: boolean) => void = () => undefined;
  onFinXR: () => void = () => undefined;
  scene: Scene | null = null;

  private rendu: THREE.WebGLRenderer;
  private monde = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.05, 40);
  private ciel = new THREE.HemisphereLight(0xfff8ee, 0x9a9184, 1.9);
  private soleil = new THREE.DirectionalLight(0xfff2e2, 1.5);
  private appoint = new THREE.DirectionalLight(0xfff4e8, 1.15);
  private corps!: Corps;
  private apparence!: Apparence;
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
  private ecran: { groupe: THREE.Group; l: number; t: number } | null = null;
  private reperes = new Map<string, Repere>();
  private visee: { nom: string; age: number } | null = null;
  private main = { force: 0, cible: new THREE.Vector3() };
  private montrant: [Scene, Product, Product | null] | null = null;
  /** le geste à faire dès qu'il est arrêté */
  private geste: Geste | null = null;
  private pos = new THREE.Vector3();
  private cap = 0;
  private vitesse = 0;
  private but: THREE.Vector3 | null = null;
  private arrive = true;
  private present = false;

  private decor: Anime[] = [];
  private cibles: { objet: THREE.Object3D; colonne: Colonne }[] = [];
  private repere: THREE.Mesh;

  private regardVoulu: THREE.Quaternion | null = null;
  private video: { l: number; h: number } | null = null;
  private lumiere = { voulue: 1, ici: 1 };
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
    const [avatar, tete, relief, poils] = await Promise.all([s.gltf.loadAsync(fichier("avatar.glb")), ...["avatar-tete", "avatar-tete-relief", "avatar-poils"].map((n) => lireImage(fichier(`${n}.webp`)))] as const) as [Awaited<ReturnType<GLTFLoader["loadAsync"]>>, HTMLImageElement, HTMLImageElement, HTMLImageElement];
    s.apparence = new Apparence(avatar.scene, { tete, relief, poils }, s.gltf, lireImage);
    await s.apparence.appliquer(allure);
    s.corps = new Corps(avatar);
    s.corps.vif = true;
    // l'image est transparente : un bord de cheveu à moitié couvert laisserait voir la pièce à travers la tête
    s.corps.groupe.traverse((o) => {
      if (o instanceof THREE.Mesh) (o.material as THREE.Material).alphaToCoverage = false;
    });
    s.monde.add(s.corps.groupe);
    s.taille();
    s.placer(0);
    return s;
  }

  private constructor(private toile: HTMLCanvasElement) {
    this.rendu = new THREE.WebGLRenderer({ canvas: toile, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.rendu.setClearColor(0, 0);
    this.rendu.toneMapping = THREE.ACESFilmicToneMapping;
    this.rendu.toneMappingExposure = 0.6;
    this.rendu.shadowMap.enabled = true;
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
    this.camera.position.set(0, HAUTEUR, 0);
    this.monde.add(this.ciel, this.soleil, this.soleil.target, this.appoint, this.appoint.target, ombre, this.repere, this.lieu);
  }

  // ── où il est ───────────────────────────────────────────────────────────────────────────────────────────────────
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
    this.aller(this.place(this.scene ? this.plan.lui : 0));
  }
  private direction(): number {
    return lacet(this.camera.getWorldQuaternion(new THREE.Quaternion()));
  }

  // ── ce qu'il montre ─────────────────────────────────────────────────────────────────────────────────────────────
  private ranger() {
    for (const a of this.decor) a.part = true;
    this.cibles = [];
    this.reperes.clear();
    this.visee = null;
  }
  private animer(objet: THREE.Object3D, retard: number, duree: number, dessiner: Anime["dessiner"], dans: THREE.Object3D = this.lieu) {
    dessiner(0, 0, 0);
    dans.add(objet);
    this.decor.push({ objet, t: 0, retard, duree, part: false, dessiner });
  }
  private reperer(nom: string, objet: THREE.Object3D, de: [number, number, number], a: [number, number, number] = de) {
    this.reperes.set(nom, { objet, de: new THREE.Vector3(...de), a: new THREE.Vector3(...a) });
  }
  /** Change de partie : le décor d'avant s'en va, le nouveau arrive ; l'écran reste, sauf pour la boule. */
  montrer(scene: Scene, fiche: Product, mieux: Product | null) {
    this.ranger();
    this.scene = scene;
    this.montrant = [scene, fiche, mieux];
    this.aller(this.place(this.plan.lui));
    // deux vêtements du même type n'ont jamais la même couleur
    const couleurs = teintes(mieux ? [fiche, mieux] : [fiche]);
    if (scene === "climat" && fiche.climate_kg) return this.boule(fiche.climate_kg);
    const { groupe, l } = this.dresser();
    if (scene === "note") this.note(groupe, l, fiche, couleurs[0].nom);
    else if (scene === "etapes") this.etapes(groupe, l, colonnes(fiche));
    else if (mieux) this.mieux(groupe, l, fiche, mieux, couleurs.map((c) => c.nom));
  }

  /** L'écran, à sa place derrière lui ; refait si l'image a changé de forme. */
  private dresser() {
    const { l } = this.plan.ecran;
    if (this.ecran && Math.abs(this.ecran.l - l) > 0.02) {
      this.ecran.groupe.removeFromParent();
      this.jeter(this.ecran.groupe);
      this.ecran = null;
    }
    if (!this.ecran) {
      this.ecran = { groupe: ecran(l), l, t: 0 };
      this.ecran.groupe.visible = false;
      this.lieu.add(this.ecran.groupe);
    }
    this.ecran.groupe.position.set(this.plan.ecran.x, 0, this.plan.ecran.z);
    return this.ecran;
  }
  /** Une feuille de dessin sur toute la page, qui apparaît doucement. */
  private page(groupe: THREE.Group, l: number, titre: string, dessiner: Parameters<typeof feuille>[2]) {
    const f = feuille(l, ECRAN.haut, (k) => {
      k.texte(titre, 0.07, ECRAN.haut - 0.155, 0.105, { gras: 700, large: l - 0.14 });
      dessiner(k);
    });
    f.position.set(0, ECRAN.bas + ECRAN.haut / 2, FACE);
    this.animer(f, 0.35, 0.5, (k) => (f.material.opacity = doux(k)), groupe);
  }
  /** La lettre, en relief, qui arrive en tournant sur elle-même. */
  private medaille(groupe: THREE.Group, grade: Grade, r: number, x: number, y: number, retard: number) {
    const c = new THREE.Color(GRADE_COLOR[grade]);
    const disque = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.035, 64), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.12, roughness: 0.55 }));
    disque.rotation.x = Math.PI / 2;
    disque.castShadow = true;
    const texte = toile(256, 256, (q) => {
      q.fillStyle = "#0f1a14";
      q.font = '700 190px "IBM Plex Sans", sans-serif';
      q.textAlign = "center";
      q.fillText(grade, 128, 196);
    });
    const devant = plaque(texte, r * 1.75, r * 1.75);
    devant.position.z = 0.019;
    devant.renderOrder = 4;
    const derriere = devant.clone();
    derriere.position.z = -0.019;
    derriere.rotation.y = Math.PI;
    const g = new THREE.Group();
    g.add(disque, devant, derriere);
    this.animer(g, retard, 0.8, (k, t) => {
      g.scale.setScalar(Math.max(0.001, rebond(k)));
      g.position.set(x, y, FACE + 0.07);
      g.rotation.y = (1 - doux(k)) * -Math.PI * 2 + Math.sin(t * 0.9) * 0.1;
    }, groupe);
  }
  /** Un vêtement suspendu devant la page, qui se balance encore un peu. */
  private async pendre(groupe: THREE.Group, p: Product, couleur: string, haut: number, x: number, y: number, retard: number, nom = "") {
    const sorte = PHOTOS[p.category];
    if (!sorte) return;
    const pour = this.montrant;
    const src = `/vetements/${sorte.photo}-${couleur}.webp`;
    if (!this.photos.has(src)) this.photos.set(src, lireImage(src));
    const photo = await this.photos.get(src)!.catch(() => null);
    if (!photo || this.montrant !== pour) return;
    const m = new THREE.Texture(photo);
    m.colorSpace = THREE.SRGBColorSpace;
    m.anisotropy = 8;
    m.needsUpdate = true;
    const tissu = new THREE.Mesh(gonfler(photo, p.category, haut), new THREE.MeshStandardMaterial({ map: m, alphaTest: 0.5, roughness: 0.95 }));
    tissu.castShadow = true;
    const support = cintre(!!sorte.pinces, haut);
    const carte = new THREE.Mesh(new THREE.PlaneGeometry(0.136 * haut, 0.204 * haut), new THREE.MeshBasicMaterial({ map: etiquette(p.global_grade), alphaTest: 0.5, color: 0xf2efe8, toneMapped: false }));
    carte.position.set(0.036 * haut, -(sorte.pinces ? NOEUD.pinces : NOEUD.cintre) * haut - 0.136 * haut, 0.085 * haut + 0.01);
    carte.rotation.set(-0.06, 0, -0.08);
    const clou = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), new THREE.MeshStandardMaterial({ color: ENCRE, roughness: 0.5 }));
    const g = new THREE.Group();
    g.add(tissu, new THREE.Mesh(support.acier, new THREE.MeshStandardMaterial({ color: 0xb9b4a6, metalness: 0.85, roughness: 0.35 })), new THREE.Mesh(support.bois, new THREE.MeshStandardMaterial({ color: 0xb98250, roughness: 0.6 })), carte, clou);
    let [age, taille] = [0, 1];
    this.animer(g, retard, 0.7, (k, _, dt) => {
      age += k > 0 ? dt : 0;
      // celui qu'il montre s'avance, l'autre recule
      taille += ((this.scene === "mieux" && this.visee?.nom === "mieux" ? (nom === "mieux" ? 1.12 : 0.86) : 1) - taille) * Math.min(1, dt * 4);
      g.scale.setScalar(Math.max(0.001, rebond(k) * taille));
      g.position.set(x, y, FACE + 0.075 + (taille - 1) * 0.4);
      g.rotation.set(0, Math.sin(this.temps * 0.8) * 0.05, 0.16 * Math.exp(-age * 0.9) * Math.sin(age * 4.2));
    }, groupe);
  }

  /** La note : le vêtement, sa lettre, ses points, et l'échelle de A à E où un cadre glisse jusqu'à elle. */
  private note(groupe: THREE.Group, l: number, p: Product, couleur: string) {
    const photo = !!PHOTOS[p.category];
    const r = Math.min(0.21, l * 0.155);
    const x = photo ? -l / 2 + 0.1 + r : 0;
    const centre = ECRAN.bas + 0.98;
    const pas = (l - 0.14) / 5;
    this.page(groupe, l, "La note", (k) => {
      if (p.eco_cost) {
        k.texte(Math.round(p.eco_cost).toLocaleString("fr-FR").replace(/\u202f/g, " "), l / 2 + x, 0.56, 0.135, { gras: 700, cale: "center", large: r * 2.4 });
        k.texte("points d'impact", l / 2 + x, 0.455, 0.072, { cale: "center", large: r * 2.5 });
      }
      GRADES.forEach((g, i) => {
        k.bloc(0.07 + i * pas + 0.012, 0.1, pas - 0.024, 0.19, 0.03, GRADE_COLOR[g]);
        k.texte(g, 0.07 + (i + 0.5) * pas, 0.145, 0.13, { gras: 700, couleur: "#0f1a14", cale: "center" });
      });
    });
    this.medaille(groupe, p.global_grade, r, x, centre, 0.6);
    const q = cadre(pas + 0.014, 0.236, 0.018);
    const rang = GRADES.indexOf(p.global_grade);
    this.animer(q, 0.9, 1.5, (k) => {
      q.position.set(-l / 2 + 0.07 + (0.5 + rang * doux(k)) * pas, ECRAN.bas + 0.195, FACE + 0.004);
      q.scale.setScalar(Math.max(0.001, Math.min(1, k * 6)));
    }, groupe);
    const ici = -l / 2 + 0.07 + (rang + 0.5) * pas;
    this.reperer("lettre", groupe, [x - r * 0.95, centre - r * 0.5, 0]);
    this.reperer("points", groupe, [x - r * 0.9, ECRAN.bas + 0.47, 0], [x + r * 0.5, ECRAN.bas + 0.47, 0]);
    this.reperer("echelle", groupe, [-l / 2 + 0.1, ECRAN.bas + 0.1, 0], [ici - 0.03, ECRAN.bas + 0.1, 0]);
    if (photo) void this.pendre(groupe, p, couleur, Math.min((HAUT[p.category] ?? 1.1) * 0.78, (l / 2 + 0.06) / 0.75), l * 0.2, ECRAN.bas + ECRAN.haut - 0.24, 0.5);
  }

  /** Mieux : les deux vêtements côte à côte, et la différence. */
  private mieux(groupe: THREE.Group, l: number, p: Product, m: Product, couleurs: string[]) {
    const r = Math.min(0.12, l * 0.1);
    const haut = Math.min(0.92, (l / 2 - 0.05) / 0.75);
    const g = gain(p, m);
    const [x, y] = [l / 4, ECRAN.bas + ECRAN.haut - 0.25];
    this.page(groupe, l, "Mieux", (k) => {
      k.bloc(0.07, 0.08, l - 0.14, 0.2, 0.05, "#1F6B4A");
      if (g) k.texte(`${g.pourcent} % d'impact en moins`, l / 2, 0.145, 0.1, { gras: 700, couleur: "#fff", cale: "center", large: l - 0.24 });
      // une flèche, de l'un vers l'autre
      const [q, f] = [k.c, 600];
      q.strokeStyle = ENCRE;
      q.lineWidth = 0.022 * f;
      q.lineCap = q.lineJoin = "round";
      q.beginPath();
      const [cx, cy] = [(l / 2) * f, (ECRAN.haut - 0.45) * f];
      q.moveTo(cx - 0.09 * f, cy);
      q.lineTo(cx + 0.09 * f, cy);
      q.moveTo(cx + 0.03 * f, cy - 0.06 * f);
      q.lineTo(cx + 0.09 * f, cy);
      q.lineTo(cx + 0.03 * f, cy + 0.06 * f);
      q.stroke();
    });
    this.medaille(groupe, p.global_grade, r, -x, ECRAN.bas + 0.45, 0.5);
    this.medaille(groupe, m.global_grade, r, x, ECRAN.bas + 0.45, 1.5);
    void this.pendre(groupe, p, couleurs[0], haut, -x, y, 0.4);
    void this.pendre(groupe, m, couleurs[1], haut, x, y, 1.3, "mieux");
    this.reperer("mieux", groupe, [x - haut * 0.3, y - haut * 0.5, 0]);
    this.reperer("gain", groupe, [-l / 2 + 0.14, ECRAN.bas + 0.1, 0], [l * 0.1, ECRAN.bas + 0.1, 0]);
  }

  /** La place que prend vraiment ce gaz : une boule qui se gonfle, posée sur le sol, plus loin que lui. */
  private boule(kg: number) {
    const r = diametreCO2(kg) / 2;
    const g = new THREE.Group();
    const m = new THREE.MeshStandardMaterial({ color: 0x6b6252, roughness: 0.6, transparent: true, depthWrite: false });
    const u = { temps: { value: 0 } };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLieu;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLieu=position;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>
          uniform float temps;varying vec3 vLieu;
          float volute(vec3 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*(sin(p.x+sin(p.y*1.3+temps*.35))*sin(p.y*1.1-temps*.2+p.z)*.5+.5);p=p.yzx*1.9+vec3(1.7,3.1,temps*.12);a*=.5;}return v;}`)
        // dense au bord, plus claire au milieu, avec des volutes qui tournent lentement
        .replace("#include <opaque_fragment>", `float bord=pow(1.-abs(dot(normalize(vViewPosition),normal)),1.7);float fumee=volute(normalize(vLieu)*3.2);
          diffuseColor.a=clamp(.24+.62*fumee*fumee+.5*bord,0.,.9);diffuseColor.rgb*=.75+.5*fumee;
          #include <opaque_fragment>`);
    };
    const boule = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 40), m);
    const ombre = plaque(toile(128, 128, (c) => {
      const d = c.createRadialGradient(64, 64, 2, 64, 64, 64);
      d.addColorStop(0, "rgba(0,0,0,.55)");
      d.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = d;
      c.fillRect(0, 0, 128, 128);
    }), 1.9, 1.9);
    ombre.rotation.x = -Math.PI / 2;
    ombre.position.y = 0.006;
    const { x, z } = placerBoule(r, this.distance, this.plan.libre);
    // plus elle est loin, plus ses mots sont grands : on les lit toujours aussi bien
    const loin = (this.distance - z) / 3;
    // trop grande pour l'image : ses mots restent au milieu de ce que l'on voit d'elle
    const vue = Math.min(r, (this.plan.libre[1] / this.distance) * (this.distance - z) - x);
    const milieu = (vue - r) / 2;
    const mot = feuille(0.62, 0.3, (k) => {
      k.bloc(0, 0, 0.62, 0.3, 0.06, "rgba(10,21,17,.9)");
      k.texte(`${kg.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg`, 0.31, 0.145, 0.125, { gras: 700, couleur: "#fff", cale: "center" });
      k.texte("de CO₂", 0.31, 0.05, 0.075, { couleur: "#d5ded8", cale: "center" });
    });
    // sa largeur, au sol, comme une règle
    const regle = feuille(2 * r, 0.2 * loin, (k) => {
      const trait = 0.014 * loin;
      k.bloc(0, 0.155 * loin, 2 * r, trait, trait / 2, "#fff");
      for (const bout of [0, 2 * r - trait]) k.bloc(bout, 0.12 * loin, trait, 0.08 * loin, trait / 2, "#fff");
      const t = `${(Math.round(r * 20) / 10).toLocaleString("fr-FR", { minimumFractionDigits: 1 })} m`;
      const large = Math.min(0.3 * loin, r);
      k.bloc(r + milieu - large / 2, 0, large, 0.125 * loin, 0.04 * loin, "rgba(10,21,17,.9)");
      k.texte(t, r + milieu, 0.032 * loin, 0.09 * loin, { gras: 700, couleur: "#fff", cale: "center", large: large - 0.04 });
    });
    regle.material.depthTest = false;
    g.add(ombre, boule, mot, regle);
    const sommet = Math.min(2 * r + 0.24, ECRAN.bas + ECRAN.haut + 0.1);
    this.animer(g, 0.5, 2.6, (k, t) => {
      u.temps.value = t;
      const q = Math.max(0.001, doux(k)) * r;
      boule.scale.set(q * (1 + 0.012 * Math.sin(t * 1.3)), q * (1 - 0.012 * Math.sin(t * 1.3)), q);
      boule.position.y = q + 0.03;
      ombre.scale.setScalar(Math.max(0.001, q));
      g.position.set(x, 0, z);
      mot.position.set(milieu, Math.min(q * 2 + 0.24, sommet), q * 0.3);
      mot.scale.setScalar(Math.max(0.001, doux(Math.min(1, k * 2))) * loin);
      // au sol, devant elle, mais pas plus près de nous que lui
      regle.position.set(0, 0.04, Math.min(q, -0.05 - z));
      regle.scale.x = Math.max(0.001, doux(k));
      regle.material.opacity = doux(Math.max(0, k * 2 - 1));
    });
    this.reperer("kilos", g, [milieu - 0.3 * loin, sommet - 0.06, r * 0.3]);
    this.reperer("boule", g, [-r * 0.98, r * 1.05, 0], [-r * 0.35, r * 1.55, r * 0.5]);
  }

  /** Les étapes, comme les prévisions des jours à venir : une ligne chacune, la plus lourde en haut. */
  private etapes(groupe: THREE.Group, l: number, liste: Colonne[]) {
    const plus = Math.max(...liste.map((c) => c.part));
    const ligne = Math.min(0.3, (ECRAN.haut - 0.3) / liste.length);
    const [bord, large] = [0.07, l - 0.14];
    this.page(groupe, l, "D'où vient l'impact", (k) => liste.forEach((_, i) => k.bloc(bord, ECRAN.haut - 0.25 - (i + 1) * ligne + 0.03, large, 0.062, 0.031, "#e6dfcf")));
    liste.forEach((c, i) => {
      const g = new THREE.Group();
      const long = Math.max(0.06, (c.part / plus) * large);
      const couleur = new THREE.Color(LEVEL_COLOR[c.niveau]);
      const m = new THREE.MeshStandardMaterial({ color: couleur, emissive: couleur, emissiveIntensity: 0.3, roughness: 0.4, transparent: true });
      const geo = new THREE.CapsuleGeometry(0.031, 1, 8, 20);
      geo.rotateZ(Math.PI / 2);
      const barre = new THREE.Mesh(geo, m);
      barre.castShadow = true;
      const mot = feuille(large, 0.14, (k) => {
        k.texte(`${c.part} %`, large, 0.035, 0.115, { gras: 700, cale: "right", large: 0.34 });
        k.texte(c.court, 0, 0.035, 0.092, { large: large - 0.36 });
      });
      // toute la ligne, pour le doigt
      const zone = new THREE.Mesh(new THREE.PlaneGeometry(l, ligne), new THREE.MeshBasicMaterial({ visible: false }));
      zone.position.set(0, 0.03 + ligne / 2 - 0.045, 0.03);
      g.add(barre, mot, zone);
      const y = ECRAN.bas + ECRAN.haut - 0.25 - (i + 1) * ligne + 0.061;
      // la barre : deux bouts ronds qui gardent leur forme, et un milieu qui s'allonge
      const base = (geo.attributes.position.array as Float32Array).slice();
      const allonger = (longueur: number) => {
        const a = geo.attributes.position as THREE.BufferAttribute;
        for (let j = 0; j < a.count; j++) a.setX(j, base[j * 3] < 0 ? base[j * 3] + 0.5 + 0.031 : base[j * 3] - 0.5 + Math.max(0.032, longueur - 0.031));
        a.needsUpdate = true;
      };
      let [force, vue] = [0, -1];
      this.animer(g, 0.5 + i * 0.22, 0.9, (k) => {
        force += ((this.choisie === c ? 1 : 0) - force) * 0.18;
        const autre = this.choisie && this.choisie !== c;
        if (k !== vue) allonger(long * doux((vue = k)));
        barre.position.x = -large / 2;
        barre.scale.set(1, 1 + 0.35 * force, 1 + 0.35 * force);
        m.emissiveIntensity = 0.3 + 0.35 * force;
        m.opacity += ((autre ? 0.35 : Math.min(1, k * 5)) - m.opacity) * 0.2;
        mot.position.set(0, 0.031 + 0.07 + 0.012 * force, 0.004);
        mot.material.opacity += ((autre ? 0.4 : doux(k)) - mot.material.opacity) * 0.2;
        g.position.set(0, y, FACE + 0.03);
      }, groupe);
      this.cibles.push({ objet: zone, colonne: c });
      this.reperer(`etape${i}`, g, [-large / 2 + 0.1, -0.02, 0], [-large / 2 + Math.max(0.1, Math.min(long * 0.6, large * 0.45)), -0.02, 0]);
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
    if (this.scene === "etapes") this.choisie = nom?.startsWith("etape") ? (this.cibles[Number(nom.slice(5))]?.colonne ?? null) : null;
  }
  levres(texte: string) {
    this.corps.dire(texte);
  }
  mot(caractere: number) {
    this.corps.caler(caractere);
  }

  // ── le doigt ────────────────────────────────────────────────────────────────────────────────────────────────────
  /** Touche l'écran, de -1 à 1 : une colonne, lui, ou le sol où il doit venir. */
  toucher(x: number, y: number): "colonne" | "guide" | "sol" | null {
    if (!this.present) return null;
    const r = new THREE.Raycaster();
    r.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const c = r.intersectObjects(this.cibles.map((q) => q.objet))[0];
    if (c) {
      const { colonne } = this.cibles.find((q) => q.objet === c.object)!;
      this.choisie = colonne;
      this.onColonne(colonne);
      return "colonne";
    }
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
    this.aller(this.place(this.plan.lui));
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
    const { clientWidth: l, clientHeight: h } = this.toile;
    if (!l || !h || this.session) return;
    this.rendu.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.rendu.setSize(l, h, false);
    this.camera.aspect = l / h;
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
    this.plan = plateau(this.demi * this.distance, this.distance);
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
      this.plan = plateau(1, this.distance);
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
    this.rendu.render(this.monde, this.camera);
    this.mesure.images++;
  }
  avancer(dt: number) {
    this.temps += dt;
    if (this.regardVoulu && !this.session) this.camera.quaternion.slerp(this.regardVoulu, Math.min(1, dt * 22));
    this.camera.updateMatrixWorld();
    const oeil = this.camera.getWorldPosition(new THREE.Vector3());
    if (this.present) this.marcher(dt, oeil);
    this.presenter(dt, oeil);
    this.corps.aimable = this.arrive;
    this.corps.vitesse = this.vitesse;
    this.corps.cap = this.cap;
    this.corps.groupe.position.copy(this.pos);
    this.corps.image(dt);

    for (const a of [...this.decor]) {
      if (a.part) a.t = Math.max(0, a.t - (dt / a.duree) * 2.6);
      else if (a.retard > 0) a.retard -= dt;
      else a.t = Math.min(1, a.t + dt / a.duree);
      if (a.part && a.t <= 0) {
        a.objet.removeFromParent();
        this.decor.splice(this.decor.indexOf(a), 1);
        this.jeter(a.objet);
      } else a.dessiner(a.t, this.temps, dt);
    }
    if (this.ecran) {
      const q = this.ecran;
      q.t = THREE.MathUtils.clamp(q.t + (this.present && this.scene && this.scene !== "climat" ? dt / 0.9 : -dt / 0.5), 0, 1);
      q.groupe.visible = q.t > 0;
      // il monte du sol, comme un store
      q.groupe.scale.set(1, Math.max(0.001, doux(q.t)), 1);
    }
    const r = this.repere.material as THREE.MeshBasicMaterial;
    r.opacity = Math.max(0, r.opacity - dt * 0.9);
    this.repere.visible = r.opacity > 0.01;

    // la lumière de la pièce, doucement
    this.lumiere.ici += (this.lumiere.voulue - this.lumiere.ici) * Math.min(1, dt * 2);
    this.ciel.intensity = 1.9 * this.lumiere.ici;
    this.soleil.intensity = 1.5 * this.lumiere.ici;
    this.appoint.intensity = 1.15 * this.lumiere.ici;
    const c = this.lieu.position;
    this.soleil.position.set(c.x + 0.7, 4.2, c.z + 0.4).add(new THREE.Vector3(Math.sin(this.sens), 0, Math.cos(this.sens)).multiplyScalar(0.8));
    this.soleil.target.position.set(c.x, 0.6, c.z);
    this.appoint.position.copy(oeil).setY(oeil.y + 0.5);
    this.appoint.target.position.set(this.pos.x, 1.3, this.pos.z);
    this.chercher();
  }
  private marcher(dt: number, oeil: THREE.Vector3) {
    let voulue = 0;
    const pivoter = (but: number, vif: number) => (this.cap += THREE.MathUtils.clamp(ecart(this.cap, but) * Math.min(1, dt * vif), -5 * dt, 5 * dt));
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
  }
  /** Comme à la météo : un coup d'œil vers ce qu'il montre, la main dessus, puis il nous reparle en face. */
  private presenter(dt: number, oeil: THREE.Vector3) {
    const { corps, main, visee } = this;
    if (this.geste && this.arrive && Math.abs(this.vitesse) < 0.1) {
      corps.jouer(this.geste);
      this.geste = null;
    }
    const q = visee && this.reperes.get(visee.nom);
    let [voulue, cote] = [0, false];
    if (visee && q && this.arrive) {
      visee.age += dt;
      const { age } = visee;
      const p = new THREE.Vector3().lerpVectors(q.de, q.a, doux(THREE.MathUtils.clamp((age - 0.7) / 1.5, 0, 1)));
      q.objet.updateWorldMatrix(true, false);
      q.objet.localToWorld(p);
      cote = age < 0.85 || (age > 2.7 && age < 3.2);
      if (cote) corps.regard = p.clone();
      voulue = corps.parle && age < 5 ? 1 : 0;
      // la main s'arrête, pour notre œil, juste sur l'objet ; elle reste pourtant près de lui, loin devant
      const [e, o] = [this.lieu.worldToLocal(oeil.clone()), this.lieu.worldToLocal(p)];
      const epaule = this.lieu.worldToLocal(corps.epaule("G", new THREE.Vector3()));
      e.add(o.sub(e).multiplyScalar(THREE.MathUtils.clamp((epaule.z - 0.06 - e.z) / (o.z - e.z || -1), 0, 1)));
      // trop près de lui, il tendrait un bras plié : il le tend toujours franchement
      e.x = Math.max(e.x, epaule.x + 0.56);
      const but = this.lieu.localToWorld(e);
      if (main.force < 0.03) main.cible.copy(but);
      else main.cible.lerp(but, Math.min(1, dt * 5));
    }
    if (!cote) corps.regard = this.arrive || corps.parle ? oeil : null;
    main.force += (voulue - main.force) * Math.min(1, dt * (voulue ? 4.5 : 3));
    corps.montre.G.force = doux(main.force);
    corps.montre.G.cible.copy(main.cible);
    corps.torsion = 0.16 * doux(main.force);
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
      o.geometry.dispose();
      const m = o.material as THREE.MeshBasicMaterial;
      m.map?.dispose();
      m.dispose();
    });
  }

  /** Pour les essais automatiques. */
  etat() {
    const e = this.corps.bouche(new THREE.Vector3()).project(this.camera);
    return { scene: this.scene, arrive: this.arrive, present: this.present, tete: [e.x, e.y] as const, colonnes: this.cibles.map(({ objet, colonne }) => { const v = objet.getWorldPosition(new THREE.Vector3()).project(this.camera); return { nom: colonne.court, x: v.x, y: v.y }; }), montre: this.main.force > 0.6 ? (this.visee?.nom ?? null) : null, pos: this.pos.toArray(), xr: !!this.session, sol: this.sol };
  }
  fermer() {
    this.tourne(false);
    void this.session?.end().catch(() => undefined);
    this.rendu.dispose();
    this.rendu.forceContextLoss();
  }
}
