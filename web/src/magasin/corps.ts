// Le corps de l'avatar : ses mouvements enregistrés, et ce qui est calculé en direct par-dessus. Le bras qui va chercher un
// cintre, la main qui se ferme, la tête qui suit ce qu'il regarde, les lèvres quand il parle, les yeux qui clignent.
import * as THREE from "three";
import { ecart } from "./chemin";
import { bouche, devinerSons, type Bouche, type Son } from "./bouche";
import type { Geste, Main } from "./parole";

type Clip = "attente" | "regarder" | "marche" | "parler" | Geste;
const COTE = { D: "R", G: "L" } as const;
/** ce que fait un bras : 0 à 1 pour chaque part */
export interface Bras {
  /** tient un cintre devant lui */
  tenir: number;
  /** poing fermé */
  poing: number;
  /** va chercher `cible` */
  tendre: number;
  cible: THREE.Vector3;
}

const [V1, V2, V3, V4, V5] = Array.from({ length: 5 }, () => new THREE.Vector3());
const [Q1, Q2, Q3] = Array.from({ length: 3 }, () => new THREE.Quaternion());
const HAUT = new THREE.Vector3(0, 1, 0);
export class Corps {
  readonly groupe = new THREE.Group();
  readonly bras: Record<Main, Bras> = { D: { tenir: 0, poing: 0, tendre: 0, cible: new THREE.Vector3() }, G: { tenir: 0, poing: 0, tendre: 0, cible: new THREE.Vector3() } };
  /** vitesse de marche, en m/s ; négative : il recule */
  vitesse = 0;
  cap = 0;
  /** point que suivent ses yeux et sa tête */
  regard: THREE.Vector3 | null = null;
  /** il parle : lèvres et gestes */
  parle = false;
  /** il nous sourit */
  aimable = false;
  /** il parle avec les mains, comme un présentateur */
  vif = false;
  /** le buste se penche vers ce qu'il attrape, 0 à 1 */
  penche = 0;
  /** la main va vers `cible`, comme devant une carte ou un écran ; sa paume regarde vers `paume` ; `index` : seul l'index est tendu */
  readonly montre: Record<Main, { force: number; cible: THREE.Vector3; paume: THREE.Vector3; index: number }> = {
    D: { force: 0, cible: new THREE.Vector3(), paume: new THREE.Vector3(0, 1, 0), index: 0 },
    G: { force: 0, cible: new THREE.Vector3(), paume: new THREE.Vector3(0, 1, 0), index: 0 },
  };
  /** un écran tout près : ses mains restent devant lui. `vers` : sa face ; `relief` : l'épaisseur de ce qui y est accroché à cet endroit ; `force` : de 0, pas d'écran, à 1 */
  readonly mur = { point: new THREE.Vector3(), vers: new THREE.Vector3(0, 0, 1), relief: (_: THREE.Vector3): number => 0, force: 0 };
  /** le buste se tourne sans bouger les pieds, en radians */
  torsion = 0;

  private mixeur: THREE.AnimationMixer;
  private clips = {} as Record<Clip, THREE.AnimationAction>;
  private poses = {} as Record<Main, { bras: THREE.AnimationAction; poing: THREE.AnimationAction; index: THREE.AnimationAction; main: THREE.Quaternion }>;
  private os: Record<string, THREE.Object3D> = {};
  private repos: [string, THREE.Vector3][];
  private geste: { clip: Clip; reste: number; boucle: boolean } | null = null;
  private poids: Partial<Record<Clip, number>> = {};
  private tete = { cote: 0, haut: 0 };
  private machoire = { fermee: new THREE.Quaternion(), dite: new THREE.Quaternion(9, 9, 9, 9) };
  private levres: Bouche = { ouverte: 0, ronde: 0, serre: 0, dents: 0 };
  private phrase: { sons: Son[]; heure: () => number } = { sons: [], heure: () => 0 };
  private sourire = 0;
  private temps = 0;
  private cligne = 2;
  private ennui = 9;

