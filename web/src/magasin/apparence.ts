// L'apparence du guide, dessinée : sa peau et ses vêtements prennent la couleur choisie, ses cheveux et sa barbe poussent en
// couches fines sur la tête, ses lunettes suivent ses mouvements. Une tenue n'est téléchargée que si on la choisit.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { choix, type Allure } from "./allure";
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
const COUCHES = { cheveux: 26, barbe: 9 };

const couleur = (c: string | undefined) => new THREE.Color(c ?? "#808080");
/** Les os d'une tenue sont ceux du guide : mêmes noms, mêmes places au repos. */
function habiller(m: THREE.SkinnedMesh, os: Map<string, THREE.Bone>): THREE.Skeleton {
  return new THREE.Skeleton(m.skeleton.bones.map((b) => os.get(b.name)!), m.skeleton.boneInverses);
}

export class Apparence {
  /** la tenue portée, une fois chargée */
  tenue = "";
  private tete: THREE.SkinnedMesh;
  private os = new Map<string, THREE.Bone>();
  private corps: THREE.SkinnedMesh | null = null;
  private tenues = new Map<string, Promise<THREE.SkinnedMesh>>();
  private poils: { cheveux: THREE.SkinnedMesh; barbe: THREE.SkinnedMesh };
  private lunettes = new Map<string, THREE.Group>();
  private voulue = "";
  private u = {
    cPeau: { value: new THREE.Color() }, cCheveux: { value: new THREE.Color() }, cHaut: { value: new THREE.Color() }, cBas: { value: new THREE.Color() },
    ombre: { value: 0 }, bouc: { value: 0 }, grain: { value: 1 },
  };
  private coupe = { dessus: { value: 0 }, cotes: { value: 0 }, boucle: { value: 0.005 }, plein: { value: 0 }, pointe: { value: 0.5 }, inegal: { value: 0.4 } };
  private barbe = { dessus: { value: 0 }, cotes: { value: 0 }, boucle: { value: 0.0014 }, plein: { value: 0 }, pointe: { value: 0.5 }, inegal: { value: 0.45 } };

