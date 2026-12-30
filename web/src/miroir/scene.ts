// Le miroir, image par image : la boutique, les vêtements derrière, la personne, puis ceux qu'elle tient ou qui pendent
// devant elle. L'ordre des couches et leur léger décalage quand on bouge donnent la profondeur.
import { GRADE_COLOR, GRADES } from "../lib/grades";
import type { Grade } from "../lib/types";
import { apparier, balancer, type Cadre, distance, lireMain, Lisseur, type Main, type Pt } from "./geste";
import type { VetementMiroir } from "./vetements";

const CROCHET = new Path2D("M106 22c0-9 6-14 14-14s14 6 14 14c0 9-14 11-14 20v6");
const BRAS = new Path2D("M120 47c-8 0-15 5-23 10l-12 7c-4 3-2 8 3 7l32-6 32 6c5 1 7-4 3-7l-12-7c-8-5-15-10-23-10z");
/** point d'appui du crochet sur la barre, dans le dessin de 240 × 320 */
const APPUI = { x: 120, y: 13 };
const HAUTEUR = 0.47;
/** hauteur de la petite barre du premier plan, plus près de nous que la personne */
const DEVANT = 0.6;
const MARGE = 60;

interface Piece {
  v: VetementMiroir;
  net: HTMLCanvasElement;
  flou: HTMLCanvasElement | null;
  ombre: HTMLCanvasElement;
  /** point d'appui du crochet, en pixels de la scène */
  x: number;
  y: number;
  vx: number;
  vy: number;
  echelle: number;
  angle: number;
  vitesse: number;
  tenuPar: number | null;
}

/** Une main (ou la souris, place 2) et ce qu'elle fait. */
interface Etat {
  main: Main | null;
  lisseurs: Lisseur[] | null;
  /** depuis quand la main n'est plus vue */
  perdue: number;
  vise: Piece | null;
  survol: number;
  choix: Piece | null;
  oubli: number;
}

/** Une étiquette ouverte : quel vêtement, où la poser. */
export interface Ouverte {
  v: VetementMiroir;
  tenu: boolean;
}

const toile = (l: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(l));
  c.height = Math.max(1, Math.round(h));
  return c;
};

function etiquette(c: CanvasRenderingContext2D, grade: Grade, pinces: boolean) {
  const n = pinces ? 52 : 42;
  const o = pinces ? 98 : 88;
  c.save();
  c.translate(120, n);
  c.rotate((-7 * Math.PI) / 180);
  c.translate(-120, -n);
  c.lineCap = "round";
  c.lineWidth = 1.5;
  c.strokeStyle = "#e6dabd";
  c.stroke(new Path2D(`M117 ${n + 1}C113 ${n + 18} 117 ${o - 16} 120 ${o}M123 ${n + 1}C128 ${n + 16} 124 ${o - 18} 120 ${o}M116 ${n - 1.5}q4 3 8 0M116 ${n + 1}q4 3 8 0`));
  c.shadowColor = "rgba(0,0,0,.4)";
  c.shadowBlur = 9;
  c.shadowOffsetX = 3;
  c.shadowOffsetY = 5;
  const papier = c.createLinearGradient(96, o, 144, o + 70);
  papier.addColorStop(0, "#fbf8f0");
  papier.addColorStop(1, "#ddd8ca");
  c.fillStyle = papier;
  c.fill(new Path2D(`M96 ${o + 3}l17-11h14l17 11v63a4 4 0 0 1-4 4h-40a4 4 0 0 1-4-4Z`));
  c.shadowColor = "transparent";
  c.fillStyle = "#4b4538";
  c.strokeStyle = "#b9b29f";
  c.lineWidth = 1.7;
  c.beginPath();
  c.arc(120, o, 3.8, 0, 7);
  c.fill();
  c.stroke();
  c.fillStyle = GRADE_COLOR[grade];
  c.beginPath();
  c.arc(120, o + 28, 17.5, 0, 7);
  c.fill();
  c.fillStyle = "#0f1a14";
  c.font = '700 22px "IBM Plex Sans", sans-serif';
  c.textAlign = "center";
  c.fillText(grade, 120, o + 35.8);
  GRADES.forEach((g, i) => {
    c.globalAlpha = g === grade ? 1 : 0.42;
    c.fillStyle = GRADE_COLOR[g];
    c.fillRect(101.6 + i * 7.6, o + (g === grade ? 53.5 : 55), 6.4, g === grade ? 8 : 5);
  });
  c.restore();
}