  constructor(g: { scene: THREE.Group; animations: THREE.AnimationClip[] }) {
    this.groupe.add(g.scene);
    g.scene.traverse((o) => {
      if (o.name.startsWith("Bip01_")) this.os[o.name.slice(6)] = o;
    });
    this.repos = ["LEyeBlinkTop", "REyeBlinkTop", "LMouthCorner", "RMouthCorner", "MUpperLip", "LUpperlip", "RUpperlip", "MBottomLip", "LMouthBottom", "RMouthBottom"].map((n) => [n, this.os[n].position.clone()]);
    this.mixeur = new THREE.AnimationMixer(g.scene);
    const clip = (nom: string) => {
      const c = g.animations.find((x) => x.name === nom);
      if (!c) throw new Error(`mouvement absent : ${nom}`);
      return c;
    };
    const action = (c: THREE.AnimationClip) => {
      const a = this.mixeur.clipAction(c);
      a.play();
      a.setEffectiveWeight(0);
      return a;
    };
    for (const nom of ["attente", "regarder", "marche", "parler", "expliquer", "oui", "non", "hausser", "saluer", "reflechir"] as Clip[]) this.clips[nom] = action(clip(nom));
    for (const main of ["D", "G"] as const) {
      const c = clip(`tenir${COTE[main]}`);
      const part = (r: RegExp, nom: string) => new THREE.AnimationClip(nom, c.duration, c.tracks.filter((t) => r.test(t.name) && t.name.endsWith("quaternion")).map((t) => t.clone()));
      const s = COTE[main];
      const mainOs = c.tracks.find((t) => t.name.includes(`_${s}_Hand.quaternion`))!;
      this.poses[main] = { bras: action(part(new RegExp(`_${s}_(UpperArm|Forearm|Hand)`), `bras${s}`)), poing: action(part(new RegExp(`_${s}_Finger`), `poing${s}`)), index: action(part(new RegExp(`_${s}_Finger[0234]`), `index${s}`)), main: new THREE.Quaternion().fromArray(mainOs.values as unknown as number[], 0) };
    }
  }

  /** Un autre corps prend la place de celui-ci : mêmes bras occupés, même phrase, même place. */
  reprendre(de: Corps) {
    for (const m of ["D", "G"] as const) Object.assign(this.bras, { [m]: de.bras[m] }), Object.assign(this.montre, { [m]: de.montre[m] });
    Object.assign(this.mur, de.mur);
    for (const k of ["vitesse", "cap", "regard", "parle", "aimable", "vif", "penche", "torsion"] as const) Object.assign(this, { [k]: de[k] });
    this.phrase = de.phrase;
    this.groupe.position.copy(de.groupe.position);
  }

  /** Un geste, une fois. */
  jouer(nom: Geste) {
    const a = this.clips[nom];
    a.time = 0;
    this.geste = { clip: nom, reste: Math.min(nom === "expliquer" || nom === "reflechir" ? 4 : 9, a.getClip().duration - 0.35), boucle: false };
  }

  /** Laisse tomber le geste en cours. */
  calmer() {
    this.geste = null;
  }

  /** La bouche dit cette phrase, au rythme d'une voix normale ou sur `duree` secondes. */
  dire(texte: string, duree?: number) {
    const debut = performance.now();
    this.phrase = { sons: texte ? devinerSons(texte, duree) : [], heure: () => (performance.now() - debut) / 1000 };
  }
  /** La bouche suit ces sons ; `heure` : où en est ce qu'on entend, en secondes. */
  suivre(sons: Son[], heure: () => number) {
    this.phrase = { sons, heure };
  }
  /** La voix en est à ce caractère : la bouche la rejoint. */
  caler(lettre: number) {
    const x = this.phrase.sons.find((s) => (s.lettre ?? -1) >= lettre - 1);
    if (!x) return;
    const ici = performance.now();
    this.phrase.heure = () => x.debut + (performance.now() - ici) / 1000;
  }

