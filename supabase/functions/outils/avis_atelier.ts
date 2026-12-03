// Questionnaire des ateliers testeurs (pilote de l'espace fabricants) : contrôle des réponses avant enregistrement.
// Mêmes valeurs que la table avis_ateliers (migration 026). Aucune dépendance ni API propre à Deno (testé avec Node).

import { LabelError } from "./label.ts";

export const CHOIX_ATELIER = {
  pays_clients: ["espagne", "france", "italie", "allemagne", "royaume_uni", "autres_europe", "hors_europe"],
  demandes: ["souvent", "parfois", "jamais"],
  donnees_demandees: ["composition", "origine", "impact", "audits", "certifications", "tracabilite", "substances", "aucune"],
  teste: ["passeport_cree", "regarde", "pas_encore"],
  correspond: ["oui", "partiel", "non"],
  certifications: ["bsci", "smeta", "wrap", "oeko_tex", "gots", "iso14001", "aucune", "autre"],
  modeles_an: ["moins_50", "50_200", "200_1000", "plus_1000"],
  payer: ["oui", "peut_etre", "non"],
  prix_mensuel: ["moins_200", "200_500", "500_1000", "plus_1000", "ne_sait_pas"],
  citation: ["oui_nom", "oui_anonyme", "non"],
} as const;

type Choix = typeof CHOIX_ATELIER;
type Un<K extends keyof Choix> = Choix[K][number];

export interface AvisAtelierInput {
  atelier: string;
  ville: string | null;
  email: string;
  pays_clients: Un<"pays_clients">[];
  demandes: Un<"demandes">;
  donnees_demandees: Un<"donnees_demandees">[];
  teste: Un<"teste">;
  correspond: Un<"correspond"> | null;
  manque: string | null;
  certifications: Un<"certifications">[];
  certification_autre: string | null;
  modeles_an: Un<"modeles_an">;
  payer: Un<"payer">;
  prix_mensuel: Un<"prix_mensuel"> | null;
  citation: Un<"citation">;
  avis: string | null;
}

/** Texte libre : espaces multiples réduits (retours à la ligne gardés), coupé à max ; null si vide. */
function libre(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return t.length === 0 ? null : t.slice(0, max);
}

/** Numéro de la question dans la page, pour le message « Répondez à la question N ». */
const QUESTIONS: Partial<Record<keyof Choix, string>> = {
  pays_clients: "1",
  demandes: "2",
  teste: "4",
  correspond: "5",
  modeles_an: "7",
  payer: "8",
  citation: "9",
};

const INCONNUE = "Réponse non reconnue : rechargez la page et réessayez.";

function un<K extends keyof Choix>(body: Record<string, unknown>, k: K, requis: boolean): Un<K> | null {
  const v = body[k];
  if ((CHOIX_ATELIER[k] as readonly unknown[]).includes(v)) return v as Un<K>;
  if (v === undefined || v === null || v === "") {
    if (requis) throw new LabelError("reponse", `Répondez à la question ${QUESTIONS[k]}.`);
    return null;
  }
  throw new LabelError("reponse", INCONNUE);
}

function plusieurs<K extends keyof Choix>(body: Record<string, unknown>, k: K): Un<K>[] {
  const v = body[k];
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.some((x) => !(CHOIX_ATELIER[k] as readonly unknown[]).includes(x))) throw new LabelError("reponse", INCONNUE);
  return [...new Set(v as Un<K>[])];
}

/** « Aucune » n'a pas de sens avec une autre réponse cochée. */
const sansAucune = <T extends string>(xs: T[]): T[] => (xs.length > 1 ? xs.filter((x) => x !== "aucune") : xs);

/** Réponses au questionnaire des ateliers : choix parmi les valeurs prévues, textes raccourcis, e-mail valide. */
export function validateAvisAtelier(body: Record<string, unknown>): AvisAtelierInput {
  const atelier = libre(body.atelier, 120)?.replace(/\s+/g, " ") ?? null;
  if (!atelier || atelier.length < 2) throw new LabelError("atelier", "Indiquez le nom de l'atelier.");
  const email = libre(body.email, 254)?.toLowerCase() ?? null;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new LabelError("email", "Indiquez un e-mail valide : VeriTrace l'utilise pour vous écrire au sujet du pilote.");
  }
  const pays_clients = plusieurs(body, "pays_clients");
  if (pays_clients.length === 0) throw new LabelError("reponse", "Répondez à la question 1.");
  const demandes = un(body, "demandes", true)!;
  const teste = un(body, "teste", true)!;
  const certifications = sansAucune(plusieurs(body, "certifications"));
  const payer = un(body, "payer", true)!;
  const citation = un(body, "citation", true)!;
  return {
    atelier,
    ville: libre(body.ville, 80)?.replace(/\s+/g, " ") ?? null,
    email,
    pays_clients,
    demandes,
    // données demandées : seulement si les clients en demandent
    donnees_demandees: demandes === "jamais" ? [] : sansAucune(plusieurs(body, "donnees_demandees")),
    teste,
    // avis sur le passeport : seulement si l'atelier l'a vu
    correspond: teste === "pas_encore" ? null : un(body, "correspond", true),
    manque: libre(body.manque, 1000),
    certifications,
    certification_autre: certifications.includes("autre") ? libre(body.certification_autre, 300) : null,
    modeles_an: un(body, "modeles_an", true)!,
    payer,
    prix_mensuel: payer === "non" ? null : un(body, "prix_mensuel", false),
    citation,
    // phrase à citer : seulement si l'atelier accepte d'être cité
    avis: citation === "non" ? null : libre(body.avis, 500),
  };
}
