// Page « Étude pro » (#/equipe/etude-pro) : calculs purs. Testable avec node --test (etudeProCalc.test.ts).

import type { Grade } from "./types";
import { MARQUES, RAYONS } from "./etudeProDonnees.ts";

const TOTAL = MARQUES.reduce((s, n) => s + n, 0);

/** Note d'un centile du registre à poids égal : seuils de l'appli (migration 011) à 10, 30, 60 et 80 %. */
export function noteDuCentile(c: number): Grade {
  return c <= 10 ? "A" : c <= 30 ? "B" : c <= 60 ? "C" : c <= 80 ? "D" : "E";
}

/** Part du rayon (en %) dont le coût est plus élevé que `points`, de 1 à 99. */
export function mieuxQue(centiles: number[], points: number): number {
  return Math.max(1, Math.min(99, 100 - centiles.filter((c) => c <= points).length));
}

/** Bornes de l'axe : le 96e centile ferme l'échelle, les 3 derniers points vont dans la dernière colonne. */
export function bornes(centiles: number[]): [number, number] {
  return [centiles[0] * 0.96, centiles[95]];
}

export interface Point {
  centile: number;
  points: number;
  colonne: number;
  /** étage dans la colonne, à partir de 0 */
  rang: number;
}

/** Range les centiles en colonnes : un point = 1 % du rayon. */
export function piles(centiles: number[], colonnes: number): Point[] {
  const [lo, hi] = bornes(centiles);
  const etages = new Array<number>(colonnes).fill(0);
  return centiles.map((points, i) => {
    const part = Math.min(1, (points - lo) / (hi - lo));
    const colonne = Math.min(colonnes - 1, Math.floor(part * colonnes));
    return { centile: i + 1, points, colonne, rang: etages[colonne]++ };
  });
}

/** Graduations rondes entre lo et hi, `voulu` au plus environ. */
export function graduations(lo: number, hi: number, voulu: number): number[] {
  const brut = (hi - lo) / Math.max(1, voulu);
  const puissance = 10 ** Math.floor(Math.log10(brut));
  const pas = [1, 2, 5, 10].map((k) => k * puissance).find((p) => p >= brut) ?? 10 * puissance;
  const out: number[] = [];
  for (let v = Math.ceil(lo / pas) * pas; v <= hi; v += pas) out.push(v);
  return out;
}

/** Vues attendues d'une marque, si les scans se répartissent comme les vêtements du registre. */
export function vuesMarque(vetements: number, scans: number): number {
  return (scans * vetements) / TOTAL;
}

/** Marques et types de vêtement qui atteindraient le repère de vues. */
export function pretes(scansParMois: number, mois: number, repere: number): { marques: number; types: number } {
  const scans = scansParMois * mois;
  return {
    marques: MARQUES.filter((n) => vuesMarque(n, scans) >= repere).length,
    types: RAYONS.filter((r) => vuesMarque(r.vetements, scans) >= repere).length,
  };
}
