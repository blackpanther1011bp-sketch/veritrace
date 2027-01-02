// Où peut-on marcher ? Le plan du magasin, les obstacles et le chemin le plus court jusqu'à un vêtement.
// Aucun import à l'exécution : testable avec node --test (chemin.test.ts).

/** Point du sol, en mètres : x vers la droite, z vers l'entrée (l'entrée est en z = 0, le fond en z négatif). */
export interface Sol {
  x: number;
  z: number;
}
export interface RayonPlan {
  type: string;
  titre: string;
  /** place de chaque cintre : x, hauteur de la barre, z, orientation */
  places: [number, number, number, number][];
  /** hauteur de la photo entière, en mètres */
  haut: number;
  /** où se tenir pour voir le rayon, et dans quelle direction regarder */
  devant: [number, number];
  vers: number;
}
export interface Plan {
  largeur: number;
  longueur: number;
  hauteur: number;
  rayons: RayonPlan[];
  /** x min, z min, x max, z max */
  obstacles: [number, number, number, number][];
}

/** place prise par une personne qui marche */
export const RAYON = 0.32;
const PAS = 0.25;

export const libre = (plan: Plan, p: Sol, r = RAYON): boolean =>
  Math.abs(p.x) <= plan.largeur / 2 - r &&
  p.z <= -r &&
  p.z >= r - plan.longueur &&
  !plan.obstacles.some(([x0, z0, x1, z1]) => Math.hypot(p.x - Math.min(x1, Math.max(x0, p.x)), p.z - Math.min(z1, Math.max(z0, p.z))) < r);

/** Avance de `d` en glissant le long des obstacles au lieu de s'arrêter net. */
export function glisser(plan: Plan, p: Sol, d: Sol): Sol {
  const essais = [{ x: p.x + d.x, z: p.z + d.z }, { x: p.x + d.x, z: p.z }, { x: p.x, z: p.z + d.z }];
  return essais.find((q) => libre(plan, q)) ?? p;
}

/** Vrai si l'on peut aller tout droit de a à b. */
export function toutDroit(plan: Plan, a: Sol, b: Sol): boolean {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.08);
  for (let i = 0; i <= n; i++) if (!libre(plan, { x: a.x + ((b.x - a.x) * i) / Math.max(1, n), z: a.z + ((b.z - a.z) * i) / Math.max(1, n) }, RAYON - 0.01)) return false;
  return true;
}

/** Le point libre le plus proche : on peut cliquer sur une table, l'avatar s'arrête à côté. */
export function auPlusPres(plan: Plan, p: Sol): Sol {
  if (libre(plan, p)) return p;
  let [mieux, distance] = [p, Infinity];
  for (let r = 0.1; r < 4 && distance === Infinity; r += 0.1)
    for (let a = 0; a < 32; a++) {
      const q = { x: p.x + r * Math.cos((a * Math.PI) / 16), z: p.z + r * Math.sin((a * Math.PI) / 16) };
      if (libre(plan, q) && r < distance) [mieux, distance] = [q, r];
    }
  return mieux;
}

/** Points à suivre de `a` à `b` (A* sur une grille, puis chemin tendu). Vide si l'on y est déjà. */
export function chemin(plan: Plan, a: Sol, but: Sol): Sol[] {
  const b = auPlusPres(plan, but);
  if (toutDroit(plan, a, b)) return [b];
  const l = Math.round(plan.largeur / PAS);
  const h = Math.round(plan.longueur / PAS);
  const point = (i: number): Sol => ({ x: ((i % l) + 0.5) * PAS - plan.largeur / 2, z: -(Math.floor(i / l) + 0.5) * PAS });
  const caseDe = (p: Sol) => Math.min(h - 1, Math.max(0, Math.floor(-p.z / PAS))) * l + Math.min(l - 1, Math.max(0, Math.floor((p.x + plan.largeur / 2) / PAS)));
  const [depart, fin] = [caseDe(a), caseDe(b)];
  const cout = new Map([[depart, 0]]);
  const avant = new Map<number, number>();
  const ouverts = new Set([depart]);
  const reste = (i: number) => Math.hypot(point(i).x - b.x, point(i).z - b.z);
  while (ouverts.size) {
    let i = -1;
    let bas = Infinity;
    for (const o of ouverts) {
      const f = cout.get(o)! + reste(o);
      if (f < bas) [i, bas] = [o, f];
    }
    if (i === fin) break;
    ouverts.delete(i);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const [cx, cy] = [(i % l) + dx, Math.floor(i / l) + dy];
        if ((!dx && !dy) || cx < 0 || cy < 0 || cx >= l || cy >= h) continue;
        const j = cy * l + cx;
        if (j !== fin && !libre(plan, point(j))) continue;
        const c = cout.get(i)! + Math.hypot(dx, dy) * PAS;
        if (c < (cout.get(j) ?? Infinity)) {
          cout.set(j, c);
          avant.set(j, i);
          ouverts.add(j);
        }
      }
  }
  if (!avant.has(fin)) return [];
  const points = [b];
  for (let i = avant.get(fin)!; i !== depart; i = avant.get(i)!) points.unshift(point(i));
  // chemin tendu : on ne garde que les points où il faut vraiment tourner
  const suite: Sol[] = [];
  let ici = a;
  while (points.length) {
    let k = points.length - 1;
    while (k > 0 && !toutDroit(plan, ici, points[k])) k--;
    ici = points[k];
    suite.push(ici);
    points.splice(0, k + 1);
  }
  return suite;
}

/** Écart entre deux directions, entre -π et π. */
export const ecart = (de: number, a: number): number => Math.atan2(Math.sin(a - de), Math.cos(a - de));

/** Où se tenir devant un vêtement : à `d` mètres du cintre, du côté de la salle. */
export function devantVetement(plan: Plan, rayon: RayonPlan, place: [number, number, number, number], d = 1.05): Sol {
  const [ux, uz] = [Math.sin(rayon.vers), Math.cos(rayon.vers)];
  return auPlusPres(plan, { x: place[0] - ux * d, z: place[2] - uz * d });
}
