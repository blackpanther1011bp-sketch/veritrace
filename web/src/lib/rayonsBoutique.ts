import type { Product } from "./types";

// Rangement de « La sélection VeriTrace » en rayons. Aucun rayon ne se vend et aucun n'invente rien : pas de
// « meilleures ventes » (VeriTrace ne vend pas), mais le coût officiel, la date de déclaration au registre et la marque.
// Aucun import à l'exécution : testable avec node --test (rayonsBoutique.test.ts).

/** « T-shirt » → « t-shirt », « Mr Marvis » → « mr-marvis » : fin de l'adresse d'un rayon (#/selection/…). */
export const adresseRayon = (nom: string): string =>
  nom
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Du plus petit au plus grand coût environnemental ; un vêtement sans coût publié passe à la fin. */
export const parImpact = (l: readonly Product[]): Product[] => [...l].sort((a, b) => (a.eco_cost ?? Infinity) - (b.eco_cost ?? Infinity));

/** Les dernières déclarations au registre officiel, une seule par marque : sinon une marque remplirait le rayon. */
export function derniersDeclares(l: readonly Product[], marqueDe: (p: Product) => string, nombre: number): Product[] {
  const vues = new Set<string>();
  return l
    .filter((p) => p.source_date)
    .sort((a, b) => b.source_date!.localeCompare(a.source_date!))
    .filter((p) => !vues.has(marqueDe(p)) && vues.add(marqueDe(p)))
    .slice(0, nombre);
}

/** Les marques par ordre alphabétique, le seul ordre qui n'en favorise aucune. */
export function parMarque(l: readonly Product[], marqueDe: (p: Product) => string): { marque: string; produits: Product[] }[] {
  const groupes = new Map<string, Product[]>();
  for (const p of l) groupes.set(marqueDe(p), [...(groupes.get(marqueDe(p)) ?? []), p]);
  return [...groupes].map(([marque, produits]) => ({ marque, produits })).sort((a, b) => a.marque.localeCompare(b.marque, "fr"));
}
