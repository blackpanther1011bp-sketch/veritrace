import type { Product } from "./types";

// « La sélection VeriTrace » : vêtements du registre officiel notés A ou B, avec un lien vers la boutique.
//
// Règle, la même pour toutes les marques : pour chaque type, le vêtement le moins polluant à poids égal de chaque
// marque parmi ceux retrouvés dans une boutique vérifiée (lib/boutiques.ts), un seul par marque. Aucune marque ne paie
// pour y figurer. Relevé du 28 décembre 2026. La note affichée est relue dans la base à chaque ouverture : un vêtement
// qui n'est plus noté A ou B disparaît de la page.
export const SELECTION: readonly { category: string; eans: readonly string[] }[] = [
  { category: "T-shirt", eans: ["3770026961056", "3665010018017", "3379583007483", "3701593504247"] },
  { category: "Jean", eans: ["3665010003525", "3608291931057", "3701593518329", "3663791021738"] },
  { category: "Chemise", eans: ["3665010019946", "8720874774051", "3760295715924"] },
  { category: "Pull", eans: ["3608291932108", "3379583024251", "3701593506029"] },
  { category: "Robe", eans: ["3665010017850", "3379583024558", "3608291932344"] },
  { category: "Veste", eans: ["3617450797885", "3665010016785"] },
  { category: "Pantalon", eans: ["3665010007059", "3701593517421"] },
];

/** Seules les notes A et B entrent dans la sélection, quelle que soit la marque. */
export const dansLaSelection = (p: Product | null): p is Product => p !== null && (p.global_grade === "A" || p.global_grade === "B");

/** Toute la sélection ; `lire` est le lecteur de fiches (lib/api.ts), qui garde en mémoire celles déjà reçues. */
export const chargerSelection = async (lire: (ean: string) => Promise<Product | null>): Promise<Product[]> =>
  (await Promise.all(SELECTION.flatMap((s) => s.eans).map(lire))).filter(dansLaSelection);
