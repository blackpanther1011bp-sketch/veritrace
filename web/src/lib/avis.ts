// Questionnaire des marques testeuses (pilote de l'espace fabricants), en français : les marques du pilote sont
// francophones, et les réponses sont lues par l'équipe. Mêmes valeurs que la fonction « outils » (avis.ts) et la
// table avis_marques (migration 025) ; les libellés servent au formulaire et à la page Équipe.

import { callOutils } from "./outils";

type Options = readonly (readonly [string, string])[];

export const REFERENCES: Options = [
  ["moins_20", "Moins de 20"],
  ["20_100", "20 à 100"],
  ["100_500", "100 à 500"],
  ["plus_500", "Plus de 500"],
];
export const AFFICHAGE: Options = [
  ["deja", "Nous affichons déjà le coût environnemental de nos vêtements"],
  ["prepare", "Nous le préparons"],
  ["attend", "Nous attendons que ce soit obligatoire"],
  ["pas_prevu", "Ce n'est pas prévu pour l'instant"],
];
export const TESTE: Options = [
  ["passeport", "La création d'un passeport numérique"],
  ["qr", "Le QR code du passeport (affiché ou imprimé)"],
  ["scan", "Le scan du code-barres d'un de vos vêtements"],
  ["etiquette", "La photo de l'étiquette cousue"],
  ["demo", "Seulement le code de démonstration"],
];
export const OUI_PARTIEL_NON: Options = [
  ["oui", "Oui"],
  ["partiel", "En partie"],
  ["non", "Non"],
];
export const TEMPS: Options = [
  ["moins_10", "Moins de 10 min"],
  ["10_30", "10 à 30 min"],
  ["plus_30", "Plus de 30 min"],
  ["pas_rempli", "Je ne l'ai pas rempli"],
];
export const INFOS: Options = [
  ["poids", "Le poids du vêtement"],
  ["filature", "Le pays de filature"],
  ["tissage", "Le pays de tissage ou de tricotage"],
  ["teinture", "Le pays de teinture"],
  ["avion", "La part de transport en avion"],
  ["prix", "Le prix de vente"],
  ["modeles", "Le nombre de modèles au catalogue"],
  ["aucune", "Aucune, j'avais tout"],
];
export const ATELIERS: Options = [
  ["indispensable", "Indispensable"],
  ["utile", "Utile"],
  ["sans_importance", "Sans importance"],
];
export const OUI_PEUT_ETRE_NON: Options = [
  ["oui", "Oui"],
  ["peut_etre", "Peut-être"],
  ["non", "Non"],
];
export const PRIX: Options = [
  ["moins_20", "Moins de 20 €"],
  ["20_50", "20 à 50 €"],
  ["50_100", "50 à 100 €"],
  ["plus_100", "Plus de 100 €"],
  ["ne_sait_pas", "Je ne sais pas"],
];
export const FONCTIONS: Options = [
  ["import", "Importer toute la collection d'un coup"],
  ["mise_a_jour", "Mettre à jour les passeports"],
  ["statistiques", "Les statistiques des scans en magasin"],
  ["note_sociale", "La note sociale de la marque"],
  ["export", "L'export des données pour le passeport européen"],
];
export const CITATION: Options = [
  ["oui_nom", "Oui, avec le nom de la marque"],
  ["oui_anonyme", "Oui, sans nommer la marque"],
  ["non", "Non, il reste entre nous"],
];

/** Libellé d'une valeur (« 20_50 » → « 20 à 50 € ») ; la valeur elle-même si elle est inconnue. */
export function label(options: Options, value: string | null): string {
  return options.find(([v]) => v === value)?.[1] ?? value ?? "";
}

export interface AvisForm {
  company: string;
  role: string;
  email: string;
  references_saison: string;
  affichage: string;
  teste: string[];
  note_juste: string;
  note_remarque: string;
  temps_formulaire: string;
  infos_manquantes: string[];
  ateliers_prives: string;
  ateliers_condition: string;
  blocages: string;
  payer: string;
  prix_mensuel: string;
  fonctions: string[];
  fonction_autre: string;
  recommander: string;
  recommander_pourquoi: string;
  citation: string;
  avis: string;
}

export const EMPTY_AVIS: AvisForm = {
  company: "",
  role: "",
  email: "",
  references_saison: "",
  affichage: "",
  teste: [],
  note_juste: "",
  note_remarque: "",
  temps_formulaire: "",
  infos_manquantes: [],
  ateliers_prives: "",
  ateliers_condition: "",
  blocages: "",
  payer: "",
  prix_mensuel: "",
  fonctions: [],
  fonction_autre: "",
  recommander: "",
  recommander_pourquoi: "",
  citation: "",
  avis: "",
};

/** Réponses gardées par l'équipe VeriTrace (privées). */
export async function sendAvis(form: AvisForm): Promise<void> {
  await callOutils<{ id: number }>({ action: "envoyer_avis", ...form });
}

/** Avis tel que la page Équipe le reçoit. */
export interface TeamAvis {
  id: number;
  recu_le: string;
  marque: string;
  fonction: string | null;
  contact: string;
  references_saison: string;
  affichage: string;
  teste: string[];
  note_juste: string;
  note_remarque: string | null;
  temps_formulaire: string;
  infos_manquantes: string[];
  ateliers_prives: string;
  ateliers_condition: string | null;
  blocages: string | null;
  payer: string;
  prix_mensuel: string | null;
  fonctions: string[];
  fonction_autre: string | null;
  recommander: string;
  recommander_pourquoi: string | null;
  citation: string;
  avis: string | null;
}
