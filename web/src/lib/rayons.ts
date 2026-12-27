// Études par marque et par type de vêtement : réponse du serveur (fonction SQL etudes_rayons, migration 034) et
// regroupements. Aucun import à l'exécution : testable avec node --test (rayons.test.ts).

import type { Grade } from "./types";

/** Fiches vues pour une marque, un type et une note : des totaux seulement. */
export interface LigneRayon {
  marque: string | null;
  type: string | null;
  note: Grade | null;
  vues: number;
  alternatives: number;
  detail: number;
  quittent: number;
}

export interface Rayons {
  genere_le: string;
  periode_jours: number;
  demo_incluse: boolean;
  accord_seulement: boolean;
  vues: number;
  vues_accord: number;
  /** fiches vues dont ni la marque ni le type ne sont connus */
  vues_non_situees: number;
  lignes: LigneRayon[];
}

/** Sous ce nombre de vues, aucun pourcentage n'est montré : trop peu pour conclure, et trop près d'une personne. */
export const SEUIL_AFFICHAGE = 30;

export interface Groupe {
  cle: string;
  vues: number;
  /** pourcentages ; null sous le seuil d'affichage */
  alternatives: number | null;
  detail: number | null;
  quittent: number | null;
}

export const INCONNU = "Non renseigné";

export function regrouper(lignes: LigneRayon[], cle: (l: LigneRayon) => string | null): Groupe[] {
  const sommes = new Map<string, { vues: number; alternatives: number; detail: number; quittent: number }>();
  for (const l of lignes) {
    const k = cle(l) ?? INCONNU;
    const s = sommes.get(k) ?? { vues: 0, alternatives: 0, detail: 0, quittent: 0 };
    s.vues += l.vues;
    s.alternatives += l.alternatives;
    s.detail += l.detail;
    s.quittent += l.quittent;
    sommes.set(k, s);
  }
  return [...sommes]
    .map(([k, s]) => {
      const part = (n: number) => (s.vues >= SEUIL_AFFICHAGE ? Math.round((100 * n) / s.vues) : null);
      return { cle: k, vues: s.vues, alternatives: part(s.alternatives), detail: part(s.detail), quittent: part(s.quittent) };
    })
    .sort((a, b) => b.vues - a.vues || a.cle.localeCompare(b.cle, "fr"));
}

/** Lignes d'une marque et d'un type ; « » = toutes les marques, tous les types. */
export function filtrer(lignes: LigneRayon[], marque: string, type: string): LigneRayon[] {
  return lignes.filter((l) => (!marque || l.marque === marque) && (!type || l.type === type));
}

/** Valeurs présentes, triées, pour les listes de choix. */
export function valeurs(lignes: LigneRayon[], champ: "marque" | "type"): string[] {
  return [...new Set(lignes.map((l) => l[champ]).filter((v): v is string => v !== null))].sort((a, b) => a.localeCompare(b, "fr"));
}