  /** Le milieu du poing, là où passe le cintre. */
  poing(main: Main, v: THREE.Vector3): THREE.Vector3 {
    const s = COTE[main];
    return this.os[`${s}_Finger1`].getWorldPosition(v).add(this.os[`${s}_Finger3`].getWorldPosition(V5)).multiplyScalar(0.5);
  }
  epaule(main: Main, v: THREE.Vector3): THREE.Vector3 {
    return this.os[`${COTE[main]}_UpperArm`].getWorldPosition(v);
  }
  /** Le bout de l'index. */
  doigt(main: Main, v: THREE.Vector3): THREE.Vector3 {
    const s = COTE[main];
    const [base, bout] = [this.os[`${s}_Finger1`].getWorldPosition(V5), this.os[`${s}_Finger12`].getWorldPosition(v)];
    return v.addScaledVector(base.sub(bout).normalize(), -0.025);
  }
  /** Où est la tête, pour y accrocher sa bulle. */
  bouche(v: THREE.Vector3): THREE.Vector3 {
    return this.os.Head.getWorldPosition(v);
  }

  image(dt: number) {
    this.temps += dt;
    this.mouvements(dt);
    this.mixeur.update(dt);
    this.groupe.rotation.y = this.cap;
    this.groupe.updateMatrixWorld(true);
    if (this.penche > 0.001) this.pencher(this.penche);
    if (Math.abs(this.torsion) > 0.001) for (const nom of ["Spine", "Spine1", "Spine2"]) this.pivoter(this.os[nom], Q1.setFromAxisAngle(HAUT, this.torsion / 3));
    // avant les bras : ses épaules suivent son cou
    this.tourner(dt);
    for (const main of ["D", "G"] as const) {
      if (this.bras[main].tendre > 0.001) this.tendre(main);
      if (this.montre[main].force > 0.001) this.montrer(main);
      if (this.mur.force > 0.01) this.ecarter(main);
    }
    this.visage(dt);
    this.groupe.updateMatrixWorld(true);
  }

  private mouvements(dt: number) {
    const m = Math.min(1, Math.abs(this.vitesse) / 0.8);
    // quand rien ne se passe, il regarde parfois autour de lui
    this.ennui -= dt;
    const occupe = m > 0.05 || this.parle || this.geste || this.regard || this.bras.D.tendre > 0 || this.bras.G.tendre > 0;
    if (occupe) this.ennui = 7 + ((this.temps * 7) % 6);
    else if (this.ennui < 0) {
      this.clips.regarder.time = 0;
      this.geste = { clip: "regarder", reste: 4.2, boucle: false };
    }
    if (this.geste && (this.geste.reste -= dt) < 0) this.geste = null;
    if (this.parle && !this.geste && m < 0.1) {
      // d'une phrase à l'autre, il ne reprend pas le même geste au même endroit
      this.clips.parler.time = this.vif ? 5 + ((this.temps * 1.7) % 1.2) : (this.temps * 3.7) % 9;
      this.geste = { clip: "parler", reste: 30, boucle: true };
    }
    if (this.geste?.boucle && !this.parle) this.geste = null;
    if (m > 0.3 && this.geste && this.geste.clip !== "oui") this.geste = null;
    let g = 0;
    for (const nom of Object.keys(this.clips) as Clip[]) {
      if (nom === "attente" || nom === "marche") continue;
      const but = this.geste?.clip === nom ? 1 : 0;
      const p = (this.poids[nom] ?? 0) + (but - (this.poids[nom] ?? 0)) * Math.min(1, dt * (but ? 6 : 4));
      this.poids[nom] = p < 0.004 ? 0 : p;
      this.clips[nom].setEffectiveWeight(this.poids[nom]! * (1 - m));
      g += this.poids[nom]!;
    }
    this.clips.attente.setEffectiveWeight(Math.max(0.001, 1 - m) * Math.max(0, 1 - g));
    this.clips.marche.setEffectiveWeight(m);
    this.clips.marche.timeScale = Math.sign(this.vitesse || 1) * Math.max(0.55, Math.abs(this.vitesse) / 1.4);
    for (const main of ["D", "G"] as const) {
      const { bras, poing, index } = this.poses[main];
      // un poids énorme efface ce que le reste du corps demande à ce bras
      const w = (t: number) => (t <= 0 ? 0 : Math.min(0.985, t) / (1 - Math.min(0.985, t)));
      bras.setEffectiveWeight(w(this.bras[main].tenir));
      poing.setEffectiveWeight(w(this.bras[main].poing));
      index.setEffectiveWeight(w(this.montre[main].index * 0.9));
    }
  }

