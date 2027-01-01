// Ce que le guide dit d'un vêtement : des phrases calculées à partir de sa fiche, sans intelligence artificielle. Il ne dit
// jamais un chiffre qui n'est pas dans la fiche, et il dit toujours d'où vient la note.
import { gain } from "../lib/gain.ts";
import type { Grade, Product } from "../lib/types";
import type { Geste } from "../magasin/parole";

export type Scene = "note" | "climat" | "etapes" | "mieux";
export interface Phrase {
  texte: string;
  geste?: Geste;
}
export interface Moment {
  scene: Scene;
  phrases: Phrase[];
}
export type Fiche = Pick<Product, "category" | "global_grade" | "env_grade" | "social_grade" | "eco_cost" | "climate_kg" | "data_source" | "carbon_breakdown">;
export type Mieux = Pick<Product, "category" | "global_grade" | "eco_cost" | "climate_kg"> & { brand: { name: string } };

/** masse d'un mètre cube de CO₂ pur à 15 °C et à la pression de l'air, en kg (44,01 g par mole, 23,64 litres par mole) */
const DENSITE_CO2 = 1.86;
/** Diamètre, en mètres, de la boule que remplit ce poids de CO₂. */
export const diametreCO2 = (kg: number): number => 2 * Math.cbrt((3 * kg) / DENSITE_CO2 / (4 * Math.PI));

const FEMININ = new Set(["Chemise", "Robe", "Veste", "Jupe"]);
const PLURIEL = new Set(["Chaussettes"]);
const CONNUS = new Set(["T-shirt", "Chemise", "Pull", "Sweat", "Robe", "Veste", "Jean", "Pantalon", "Maillot de bain", "Sous-vêtement", "Chaussettes", "Jupe"]);
/** « Ce T-shirt », « Cette robe », « Ces chaussettes », « Ce vêtement ». */
export function ceVetement(category: string): { sujet: string; a: string } {
  const nom = CONNUS.has(category) ? (category === "T-shirt" ? category : category.toLowerCase()) : "vêtement";
  return PLURIEL.has(category) ? { sujet: `Ces ${nom}`, a: "ont" } : { sujet: `${FEMININ.has(category) ? "Cette" : "Ce"} ${nom}`, a: "a" };
}

/** Un nombre comme on le lit : « 1 266 », « 4,1 ». */
const nombre = (n: number, apres = 0) => n.toLocaleString("fr-FR", { maximumFractionDigits: apres }).replace(/\u202f/g, "\u00a0");
/** « 60 centimètres », « 1 mètre 60 », « 2 mètres ». */
export function enMetres(m: number): string {
  const cm = Math.round(m * 10) * 10;
  const [metres, reste] = [Math.floor(cm / 100), cm % 100];
  if (!metres) return `${cm} centimètres`;
  return `${metres} mètre${metres > 1 ? "s" : ""}${reste ? ` ${reste}` : ""}`;
}

const SOURCE: Record<Product["data_source"], string> = {
  registre: "C'est le chiffre que la marque a déclaré au registre officiel français, calculé avec la méthode Ecobalyse.",
  marque: "Il est calculé avec Ecobalyse, la méthode officielle française, à partir des données du fabricant.",
  etiquette: "C'est une estimation, calculée à partir de l'étiquette avec Ecobalyse, la méthode officielle française.",
  estimation: "C'est une estimation, calculée avec Ecobalyse, la méthode officielle française, et des valeurs habituelles.",
  demo: "Attention : c'est un exemple, ce chiffre est fictif.",
};
/** « LA HALLE » se lit « La Halle » : une voix épellerait les capitales. Les sigles courts (H&M, C&A) restent. */
export const nomMarque = (n: string): string => (n.length > 4 && n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s&-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) : n);
/** Ce que veut dire la lettre : la place parmi les vêtements du même type (barème de « Comprendre la note »). */
const PLACE: Record<Grade, string> = {
  A: "À poids égal, il est parmi les 10 % les moins polluants de son type.",
  B: "À poids égal, il est parmi les 30 % les moins polluants de son type.",
  C: "À poids égal, il est dans la moyenne de son type.",
  D: "À poids égal, au moins 6 vêtements du même type sur 10 font mieux.",
  E: "À poids égal, il est parmi les 20 % les plus polluants de son type.",
};
const genre = (t: string, category: string) => (PLURIEL.has(category) ? t.replace("il est parmi", "elles sont parmi").replace("il est dans", "elles sont dans") : FEMININ.has(category) ? t.replace(/\bil est\b/, "elle est") : t);

