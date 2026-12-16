// Espace équipe et preuves sociales : contrôle de la saisie, code d'accès de l'équipe, texte des alertes.
// Aucune dépendance ni API propre à Deno (testé avec Node).

import { LabelError } from "./label.ts";

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t.length === 0 ? null : t.slice(0, max);
};

/** Adresse https (sinon null) ; « www.marque.com » est complété en « https://www.marque.com ». */
export function httpsUrl(v: unknown, max = 500): string | null {
  const raw = text(v, max + 10);
  if (!raw) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.hostname.includes(".") || url.username || url.password) return null;
  const href = url.href;
  return href.length <= max ? href : null;
}

/** Note sociale v2 : cinq critères notés ; controle et entreprise sont affichés pour information (0 point). */
export const SCORED_CRITERIA = ["usines", "sous_traitance", "salaire_vital", "syndicats", "accord"] as const;
export const SOCIAL_CRITERIA = [...SCORED_CRITERIA, "controle", "entreprise"] as const;
export type SocialCriterion = (typeof SOCIAL_CRITERIA)[number];

export interface SocialInput {
  company: string;
  email: string;
  company_number: string | null;
  website: string;
  usines_url: string | null;
  usines_note: string | null;
  sous_traitance_url: string | null;
  sous_traitance_note: string | null;
  salaire_vital_url: string | null;
  salaire_vital_note: string | null;
  syndicats_url: string | null;
  syndicats_note: string | null;
  accord_url: string | null;
  accord_note: string | null;
  controle_url: string | null;
  controle_note: string | null;
  entreprise_url: string | null;
  entreprise_note: string | null;
}

const LABELS: Record<SocialCriterion, string> = {
  usines: "la liste des usines",
  sous_traitance: "la sous-traitance",
  salaire_vital: "le salaire vital",
  syndicats: "les syndicats dans les usines",
  accord: "l'accord signé avec des syndicats",
  controle: "le contrôle par un organisme volontaire",
  entreprise: "la certification B Corp",
};

/** Preuves sociales envoyées par une marque : au moins un lien https pour un des cinq critères notés, adresses et
 *  numéro au bon format. */
export function validateSocial(body: Record<string, unknown>): SocialInput {
  const company = text(body.company, 120);
  if (!company || company.length < 2) throw new LabelError("marque", "Indiquez le nom de la marque.");
  const email = text(body.email, 254)?.toLowerCase() ?? null;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new LabelError("email", "Indiquez un e-mail valide : VeriTrace l'utilise pour vérifier vos preuves.");
  }
  const company_number = text(body.company_number, 40);
  if (company_number && !/^[\p{L}\p{N}][\p{L}\p{N} .\-\/]{1,39}$/u.test(company_number)) {
    throw new LabelError("numero", "Numéro d'entreprise non reconnu : lettres, chiffres et espaces seulement.");
  }
  const website = httpsUrl(body.website, 300);
  if (!website) throw new LabelError("site", "Indiquez l'adresse du site de la marque (https://…).");
  const input: SocialInput = {
    company, email, company_number, website,
    usines_url: null, usines_note: null, sous_traitance_url: null, sous_traitance_note: null,
    salaire_vital_url: null, salaire_vital_note: null, syndicats_url: null, syndicats_note: null,
    accord_url: null, accord_note: null, controle_url: null, controle_note: null, entreprise_url: null, entreprise_note: null,
  };
  for (const c of SOCIAL_CRITERIA) {
    const raw = body[`${c}_url`];
    const url = httpsUrl(raw);
    if (raw !== undefined && raw !== null && String(raw).trim() !== "" && !url) {
      throw new LabelError("lien", `Le lien pour ${LABELS[c]} doit être une adresse https://… complète.`);
    }
    input[`${c}_url`] = url;
    input[`${c}_note`] = url ? text(body[`${c}_note`], 300) : null;
  }
  if (!SCORED_CRITERIA.some((c) => input[`${c}_url`])) {
    throw new LabelError("preuve", "Donnez au moins un lien vers une preuve publique pour un des cinq critères.");
  }
  return input;
}

/** Longueur minimale du code de l'équipe (secret EQUIPE_CODE) : en dessous, l'espace équipe reste fermé. */
export const MIN_CODE_LENGTH = 16;

/**
 * Le code saisi est-il celui de l'équipe ? Comparaison en temps constant (empreintes HMAC de même longueur),
 * pour ne rien révéler du code par la durée de la réponse.
 */
export async function sameCode(given: unknown, expected: string): Promise<boolean> {
  if (typeof given !== "string" || given.length === 0 || given.length > 200) return false;
  const key = await crypto.subtle.importKey("raw", crypto.getRandomValues(new Uint8Array(32)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const [a, b] = await Promise.all([
    crypto.subtle.sign("HMAC", key, new TextEncoder().encode(given)),
    crypto.subtle.sign("HMAC", key, new TextEncoder().encode(expected)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/** Choix de l'équipe pour un critère : oui, partiel, non_demontre ; null = « non démontré » s'il n'y a pas de lien. */
export function socialChoice(v: unknown): "oui" | "partiel" | "non_demontre" | null {
  return v === "oui" || v === "partiel" || v === "non_demontre" ? v : null;
}

/** Motif saisi par l'équipe (500 caractères au plus) ; null si vide. */
export function motif(v: unknown): string | null {
  return text(v, 500);
}

/** Périodes proposées par le tableau des études (jours) ; 0 = tout l'historique disponible. */
export const PERIODES_ETUDES = [0, 7, 30, 90] as const;

/** Paramètres du tableau des études : période connue (sinon tout l'historique), démo exclue sauf demande explicite. */
export function etudesParams(body: Record<string, unknown>): { jours: number; demo: boolean } {
  const jours = (PERIODES_ETUDES as readonly number[]).includes(body.jours as number) ? (body.jours as number) : 0;
  return { jours, demo: body.demo === true };
}

/** Alerte envoyée à l'équipe à chaque passeport, dépôt de preuves ou avis (sans données privées de la marque). */
export function alertText(kind: "passeport" | "social" | "avis", name: string, origin: string): { subject: string; text: string } {
  const what = kind === "passeport" ? "Nouveau passeport à vérifier" : kind === "social" ? "Nouvelles preuves sociales à vérifier" : "Nouvel avis d'une marque testeuse";
  return {
    subject: `VeriTrace : ${what} (${name})`,
    text: `${what} : ${name}.\n\nOuvrez la page Équipe pour ${kind === "avis" ? "le lire" : "décider"} : ${origin}/#/equipe\n\nL'équipe VeriTrace`,
  };
}