  /** Tourne un os de `q`, donné dans le repère du monde. */
  private pivoter(o: THREE.Object3D, q: THREE.Quaternion) {
    o.parent!.getWorldQuaternion(Q2);
    o.quaternion.premultiply(Q2).premultiply(q).premultiply(Q2.invert());
    o.updateMatrixWorld(true);
  }

  /** Déplace un os de `v` mètres, donnés dans le repère du monde. */
  private deplacer(o: THREE.Object3D, v: THREE.Vector3) {
    o.position.add(v.applyQuaternion(o.parent!.getWorldQuaternion(Q2).invert()));
    o.updateMatrixWorld(true);
  }

  private pencher(t: number) {
    // vers l'avant : autour de l'axe qui va d'une épaule à l'autre
    V1.set(Math.cos(this.cap), 0, -Math.sin(this.cap));
    for (const [nom, a] of [["Spine", 0.05], ["Spine1", 0.05], ["Spine2", 0.03]] as const) this.pivoter(this.os[nom], Q1.setFromAxisAngle(V1, a * t));
  }

  /** Le bras va chercher `cible` avec le poing : épaule et coude calculés, comme on tend la main. */
  private tendre(main: Main) {
    const { cible, tendre: t } = this.bras[main];
    const s = COTE[main];
    const [clav, H, A, M] = [this.os[`${s}_Clavicle`], this.os[`${s}_UpperArm`], this.os[`${s}_Forearm`], this.os[`${s}_Hand`]];
    const avant = [H, A, M].map((o) => o.quaternion.clone());
    const cote = main === "D" ? -1 : 1;
    // l'épaule se lève un peu avec le bras
    V1.set(Math.sin(this.cap), 0, Math.cos(this.cap));
    this.pivoter(clav, Q1.setFromAxisAngle(V1, cote * 0.22 * t));
    const [h0, epaule] = [avant, new THREE.Vector3()];
    M.quaternion.copy(this.poses[main].main);
    M.updateMatrixWorld(true);
    for (let i = 0; i < 3; i++) {
      H.getWorldPosition(epaule);
      const coude = A.getWorldPosition(V1);
      const poignet = M.getWorldPosition(V2);
      const l1 = coude.distanceTo(epaule);
      const l2 = poignet.distanceTo(coude);
      // le poing doit arriver sur la cible : le poignet vise un peu avant
      const but = V3.copy(cible).sub(this.poing(main, V4)).add(poignet).sub(epaule);
      const d = Math.min(0.997 * (l1 + l2), Math.max(Math.abs(l1 - l2) + 0.02, but.length()));
      but.normalize();
      const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
      // le coude part vers le bas, un peu sur le côté
      const pole = new THREE.Vector3(cote * Math.cos(this.cap) * 0.6, -1, -cote * Math.sin(this.cap) * 0.6);
      pole.addScaledVector(but, -pole.dot(but)).normalize();
      const coude2 = new THREE.Vector3().addScaledVector(but, x).addScaledVector(pole, Math.sqrt(Math.max(0, l1 * l1 - x * x)));
      const poignet2 = but.clone().multiplyScalar(d);
      this.pivoter(H, Q1.setFromUnitVectors(coude.clone().sub(epaule).normalize(), coude2.clone().normalize()));
      A.getWorldPosition(V1);
      M.getWorldPosition(V2);
      this.pivoter(A, Q1.setFromUnitVectors(V2.sub(V1).normalize(), poignet2.add(epaule).sub(V1).normalize()));
    }
    [H, A, M].forEach((o, i) => o.quaternion.copy(Q3.copy(h0[i]).slerp(o.quaternion, t)));
    H.updateMatrixWorld(true);
  }

