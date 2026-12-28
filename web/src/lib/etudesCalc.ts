// Tableau des études anonymes (page Équipe, #/equipe/etudes) : types de la réponse du serveur et calculs purs
// (pourcentages, fiabilité d'un échantillon, marge d'erreur, libellés). Aucun import à l'exécution : testable avec
// node --test (etudesCalc.test.ts).

import type { Rayons } from "./rayons";
import type { Grade } from "./types";

export interface EtudesPoint {
  debut: string;
  visites: number;
  scans: number;
}

export interface EtudesCode {
  ean: string;
  recherches: number;
  derniere: string;
  signale: boolean;
  au_catalogue: boolean;
}

/** Réponse de la fonction SQL etudes_tableau (migration 029) : des agrégats seulement. */
export interface Etudes {
  genere_le: string;
  periode_jours: number;
  demo_incluse: boolean;
  derniere_activite: string | null;
  visites: number;
  visites_demo: number;
  visites_anormales_exclues: number;
  evenements: number;
  scans: number;
  vetements_cherches: number;
  vetements_differents: number;
  vetements_sans_fiche: number;
  fiches_vues: number;
  notes: Record<Grade, number>;
  apres_mauvaise_note: { vues: number; quittent: number; alternatives: number; details: number };
  parcours: { cherche: number; fiche: number; detail: number; alternatives: number };
  fonctions: {
    etiquette: number;
    realite_augmentee: number;
    comparaison: number;
    passeport_vu: number;
    passeport_cree: number;
    contribution: number;
    signalement: number;
  };
  evolution: { pas: "jour" | "semaine"; points: EtudesPoint[] };
  sans_fiche_top: EtudesCode[];
  codes_sans_fiche_differents: number;
  codes_sans_fiche_une_visite: number;
  archive: { jours: number; depuis: string | null };
  /** fiches vues par marque, type et note (migration 034) ; absent tant que la base n'est pas à jour */
  rayons?: Rayons;
  /** les mêmes, pour les seules visites qui ont donné leur accord */
  rayons_accord?: Rayons;
  /** clics « Voir en boutique » (migration 035) ; absent tant que la base n'est pas à jour */
  boutiques?: { clics: number; visites: number; scans: number; marques: { marque: string; clics: number }[] };
}

/** Clics vers une boutique pour 100 scans prévus dans le plan financier : à comparer au pilote. */
export const CLICS_PREVUS = 6;

export type Periode = 0 | 7 | 30 | 90;
export const PERIODES: { jours: Periode; court: string; long: string }[] = [
  { jours: 7, court: "7 j", long: "les 7 derniers jours" },
  { jours: 30, court: "30 j", long: "les 30 derniers jours" },
  { jours: 90, court: "90 j", long: "les 90 derniers jours" },
  { jours: 0, court: "Tout", long: "tout l'historique" },
];

export function libellePeriode(jours: number): string {
  return PERIODES.find((p) => p.jours === jours)?.long ?? "tout l'historique";
}

// --- Fiabilité d'un échantillon ------------------------------------------------------------------------------
// Pour une proportion, la marge d'erreur la plus large (p = 50 %) à 95 % de confiance vaut 1,96 × √(0,25 / n).
// 385 réponses donnent ±5 points : le seuil classique d'un échantillon représentatif d'une grande population.
// Sous 30, la loi normale ne s'applique plus vraiment : le chiffre reste indicatif.

export const SEUIL_TENDANCE = 30;
export const SEUIL_REPRESENTATIF = 385;

export type Fiabilite = "indicatif" | "tendance" | "representatif";

export function fiabilite(n: number): Fiabilite {
  if (n >= SEUIL_REPRESENTATIF) return "representatif";
  if (n >= SEUIL_TENDANCE) return "tendance";
  return "indicatif";
}

export const FIABILITE_LIBELLE: Record<Fiabilite, string> = {
  indicatif: "Indicatif",
  tendance: "Tendance",
  representatif: "Représentatif",
};

/** Marge d'erreur d'une proportion, en points (95 %, cas le plus défavorable) ; null sans échantillon. */
export function margeErreur(n: number): number | null {
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(196 * Math.sqrt(0.25 / n));
}

/** Avancement vers un échantillon représentatif (0 à 100, plafonné). */
export function avancement(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(100, Math.round((100 * n) / SEUIL_REPRESENTATIF));
}

// --- Nombres et libellés -------------------------------------------------------------------------------------

const NOMBRE = new Intl.NumberFormat("fr-FR");

export function nombre(n: number): string {
  return NOMBRE.format(n);
}

/** Part en pourcentage arrondi ; null quand le total est nul. */
export function pct(partie: number, total: number): number | null {
  if (!Number.isFinite(partie) || !Number.isFinite(total) || total <= 0) return null;
  return Math.round((100 * partie) / total);
}

/** « 0 visite », « 1 visite », « 2 visites » (en français, 0 et 1 sont au singulier). */
export function compte(n: number, singulier: string, pluriel: string): string {
  return `${nombre(n)} ${n < 2 ? singulier : pluriel}`;
}

