// Miroir VeriTrace (essai) : de la main filmée au vêtement pris. Fonctions pures, testables avec node --test.
// Repère de la scène : pixels, origine en haut à gauche, image déjà retournée comme dans un miroir.

export interface Pt {
  x: number;
  y: number;
}
export interface Cadre {
  l: number;
  h: number;
}

/** Point de l'image (0 à 1) → pixel de la scène : l'image remplit la scène (bords coupés) et se lit comme un miroir. */
export function versScene(p: Pt, image: Cadre, scene: Cadre): Pt {
  const k = Math.max(scene.l / image.l, scene.h / image.h);
  return { x: scene.l / 2 - (p.x - 0.5) * image.l * k, y: scene.h / 2 + (p.y - 0.5) * image.h * k };
}

export const distance = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Une main suivie : 21 repères de MediaPipe. 0 poignet, 4 pouce, 8 index, 9 base du majeur. */
export interface Main {
  points: Pt[];
  /** taille de la paume en pixels : sert d'unité, la main est petite quand on est loin */
  paume: number;
  /** milieu du pouce et de l'index : l'endroit où l'on tient le cintre */
  prise: Pt;
  pince: boolean;
}

// Deux seuils : sans cela, un doigt qui tremble prendrait et lâcherait le vêtement sans arrêt.
const PINCE_FERMEE = 0.3;
const PINCE_OUVERTE = 0.55;

export function lireMain(points: Pt[], pinceAvant: boolean): Main {
  const paume = Math.max(1, distance(points[0], points[9]));
  const ecart = distance(points[4], points[8]) / paume;
  return {
    points,
    paume,
    prise: { x: (points[4].x + points[8].x) / 2, y: (points[4].y + points[8].y) / 2 },
    pince: ecart < (pinceAvant ? PINCE_OUVERTE : PINCE_FERMEE),
  };
}

/** Filtre « One Euro » : calme les tremblements d'une main immobile sans retarder un geste rapide. */
export class Lisseur {
  private x: number | null = null;
  private dx = 0;
  private min: number;
  private beta: number;
  constructor(min = 1.6, beta = 0.012) {
    this.min = min;
    this.beta = beta;
  }
  passer(x: number, dt: number): number {
    if (this.x === null || dt <= 0) return (this.x = x);
    const a = (coupure: number) => 1 / (1 + 1 / (2 * Math.PI * coupure * dt));
    this.dx += a(1) * ((x - this.x) / dt - this.dx);
    return (this.x += a(this.min + this.beta * Math.abs(this.dx)) * (x - this.x));
  }
}

/** À une image de distance, chaque main garde son numéro : la plus proche de sa place d'avant. */
export function apparier(avant: (Pt | null)[], maintenant: Pt[], maximum: number): (number | null)[] {
  const libres = new Set(maintenant.map((_, i) => i));
  const places = avant.map((a) => {
    if (!a) return null;
    let choix: number | null = null;
    for (const i of libres) if (distance(a, maintenant[i]) < maximum && (choix === null || distance(a, maintenant[i]) < distance(a, maintenant[choix]))) choix = i;
    if (choix !== null) libres.delete(choix);
    return choix;
  });
  for (const i of libres) {
    const place = places.findIndex((p, k) => p === null && !avant[k]);
    const autre = place >= 0 ? place : places.indexOf(null);
    if (autre >= 0) places[autre] = i;
  }
  return places;
}

/** Un pas de pendule : `angle` et `vitesse` en radians. Reste stable même si une image arrive en retard. */
export function balancer(angle: number, vitesse: number, dt: number, raideur = 34, frottement = 2.6): [number, number] {
  let [a, v] = [angle, vitesse];
  const pas = Math.min(8, Math.max(1, Math.ceil(dt / 0.012)));
  const h = Math.min(dt, 0.1) / pas;
  for (let i = 0; i < pas; i++) {
    v += (-raideur * Math.sin(a) - frottement * v) * h;
    a += v * h;
  }
  return [Math.max(-0.9, Math.min(0.9, a)), v];
}