  /** Le bras se lève, coude souple, et le bout des doigts s'arrête sur `cible` ; trop loin, il la désigne. */
  private montrer(main: Main) {
    const { cible, force, paume: face0, index: seul } = this.montre[main];
    const s = COTE[main];
    const cote = main === "D" ? -1 : 1;
    const [clav, H, A, M, F] = ["Clavicle", "UpperArm", "Forearm", "Hand", seul > 0.5 ? "Finger1" : "Finger2"].map((n) => this.os[`${s}_${n}`]);
    const avant = [clav, H, A, M].map((o) => o.quaternion.clone());
    const [epaule, coude, poignet, doigts] = Array.from({ length: 4 }, () => new THREE.Vector3());
    H.getWorldPosition(epaule);
    const vers = new THREE.Vector3().copy(cible).sub(epaule);
    // l'épaule accompagne un bras levé
    V1.set(Math.sin(this.cap), 0, Math.cos(this.cap));
    this.pivoter(clav, Q1.setFromAxisAngle(V1, cote * THREE.MathUtils.clamp(0.1 + vers.y * 0.35, 0, 0.3)));
    H.getWorldPosition(epaule);
    A.getWorldPosition(coude);
    M.getWorldPosition(poignet);
    F.getWorldPosition(doigts);
    const [l1, l2] = [coude.distanceTo(epaule), poignet.distanceTo(coude)];
    // de la paume au bout des doigts
    const paume = doigts.distanceTo(poignet) + 0.08;
    vers.copy(cible).sub(epaule).normalize();
    // le coude reste bas, un peu écarté du corps
    const pole = new THREE.Vector3(-Math.sin(this.cap) * 0.3, -1, -Math.cos(this.cap) * 0.3);
    const [coude2, poignet2, bout, dir] = [new THREE.Vector3(), new THREE.Vector3(), vers.clone(), new THREE.Vector3()];
    // la main prolonge l'avant-bras autant que possible : on cherche la place du poignet en quelques essais
    for (let i = 0; i < 5; i++) {
      poignet2.copy(cible).addScaledVector(bout, -paume);
      dir.copy(poignet2).sub(epaule);
      const d = THREE.MathUtils.clamp(dir.length(), 0.24, 0.965 * (l1 + l2));
      dir.normalize();
      poignet2.copy(epaule).addScaledVector(dir, d);
      const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
      V4.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
      coude2.copy(epaule).addScaledVector(dir, x).addScaledVector(V4, Math.sqrt(Math.max(0, l1 * l1 - x * x)));
      V4.copy(poignet2).sub(coude2).normalize();
      bout.copy(cible).sub(poignet2).normalize().multiplyScalar(0.3).addScaledVector(V4, 0.7).normalize();
    }
    this.pivoter(H, Q1.setFromUnitVectors(coude.sub(epaule).normalize(), coude2.clone().sub(epaule).normalize()));
    A.getWorldPosition(coude);
    M.getWorldPosition(poignet);
    this.pivoter(A, Q1.setFromUnitVectors(poignet.sub(coude).normalize(), poignet2.clone().sub(coude).normalize()));
    // l'avant-bras puis le poignet tournent la paume du bon côté
    const tordre = (o: THREE.Object3D, part: number) => {
      M.getWorldPosition(poignet);
      const axe = F.getWorldPosition(doigts).sub(poignet).normalize();
      const index = this.os[`${s}_Finger1`].getWorldPosition(new THREE.Vector3()).sub(poignet);
      const petit = this.os[`${s}_Finger4`].getWorldPosition(new THREE.Vector3()).sub(poignet);
      const face = index.cross(petit).multiplyScalar(-cote).normalize();
      const voulu = face0.clone();
      voulu.addScaledVector(axe, -voulu.dot(axe)).normalize();
      const a = Math.atan2(new THREE.Vector3().crossVectors(face, voulu).dot(axe), face.dot(voulu));
      this.pivoter(o, Q1.setFromAxisAngle(axe, THREE.MathUtils.clamp(a * part, -1.4, 1.4)));
    };
    tordre(A, 0.6);
    M.getWorldPosition(poignet);
    F.getWorldPosition(doigts);
    this.pivoter(M, Q1.setFromUnitVectors(doigts.sub(poignet).normalize(), bout).slerp(Q3.identity(), 0.24 - 0.18 * seul));
    tordre(M, 1);
    [clav, H, A, M].forEach((o, i) => o.quaternion.copy(Q3.copy(avant[i]).slerp(o.quaternion, force)));
    clav.updateMatrixWorld(true);
  }

