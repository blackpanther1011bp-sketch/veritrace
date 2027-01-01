// Le guide en réalité augmentée : il est posé sur le sol de la pièce, à sa vraie taille, et montre ce qu'il explique.
// Deux façons de suivre le téléphone : WebXR quand il existe (Android : on peut tourner autour de lui), sinon l'image de la
// caméra et les capteurs d'orientation (iPhone : on reste sur place et on regarde autour de soi).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { GRADE_COLOR, LEVEL_COLOR } from "../lib/grades";
import { PHOTOS, teintes } from "../lib/teintes";
import type { Grade, Product } from "../lib/types";
import type { Allure } from "../magasin/allure";
import { Apparence } from "../magasin/apparence";
import { ecart } from "../magasin/chemin";
import { Corps } from "../magasin/corps";
import { etiquette } from "../magasin/dessins";
import { fichier, lireImage } from "../magasin/fichiers";
import { cintre, gonfler, NOEUD, TIGE } from "../magasin/habits";
import type { Geste } from "../magasin/parole";
import { colonnes, diametreCO2, type Colonne, type Scene } from "./explication";
import { angleVertical, cadrer, HAUTEUR, lacet } from "./regard";

const VITESSE = 1.25;
/** hauteur d'une photo de vêtement entière, en mètres, comme au magasin */
const HAUT: Record<string, number> = { "T-shirt": 1.1, Chemise: 1.16, Pull: 1.12, Sweat: 1.12, Jean: 1.32, Pantalon: 1.34, Robe: 1.36, Veste: 1.16, "Maillot de bain": 0.8, "Sous-vêtement": 1 };
/** où il se tient pour chaque partie, à gauche (négatif) ou à droite du milieu, en mètres */
const PAS: Record<Scene, number> = { note: 0.1, climat: -0.42, etapes: -0.5, mieux: 0.1 };

interface Anime {
  objet: THREE.Object3D;
  /** de 0 (absent) à 1 (en place) */
  t: number;
  retard: number;
  duree: number;
  /** il s'en va */
  part: boolean;
  dessiner: (k: number, temps: number) => void;
}

const rebond = (t: number) => 1 + 2.1 * (t - 1) ** 3 + 1.1 * (t - 1) ** 2;
const doux = (t: number) => t * t * (3 - 2 * t);

