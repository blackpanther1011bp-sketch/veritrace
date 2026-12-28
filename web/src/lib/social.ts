// Note sociale sourcée, méthode v2 (docs/methode-note-sociale.md, retours d'achACT du 16 décembre 2026) : même barème
// que la fonction SQL social_json, pour expliquer la note à l'écran (« 3,5 points sur 5 »). Aucune dépendance au
// navigateur : testé avec Node.

import type { Grade, SocialCheck, SocialCriterion } from "./types";

export const SOCIAL_MAX_POINTS = 5;

/** Les cinq critères notés, dans l'ordre d'affichage. */
export const SOCIAL_CRITERIA = ["usines", "sous_traitance", "salaire_vital", "syndicats", "accord"] as const;
/** Affichés pour information, hors calcul (0 point) : contrôles par des organismes volontaires, B Corp. */
export const SOCIAL_INFO_CRITERIA = ["controle", "entreprise"] as const;
/** Critères notés oui ou non seulement (pas de « partiel »). */
export const NO_PARTIAL: readonly SocialCriterion[] = ["accord", "entreprise"];

/** Le critère compte-t-il dans la note ? */
export function isScored(check: SocialCheck): boolean {
  return (SOCIAL_CRITERIA as readonly string[]).includes(check.criterion ?? "");
}

/** Points d'un critère : oui 1, partiel 0,5, non démontré 0 ; 0 pour un critère affiché pour information. */
export function socialPoints(check: SocialCheck): number {
  if (!isScored(check)) return 0;
  if (check.status === "oui") return 1;
  if (check.status === "partiel" && !NO_PARTIAL.includes(check.criterion!)) return 0.5;
  return 0;
}

/** Lettre d'un total sur 5 : A 4,5 à 5 · B 3,5 à 4 · C 2,5 à 3 · D 1,5 à 2 · E 0 à 1. */
export function gradeForPoints(points: number): Grade {
  return points >= 4.5 ? "A" : points >= 3.5 ? "B" : points >= 2.5 ? "C" : points >= 1.5 ? "D" : "E";
}

/** Total des cinq critères notés, ou null s'il en manque un. */
function scoredTotal(checks: SocialCheck[]): number | null {
  const scored = checks.filter(isScored);
  if (new Set(scored.map((c) => c.criterion)).size !== SOCIAL_CRITERIA.length) return null;
  return scored.reduce((sum, c) => sum + socialPoints(c), 0);
}

/** Critères sourcés : ceux qui portent une source (les données de démonstration n'en ont pas). */
export function isSourced(checks: SocialCheck[]): boolean {
  return checks.length > 0 && checks.every((c) => typeof c.source_url === "string" && c.source_url.startsWith("https://"));
}

/** Points des cinq critères sans exiger de source : données d'exemple (fictives) qui suivent le même barème.
 *  null s'il manque un des cinq critères notés (anciennes données d'exemple). */
export function samplePoints(checks: SocialCheck[]): number | null {
  return scoredTotal(checks);
}

/** Total et note d'après le barème ; null si les cinq critères n'ont pas tous été vérifiés avec une source. */
export function socialScore(checks: SocialCheck[]): { points: number; grade: Grade } | null {
  if (!isSourced(checks)) return null;
  const points = scoredTotal(checks);
  return points === null ? null : { points, grade: gradeForPoints(points) };
}

/** Critères notés d'abord (ordre de la méthode), puis ceux affichés pour information. */
export function splitChecks(checks: SocialCheck[]): { scored: SocialCheck[]; info: SocialCheck[] } {
  const rank = (c: SocialCheck) => (SOCIAL_CRITERIA as readonly string[]).indexOf(c.criterion ?? "");
  return {
    scored: checks.filter(isScored).sort((a, b) => rank(a) - rank(b)),
    info: checks.filter((c) => !isScored(c)),
  };
}

/** « 3,5 » en français, « 3.5 » en anglais : nombre de points dans la langue de l'interface. */
export function formatPoints(points: number, locale = "fr-FR"): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(points);
}

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** Noms des mois : français par défaut (l'interface arabe passe les siens).
 *  « 2022-08 » → « août 2022 » ; « 2025-11-05 » → « 5 novembre 2025 » ; « 2019 » → « 2019 ». */
export function formatPeriod(period: string | null | undefined, months: readonly string[] = MONTHS): string | null {
  if (!period) return null;
  const m = period.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/);
  if (!m) return null;
  const [, year, month, day] = m;
  if (!month) return year;
  const name = months[Number(month) - 1];
  if (!name) return year;
  // chinois : de la plus grande unité à la plus petite, « 2025年11月5日 »
  if (name.endsWith("月")) return `${year}年${name}${day ? `${Number(day)}日` : ""}`;
  return day ? `${Number(day)} ${name} ${year}` : `${name} ${year}`;
}