interface Nom {
  /** dans une phrase */
  nom: string;
  /** sous sa colonne */
  court: string;
  /** quand on la touche */
  detail: string;
}
const ETAPES: Record<string, Nom> = {
  "Matière première": { nom: "la matière première", court: "Matière", detail: "C'est la production des fibres : coton, laine, polyester." },
  Fabrication: { nom: "la fabrication", court: "Fabrication", detail: "C'est la filature, le tissage ou le tricot, et la couture." },
  "Teinture et finitions": { nom: "la teinture et les finitions", court: "Teinture", detail: "C'est la teinture, l'impression et les apprêts du tissu." },
  Transport: { nom: "le transport", court: "Transport", detail: "Ce sont les trajets entre les usines, puis jusqu'au magasin." },
  "Utilisation et fin de vie": { nom: "l'utilisation et la fin de vie", court: "Utilisation", detail: "Ce sont les lavages, le séchage, le repassage, puis la fin de vie. C'est la part sur laquelle vous pouvez agir." },
};
export interface Colonne extends Nom {
  part: number;
  niveau: "faible" | "moyen" | "fort";
}
/** Les étapes de la vie du vêtement, de la plus lourde à la plus légère. */
export function colonnes(p: Pick<Product, "carbon_breakdown">): Colonne[] {
  return p.carbon_breakdown
    .filter((b) => b.share > 0)
    .map((b) => ({ ...(ETAPES[b.label] ?? { nom: b.label.toLowerCase(), court: b.label, detail: b.detail }), part: Math.round(b.share), niveau: b.level }))
    .sort((a, b) => b.part - a.part);
}
/** Ce qu'il dit quand on touche une colonne. */
export const direColonne = (c: Colonne): Phrase => ({ texte: `${c.nom[0].toUpperCase()}${c.nom.slice(1)} : ${c.part} % de l'impact. ${c.detail}`, geste: "expliquer" });

/** Le premier vêtement mieux noté dont l'impact est vraiment plus faible. */
export const choisirMieux = <T extends Mieux>(p: Fiche, liste: readonly T[]): T | null => liste.find((x) => x.global_grade < p.global_grade && gain(p, x)) ?? null;

/** Tout ce qu'il explique, dans l'ordre. Une partie sans donnée est sautée. */
export function expliquer(p: Fiche, mieux: Mieux | null): Moment[] {
  const { sujet, a } = ceVetement(p.category);
  const note: Phrase[] = [{ texte: `Bonjour ! ${sujet} ${a} la note ${p.global_grade}.`, geste: "saluer" }];
  if (p.eco_cost) note.push({ texte: `Son impact : ${nombre(p.eco_cost)} points. ${SOURCE[p.data_source]}`, geste: "expliquer" });
  else if (p.data_source === "demo") note.push({ texte: SOURCE.demo });
  if (p.social_grade && p.env_grade) note.push({ texte: `Je compte aussi le social. Environnement : ${p.env_grade}. Social : ${p.social_grade}. La note est la moyenne des deux.` });
  else if (p.env_grade === p.global_grade && p.data_source !== "demo") note.push({ texte: genre(PLACE[p.global_grade], p.category) });
  const moments: Moment[] = [{ scene: "note", phrases: note }];

  if (p.climate_kg && p.climate_kg >= 0.1)
    moments.push({
      scene: "climat",
      phrases: [
        { texte: `Et pour le climat ? ${nombre(p.climate_kg, 1)} kg de CO₂, de la fibre jusqu'à la fin de vie.`, geste: "expliquer" },
        { texte: `En vrai, ce gaz remplit cette boule : ${enMetres(diametreCO2(p.climate_kg))} de large.` },
      ],
    });

  const c = colonnes(p);
  if (c.length > 1) {
    const leger = c[c.length - 1];
    moments.push({
      scene: "etapes",
      phrases: [
        { texte: `D'où vient cet impact ? Le plus lourd, c'est ${c[0].nom} : ${c[0].part} %.`, geste: "expliquer" },
        ...(leger.part <= 10 ? [{ texte: `Et le plus léger, c'est ${leger.nom} : ${leger.part} %.` }] : []),
        { texte: "Touchez une colonne, je vous l'explique." },
      ],
    });
  }

  const g = mieux && gain(p, mieux);
  if (mieux && g)
    moments.push({
      scene: "mieux",
      phrases: [
        { texte: `J'ai trouvé mieux. ${ceVetement(mieux.category).sujet}, de ${nomMarque(mieux.brand.name)}, ${ceVetement(mieux.category).a} la note ${mieux.global_grade}.` },
        { texte: `Son impact est ${g.pourcent} % plus faible.${g.kg ? ` C'est ${nombre(g.kg, 1)} kg de CO₂ en moins.` : ""}` },
      ],
    });
  return moments;
}
