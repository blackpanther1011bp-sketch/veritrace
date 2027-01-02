// L'apparence du guide, dessinée : sa peau et ses vêtements prennent la couleur choisie, ses lunettes suivent ses mouvements.
// Lui : ses cheveux et sa barbe poussent en couches fines sur la tête. Elle : chaque coiffure est une tête toute faite.
// Une tenue ou une coiffure n'est téléchargée que si on la choisit.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { choix, type Allure, type Trait } from "./allure";
import { fichier } from "./fichiers";

type Lire = (src: string) => Promise<HTMLImageElement>;
interface Coupe {
  /** longueur sur le dessus et sur les côtés, en mètres */
  dessus: number;
  cotes: number;
  /** taille d'une boucle, en mètres */
  boucle: number;
  /** épaisseur d'une mèche à la racine, 0 à 1 */
  plein: number;
  /** ce qu'il en reste à la pointe, 0 à 1 */
  pointe: number;
  /** écart de longueur entre les mèches, 0 à 1 */
  inegal: number;
}
const COUPES: Record<string, Coupe> = {
  ras: { dessus: 0.0022, cotes: 0.0018, boucle: 0.0016, plein: 0.62, pointe: 0.5, inegal: 0.4 },
  degrade: { dessus: 0.018, cotes: 0.0022, boucle: 0.0046, plein: 0.92, pointe: 0.68, inegal: 0.3 },
  boucles: { dessus: 0.023, cotes: 0.0105, boucle: 0.0052, plein: 0.94, pointe: 0.7, inegal: 0.3 },
  afro: { dessus: 0.056, cotes: 0.048, boucle: 0.0075, plein: 0.98, pointe: 0.82, inegal: 0.14 },
};
/** barbe : longueur, épaisseur des poils, ombre peinte sur la peau, forme (0 : complète, 1 : bouc) */
const BARBES: Record<string, { long: number; plein: number; ombre: number; bouc: number }> = {
  aucune: { long: 0, plein: 0, ombre: 0, bouc: 0 },
  naissante: { long: 0.0012, plein: 0.42, ombre: 0.32, bouc: 0 },
  bouc: { long: 0.0032, plein: 0.52, ombre: 0.42, bouc: 1 },
  complete: { long: 0.0085, plein: 0.72, ombre: 0.7, bouc: 0 },
};
/** On voit l'intérieur de ces vêtements : le pan d'un manteau, un col ouvert. */
const DEUX_FACES = /tenue-(manteau|col)$/;
const COUCHES = { cheveux: 26, barbe: 9 };

const couleur = (c: string | undefined) => new THREE.Color(c ?? "#808080");
type Modele = Awaited<ReturnType<GLTFLoader["loadAsync"]>>;
/** Les os d'une tenue sont ceux du guide : mêmes noms, mêmes places au repos. */
function habiller(m: THREE.SkinnedMesh, os: Map<string, THREE.Bone>): THREE.Skeleton {
  return new THREE.Skeleton(m.skeleton.bones.map((b) => os.get(b.name)!), m.skeleton.boneInverses);
}

/** Sa couleur, ses tenues, ses lunettes : ce qui est commun à l'homme et à la femme. */
export abstract class Apparence {
  /** la tenue portée, une fois chargée */
  tenue = "";
  protected os = new Map<string, THREE.Bone>();
  /** le maillage du squelette : tout ce qui s'ajoute prend sa place et ses os */
  protected base: THREE.SkinnedMesh;
  private morceaux = new Map<string, Promise<THREE.SkinnedMesh>>();
  private portes = new Map<string, THREE.SkinnedMesh>();
  private lunettes = new Map<string, THREE.Group>();
  private voulue = 0;
  protected u = {
    cPeau: { value: new THREE.Color() }, cCheveux: { value: new THREE.Color() }, cVoile: { value: new THREE.Color() }, cHaut: { value: new THREE.Color() }, cBas: { value: new THREE.Color() }, cDessous: { value: new THREE.Color() },
    ombre: { value: 0 }, bouc: { value: 0 }, grain: { value: 1 },
  };
  /** la peau du raccord entre le cou et l'encolure */
  protected abstract peauDuCou(): THREE.Material;
  /** ce qu'il faut télécharger pour cette allure, et où le porter */
  protected abstract voulus(a: Allure): { place: "tenue" | "tete"; nom: string; charger: () => Promise<THREE.SkinnedMesh> }[];
  /** ce qui change tout de suite */
  protected abstract teinter(a: Allure): void;

