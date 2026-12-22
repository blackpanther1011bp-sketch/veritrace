import type { Passport } from "./types";

/**
 * Passeport montré en exemple dans l'espace fabricants. Atelier et marque inventés (et annoncés comme tels) ;
 * le calcul est réel : résultat d'Ecobalyse (API 2.3.0) pour ce pull, relevé le 1er décembre 2026
 * (160 g, 100 % coton bio, 35 €, 150 modèles au catalogue, petite entreprise).
 */
export const PASSEPORT_EXEMPLE: Passport = {
  id: "exemple",
  gtin: null,
  company: "Atelier Exemple",
  client_brand: "Marque Exemple",
  city: "Paris",
  country: "France",
  product_name: "Pull en coton bio",
  reference: "PULL-01",
  category: "Pull",
  eco_product: "pull",
  composition: "100 % coton bio",
  mass_kg: 0.16,
  country_spinning: "Turquie",
  country_fabric: "France",
  country_dyeing: "Turquie",
  country_making: "France",
  air_transport_ratio: 0,
  eco_cost: 426.9,
  climate_kg: 2.03,
  env_grade: "B",
  carbon_grade: "A",
  carbon_breakdown: [],
  stages: [
    { label: "Matières premières", ecs: 205.4, cch: 0.163 },
    { label: "Filature", ecs: 21.3, cch: 0.376 },
    { label: "Tissage & Tricotage", ecs: 8.8, cch: 0.045 },
    { label: "Ennoblissement", ecs: 187.2, cch: 1.496 },
    { label: "Confection", ecs: 6.9, cch: 0.035 },
    { label: "Utilisation", ecs: 69.2, cch: 0.201 },
    { label: "Fin de vie", ecs: 44.6, cch: 0.188 },
    { label: "Transports (toutes étapes)", ecs: 19, cch: 0.16 },
  ],
  eco_web_url: null,
  assumptions: ["coefficient de durabilité Ecobalyse : 1,32 (de 0,67 à 1,45)"],
  confidence: "haute",
  methodology: "Ecobalyse (API 2.3.0) · VeriTrace notes v2",
  verified: false,
  created_at: "2026-12-01T12:20:50Z",
  workshops: [{ stage: "confection", name: "Atelier Exemple" }],
};