  /** De combien ses mains et ses avant-bras sont devant l'écran et ce qui y est accroché, en mètres. Pour les essais. */
  devantMur(): number {
    const d = (["R", "L"] as const).flatMap((s) => ["Forearm", "Hand", "Finger12", "Finger22", "Finger42"].map((n) => this.os[`${s}_${n}`].getWorldPosition(new THREE.Vector3())));
    return Math.min(...d.map((p) => p.clone().sub(this.mur.point).dot(this.mur.vers) - this.mur.relief(p)));
  }
  /** Un bras qui passerait à travers l'écran s'en écarte, depuis l'épaule, juste assez. */
  private ecarter(main: Main) {
    const { point, vers, relief, force } = this.mur;
    const s = COTE[main];
    const H = this.os[`${s}_UpperArm`];
    for (let i = 0; i < 4; i++) {
      let manque = 0;
      // du coude au bout des doigts ; `vers2`, à mi-chemin : l'avant-bras aussi a une épaisseur
      for (const [nom, vers2, marge] of [["Forearm", "", 0.07], ["Forearm", "Hand", 0.06], ["Hand", "", 0.06], ["Finger12", "", 0.07], ["Finger22", "", 0.07], ["Finger42", "", 0.07], ["Finger02", "", 0.06]] as const) {
        this.os[`${s}_${nom}`].getWorldPosition(V2);
        if (vers2) V2.add(this.os[`${s}_${vers2}`].getWorldPosition(V3)).multiplyScalar(0.5);
        const d = marge + relief(V2) - V3.copy(V2).sub(point).dot(vers);
        if (d > manque) {
          manque = d;
          V1.copy(V2);
        }
      }
      if (manque < 0.002) return;
      H.getWorldPosition(V4);
      V2.copy(V1).addScaledVector(vers, manque * force).sub(V4).normalize();
      this.pivoter(H, Q1.setFromUnitVectors(V1.sub(V4).normalize(), V2));
    }
  }

  private tourner(dt: number) {
    let [cote, haut] = [0, 0];
    if (this.regard) {
      this.os.Head.getWorldPosition(V1);
      V2.copy(this.regard).sub(V1);
      const a = ecart(this.cap, Math.atan2(V2.x, V2.z));
      // derrière lui, il ne se dévisse pas la tête
      if (Math.abs(a) < 2.2) cote = THREE.MathUtils.clamp(a, -1.1, 1.1);
      haut = THREE.MathUtils.clamp(Math.atan2(V2.y - 0.08, Math.hypot(V2.x, V2.z)), -0.5, 0.6);
    }
    this.tete.cote += (cote - this.tete.cote) * Math.min(1, dt * 5);
    this.tete.haut += (haut - this.tete.haut) * Math.min(1, dt * 5);
    if (Math.abs(this.tete.cote) + Math.abs(this.tete.haut) < 0.003) return;
    // dans ce squelette, les épaules pendent au cou : sans cela, elles et les bras suivraient chaque mouvement de tête
    const clavicules = ["R_Clavicle", "L_Clavicle"].map((n) => [this.os[n], this.os[n].getWorldQuaternion(new THREE.Quaternion())] as const);
    for (const [nom, part] of [["Neck", 0.4], ["Head", 0.6]] as const) {
      this.pivoter(this.os[nom], Q1.setFromAxisAngle(HAUT, this.tete.cote * part));
      const a = this.cap + this.tete.cote;
      this.pivoter(this.os[nom], Q1.setFromAxisAngle(V1.set(Math.cos(a), 0, -Math.sin(a)), -this.tete.haut * part));
      if (nom === "Neck")
        for (const [o, q] of clavicules) {
          o.quaternion.copy(this.os.Neck.getWorldQuaternion(Q2).invert()).multiply(q);
          o.updateMatrixWorld(true);
        }
    }
  }