function vetementSurCintre(v: VetementMiroir, photo: HTMLImageElement, k: number): HTMLCanvasElement {
  const t = toile(240 * k + 2 * MARGE, 320 * k + 2 * MARGE);
  const c = t.getContext("2d")!;
  c.translate(MARGE, MARGE);
  c.scale(k, k);
  const acier = c.createLinearGradient(104, 8, 136, 46);
  acier.addColorStop(0, "#8d8779");
  acier.addColorStop(0.5, "#f1ede0");
  acier.addColorStop(1, "#8d8779");
  const bois = c.createLinearGradient(0, 46, 0, 72);
  bois.addColorStop(0, "#d8a871");
  bois.addColorStop(1, "#9a6a3c");
  c.lineCap = "round";
  c.strokeStyle = acier;
  c.lineWidth = 4.6;
  if (v.pinces) {
    c.stroke(new Path2D("M106 22c0-9 6-14 14-14s14 6 14 14c0 9-14 11-14 20v18"));
    c.fillStyle = bois;
    c.beginPath();
    c.roundRect(52, 58, 136, 8, 4);
    c.fill();
  } else {
    c.fillStyle = bois;
    c.fill(BRAS);
    c.stroke(CROCHET);
  }
  c.drawImage(photo, 0, 0, 240, 320);
  if (v.pinces) {
    for (const x of [79, 147]) {
      c.fillStyle = "#30332f";
      c.beginPath();
      c.roundRect(x, 55, 14, 27, 3);
      c.fill();
      c.fillStyle = acier;
      c.beginPath();
      c.roundRect(x + 3, 58, 8, 21, 2);
      c.fill();
    }
  }
  etiquette(c, v.grade, v.pinces);
  return t;
}

/** Ombre seule, douce : dessinée hors de la toile, seul son flou y tombe (le filtre « blur » manque sur Safari). */
function ombreDe(source: HTMLCanvasElement, flou: number): HTMLCanvasElement {
  const t = toile(source.width, source.height);
  const c = t.getContext("2d")!;
  c.shadowColor = "#000";
  c.shadowBlur = flou;
  c.shadowOffsetX = source.width * 2;
  c.drawImage(source, -source.width * 2, 0);
  return t;
}

/** Un peu hors du point : ce qui pend tout près de nous n'est jamais net sur une vraie photo. */
function adoucir(source: HTMLCanvasElement): HTMLCanvasElement {
  const petit = toile(source.width / 2, source.height / 2);
  const p = petit.getContext("2d")!;
  p.imageSmoothingQuality = "high";
  p.drawImage(source, 0, 0, petit.width, petit.height);
  const t = toile(source.width, source.height);
  t.getContext("2d")!.drawImage(petit, 0, 0, t.width, t.height);
  return t;
}