  constructor(scene: THREE.Object3D, images: Record<"tete" | "relief" | "poils", HTMLImageElement>, private gltf: GLTFLoader, private lire: Lire) {
    let tete: THREE.SkinnedMesh | null = null;
    scene.traverse((o) => {
      if (o instanceof THREE.SkinnedMesh) tete = o;
      if (o instanceof THREE.Bone) this.os.set(o.name, o);
    });
    this.tete = tete!;
    const poils = this.texture(images.poils, false);
    const { u } = this;
    this.tete.material = this.matiere(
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
    this.tete.castShadow = true;
    this.tete.frustumCulled = false;
    const lu = this.pixels(images.poils);
    this.poils = { cheveux: this.pousser(poils, lu, "cheveux"), barbe: this.pousser(poils, lu, "barbe") };
    this.monterLunettes();
  }

  private texture(i: HTMLImageElement, couleur: boolean) {
    const x = new THREE.Texture(i);
    if (couleur) x.colorSpace = THREE.SRGBColorSpace;
    x.flipY = false;
    x.anisotropy = 4;
    x.needsUpdate = true;
    return x;
  }
  private pixels(i: HTMLImageElement) {
    const c = document.createElement("canvas");
    const n = (c.width = c.height = 256);
    const x = c.getContext("2d", { willReadFrequently: true })!;
    x.drawImage(i, 0, 0, n, n);
    const { data } = x.getImageData(0, 0, n, n);
    return (u: number, v: number, canal: number) => data[(Math.min(n - 1, Math.max(0, Math.floor(v * n))) * n + Math.min(n - 1, Math.max(0, Math.floor(u * n)))) * 4 + canal] / 255;
  }

  /** Une matière ordinaire dont la couleur est calculée par `calcul`. */
  private matiere(options: THREE.MeshStandardMaterialParameters, uniformes: Record<string, THREE.IUniform>, entete: string, calcul: string) {
    const m = new THREE.MeshStandardMaterial({ metalness: 0, ...options });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniformes);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${entete}`).replace("#include <map_fragment>", calcul);
    };
    m.customProgramCacheKey = () => calcul;
    return m;
  }

  /** Cheveux et barbe : la peau de la tête, recopiée en couches de plus en plus hautes ; chaque couche ne garde que les mèches. */
  private pousser(poils: THREE.Texture, lu: ReturnType<Apparence["pixels"]>, sorte: "cheveux" | "barbe") {
    const g = this.tete.geometry;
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
    const n = COUCHES[sorte];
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
    this.tete.parent!.add(maille);
    maille.bind(this.tete.skeleton, this.tete.bindMatrix);
    return maille;
  }

  /** Trois montures inventées ici, sans marque, accrochées à l'os de la tête. */
  private monterLunettes() {
    const tete = this.os.get("Bip01_Head")!;
    const i = this.tete.skeleton.bones.indexOf(tete);
    const repos = this.tete.skeleton.boneInverses[i];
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
      // posées dans le repère de la tête au repos
      g.applyMatrix4(repos);
      g.visible = false;
      tete.add(g);
      this.lunettes.set(nom, g);
    }
  }

  private charger(nom: string): Promise<THREE.SkinnedMesh> {
    let p = this.tenues.get(nom);
    if (!p) {
      p = (async () => {
        const [glb, map, relief, zones] = await Promise.all([this.gltf.loadAsync(fichier(`tenue-${nom}.glb`)), ...["", "-relief", "-zones"].map((x) => this.lire(fichier(`tenue-${nom}${x}.webp`)))] as const) as [Awaited<ReturnType<GLTFLoader["loadAsync"]>>, HTMLImageElement, HTMLImageElement, HTMLImageElement];
        const morceaux: THREE.SkinnedMesh[] = [];
        glb.scene.traverse((o) => { if (o instanceof THREE.SkinnedMesh) morceaux.push(o); });
        // le raccord de peau entre le cou et l'encolure se peint comme la tête
        const cou = morceaux.find((o) => (o.material as THREE.Material).name === "cou");
        const m = morceaux.find((o) => o !== cou)!;
        const { cPeau, cHaut, cBas, grain } = this.u;
        m.material = this.matiere(
          { map: this.texture(map, true), normalMap: this.texture(relief, false), roughness: 0.86 },
          { tZones: { value: this.texture(zones, false) }, cPeau, cHaut, cBas, grain },
          "uniform sampler2D tZones;uniform vec3 cPeau;uniform vec3 cHaut;uniform vec3 cBas;uniform float grain;",
          `vec3 zone=texture2D(tZones,vMapUv).rgb;
          diffuseColor.rgb*=mix(texture2D(map,vMapUv).rgb,vec3(.5),zone.b*(1.-grain))*(vec3(max(0.,1.-zone.r-zone.g-zone.b))+2.*(cHaut*zone.r+cBas*zone.g+cPeau*zone.b));`,
        );
        if (cou) {
          cou.material = this.tete.material;
          // visible des deux côtés, avec la même lumière
          const i = [...cou.geometry.index!.array];
          cou.geometry.setIndex([...i, ...i.reverse()]);
        }
        for (const o of morceaux) {
          o.castShadow = o === m;
          o.frustumCulled = false;
          const os = habiller(o, this.os);
          o.removeFromParent();
          o.position.copy(this.tete.position);
          o.quaternion.copy(this.tete.quaternion);
          o.scale.copy(this.tete.scale);
          o.bind(os, o.bindMatrix);
          if (o === cou) m.add(o);
        }
        return m;
      })();
      // une tenue qui n'a pas pu être téléchargée pourra être redemandée
      p.catch(() => this.tenues.delete(nom));
      this.tenues.set(nom, p);
    }
    return p;
  }

  /** Change son apparence. Les couleurs tout de suite ; la tenue quand elle est arrivée, il garde l'autre en attendant. */
  async appliquer(a: Allure): Promise<void> {
    const { u, coupe, barbe } = this;
    u.cPeau.value.copy(couleur(choix("peau", a.peau).couleur));
    // sous les lampes du magasin, une peau foncée paraît plus sombre et une peau claire trop blanche que sur la pastille ; et le
    // grain du visage, pris sur une peau foncée, s'adoucit sur une peau claire
    const clair = THREE.MathUtils.smoothstep(u.cPeau.value.g, 0.03, 0.4);
    u.cPeau.value.multiplyScalar(1.55 - 0.75 * clair);
    u.grain.value = 1 - 0.5 * clair;
    u.cCheveux.value.copy(couleur(choix("cheveux", a.cheveux).couleur));
    const c = COUPES[choix("coiffure", a.coiffure).id];
    for (const k of ["dessus", "cotes", "boucle", "plein", "pointe", "inegal"] as const) coupe[k].value = c[k];
    const b = BARBES[choix("barbe", a.barbe).id];
    barbe.dessus.value = barbe.cotes.value = b.long;
    barbe.plein.value = b.plein;
    [u.ombre.value, u.bouc.value] = [b.ombre, b.bouc];
    this.poils.barbe.visible = b.long > 0;
    for (const [nom, g] of this.lunettes) g.visible = nom === a.lunettes;
    const nom = (this.voulue = choix("tenue", a.tenue).id);
    const m = await this.charger(nom);
    if (this.voulue !== nom) return;
    // les couleurs du vêtement changent avec lui, pas avant
    u.cHaut.value.copy(couleur(choix("haut", a.haut).couleur));
    u.cBas.value.copy(couleur(choix("bas", a.bas).couleur));
    if (this.corps === m) return;
    this.corps?.removeFromParent();
    this.tete.parent!.add(m);
    this.corps = m;
    this.tenue = nom;
  }
}
