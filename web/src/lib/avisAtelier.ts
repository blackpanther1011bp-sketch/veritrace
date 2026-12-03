// Questionnaire des ateliers testeurs (pilote de l'espace fabricants), en français : les ateliers du pilote sont
// marocains et francophones, et les réponses sont lues par l'équipe. Mêmes valeurs que la fonction « outils »
// (avis_atelier.ts) et la table avis_ateliers (migration 026) ; les libellés servent au formulaire et à la page Équipe.

import { callOutils } from "./outils";

type Options = readonly (readonly [string, string])[];

export const PAYS_CLIENTS: Options = [
  ["espagne", "Espagne"],
  ["france", "France"],
  ["italie", "Italie"],
  ["allemagne", "Allemagne"],
  ["royaume_uni", "Royaume-Uni"],
  ["autres_europe", "Autres pays d'Europe"],
  ["hors_europe", "Hors d'Europe"],
];
export const DEMANDES: Options = [
  ["souvent", "Oui, souvent"],
  ["parfois", "Parfois"],
  ["jamais", "Jamais pour l'instant"],
];
export const DONNEES: Options = [
  ["composition", "La composition des fibres"],
  ["origine", "Le pays de chaque étape (filature, tissage, teinture, confection)"],
  ["impact", "L'impact environnemental (coût environnemental, CO₂)"],
  ["audits", "Les audits sociaux (amfori BSCI, SMETA…)"],
  ["certifications", "Les certifications (OEKO-TEX, GOTS…)"],
  ["tracabilite", "La traçabilité des matières (fournisseurs de fil et de tissu)"],
  ["substances", "Les produits chimiques utilisés"],
  ["aucune", "Aucune de ces données"],
];
export const TESTE_ATELIER: Options = [
  ["passeport_cree", "J'ai créé au moins un passeport"],
  ["regarde", "J'ai seulement regardé l'appli"],
  ["pas_encore", "Pas encore"],
];
export const CORRESPOND: Options = [
  ["oui", "Oui"],
  ["partiel", "En partie"],
  ["non", "Non"],
];
export const CERTIFICATIONS: Options = [
  ["bsci", "amfori BSCI"],
  ["smeta", "SMETA (Sedex)"],
  ["wrap", "WRAP"],
  ["oeko_tex", "OEKO-TEX"],
  ["gots", "GOTS"],
  ["iso14001", "ISO 14001"],
  ["aucune", "Aucune pour l'instant"],
  ["autre", "Autre"],
];
export const MODELES_AN: Options = [
  ["moins_50", "Moins de 50"],
  ["50_200", "50 à 200"],
  ["200_1000", "200 à 1 000"],
  ["plus_1000", "Plus de 1 000"],
];
export const PAYER_ATELIER: Options = [
  ["oui", "Oui"],
  ["peut_etre", "Peut-être"],
  ["non", "Non"],
];
export const PRIX_DH: Options = [
  ["moins_200", "Moins de 200 DH"],
  ["200_500", "200 à 500 DH"],
  ["500_1000", "500 à 1 000 DH"],
  ["plus_1000", "Plus de 1 000 DH"],
  ["ne_sait_pas", "Je ne sais pas"],
];
export const CITATION_ATELIER: Options = [
  ["oui_nom", "Oui, avec le nom de l'atelier"],
  ["oui_anonyme", "Oui, sans nommer l'atelier"],
  ["non", "Non, il reste entre nous"],
];

export interface AvisAtelierForm {
  atelier: string;
  ville: string;
  email: string;
  pays_clients: string[];
  demandes: string;
  donnees_demandees: string[];
  teste: string;
  correspond: string;
  manque: string;
  certifications: string[];
  certification_autre: string;
  modeles_an: string;
  payer: string;
  prix_mensuel: string;
  citation: string;
  avis: string;
}

export const EMPTY_AVIS_ATELIER: AvisAtelierForm = {
  atelier: "",
  ville: "",
  email: "",
  pays_clients: [],
  demandes: "",
  donnees_demandees: [],
  teste: "",
  correspond: "",
  manque: "",
  certifications: [],
  certification_autre: "",
  modeles_an: "",
  payer: "",
  prix_mensuel: "",
  citation: "",
  avis: "",
};

/** Réponses gardées par l'équipe VeriTrace (privées). */
export async function sendAvisAtelier(form: AvisAtelierForm): Promise<void> {
  await callOutils<{ id: number }>({ action: "envoyer_avis_atelier", ...form });
}

/** Avis d'atelier tel que la page Équipe le reçoit. */
export interface TeamAvisAtelier {
  id: number;
  recu_le: string;
  atelier: string;
  ville: string | null;
  contact: string;
  pays_clients: string[];
  demandes: string;
  donnees_demandees: string[];
  teste: string;
  correspond: string | null;
  manque: string | null;
  certifications: string[];
  certification_autre: string | null;
  modeles_an: string;
  payer: string;
  prix_mensuel: string | null;
  citation: string;
  avis: string | null;
}