/** 0 avant a, 1 après b, en pente douce entre les deux. */
const pente = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function decor({ l, h }: Cadre): HTMLCanvasElement {
  const t = toile(l + 2 * MARGE, h);
  const c = t.getContext("2d")!;
  const L = t.width;
  // Mur et cône de lumière calculés point par point, avec un grain d'une demi-teinte : empilés en dégradés transparents,
  // ils laissaient des bandes visibles sur certaines cartes graphiques.
  const mur = [[106, 156, 128], [61, 109, 84], [31, 69, 51], [17, 40, 28]];
  const bornes = [0, 0.38, 0.72, 1];
  const image = c.createImageData(L, h);
  for (let y = 0, n = 0; y < h; y++) {
    const demi = 62 + (L * 0.33 - 62) * (y / h);
    const force = 0.6 * (1 - 0.86 * (y / h));
    for (let x = 0; x < L; x++, n += 4) {
      const [dx, dy] = [x - L / 2, y - h * 0.42];
      const d = Math.min(0.9999, Math.hypot(dx, dy) / (L * 0.62));
      const k = d < bornes[1] ? 0 : d < bornes[2] ? 1 : 2;
      const m = (d - bornes[k]) / (bornes[k + 1] - bornes[k]);
      const spot = force * (1 - pente(demi * 0.35, demi * 1.25, Math.abs(dx)));
      const grain = Math.random() * 1.6 - 0.8;
      for (let i = 0; i < 3; i++) {
        const base = mur[k][i] + (mur[k + 1][i] - mur[k][i]) * m;
        image.data[n + i] = base + ([255, 238, 196][i] - base) * spot + grain;
      }
      image.data[n + 3] = 255;
    }
  }
  c.putImageData(image, 0, 0);
  const sol = h * 0.885;
  const bois = c.createLinearGradient(0, sol, 0, h);
  bois.addColorStop(0, "#5d4229");
  bois.addColorStop(1, "#2c1f13");
  c.fillStyle = bois;
  c.fillRect(0, sol, L, h - sol);
  c.strokeStyle = "rgba(0,0,0,.3)";
  c.lineWidth = 1.5;
  for (let i = -9; i <= 9; i++) {
    c.beginPath();
    c.moveTo(L / 2 + i * 96, sol);
    c.lineTo(L / 2 + i * 128, h);
    c.stroke();
  }
  c.fillStyle = "#0f2418";
  c.fillRect(0, sol - 7, L, 7);
  return t;
}

function barre(c: CanvasRenderingContext2D, l: number, y: number, e: number, x0 = 0) {
  const g = c.createLinearGradient(0, y - e / 2, 0, y + e / 2);
  for (const [p, x] of [[0, "#fff3d2"], [0.38, "#c79f5c"], [0.78, "#6f4f22"], [1, "#a9823f"]] as const) g.addColorStop(p, x);
  const o = c.createLinearGradient(0, y + e * 0.5, 0, y + e * 3.4);
  for (const [p, x] of [[0, 0.26], [0.4, 0.16], [1, 0]]) o.addColorStop(p, `rgba(0,0,0,${x})`);
  c.fillStyle = o;
  // la petite barre du premier plan est loin du mur : pas d'ombre
  if (!x0) c.fillRect(0, y, l, e * 3.4);
  c.fillStyle = g;
  c.beginPath();
  c.roundRect(x0, y - e / 2, l, e, e / 2);
  c.fill();
}

export class Scene {
  private c: CanvasRenderingContext2D;
  private cadre: Cadre;
  private fond: HTMLCanvasElement;
  private pieces: Piece[] = [];
  private mains: Etat[] = [0, 1, 2].map(() => ({ main: null, lisseurs: null, perdue: 9, vise: null, survol: 0, choix: null, oubli: 0 }));
  private personne: HTMLCanvasElement | null = null;
  private ombrePersonne = toile(128, 72);
  private ombreFloue = [toile(34, 19), toile(128, 72), toile(400, 225)];
  private regard = 0;
  private regardVoulu = 0;
  private temps = 0;
  private signature = "";
  /** étiquettes ouvertes, de gauche à droite : appelé seulement quand elles changent */
  onOuvertes: (o: Ouverte[]) => void = () => undefined;

  constructor(cible: HTMLCanvasElement, cadre: Cadre, vetements: VetementMiroir[], photos: HTMLImageElement[]) {
    this.cadre = cadre;
    cible.width = cadre.l;
    cible.height = cadre.h;
    this.c = cible.getContext("2d")!;
    this.fond = decor(cadre);
    vetements.forEach((v, i) => {
      const k = (cadre.h * HAUTEUR * v.place.taille) / 320;
      const net = vetementSurCintre(v, photos[i], k);
      const p = { v, net, flou: v.place.devant ? adoucir(net) : null, ombre: ombreDe(net, 26), vx: 0, vy: 0, echelle: 1, angle: 0, vitesse: 0.25 * (i % 2 ? 1 : -1), tenuPar: null, ...this.chezSoi(v) };
      this.pieces.push(p);
    });
  }

