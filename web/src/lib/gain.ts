import type { Product } from "./types";

export interface Gain {
  /** part du coût environnemental en moins, en % arrondi */
  pourcent: number;
  /** kg de CO₂e en moins ; null si l'écart est inconnu ou trop petit pour être montré */
  kg: number | null;
}

/**
 * Ce que l'on gagne en choisissant `p` au lieu de `actuel`, sur les coûts déclarés du vêtement entier.
 * null si un coût manque ou si l'écart est inférieur à 5 % : la note compare à poids égal, un vêtement mieux noté mais
 * plus lourd peut coûter presque autant au total.
 */
export function gain(actuel: Pick<Product, "eco_cost" | "climate_kg"> | null, p: Pick<Product, "eco_cost" | "climate_kg">): Gain | null {
  if (!actuel?.eco_cost || !p.eco_cost) return null;
  // jamais « 100 % » : un vêtement a toujours un impact
  const pourcent = Math.min(99, Math.round((1 - p.eco_cost / actuel.eco_cost) * 100));
  if (pourcent < 5) return null;
  const kg = actuel.climate_kg && p.climate_kg ? actuel.climate_kg - p.climate_kg : 0;
  return { pourcent, kg: kg >= 0.5 ? kg : null };
}