const JOUR_COURT = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
const DATE_HEURE = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Africa/Casablanca",
});

/** Point de la courbe : « 8 déc. » par jour, « sem. du 2 nov. » par semaine (dates AAAA-MM-JJ, sans fuseau). */
export function libellePoint(debut: string, pas: "jour" | "semaine"): string {
  const d = new Date(`${debut}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return debut;
  const jour = JOUR_COURT.format(d);
  return pas === "semaine" ? `sem. du ${jour}` : jour;
}

const DATE_COURTE = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Date seule (AAAA-MM-JJ, sans fuseau) : « 26 oct. 2026 ». */
export function dateCourte(jour: string): string {
  const d = new Date(`${jour.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? jour : DATE_COURTE.format(d);
}

const JOUR_CASA = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Africa/Casablanca" });

/** Jour d'un horodatage, à l'heure de Casablanca : « 8 déc. ». */
export function jourCourt(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : JOUR_CASA.format(d);
}

/** Horodatage lisible à l'heure de Casablanca : « 8 déc. 2026, 13:08 ». */
export function dateHeure(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : DATE_HEURE.format(d);
}

// --- Échelle des graphiques ----------------------------------------------------------------------------------

/** Maximum « rond » de l'axe et graduations (0 compris) : 0–4 → 0,1,2,3,4 ; 13 → 0,5,10,15 ; 230 → 0,100,200,300. */
export function echelle(max: number): { max: number; graduations: number[] } {
  const m = Math.max(1, Math.ceil(Number.isFinite(max) ? max : 1));
  if (m <= 4) return { max: m, graduations: Array.from({ length: m + 1 }, (_, i) => i) };
  const brut = m / 4;
  const puissance = 10 ** Math.floor(Math.log10(brut));
  const pas = [1, 2, 5, 10].map((k) => k * puissance).find((p) => p >= brut) ?? 10 * puissance;
  const haut = Math.ceil(m / pas) * pas;
  const graduations: number[] = [];
  for (let v = 0; v <= haut + 1e-9; v += pas) graduations.push(Math.round(v * 1e6) / 1e6);
  return { max: haut, graduations };
}

/** Étendue horizontale (en px, depuis le premier point) de l'étiquette du point i : la première s'aligne à gauche de
 *  son point, la dernière à droite, les autres sont centrées. */
export function etendueEtiquette(i: number, nombrePoints: number, largeur: number, largeurEtiquette: number): [number, number] {
  const x = nombrePoints <= 1 ? largeur / 2 : (i * largeur) / (nombrePoints - 1);
  if (nombrePoints > 1 && i === 0) return [x, x + largeurEtiquette];
  if (nombrePoints > 1 && i === nombrePoints - 1) return [x - largeurEtiquette, x];
  return [x - largeurEtiquette / 2, x + largeurEtiquette / 2];
}

/**
 * Indices des étiquettes de l'axe horizontal qui tiennent sans se chevaucher, à intervalle régulier, avec un écart
 * d'au moins `ecartMin` px. La dernière (aujourd'hui) est toujours gardée ; la première aussi, sauf si l'axe est trop
 * court pour les deux.
 */
export function etiquettesVisibles(nombrePoints: number, largeur: number, largeurEtiquette = 72, ecartMin = 12): number[] {
  const n = nombrePoints;
  if (n <= 0) return [];
  if (n === 1) return [0];
  const etendue = (i: number) => etendueEtiquette(i, n, largeur, largeurEtiquette);
  const fin = etendue(n - 1);
  if (etendue(0)[1] + ecartMin > fin[0]) return [n - 1];
  const out = [0];
  const pas = Math.max(1, Math.ceil((largeurEtiquette + ecartMin) / (largeur / (n - 1))));
  for (let i = pas; i < n - 1; i += pas) {
    const [debut, finI] = etendue(i);
    if (debut >= etendue(out[out.length - 1])[1] + ecartMin && finI + ecartMin <= fin[0]) out.push(i);
  }
  out.push(n - 1);
  return out;
}

/** Indicateurs et taille de leur échantillon, pour le tableau « Fiabilité ». */
export function echantillons(e: Etudes): { indicateur: string; n: number; unite: [string, string]; proportion: boolean }[] {
  return [
    { indicateur: "Visites réelles", n: e.visites, unite: ["visite", "visites"], proportion: false },
    { indicateur: "Part des vêtements cherchés sans fiche", n: e.vetements_cherches, unite: ["vêtement cherché", "vêtements cherchés"], proportion: true },
    { indicateur: "Notes affichées", n: e.fiches_vues, unite: ["fiche consultée", "fiches consultées"], proportion: true },
    { indicateur: "Effet d'une note D ou E", n: e.apres_mauvaise_note.vues, unite: ["fiche notée D ou E", "fiches notées D ou E"], proportion: true },
    { indicateur: "Parcours dans l'appli", n: e.parcours.cherche, unite: ["visite", "visites"], proportion: true },
  ];
}
