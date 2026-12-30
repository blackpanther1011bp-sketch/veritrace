import type { Grade } from "../lib/types";

/**
 * Les vêtements du miroir : de vraies fiches du registre officiel. Les valeurs ci-dessous (relevé du 30 décembre 2026)
 * servent si le réseau manque ; sinon la fiche est relue dans la base à l'ouverture. La photo montre un vêtement du même
 * type, pas le modèle exact.
 */
export interface VetementMiroir {
  ean: string;
  marque: string;
  category: string;
  photo: string;
  pinces: boolean;
  grade: Grade;
  eco_cost: number;
  climate_kg: number;
  /** place dans la scène : part de la largeur (0 à 1) et taille ; `devant` : plus près de nous que la personne */
  place: { x: number; taille: number; devant?: boolean };
}

export const VETEMENTS: VetementMiroir[] = [
  { ean: "5401128708093", marque: "Levi's", category: "Jean", photo: "jean-brut", pinces: true, grade: "D", eco_cost: 4235.7, climate_kg: 19.18, place: { x: 0.095, taille: 1 } },
  { ean: "3760295715924", marque: "Loom", category: "Chemise", photo: "chemise-gaude", pinces: false, grade: "A", eco_cost: 505.3, climate_kg: 2.9, place: { x: 0.262, taille: 1 } },
  { ean: "3379583007483", marque: "Maison Lemahieu", category: "T-shirt", photo: "t-shirt-garance", pinces: false, grade: "A", eco_cost: 410.7, climate_kg: 1.87, place: { x: 0.742, taille: 1 } },
  { ean: "3663791021738", marque: "1083", category: "Jean", photo: "jean-delave", pinces: true, grade: "A", eco_cost: 1143.4, climate_kg: 5.8, place: { x: 0.905, taille: 1 } },
  { ean: "3608291932108", marque: "American Vintage", category: "Pull", photo: "pull-ecru", pinces: false, grade: "A", eco_cost: 667.5, climate_kg: 3.75, place: { x: 0.03, taille: 1.3, devant: true } },
];