  private visage(dt: number) {
    // les mouvements enregistrés ne remettent pas ces os à leur place : on repart du visage au repos
    for (const [n, v] of this.repos) this.os[n].position.copy(v);
    const t = this.temps;
    // la bouche suit les sons de la phrase : ouverte sur « a », fermée sur « p », « b », « m », ronde sur « o » et « ou »
    // c'est l'heure du son qui compte, pas le nombre d'images : un téléphone qui ralentit ne décale pas les lèvres
    const { ouverte, ronde, serre, dents } = bouche(this.phrase.sons, this.phrase.sons.length ? this.phrase.heure() : 0, this.levres);
    this.os.Head.getWorldQuaternion(Q3);
    // l'axe d'une oreille à l'autre, dans la direction du visage
    const axe = V3.set(1, 0, 0).applyAxisAngle(HAUT, this.cap + this.tete.cote);
    // le mouvement enregistré ne remet la mâchoire à sa place que s'il la bouge : sinon elle resterait ouverte du son d'avant
    const [machoire, { fermee, dite }] = [this.os.MJaw, this.machoire];
    if (machoire.quaternion.equals(dite)) machoire.quaternion.copy(fermee);
    else fermee.copy(machoire.quaternion);
    this.pivoter(machoire, Q1.setFromAxisAngle(axe, ouverte * 0.18));
    dite.copy(machoire.quaternion);
    this.cligne -= dt;
    if (this.cligne < -0.16) this.cligne = 2 + ((t * 13.7) % 3.4);
    if (this.cligne < 0) {
      const ferme = Math.sin((Math.min(0.16, -this.cligne) / 0.16) * Math.PI);
      for (const n of ["LEyeBlinkTop", "REyeBlinkTop"]) this.deplacer(this.os[n], V4.set(0, -0.0105 * ferme, 0));
    }
    // un léger sourire quand il nous fait face
    this.sourire += ((this.aimable ? 1 : 0) - this.sourire) * Math.min(1, dt * 2.5);
    // les coins : vers les oreilles quand il sourit ou dit « i », vers le milieu quand il dit « ou »
    for (const [n, c] of [["LMouthCorner", 1], ["RMouthCorner", -1]] as const)
      this.deplacer(this.os[n], V4.copy(axe).multiplyScalar(c * (0.0035 * this.sourire - 0.0078 * ronde)).add(V5.set(0, 0.0045 * this.sourire * (1 - ouverte * 0.6), 0)).addScaledVector(V1.set(0, 0, 1).applyAxisAngle(HAUT, this.cap + this.tete.cote), 0.0035 * Math.max(0, ronde)));
    if (ouverte + Math.abs(ronde) + serre + dents < 0.01) return;
    const devant = V1.set(0, 0, 1).applyAxisAngle(HAUT, this.cap + this.tete.cote);
    const rond = Math.max(0, ronde);
    for (const [n, c] of [["MUpperLip", 0], ["LUpperlip", 1], ["RUpperlip", -1]] as const)
      this.deplacer(this.os[n], V4.copy(devant).multiplyScalar(0.0052 * rond - 0.001 * serre).add(V5.set(0, 0.0018 * ouverte * (1 - rond) + 0.0012 * dents - 0.0016 * serre, 0)).addScaledVector(axe, -c * 0.0035 * rond));
    for (const [n, c] of [["MBottomLip", 0], ["LMouthBottom", 1], ["RMouthBottom", -1]] as const)
      this.deplacer(this.os[n], V4.copy(devant).multiplyScalar(0.0052 * rond - 0.0012 * serre - 0.0042 * dents).add(V5.set(0, 0.0018 * serre + 0.0034 * dents, 0)).addScaledVector(axe, -c * 0.0035 * rond));
  }
}