  private chezSoi(v: VetementMiroir): Pt {
    return { x: v.place.x * this.cadre.l, y: (v.place.devant ? DEVANT : 0.088) * this.cadre.h };
  }

  /** Image découpée de la personne (même taille que la scène), ou null sans caméra. */
  poserPersonne(p: HTMLCanvasElement | null) {
    this.personne = p;
    if (!p) return;
    const c = this.ombrePersonne.getContext("2d", { willReadFrequently: true })!;
    const { width: l, height: h } = this.ombrePersonne;
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, l, h);
    c.drawImage(p, 0, 0, l, h);
    // où est la personne ? le décor glisse un peu dans l'autre sens, comme quand on bouge devant une vitre
    const px = c.getImageData(0, 0, l, h).data;
    let [somme, poids] = [0, 0];
    for (let i = 3, n = 0; i < px.length; i += 16, n += 4) {
      somme += (n % l) * px[i];
      poids += px[i];
    }
    if (poids > l * h * 2) this.regardVoulu = somme / poids / l - 0.5;
    c.globalCompositeOperation = "source-in";
    c.fillStyle = "#04120a";
    c.fillRect(0, 0, l, h);
    // réduite puis agrandie par étapes : un flou doux, qui marche aussi sur Safari
    this.ombreFloue.reduce((source, t) => {
      const f = t.getContext("2d")!;
      f.imageSmoothingQuality = "high";
      f.clearRect(0, 0, t.width, t.height);
      f.drawImage(source, 0, 0, t.width, t.height);
      return t;
    }, this.ombrePersonne);
  }

  /** Mains vues par la caméra, déjà en pixels de la scène. */
  poserMains(liste: Pt[][], dt: number) {
    const avant = this.mains.slice(0, 2).map((e) => (e.main && e.perdue < 0.4 ? e.main.points[9] : null));
    const places = apparier(avant, liste.map((p) => p[9]), this.cadre.l * 0.25);
    places.forEach((i, k) => {
      const e = this.mains[k];
      if (i === null) return;
      if (!avant[k]) e.lisseurs = null;
      e.lisseurs ??= Array.from({ length: 42 }, () => new Lisseur());
      const lisses = liste[i].map((p, j) => ({ x: e.lisseurs![2 * j].passer(p.x, dt), y: e.lisseurs![2 * j + 1].passer(p.y, dt) }));
      e.main = lireMain(lisses, e.main?.pince ?? false);
      e.perdue = 0;
    });
  }

  /** La souris ou le doigt sur l'écran remplacent la main : secours si la caméra ou la lumière manquent. */
  poserPointeur(p: Pt | null, appuye: boolean) {
    const e = this.mains[2];
    e.main = p && { points: [], paume: 90, prise: p, pince: appuye };
    e.perdue = p ? 0 : 9;
  }

  private sousLaMain(p: Pt): Piece | null {
    const { h } = this.cadre;
    let choix: Piece | null = null;
    let meilleur = Infinity;
    for (const q of this.pieces) {
      if (q.tenuPar !== null) continue;
      const t = h * HAUTEUR * q.v.place.taille;
      const dx = Math.abs(p.x - q.x);
      if (dx > t * 0.34 || p.y < q.y - 30 || p.y > q.y + t * 1.02) continue;
      const d = dx - (q.v.place.devant ? 40 : 0);
      if (d < meilleur) [choix, meilleur] = [q, d];
    }
    return choix;
  }

  private agir(e: Etat, k: number, dt: number) {
    e.perdue += k === 2 ? 0 : dt;
    // une main cachée un instant (devant le corps, geste rapide) ne lâche pas le vêtement
    if (e.main && e.perdue > 0.45) {
      e.main = null;
      e.lisseurs = null;
    }
    const tenu = this.pieces.find((q) => q.tenuPar === k) ?? null;
    if (tenu && !e.main?.pince) tenu.tenuPar = null;
    const m = e.main;
    const vise = m && !(tenu && m.pince) ? this.sousLaMain(m.prise) : null;
    if (vise !== e.vise) {
      if (vise) vise.vitesse += 0.9 * Math.sign(vise.x - m!.prise.x || 1);
      e.survol = 0;
    }
    e.vise = vise;
    if (vise) e.survol += dt;
    if (vise && m!.pince && !tenu) {
      vise.tenuPar = k;
      e.choix = vise;
      e.vise = null;
    } else if (vise && e.survol > 0.45) {
      e.choix = vise;
    }
    const actif = tenu?.tenuPar === k ? tenu : vise;
    e.oubli = actif && actif === e.choix ? 0 : e.oubli + dt;
    if (e.choix && (e.oubli > 1.6 || (e.choix.tenuPar !== null && e.choix.tenuPar !== k))) e.choix = null;
  }

  private bouger(q: Piece, dt: number) {
    const m = q.tenuPar === null ? null : this.mains[q.tenuPar].main;
    const but = this.chezSoi(q.v);
    let taille = 1;
    if (m) {
      const t = (this.cadre.h * HAUTEUR * q.v.place.taille) / 320;
      // la main tient la tige du cintre, sous le crochet ; le vêtement suit la distance à la caméra
      taille = Math.min(1.25, Math.max(0.72, m.paume / 88)) / q.v.place.taille;
      but.x = m.prise.x;
      but.y = m.prise.y - 24 * t * taille;
    }
    const avant = q.vx;
    const [raideur, frein] = m ? [900, 48] : [70, 13];
    const pas = Math.max(1, Math.ceil(dt / 0.01));
    const h = Math.min(dt, 0.08) / pas;
    for (let i = 0; i < pas; i++) {
      q.vx += (raideur * (but.x - q.x) - frein * q.vx) * h;
      q.vy += (raideur * (but.y - q.y) - frein * q.vy) * h;
      q.x += q.vx * h;
      q.y += q.vy * h;
    }
    q.echelle += (taille - q.echelle) * Math.min(1, dt * 9);
    // tiré d'un côté, le bas du vêtement traîne de l'autre
    q.vitesse += Math.max(-3, Math.min(3, ((q.vx - avant) * -1) / 420));
    [q.angle, q.vitesse] = balancer(q.angle, q.vitesse + 0.012 * Math.sin(this.temps * 0.9 + q.v.place.x * 9), dt);
  }

  private peindre(q: Piece, source: HTMLCanvasElement, dx: number, dy: number, alpha = 1) {
    const { c } = this;
    const k = (this.cadre.h * HAUTEUR * q.v.place.taille) / 320;
    c.save();
    c.globalAlpha = alpha;
    c.translate(q.x + dx, q.y + dy);
    c.rotate(q.angle);
    c.scale(q.echelle, q.echelle);
    c.drawImage(source, -APPUI.x * k - MARGE, -APPUI.y * k - MARGE);
    c.restore();
  }

  private anneau(e: Etat) {
    if (!e.main) return;
    const { c } = this;
    const { prise: p, paume, pince } = e.main;
    const r = Math.max(15, paume * (pince ? 0.17 : 0.33));
    c.save();
    c.lineWidth = 3;
    c.strokeStyle = "rgba(255,255,255,.85)";
    c.shadowColor = "rgba(0,0,0,.5)";
    c.shadowBlur = 8;
    c.beginPath();
    c.arc(p.x, p.y, r, 0, 7);
    c.stroke();
    if (e.vise) {
      c.strokeStyle = "#4fe39a";
      c.lineWidth = 5;
      c.beginPath();
      c.arc(p.x, p.y, r + 7, -Math.PI / 2, -Math.PI / 2 + Math.min(1, e.survol / 0.45) * 2 * Math.PI);
      c.stroke();
    }
    c.restore();
  }

  /** Repasse le pouce et l'index par-dessus le crochet : c'est ce détail qui fait croire que la main tient le cintre. */
  private doigtsDevant(m: Main) {
    if (!this.personne || !m.points.length) return;
    const { c } = this;
    c.save();
    c.beginPath();
    const r = m.paume * 0.15;
    for (const suite of [[4, 3, 2], [8, 7, 6]]) {
      for (let i = 0; i + 1 < suite.length; i++) {
        const [a, b] = [m.points[suite[i]], m.points[suite[i + 1]]];
        const n = Math.max(1, Math.ceil(distance(a, b) / (r * 0.4)));
        for (let j = 0; j <= n; j++) {
          const [x, y] = [a.x + ((b.x - a.x) * j) / n, a.y + ((b.y - a.y) * j) / n];
          c.moveTo(x + r, y);
          c.arc(x, y, r, 0, 2 * Math.PI);
        }
      }
    }
    c.clip();
    c.drawImage(this.personne, 0, 0);
    c.restore();
  }

  image(dt: number) {
    const { c, cadre } = this;
    const { l, h } = cadre;
    this.temps += dt;
    this.regard += (this.regardVoulu - this.regard) * Math.min(1, dt * 4);
    this.mains.forEach((e, k) => this.agir(e, k, dt));
    for (const q of this.pieces) this.bouger(q, dt);

    const loin = -this.regard * 46;
    c.drawImage(this.fond, -MARGE + loin * 0.55, 0);
    barre(c, l, 0.088 * h, h * 0.0125);
    const derriere = this.pieces.filter((q) => q.tenuPar === null && !q.v.place.devant);
    for (const q of derriere) this.peindre(q, q.ombre, loin + 17, 20, 0.36);
    for (const q of derriere) this.peindre(q, q.net, loin, 0);

    if (this.personne) {
      c.globalAlpha = 0.36;
      c.drawImage(this.ombreFloue[2], 26, 0, l * 1.02, h * 1.05);
      c.globalAlpha = 1;
      c.drawImage(this.personne, 0, 0);
    }
    const pres = this.regard * 90;
    barre(c, 0.135 * l + 100, DEVANT * h, h * 0.02, pres - 100 || -100);
    for (const q of this.pieces.filter((q) => q.v.place.devant && q.tenuPar === null)) {
      this.peindre(q, q.ombre, pres + 26, 26, 0.4);
      this.peindre(q, distance(q, this.chezSoi(q.v)) < 40 ? q.flou! : q.net, pres, 0);
    }
    for (const q of this.pieces.filter((q) => q.tenuPar !== null)) {
      this.peindre(q, q.ombre, 12, 16, 0.34);
      this.peindre(q, q.net, 0, 0);
      const m = this.mains[q.tenuPar!].main;
      if (m) this.doigtsDevant(m);
    }
    this.mains.forEach((e) => this.anneau(e));

    const ouvertes = this.choix();
    const signature = ouvertes.map((q) => q.v.ean + (q.tenuPar !== null)).join();
    if (signature !== this.signature) {
      this.signature = signature;
      this.onOuvertes(ouvertes.map((q) => ({ v: q.v, tenu: q.tenuPar !== null })));
    }
  }

  private choix(): Piece[] {
    return [...new Set(this.mains.map((e) => e.choix).filter((q) => q !== null))].sort((a, b) => a.x - b.x).slice(0, 2);
  }

  /** De deux étiquettes ouvertes, celle de gauche. */
  aGauche(ean: string): boolean {
    return this.choix()[0]?.v.ean === ean;
  }

  /** Où poser l'étiquette ouverte d'un vêtement : juste sous lui, pour ne cacher ni le vêtement ni la main, sans sortir de l'écran (0 à 1). */
  place(ean: string): Pt | null {
    const q = this.pieces.find((p) => p.v.ean === ean);
    if (!q) return null;
    const t = this.cadre.h * HAUTEUR * q.v.place.taille * q.echelle;
    return { x: q.x / this.cadre.l, y: (q.y + t) / this.cadre.h };
  }

  /** Pour l'aide à l'écran : y a-t-il une main, vise-t-elle ou tient-elle un vêtement ? */
  geste(): "rien" | "main" | "vise" | "tient" {
    if (this.pieces.some((q) => q.tenuPar !== null)) return "tient";
    if (this.mains.some((e) => e.vise)) return "vise";
    return this.mains.some((e) => e.main) ? "main" : "rien";
  }
}
