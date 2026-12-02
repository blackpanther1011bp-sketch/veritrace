// Questionnaire des marques testeuses (pilote de l'espace fabricants) : contrôle des réponses avant enregistrement.
// Mêmes valeurs que la table avis_marques (migration 025). Aucune dépendance ni API propre à Deno (testé avec Node).

import { LabelError } from "./label.ts";

export const CHOIX = {
  references_saison: ["moins_20", "20_100", "100_500", "plus_500"],
  affichage: ["deja", "prepare", "attend", "pas_prevu"],
  teste: ["passeport", "qr", "scan", "etiquette", "demo"],
  note_juste: ["oui", "partiel", "non"],
  temps_formulaire: ["moins_10", "10_30", "plus_30", "pas_rempli"],
  infos_manquantes: ["poids", "filature", "tissage", "teinture", "avion", "prix", "modeles", "aucune"],
  ateliers_prives: ["indispensable", "utile", "sans_importance"],
  payer: ["oui", "peut_etre", "non"],
  prix_mensuel: ["moins_20", "20_50", "50_100", "plus_100", "ne_sait_pas"],
  fonctions: ["import", "mise_a_jour", "statistiques", "note_sociale", "export"],
  recommander: ["oui", "peut_etre", "non"],
  citation: ["oui_nom", "oui_anonyme", "non"],
} as const;

type Choix = typeof CHOIX;
type Un<K extends keyof Choix> = Choix[K][number];

export interface AvisInput {
  company: string;
  role: string | null;
  email: string;
  references_saison: Un<"references_saison">;
  affichage: Un<"affichage">;
  teste: Un<"teste">[];
  note_juste: Un<"note_juste">;
  note_remarque: string | null;
  temps_formulaire: Un<"temps_formulaire">;
  infos_manquantes: Un<"infos_manquantes">[];
  ateliers_prives: Un<"ateliers_prives">;
  ateliers_condition: string | null;
  blocages: string | null;
  payer: Un<"payer">;
  prix_mensuel: Un<"prix_mensuel"> | null;
  fonctions: Un<"fonctions">[];
  fonction_autre: string | null;
  recommander: Un<"recommander">;
  recommander_pourquoi: string | null;
  citation: Un<"citation">;
  avis: string | null;
}

/** Texte libre : espaces multiples réduits (retours à la ligne gardés), coupé à max ; null si vide. */
function libre(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return t.length === 0 ? null : t.slice(0, max);
}

const QUESTIONS: Record<string, string> = {
  references_saison: "1",
  affichage: "2",
  note_juste: "4",
  temps_formulaire: "5",
  ateliers_prives: "6",
  payer: "8",
  recommander: "9",
  citation: "10",
};

function un<K extends keyof Choix>(body: Record<string, unknown>, k: K, requis: boolean): Un<K> | null {
  const v = body[k];
  if ((CHOIX[k] as readonly unknown[]).includes(v)) return v as Un<K>;
  if (v === undefined || v === null || v === "") {
    if (requis) throw new LabelError("reponse", `Répondez à la question ${QUESTIONS[k]}.`);
    return null;
  }
  throw new LabelError("reponse", "Réponse non reconnue : rechargez la page et réessayez.");
}

function plusieurs<K extends keyof Choix>(body: Record<string, unknown>, k: K): Un<K>[] {
  const v = body[k];
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.some((x) => !(CHOIX[k] as readonly unknown[]).includes(x))) {
    throw new LabelError("reponse", "Réponse non reconnue : rechargez la page et réessayez.");
  }
  return [...new Set(v as Un<K>[])];
}

/** Réponses au questionnaire : choix parmi les valeurs prévues, textes libres raccourcis, e-mail valide. */
export function validateAvis(body: Record<string, unknown>): AvisInput {
  const company = libre(body.company, 120)?.replace(/\s+/g, " ") ?? null;
  if (!company || company.length < 2) throw new LabelError("marque", "Indiquez le nom de la marque.");
  const email = libre(body.email, 254)?.toLowerCase() ?? null;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new LabelError("email", "Indiquez un e-mail valide : VeriTrace l'utilise pour vous écrire au sujet du pilote.");
  }
  const teste = plusieurs(body, "teste");
  if (teste.length === 0) throw new LabelError("reponse", "Répondez à la question 3.");
  const temps_formulaire = un(body, "temps_formulaire", true)!;
  let infos_manquantes = temps_formulaire === "pas_rempli" ? [] : plusieurs(body, "infos_manquantes");
  // « Aucune, j'avais tout » n'a pas de sens avec une information manquante
  if (infos_manquantes.length > 1) infos_manquantes = infos_manquantes.filter((x) => x !== "aucune");
  const payer = un(body, "payer", true)!;
  const citation = un(body, "citation", true)!;
  return {
    company,
    role: libre(body.role, 120)?.replace(/\s+/g, " ") ?? null,
    email,
    references_saison: un(body, "references_saison", true)!,
    affichage: un(body, "affichage", true)!,
    teste,
    note_juste: un(body, "note_juste", true)!,
    note_remarque: libre(body.note_remarque, 1000),
    temps_formulaire,
    infos_manquantes,
    ateliers_prives: un(body, "ateliers_prives", true)!,
    ateliers_condition: libre(body.ateliers_condition, 500),
    blocages: libre(body.blocages, 1000),
    payer,
    prix_mensuel: payer === "non" ? null : un(body, "prix_mensuel", false),
    fonctions: plusieurs(body, "fonctions"),
    fonction_autre: libre(body.fonction_autre, 300),
    recommander: un(body, "recommander", true)!,
    recommander_pourquoi: libre(body.recommander_pourquoi, 500),
    citation,
    // phrase à citer : seulement si la marque accepte d'être citée
    avis: citation === "non" ? null : libre(body.avis, 500),
  };
}