  constructor(scene: THREE.Object3D, protected gltf: GLTFLoader, protected lire: Lire) {
    let base: THREE.SkinnedMesh | null = null;
    scene.traverse((o) => {
      if (o instanceof THREE.SkinnedMesh) base = o;
      if (o instanceof THREE.Bone) this.os.set(o.name, o);
    });
    this.base = base!;
    this.base.frustumCulled = false;
  }

  protected texture(i: HTMLImageElement, couleur: boolean) {
    const x = new THREE.Texture(i);
    if (couleur) x.colorSpace = THREE.SRGBColorSpace;
    x.flipY = false;
    x.anisotropy = 4;
    x.needsUpdate = true;
    return x;
  }
  /** Une matière ordinaire dont la couleur est calculée par `calcul`. */
  protected matiere(options: THREE.MeshStandardMaterialParameters, uniformes: Record<string, THREE.IUniform>, entete: string, calcul: string) {
    const m = new THREE.MeshStandardMaterial({ metalness: 0, ...options });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniformes);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${entete}`).replace("#include <map_fragment>", calcul);
    };
    m.customProgramCacheKey = () => calcul;
    return m;
  }

  /** Trois montures inventées ici, sans marque, accrochées à l'os de la tête. */
  protected monterLunettes(place: (g: THREE.Group) => void = () => undefined) {
    const tete = this.os.get("Bip01_Head")!;
    const i = this.base.skeleton.bones.indexOf(tete);
    const repos = this.base.skeleton.boneInverses[i];
    const [ecaille, acier] = [new THREE.MeshStandardMaterial({ color: 0x15120f, roughness: 0.35 }), new THREE.MeshStandardMaterial({ color: 0xb79a5b, metalness: 0.9, roughness: 0.3 })];
    const contour = (l: number, h: number, r: number) => {
      const s = new THREE.Shape();
      s.moveTo(-l + r, -h);
      s.lineTo(l - r, -h).quadraticCurveTo(l, -h, l, -h + r).lineTo(l, h - r).quadraticCurveTo(l, h, l - r, h).lineTo(-l + r, h).quadraticCurveTo(-l, h, -l, h - r).lineTo(-l, -h + r).quadraticCurveTo(-l, -h, -l + r, -h);
      return s;
    };
    for (const [nom, rond, monture, fil, verre] of [["rectangle", false, ecaille, 0.0032, 0.1], ["rondes", true, acier, 0.0013, 0.1], ["soleil", false, ecaille, 0.0036, 0.93]] as const) {
      const g = new THREE.Group();
      const r = nom === "soleil" ? 0.0145 : 0.009;
      const [l, h, y, z] = [rond ? 0.0235 : nom === "soleil" ? 0.0275 : 0.0265, rond ? 0.0225 : nom === "soleil" ? 0.019 : 0.0172, rond ? 1.6835 : 1.685, 0.1265];
      const lentille = new THREE.MeshStandardMaterial({ color: nom === "soleil" ? 0x0c0e0d : 0xdfeee8, transparent: true, opacity: verre, roughness: 0.08, metalness: 0.1, depthWrite: false });
      for (const c of [-1, 1]) {
        const trou = rond ? new THREE.Shape().absarc(0, 0, l, 0, Math.PI * 2, false) : contour(l, h, r);
        const bord = rond ? new THREE.Shape().absarc(0, 0, l + fil, 0, Math.PI * 2, false) : contour(l + fil, h + fil, r + 0.002);
        (bord as THREE.Shape).holes = [new THREE.Path((trou as THREE.Shape).getPoints(24))];
        const cadre = new THREE.Mesh(new THREE.ExtrudeGeometry(bord as THREE.Shape, { depth: 0.0026, bevelEnabled: false, curveSegments: 24 }), monture);
        const vitre = new THREE.Mesh(new THREE.ShapeGeometry(trou as THREE.Shape, 24), lentille);
        vitre.position.z = 0.0013;
        const oeil = new THREE.Group();
        oeil.add(cadre, vitre);
        oeil.position.set(c * 0.0335, y, z);
        oeil.rotation.set(0.06, c * 0.16, 0);
        // la branche va du coin du cadre au-dessus de l'oreille
        const [a, b] = [new THREE.Vector3(c * (0.0335 + (l + fil) * 0.985), y + h * 0.45, z - 0.0035), new THREE.Vector3(c * 0.0865, 1.688, 0.012)];
        const branche = new THREE.Mesh(new THREE.BoxGeometry(rond ? 0.0014 : 0.0026, rond ? 0.0018 : 0.0052, a.distanceTo(b)), monture);
        branche.position.copy(a).add(b).multiplyScalar(0.5);
        branche.lookAt(b);
        g.add(oeil, branche);
      }
      const pont = new THREE.Mesh(new THREE.TorusGeometry(0.0085, rond ? 0.0009 : 0.0016, 8, 16, Math.PI), monture);
      pont.scale.y = 0.55;
      pont.position.set(0, y + 0.0035, z + 0.006);
      g.add(pont);
      g.traverse((o) => { if (o instanceof THREE.Mesh && o.material !== lentille) o.castShadow = true; });
      place(g);
      // posées dans le repère de la tête au repos
      g.updateMatrix();
      g.applyMatrix4(repos);
      g.visible = false;
      tete.add(g);
      this.lunettes.set(nom, g);
    }
  }

  /** Télécharge un morceau une seule fois ; s'il n'est pas arrivé, il pourra être redemandé. */
  protected une(nom: string, faire: () => Promise<THREE.SkinnedMesh>): Promise<THREE.SkinnedMesh> {
    let p = this.morceaux.get(nom);
    if (!p) {
      p = faire();
      p.catch(() => this.morceaux.delete(nom));
      this.morceaux.set(nom, p);
    }
    return p;
  }
  /** Un fichier et ses images. */
  protected async prendre(nom: string, images: string[]): Promise<[Map<string, THREE.SkinnedMesh>, ...HTMLImageElement[]]> {
    const [glb, ...lues] = await Promise.all([this.gltf.loadAsync(fichier(`${nom}.glb`)), ...images.map((x) => this.lire(fichier(`${nom}${x}.webp`)))] as const) as [Modele, ...HTMLImageElement[]];
    const m = new Map<string, THREE.SkinnedMesh>();
    glb.scene.traverse((o) => { if (o instanceof THREE.SkinnedMesh) m.set((o.material as THREE.Material).name, o); });
    return [m, ...lues];
  }
  /** Ces morceaux prennent ses os ; le premier porte les autres. */
  protected monter(morceaux: THREE.SkinnedMesh[]): THREE.SkinnedMesh {
    const [m] = morceaux;
    for (const o of morceaux) {
      o.castShadow = o === m;
      o.frustumCulled = false;
      const os = habiller(o, this.os);
      o.removeFromParent();
      if (o === m) {
        o.position.copy(this.base.position);
        o.quaternion.copy(this.base.quaternion);
        o.scale.copy(this.base.scale);
      } else m.add(o);
      o.bind(os, o.bindMatrix);
    }
    return m;
  }
  /** Une tenue : haut, bas et dessous prennent la couleur choisie, les mains et les bras celle de la peau. */
  protected async habit(nom: string): Promise<THREE.SkinnedMesh> {
    const [m, map, relief, zones] = await this.prendre(nom, ["", "-relief", "-zones"]);
    const [cou, habit] = [m.get("cou"), [...m.values()].find((o) => o !== m.get("cou"))!];
    const { cPeau, cHaut, cBas, cDessous, grain } = this.u;
    habit.material = this.matiere(
      { map: this.texture(map, true), normalMap: this.texture(relief, false), roughness: 0.86, side: DEUX_FACES.test(nom) ? THREE.DoubleSide : THREE.FrontSide, shadowSide: THREE.BackSide },
      { tZones: { value: this.texture(zones, false) }, cPeau, cHaut, cBas, cDessous, grain },
      "uniform sampler2D tZones;uniform vec3 cPeau;uniform vec3 cHaut;uniform vec3 cBas;uniform vec3 cDessous;uniform float grain;",
      // haut et bas à la fois : ce qui se porte dessous, une chemise sous une veste
      `vec3 zone=texture2D(tZones,vMapUv).rgb;float dessous=max(0.,zone.r+zone.g-1.);zone.rg-=dessous;
      float total=max(1.,zone.r+zone.g+zone.b+dessous);zone/=total;dessous/=total;
      diffuseColor.rgb*=mix(texture2D(map,vMapUv).rgb,vec3(.5),zone.b*(1.-grain))*(vec3(max(0.,1.-zone.r-zone.g-zone.b-dessous))+2.*(cHaut*zone.r+cBas*zone.g+cPeau*zone.b+cDessous*dessous));`,
    );
    if (!cou) return this.monter([habit]);
    cou.material = this.peauDuCou();
    // visible des deux côtés, avec la même lumière
    const i = [...cou.geometry.index!.array];
    cou.geometry.setIndex([...i, ...i.reverse()]);
    return this.monter([habit, cou]);
  }

  /** Change son apparence. Les couleurs tout de suite ; la tenue quand elle est arrivée, il garde l'autre en attendant. */
  async appliquer(a: Allure): Promise<void> {
    const { u } = this;
    const teinte = (t: Trait) => couleur(choix(t, a[t]).couleur);
    u.cPeau.value.copy(teinte("peau"));
    // sous les lampes du magasin, une peau foncée paraît plus sombre et une peau claire trop blanche que sur la pastille ; et le
    // grain du visage, pris sur une peau foncée, s'adoucit sur une peau claire
    const clair = THREE.MathUtils.smoothstep(u.cPeau.value.g, 0.03, 0.4);
    u.cPeau.value.multiplyScalar(1.55 - 0.75 * clair);
    u.grain.value = 1 - 0.5 * clair;
    u.cCheveux.value.copy(teinte("cheveux"));
    u.cVoile.value.copy(teinte("voile"));
    this.teinter(a);
    for (const [nom, g] of this.lunettes) g.visible = nom === a.lunettes;
    const tour = ++this.voulue;
    const voulus = this.voulus(a);
    const arrives = await Promise.all(voulus.map((v) => this.une(`${v.place}-${v.nom}`, v.charger)));
    if (this.voulue !== tour) return;
    // les couleurs du vêtement changent avec lui, pas avant
    u.cHaut.value.copy(teinte("haut"));
    u.cBas.value.copy(teinte("bas"));
    u.cDessous.value.copy(teinte("dessous"));
    voulus.forEach(({ place, nom }, i) => {
      if (place === "tenue") this.tenue = nom;
      const [avant, m] = [this.portes.get(place), arrives[i]];
      if (avant === m) return;
      avant?.removeFromParent();
      this.base.parent!.add(m);
      this.portes.set(place, m);
    });
  }
}

class Homme extends Apparence {
  private poils: { cheveux: THREE.SkinnedMesh; barbe: THREE.SkinnedMesh };
  private coupe = { dessus: { value: 0 }, cotes: { value: 0 }, boucle: { value: 0.005 }, plein: { value: 0 }, pointe: { value: 0.5 }, inegal: { value: 0.4 } };
  private barbe = { dessus: { value: 0 }, cotes: { value: 0 }, boucle: { value: 0.0014 }, plein: { value: 0 }, pointe: { value: 0.5 }, inegal: { value: 0.45 } };

  constructor(scene: THREE.Object3D, images: Record<"tete" | "relief" | "poils", HTMLImageElement>, gltf: GLTFLoader, lire: Lire, private couches: typeof COUCHES) {
    super(scene, gltf, lire);
    const poils = this.texture(images.poils, false);
    const { u } = this;
    this.base.material = this.matiere(
      { map: this.texture(images.tete, true), normalMap: this.texture(images.relief, false), roughness: 0.6 },
      { tPoils: { value: poils }, cPeau: u.cPeau, cCheveux: u.cCheveux, ombre: u.ombre, bouc: u.bouc, grain: u.grain },
      "uniform sampler2D tPoils;uniform vec3 cPeau;uniform vec3 cCheveux;uniform float ombre;uniform float bouc;uniform float grain;",
      // yeux, dents et langue gardent leur image (même limite que scripts/avatar-textures.py)
      `vec4 image=texture2D(map,vMapUv);vec3 zone=texture2D(tPoils,vMapUv).rgb;
      float interieur=step(vMapUv.x,.36)*step(.592+max(0.,vMapUv.x-.12)*.52,vMapUv.y);
      float poil=max(zone.r*.94,mix(zone.b,zone.g,bouc)*ombre);
      vec3 matiere=mix(vec3(.5),image.rgb,mix(grain,1.,zone.r));
      diffuseColor.rgb*=mix(matiere,image.rgb,interieur)*mix(2.*mix(cPeau,cCheveux,poil),vec3(1.),interieur);`,
    );
    this.base.castShadow = true;
    const lu = this.pixels(images.poils);
    this.poils = { cheveux: this.pousser(poils, lu, "cheveux"), barbe: this.pousser(poils, lu, "barbe") };
    this.monterLunettes();
  }

  private pixels(i: HTMLImageElement) {
    const c = document.createElement("canvas");
    const n = (c.width = c.height = 256);
    const x = c.getContext("2d", { willReadFrequently: true })!;
    x.drawImage(i, 0, 0, n, n);
    const { data } = x.getImageData(0, 0, n, n);
    return (u: number, v: number, canal: number) => data[(Math.min(n - 1, Math.max(0, Math.floor(v * n))) * n + Math.min(n - 1, Math.max(0, Math.floor(u * n)))) * 4 + canal] / 255;
  }

  /** Cheveux et barbe : la peau de la tête, recopiée en couches de plus en plus hautes ; chaque couche ne garde que les mèches. */
  private pousser(poils: THREE.Texture, lu: ReturnType<Homme["pixels"]>, sorte: "cheveux" | "barbe") {
    const g = this.base.geometry;
    const [uv, index] = [g.attributes.uv, g.index!];
    const canaux = sorte === "cheveux" ? [0] : [1, 2];
    const couvert = (i: number) => Math.max(...canaux.map((c) => lu(uv.getX(i), uv.getY(i), c))) > 0.02;
    const faces: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const f = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      if (f.some(couvert)) faces.push(...f);
    }
    const sommets = [...new Set(faces)];
    const rang = new Map(sommets.map((s, i) => [s, i]));
    const n = this.couches[sorte];
    const q = new THREE.BufferGeometry();
    for (const [nom, a] of Object.entries(g.attributes)) {
      const Type = a.array.constructor as new (n: number) => THREE.TypedArray;
      const t = new Type(sommets.length * n * a.itemSize);
      for (let c = 0; c < n; c++) sommets.forEach((s, i) => { for (let k = 0; k < a.itemSize; k++) t[(c * sommets.length + i) * a.itemSize + k] = a.array[s * a.itemSize + k]; });
      q.setAttribute(nom, new THREE.BufferAttribute(t, a.itemSize, a.normalized));
    }
    q.setAttribute("couche", new THREE.BufferAttribute(Float32Array.from({ length: sommets.length * n }, (_, i) => (Math.floor(i / sommets.length) + 1) / n), 1));
    // de l'extérieur vers l'intérieur : ce que les pointes cachent n'est pas calculé
    q.setIndex(Array.from({ length: n }, (_, c) => faces.map((s) => rang.get(s)! + (n - 1 - c) * sommets.length)).flat());
    const m = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0, alphaTest: 0.5, alphaToCoverage: true });
    const { dessus, cotes, boucle, plein, pointe, inegal } = sorte === "cheveux" ? this.coupe : this.barbe;
    m.defines = { USE_UV: "" };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { tPoils: { value: poils }, dessus, cotes, boucle, plein, pointe, inegal, bouc: this.u.bouc, cCheveux: this.u.cCheveux });
      const masque = sorte === "cheveux" ? "texture2D(tPoils,vPlace).r" : "mix(texture2D(tPoils,vPlace).b,texture2D(tPoils,vPlace).g,bouc)";
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float couche;uniform float dessus;uniform float cotes;varying float vCouche;varying vec3 vRacine;varying vec2 vPlace;")
        .replace("#include <begin_vertex>", `vCouche=couche;vRacine=position;vPlace=uv;\nvec3 transformed=position+normalize(normal+vec3(0.,.12,0.))*couche*mix(cotes,dessus,smoothstep(1.705,1.775,position.y))*${sorte === "cheveux" ? "mix(.06,1.,smoothstep(1.61,1.69,position.y))" : "1."};`);
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform sampler2D tPoils;uniform float boucle;uniform float plein;uniform float pointe;uniform float inegal;uniform float bouc;uniform vec3 cCheveux;varying float vCouche;varying vec3 vRacine;varying vec2 vPlace;
          vec3 hasard(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
          // la mèche la plus proche : son écart au centre, sa hauteur, sa teinte
          vec3 meche(vec3 p){vec3 b=floor(p-.5);vec3 r=vec3(9.,0.,0.);
            for(int i=0;i<8;i++){vec3 c=b+vec3(float(i&1),float((i>>1)&1),float(i>>2));vec3 h=hasard(c+17.);
              float a=6.2832*(h.x+vCouche*1.3);vec3 o=c+.5+(h-.5)*.55+vec3(cos(a),sin(a),cos(a+2.1))*.2;float d=distance(p,o);
              if(d<r.x)r=vec3(d,h.y,h.z);}
            return r;}`,
        )
        .replace(
          "#include <map_fragment>",
          `float ici=${masque};if(ici<.1)discard;vec3 brin=meche(vRacine/boucle);
          float bout=1.-inegal*brin.y;float reste=1.-smoothstep(bout-.02,bout+.05,vCouche);
          float large=plein*mix(1.,pointe,vCouche*vCouche)*reste*smoothstep(.12,.7,ici);
          diffuseColor.a=clamp((large-brin.x)/max(fwidth(brin.x),.02)+.5,0.,1.)*step(.02,large);
          diffuseColor.rgb=cCheveux*mix(.4,1.25,vCouche)*(.7+.6*brin.z)*mix(1.15,.7,smoothstep(0.,max(large,.01),brin.x));`,
        );
    };
    m.customProgramCacheKey = () => sorte;
    const maille = new THREE.SkinnedMesh(q, m);
    maille.frustumCulled = false;
    this.base.parent!.add(maille);
    maille.bind(this.base.skeleton, this.base.bindMatrix);
    return maille;
  }

  protected peauDuCou() {
    return this.base.material as THREE.Material;
  }
  protected voulus(a: Allure) {
    const { id } = choix("tenue", a.tenue);
    return [{ place: "tenue" as const, nom: id, charger: () => this.habit(`tenue-${id}`) }];
  }
  protected teinter(a: Allure) {
    const { u, coupe, barbe } = this;
    const c = COUPES[choix("coiffure", a.coiffure).id];
    for (const k of ["dessus", "cotes", "boucle", "plein", "pointe", "inegal"] as const) coupe[k].value = c[k];
    const b = BARBES[choix("barbe", a.barbe).id];
    barbe.dessus.value = barbe.cotes.value = b.long;
    barbe.plein.value = b.plein;
    [u.ombre.value, u.bouc.value] = [b.ombre, b.bouc];
    this.poils.barbe.visible = b.long > 0;
  }
}