function toile(l: number, h: number, dessiner: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const e = document.createElement("canvas");
  [e.width, e.height] = [l, h];
  dessiner(e.getContext("2d")!);
  const x = new THREE.CanvasTexture(e);
  x.colorSpace = THREE.SRGBColorSpace;
  x.anisotropy = 4;
  return x;
}
const plaque = (x: THREE.Texture, l: number, h: number) => new THREE.Mesh(new THREE.PlaneGeometry(l, h), new THREE.MeshBasicMaterial({ map: x, transparent: true, toneMapped: false, depthWrite: false }));
/** Deux lignes de texte sur une plaque sombre, lisible devant n'importe quel mur. */
function pancarte(grand: string, petit: string, largeur: number): THREE.Mesh {
  const [l, h] = [420, 190];
  const x = toile(l, h, (c) => {
    c.fillStyle = "rgba(10,21,17,.9)";
    c.beginPath();
    c.roundRect(4, 4, l - 8, h - 8, 40);
    c.fill();
    c.textAlign = "center";
    const ligne = (t: string, taille: number, gras: number, y: number, couleur: string) => {
      c.font = `${gras} ${taille}px "IBM Plex Sans", sans-serif`;
      c.font = `${gras} ${Math.floor(taille * Math.min(1, (l - 44) / c.measureText(t).width))}px "IBM Plex Sans", sans-serif`;
      c.fillStyle = couleur;
      c.fillText(t, l / 2, y);
    };
    ligne(grand, 88, 700, 92, "#fff");
    ligne(petit, 54, 600, 155, "#d5ded8");
  });
  return plaque(x, largeur, (largeur * h) / l);
}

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
  private pos = new THREE.Vector3();
  private cap = 0;
  private vitesse = 0;
  private but: THREE.Vector3 | null = null;
  private arrive = true;
  private present = false;

  private decor: Anime[] = [];
  private cibles: { objet: THREE.Object3D; colonne: Colonne }[] = [];
  private tenu: { groupe: THREE.Group; t: number; part: boolean; balance: number; elan: number; x: number; haut: number } | null = null;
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
    Object.assign(this.soleil.shadow.camera, { left: -1.7, right: 1.7, top: 1.7, bottom: -1.7, near: 0.5, far: 7 });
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
    const but = this.place(PAS.note);
    this.pos.copy(this.place(-1.9, -0.9));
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
    this.aller(this.place(PAS[this.scene ?? "note"]));
  }
  private direction(): number {
    return lacet(this.camera.getWorldQuaternion(new THREE.Quaternion()));
  }

  // ── ce qu'il montre ─────────────────────────────────────────────────────────────────────────────────────────────
  private ranger() {
    for (const a of this.decor) a.part = true;
    this.cibles = [];
    if (this.tenu) this.tenu.part = true;
  }
  private animer(objet: THREE.Object3D, retard: number, duree: number, dessiner: Anime["dessiner"]) {
    dessiner(0, 0);
    this.lieu.add(objet);
    this.decor.push({ objet, t: 0, retard, duree, part: false, dessiner });
  }
  /** Change de partie : le décor d'avant s'en va, il se déplace, le nouveau arrive. */
  montrer(scene: Scene, fiche: Product, mieux: Product | null) {
    this.ranger();
    this.scene = scene;
    this.aller(this.place(PAS[scene]));
    // deux vêtements du même type n'ont jamais la même couleur
    const couleurs = teintes(mieux ? [fiche, mieux] : [fiche]);
    if (scene === "note") {
      this.lettre(fiche.global_grade, fiche.eco_cost);
      void this.prendre(fiche, couleurs[0].nom);
    } else if (scene === "climat" && fiche.climate_kg) this.boule(fiche.climate_kg);
    else if (scene === "etapes") this.colonnes(colonnes(fiche));
    else if (mieux) {
      this.lettre(mieux.global_grade, mieux.eco_cost);
      void this.prendre(mieux, couleurs[1].nom);
    }
  }

  /** La note, en relief, à côté de son épaule. */
  private lettre(grade: Grade, points: number | null) {
    const g = new THREE.Group();
    const r = 0.17;
    const c = new THREE.Color(GRADE_COLOR[grade]);
    const disque = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.035, 64), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.12, roughness: 0.55 }));
    disque.rotation.x = Math.PI / 2;
    disque.castShadow = true;
    const texte = toile(256, 256, (x) => {
      x.fillStyle = "#0f1a14";
      x.font = '700 190px "IBM Plex Sans", sans-serif';
      x.textAlign = "center";
      x.fillText(grade, 128, 196);
    });
    const devant = plaque(texte, r * 1.75, r * 1.75);
    devant.position.z = 0.019;
    const derriere = devant.clone();
    derriere.position.z = -0.019;
    derriere.rotation.y = Math.PI;
    const medaille = new THREE.Group();
    medaille.add(disque, devant, derriere);
    g.add(medaille);
    if (points) {
      const p = pancarte(Math.round(points).toLocaleString("fr-FR").replace(/\u202f/g, " "), "points d'impact", 0.34);
      p.position.y = -0.28;
      g.add(p);
    }
    this.animer(g, 0.5, 0.8, (k, t) => {
      g.scale.setScalar(Math.max(0.001, rebond(k)));
      g.position.set(0.53, 1.62 + Math.sin(t * 1.6) * 0.012, 0.05);
      // elle arrive en tournant sur elle-même
      medaille.rotation.y = (1 - doux(k)) * -Math.PI * 2 + Math.sin(t * 0.9) * 0.16;
    });
  }

  /** La place que prend vraiment ce gaz : une boule qui se gonfle, posée sur le sol. */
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
      d.addColorStop(0, "rgba(0,0,0,.5)");
      d.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = d;
      c.fillRect(0, 0, 128, 128);
    }), 1.7, 1.7);
    ombre.rotation.x = -Math.PI / 2;
    ombre.position.y = 0.006;
    const mot = pancarte(`${kg.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg`, "de CO₂", 0.42);
    g.add(ombre, boule, mot);
    // plus elle est grande, plus elle est loin, pour tenir à peu près dans l'image
    const [x, z] = [0.14 + r * 0.4, -0.3 - r * 0.95];
    this.animer(g, 0.9, 2.6, (k, t) => {
      u.temps.value = t;
      const q = Math.max(0.001, doux(k)) * r;
      boule.scale.set(q * (1 + 0.012 * Math.sin(t * 1.3)), q * (1 - 0.012 * Math.sin(t * 1.3)), q);
      boule.position.y = q;
      ombre.scale.setScalar(Math.max(0.001, q));
      g.position.set(x, 0, z);
      mot.position.set(0, Math.min(q * 2 + 0.16, 2.1), q * 0.3);
      mot.scale.setScalar(Math.max(0.001, doux(Math.min(1, k * 2))) * Math.max(1, r * 1.1));
    });
  }

  /** Les étapes sortent du sol, à la hauteur de leur part. */
  private colonnes(liste: Colonne[]) {
    const plus = Math.max(...liste.map((c) => c.part));
    const pas = Math.min(0.22, 0.86 / liste.length);
    const hauts = liste.map((c) => Math.max(0.035, (c.part / plus) * 1.28));
    // les pancartes sont plus larges que les colonnes : de la plus basse à la plus haute, aucune n'en couvre une autre
    const mots = [...hauts];
    for (let i = mots.length - 1, dessous = -1; i >= 0; i--) dessous = mots[i] = Math.max(hauts[i] + 0.1, dessous + 0.165);
    liste.forEach((c, i) => {
      const g = new THREE.Group();
      const haut = hauts[i];
      const couleur = new THREE.Color(LEVEL_COLOR[c.niveau]);
      const m = new THREE.MeshStandardMaterial({ color: couleur, emissive: couleur, emissiveIntensity: 0.35, roughness: 0.4 });
      const barre = new THREE.Mesh(new THREE.BoxGeometry(pas * 0.8, 1, pas * 0.8), m);
      barre.castShadow = true;
      const mot = pancarte(`${c.part} %`, c.court, 0.335);
      // une zone plus large que la barre, pour le doigt
      const zone = new THREE.Mesh(new THREE.BoxGeometry(pas, Math.max(0.4, haut + 0.2), pas), new THREE.MeshBasicMaterial({ visible: false }));
      zone.position.y = Math.max(0.4, haut + 0.2) / 2;
      g.add(barre, mot, zone);
      const place = -0.17 + (i + 0.5) * pas;
      let force = 0;
      this.animer(g, 0.7 + i * 0.28, 0.75, (k) => {
        const h = Math.max(0.002, haut * rebond(k));
        force += ((this.choisie === c ? 1 : 0) - force) * 0.18;
        barre.scale.set(1 + 0.16 * force, h, 1 + 0.16 * force);
        barre.position.y = h / 2;
        m.emissiveIntensity = (this.choisie && this.choisie !== c ? 0.1 : 0.35) + 0.5 * force;
        mot.position.set(i === liste.length - 1 ? -0.035 : 0.02, h - haut + mots[i] + 0.03 * force, pas * 0.55 + i * 0.012);
        mot.scale.setScalar(Math.max(0.001, doux(k)) * (1 + 0.2 * force));
        mot.renderOrder = force > 0.5 ? 3 : 1;
        g.position.set(place, 0, 0.26 - i * 0.02 + 0.05 * force);
      });
      this.cibles.push({ objet: zone, colonne: c });
    });
    this.choisie = null;
  }
  private choisie: Colonne | null = null;
  choisir(c: Colonne | null) {
    this.choisie = c;
  }

  /** Il tient le vêtement par son cintre, avec sa note au bout de la ficelle. */
  private async prendre(p: Product, couleur: string) {
    const sorte = PHOTOS[p.category];
    // pas de photo pour ce type : il explique les mains vides
    if (!sorte) return;
    const scene = this.scene;
    const src = `/vetements/${sorte.photo}-${couleur}.webp`;
    if (!this.photos.has(src)) this.photos.set(src, lireImage(src));
    const photo = await this.photos.get(src)!.catch(() => null);
    if (!photo || this.scene !== scene) return;
    const haut = HAUT[p.category] ?? 1.1;
    const x = new THREE.Texture(photo);
    x.colorSpace = THREE.SRGBColorSpace;
    x.anisotropy = 8;
    x.needsUpdate = true;
    const tissu = new THREE.Mesh(gonfler(photo, p.category, haut), new THREE.MeshStandardMaterial({ map: x, alphaTest: 0.5, roughness: 0.95 }));
    tissu.castShadow = true;
    const support = cintre(!!sorte.pinces, haut);
    const y = -(sorte.pinces ? NOEUD.pinces : NOEUD.cintre) * haut;
    const carte = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.225), new THREE.MeshBasicMaterial({ map: etiquette(p.global_grade), alphaTest: 0.5, color: 0xf2efe8, toneMapped: false }));
    carte.position.set(0.04, y - 0.15, 0.1);
    carte.rotation.set(-0.06, 0, -0.08);
    const groupe = new THREE.Group();
    groupe.add(tissu, new THREE.Mesh(support.acier, new THREE.MeshStandardMaterial({ color: 0xb9b4a6, metalness: 0.85, roughness: 0.35 })), new THREE.Mesh(support.bois, new THREE.MeshStandardMaterial({ color: 0xb98250, roughness: 0.6 })), carte);
    groupe.visible = false;
    this.monde.add(groupe);
    this.tenu?.groupe.removeFromParent();
    this.tenu = { groupe, t: 0, part: false, balance: 0, elan: 0, x: 0, haut };
  }

  // ── parler ──────────────────────────────────────────────────────────────────────────────────────────────────────
  parler(actif: boolean, geste?: Geste) {
    this.corps.parle = actif;
    if (!actif) this.corps.dire("");
    // les mains prises, il ne fait pas de grands gestes
    if (geste && !(this.tenu && !this.tenu.part && geste === "expliquer")) this.corps.jouer(geste);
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
    this.aller(this.place(PAS[this.scene ?? "note"]));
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
    const large = THREE.MathUtils.clamp((l < h ? 0.8 : 0.95) / (demi * libre), 2.5, 3.3);
    const cadre = cadrer(haut, l < h ? -1 + 360 / h : -0.97, l < h ? 1 - 150 / h : 0.94, large);
    this.distance = cadre.distance;
    if (!this.regardVoulu && !this.tournee) this.camera.rotation.x = -cadre.penche;
    this.biais = Math.atan(demi * (1 - libre));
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
      this.distance = THREE.MathUtils.clamp(loin, 2.2, 3.2);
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
    this.corps.regard = this.arrive || this.corps.parle ? oeil : null;
    this.corps.aimable = this.arrive;
    this.corps.vitesse = this.vitesse;
    this.corps.cap = this.cap;
    this.corps.groupe.position.copy(this.pos);
    this.porter(dt);
    this.corps.image(dt);
    this.accrocher(dt);

    for (const a of [...this.decor]) {
      if (a.part) a.t = Math.max(0, a.t - (dt / a.duree) * 2.6);
      else if (a.retard > 0) a.retard -= dt;
      else a.t = Math.min(1, a.t + dt / a.duree);
      if (a.part && a.t <= 0) {
        a.objet.removeFromParent();
        this.decor.splice(this.decor.indexOf(a), 1);
        a.objet.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          o.geometry.dispose();
          const m = o.material as THREE.MeshBasicMaterial;
          m.map?.dispose();
          m.dispose();
        });
      } else a.dessiner(a.t, this.temps);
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
      const face = Math.atan2(oeil.x - this.pos.x, oeil.z - this.pos.z);
      // il nous suit des yeux, et ne tourne le corps que si l'on se déplace vraiment
      if (!this.arrive || Math.abs(ecart(this.cap, face)) > 0.5) pivoter(face, 7);
      if (!this.arrive && Math.abs(ecart(this.cap, face)) < 0.06) {
        this.arrive = true;
        this.onArrive();
      }
    }
    this.vitesse += (voulue - this.vitesse) * Math.min(1, dt * 9);
  }
  /** Le bras se lève pour tenir le cintre. */
  private porter(dt: number) {
    const b = this.corps.bras.D;
    const oui = this.tenu && !this.tenu.part && this.arrive ? 1 : 0;
    b.tenir += (oui - b.tenir) * Math.min(1, dt * 5);
    b.poing += (oui - b.poing) * Math.min(1, dt * 7);
  }
  private accrocher(dt: number) {
    const q = this.tenu;
    if (!q) return;
    q.t = THREE.MathUtils.clamp(q.t + (q.part ? -dt * 4 : this.corps.bras.D.tenir > 0.7 ? dt * 2.2 : 0), 0, 1);
    if (q.part && q.t <= 0) {
      q.groupe.removeFromParent();
      this.tenu = null;
      return;
    }
    const v = this.corps.poing("D", new THREE.Vector3());
    v.y += TIGE * q.haut;
    const x = v.x * Math.cos(this.cap) - v.z * Math.sin(this.cap);
    const pousse = dt > 0 && q.t > 0 ? (x - q.x) / dt : 0;
    q.x = x;
    q.elan += (-(q.balance + THREE.MathUtils.clamp(pousse, -1.5, 1.5) * 0.08) * 40 - q.elan * 5) * Math.min(0.05, dt);
    q.balance += q.elan * dt;
    q.groupe.visible = q.t > 0;
    q.groupe.position.copy(v);
    q.groupe.scale.setScalar(Math.max(0.001, rebond(q.t)));
    q.groupe.rotation.set(0, this.cap - 0.16, q.balance);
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

  /** Pour les essais automatiques. */
  etat() {
    const e = this.corps.bouche(new THREE.Vector3()).project(this.camera);
    return { scene: this.scene, arrive: this.arrive, present: this.present, tete: [e.x, e.y] as const, colonnes: this.cibles.map(({ objet, colonne }) => { const v = objet.getWorldPosition(new THREE.Vector3()).project(this.camera); return { nom: colonne.court, x: v.x, y: v.y }; }), tient: !!this.tenu && !this.tenu.part && this.tenu.t > 0.5, pos: this.pos.toArray(), xr: !!this.session, sol: this.sol };
  }
  fermer() {
    this.tourne(false);
    void this.session?.end().catch(() => undefined);
    this.rendu.dispose();
    this.rendu.forceContextLoss();
  }
}
