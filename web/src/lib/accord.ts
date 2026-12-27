// Accord du visiteur sur la mesure d'usage. Tant qu'il n'a pas répondu, ou s'il refuse, aucun événement n'est envoyé
// (track.ts). Le choix reste sur l'appareil et se change dans la page Confidentialité.

import { useSyncExternalStore } from "react";

export type Choix = "oui" | "non";

const CLE = "vt_accord";
/** À augmenter si l'usage des données change : la question est alors reposée. */
const VERSION = 1;

let choix: Choix | null | undefined;
const abonnes = new Set<() => void>();

function lire(): Choix | null {
  try {
    const brut: unknown = JSON.parse(localStorage.getItem(CLE) ?? "null");
    if (typeof brut !== "object" || brut === null) return null;
    const { v, choix: c } = brut as { v?: unknown; choix?: unknown };
    return v === VERSION && (c === "oui" || c === "non") ? c : null;
  } catch {
    // stockage indisponible ou valeur abîmée : comme si la question n'avait pas été posée
    return null;
  }
}

export function accord(): Choix | null {
  if (choix === undefined) choix = lire();
  return choix;
}

export function choisir(c: Choix): void {
  choix = c;
  try {
    localStorage.setItem(CLE, JSON.stringify({ v: VERSION, choix: c, le: new Date().toISOString().slice(0, 10) }));
  } catch {
    // navigation privée : le choix vaut pour cette visite
  }
  for (const f of abonnes) f();
}

/** Appelle `f` à chaque nouveau choix ; renvoie la fonction qui arrête l'écoute. */
export function surAccord(f: () => void): () => void {
  abonnes.add(f);
  return () => abonnes.delete(f);
}

export function useAccord(): Choix | null {
  return useSyncExternalStore(surAccord, accord);
}
