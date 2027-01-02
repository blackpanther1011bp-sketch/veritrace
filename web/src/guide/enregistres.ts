// Tout ce que le guide peut dire, morceau par morceau. Chaque morceau est enregistré d'avance, par une voix d'homme et une voix
// de femme (scripts/voix-guide.py) : la même voix, claire, sur tous les téléphones. Un fichier par morceau, dans public/voix.
import { BIENVENUE, CONNUS, DIT, ETAPES, expliquer, genre, jusquOu, noter, PLACE, SOURCE, type Fiche, type Mieux, type Phrase } from "./explication.ts";
import { reponses } from "./savoir.ts";
import type { Grade } from "../lib/types";

/** Ce qui se dit pour cette phrase, en morceaux. */
export const morceaux = (p: Phrase): string[] => p.dit ?? [p.texte];

/** Le nom du fichier : l'empreinte du texte. Un texte changé demande un nouvel enregistrement, jamais un ancien son. */
export function empreinte(texte: string): string {
  let h = 0xcbf29ce484222325n;
  for (const c of new TextEncoder().encode(texte)) h = ((h ^ BigInt(c)) * 0x100000001b3n) & 0xffffffffffffffffn;
  return h.toString(36).padStart(13, "0").slice(-10);
}
export const adresse = (texte: string, sexe: string): string => `/voix/${sexe === "femme" ? "femme" : "homme"}/${empreinte(texte)}.mp3`;

const GRADES: Grade[] = ["A", "B", "C", "D", "E"];
const suite = (de: number, a: number, pas: number) => Array.from({ length: Math.floor((a - de) / pas + 1.5) }, (_, i) => Math.round((de + i * pas) * 100) / 100);

/** La liste complète, pour l'enregistrement et pour vérifier que rien ne manque. */
export function tous(marques: readonly string[], sexe: string): string[] {
  const types = [...CONNUS, "Autre"];
  const fiche = (x: Partial<Fiche>): Fiche => ({ category: "T-shirt", global_grade: "D", env_grade: "D", social_grade: null, eco_cost: 850, climate_kg: 4, data_source: "registre", carbon_breakdown: Object.keys(ETAPES).map((label, i) => ({ label, share: [40, 30, 15, 10, 5][i], level: "moyen", detail: "" })), ...x }) as Fiche;
  const mieux: Mieux = { category: "T-shirt", global_grade: "A", eco_cost: 400, climate_kg: 2, brand: { name: marques[0] } };
  const poids = [...suite(0.1, 9.9, 0.1), ...suite(10, 100, 1), ...suite(100, 700, 50)];
  const noms = Object.values(ETAPES);
  return [...new Set([
    ...morceaux(BIENVENUE),
    // les phrases toutes faites de chaque partie
    ...expliquer(fiche({}), mieux, sexe).flatMap((m) => m.phrases).flatMap(morceaux),
    ...types.flatMap((t) => GRADES.map((g) => noter(t, g))),
    ...types.flatMap((t) => expliquer(fiche({ category: t }), null, sexe).flatMap((m) => m.phrases).flatMap(morceaux)),
    ...[...suite(5, 100, 5), ...suite(100, 1000, 10), ...suite(1000, 10_000, 100), ...suite(10_000, 100_000, 5000)].map(DIT.points),
    ...Object.values(SOURCE),
    ...GRADES.flatMap((e) => GRADES.flatMap((s) => expliquer(fiche({ env_grade: e, social_grade: s }), null, sexe)[0].phrases.flatMap(morceaux))),
    ...GRADES.flatMap((g) => types.map((t) => genre(PLACE[g], t))),
    ...poids.flatMap((kg) => [DIT.poids(kg), ...(kg >= 0.5 ? [DIT.gain(kg)] : [])]),
    ...suite(0.3, 9, 0.1).flatMap((m) => [DIT.large(m), jusquOu(m, sexe).trim()]).filter(Boolean),
    ...noms.flatMap((n) => [`Tout en haut, le plus lourd : ${n.nom}.`, `Juste après : ${n.nom}.`, `Et tout en bas, le plus léger : ${n.nom}.`, `${n.nom[0].toUpperCase()}${n.nom.slice(1)}.`, n.detail]),
    ...suite(1, 100, 1).map(DIT.part),
    ...suite(5, 99, 1).map(DIT.moins),
    ...marques.map(DIT.marque),
    // ce qu'il répond quand on lui parle
    ...reponses(sexe).flatMap(morceaux),
  ])];
}