class Femme extends Apparence {
  private cou: THREE.Material;
  constructor(scene: THREE.Object3D, gltf: GLTFLoader, lire: Lire) {
    super(scene, gltf, lire);
    // un seul triangle, qui ne sert qu'à porter les os
    this.base.visible = false;
    this.cou = this.matiere({ roughness: 0.6, vertexColors: true }, { cPeau: this.u.cPeau }, "uniform vec3 cPeau;", "diffuseColor.rgb*=cPeau;");
    // ses yeux sont plus bas que ceux du guide homme, et moins en avant
    this.monterLunettes((g) => {
      g.position.set(0, -0.073 - 1.612 * (0.95 - 1), -0.0635);
      g.scale.setScalar(0.95);
    });
  }
  protected peauDuCou() {
    return this.cou;
  }
  protected voulus(a: Allure) {
    const [tenue, tete] = [choix("tenueF", a.tenueF).id, choix("coiffureF", a.coiffureF).id];
    return [
      { place: "tenue" as const, nom: tenue, charger: () => this.habit(`femme-tenue-${tenue}`) },
      { place: "tete" as const, nom: tete, charger: () => this.tete(tete) },
    ];
  }
  protected teinter() {
    // tout est déjà dans les couleurs communes
  }
  /** Le visage et la coiffure, ensemble : la tête, les mèches découpées, les cils, et parfois un bijou. */
  private async tete(nom: string): Promise<THREE.SkinnedMesh> {
    const [m, map, relief, zones, decoupe] = await this.prendre(`femme-tete-${nom}`, ["", "-relief", "-zones", "-meches"]);
    const { cPeau, cCheveux, cVoile, grain } = this.u;
    m.get("tete")!.material = this.matiere(
      { map: this.texture(map, true), normalMap: this.texture(relief, false), roughness: 0.62 },
      { tZones: { value: this.texture(zones, false) }, cPeau, cCheveux, cVoile, grain },
      "uniform sampler2D tZones;uniform vec3 cPeau;uniform vec3 cCheveux;uniform vec3 cVoile;uniform float grain;",
      // les yeux, les dents et les bijoux gardent leur image
      `vec3 image=texture2D(map,vMapUv).rgb;vec3 zone=texture2D(tZones,vMapUv).rgb;
      vec3 matiere=mix(mix(2.*cPeau*mix(vec3(.5),image,mix(1.,grain,.6)),2.*cCheveux*image,zone.r),2.*cVoile*image,zone.g);
      diffuseColor.rgb*=mix(matiere,image,zone.b);`,
    );
    const meches = this.texture(decoupe, true);
    const coupee = (teinte: string, uniformes: Record<string, THREE.IUniform>, options: THREE.MeshStandardMaterialParameters = {}) =>
      this.matiere({ map: meches, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1, ...options }, uniformes, Object.keys(uniformes).map((k) => `uniform vec3 ${k};`).join(""), `vec4 image=texture2D(map,vMapUv);diffuseColor.a*=image.a;diffuseColor.rgb*=${teinte};`);
    const pose = (quoi: string, matiere: THREE.Material) => m.has(quoi) && (m.get(quoi)!.material = matiere);
    pose("meches", nom === "voile" ? coupee("2.*cVoile*image.rgb", { cVoile }) : coupee("1.7*cCheveux*image.rgb", { cCheveux }));
    pose("cils", coupee("vec3(.012,.009,.007)", {}));
    pose("bijou", coupee("vec3(.75,.52,.2)", {}, { metalness: 0.6, roughness: 0.35 }));
    return this.monter([m.get("tete")!, ...[...m].filter(([n]) => n !== "tete").map(([, o]) => o)]);
  }
}

/** Le squelette, ses mouvements et son apparence : lui ou elle. `couches` : la finesse de ses cheveux à lui. */
export async function creer(sexe: string, gltf: GLTFLoader, lire: Lire, couches = COUCHES): Promise<{ modele: Modele; apparence: Apparence }> {
  if (sexe === "femme") {
    const modele = await gltf.loadAsync(fichier("femme.glb"));
    return { modele, apparence: new Femme(modele.scene, gltf, lire) };
  }
  const [modele, tete, relief, poils] = await Promise.all([gltf.loadAsync(fichier("avatar.glb")), ...["avatar-tete", "avatar-tete-relief", "avatar-poils"].map((n) => lire(fichier(`${n}.webp`)))] as const) as [Modele, HTMLImageElement, HTMLImageElement, HTMLImageElement];
  return { modele, apparence: new Homme(modele.scene, { tete, relief, poils }, gltf, lire, couches) };
}
