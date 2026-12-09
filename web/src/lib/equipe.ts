// Page Équipe : passeports et preuves sociales à vérifier (réservée à l'équipe VeriTrace, en français).
// Le code de l'équipe (secret EQUIPE_CODE côté serveur) est demandé une fois ; il peut être gardé sur l'appareil.

import type { TeamAvis } from "./avis";
import type { TeamAvisAtelier } from "./avisAtelier";
import type { Etudes, Periode } from "./etudesCalc";
import { callOutils } from "./outils";

const STORAGE_KEY = "vt_equipe_code";

export function savedCode(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function rememberCode(code: string | null): void {
  try {
    if (code) localStorage.setItem(STORAGE_KEY, code);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // stockage indisponible (navigation privée) : le code reste en mémoire le temps de la visite
  }
}

export type Level = "bloquant" | "attention" | "info" | "ok";

export interface Control {
  niveau: Level;
  controle: string;
  detail: string;
}

export interface TeamPassport {
  id: string;
  cree_le: string;
  marque: string;
  produit: string;
  code_barres: string | null;
  contact: string | null;
  numero_entreprise: string | null;
  bloquants: number;
  a_controler: number;
  page: string;
  ville: string | null;
  categorie: string;
  composition: string;
  mass_kg: number;
  note: string;
  confection: string;
  filature: string | null;
  tissage: string | null;
  teinture: string | null;
  ateliers: { etape: string; nom: string; public: boolean }[];
  controles: Control[];
  marque_reliee: string | null;
  note_sociale: string | null;
  marque_coherente: boolean;
  /** passeport d'atelier : la marque cliente (marque = l'atelier) */
  marque_cliente?: string | null;
  /** passeport privé : visible seulement par son lien */
  prive?: boolean;
}

/** Passeport privé : l'équipe peut le rendre public à la demande de l'atelier (lien de gestion perdu). */
export interface TeamPrivate {
  id: string;
  cree_le: string;
  atelier: string;
  marque_cliente: string | null;
  produit: string;
  verifie: boolean;
  contact: string | null;
}

export interface TeamSocial {
  id: number;
  recu_le: string;
  marque: string;
  contact: string;
  numero_entreprise: string | null;
  site: string;
  a_controler: number;
  usines_url: string | null;
  usines_note: string | null;
  controle_url: string | null;
  controle_note: string | null;
  entreprise_url: string | null;
  entreprise_note: string | null;
  controles: Control[];
}

export interface TeamDecision {
  type: "passeport" | "social";
  id: string;
  marque: string;
  produit: string | null;
  decision: "verifie" | "refuse";
  motif: string | null;
  decided_at: string;
}

export interface TeamList {
  passeports: TeamPassport[];
  preuves: TeamSocial[];
  decisions: TeamDecision[];
  /** avis des marques testeuses (absent tant que la fonction n'est pas à jour) */
  avis?: TeamAvis[];
  /** avis des ateliers testeurs et passeports privés (absents tant que la fonction n'est pas à jour) */
  avis_ateliers?: TeamAvisAtelier[];
  prives?: TeamPrivate[];
}

export type SocialChoice = "oui" | "partiel" | "non_demontre";

type Op =
  | { op: "liste" }
  | { op: "verifier"; id: string; motif: string; forcer: boolean }
  | { op: "refuser"; id: string; motif: string }
  | { op: "justificatifs"; id: string }
  | { op: "publier"; id: string }
  | { op: "valider_social"; id: number; usines?: SocialChoice; controle?: SocialChoice; entreprise?: SocialChoice; motif: string }
  | { op: "refuser_social"; id: number; motif: string };

export function teamList(code: string): Promise<TeamList & { ok: true }> {
  return callOutils({ action: "equipe", code, op: "liste" });
}

/** Tableau des études anonymes (agrégats seulement) pour une période ; démo exclue sauf demande. */
export async function teamEtudes(code: string, jours: Periode, demo: boolean): Promise<Etudes> {
  const r = await callOutils<{ etudes: Etudes }>({ action: "equipe", code, op: "etudes", jours, demo });
  return r.etudes;
}

/** Décision ou e-mail de demande : renvoie le message de la base (« Passeport … vérifié : … »). */
export async function teamAction(code: string, action: Exclude<Op, { op: "liste" }>): Promise<string> {
  const r = await callOutils<{ message: string }>({ action: "equipe", code, ...action });
  return r.message;
}

/** Note sociale qu'obtiendrait la marque avec ces choix (même barème que la base). */
export function gradeFor(choices: Partial<Record<"usines" | "controle" | "entreprise", SocialChoice>>): string {
  const pts = (c: SocialChoice | undefined, heavy: boolean) => (c === "oui" ? (heavy ? 2 : 1) : c === "partiel" && heavy ? 1 : 0);
  const total = pts(choices.usines, true) + pts(choices.controle, true) + pts(choices.entreprise, false);
  return total >= 5 ? "A" : total === 4 ? "B" : total === 3 ? "C" : total === 2 ? "D" : "E";
}

/** « Objet : … » en première ligne du texte de demande de justificatifs → sujet et corps d'un e-mail. */
export function splitEmail(text: string): { subject: string; body: string } {
  const m = text.match(/^Objet : (.*)\n\n([\s\S]*)$/);
  return m ? { subject: m[1], body: m[2] } : { subject: "Vérification VeriTrace", body: text };
}
