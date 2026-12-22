import type { Grade } from "./types";

// Exemples de l'accueil : trois vrais jeans du registre officiel de l'affichage environnemental (data.gouv.fr),
// choisis pour montrer trois notes différentes. Coût et note relevés dans la base le 22 décembre 2026 ; la fiche ouverte
// affiche toujours la valeur à jour.
export const EXEMPLES: { ean: string; brand: string; cost: number; grade: Grade }[] = [
  { ean: "4251934854924", brand: "ARMEDANGELS", cost: 2464, grade: "B" },
  { ean: "8103910879000", brand: "Jules", cost: 3438, grade: "C" },
  { ean: "5401128708093", brand: "Levi's", cost: 4236, grade: "D" },
];

const CODES = new Set(EXEMPLES.map((e) => e.ean));

/** Un exemple ouvert depuis l'accueil n'est pas un vêtement cherché en magasin : il ne compte pas dans les études. */
export const estExemple = (ean?: string): boolean => ean !== undefined && CODES.has(ean);
