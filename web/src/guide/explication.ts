// Ce que le guide dit d'un vêtement : des phrases calculées à partir de sa fiche, sans intelligence artificielle. Il ne dit
// jamais un chiffre qui n'est pas dans la fiche, et il dit toujours d'où vient la note.
import { gain } from "../lib/gain.ts";
import type { Grade, Product } from "../lib/types";
import type { Geste } from "../magasin/parole";

export type Scene = "note" | "climat" | "etapes" | "mieux";
export interface Phrase {
  texte: string;
  geste?: Geste;
  /** ce qu'il montre de la main en le disant */
  vise?: string;
  /** ce qu'il dit à voix haute, en morceaux enregistrés (voir enregistres.ts) ; absent : le texte tel quel */
  dit?: string[];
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
export const CONNUS = new Set(["T-shirt", "Chemise", "Pull", "Sweat", "Robe", "Veste", "Jean", "Pantalon", "Maillot de bain", "Sous-vêtement", "Chaussettes", "Jupe"]);
/** « Ce T-shirt », « Cette robe », « Ces chaussettes », « Ce vêtement », avec les verbes accordés. */
export function ceVetement(category: string): { sujet: string; a: string; rejette: string } {
  const nom = CONNUS.has(category) ? (category === "T-shirt" ? category : category.toLowerCase()) : "vêtement";
  return PLURIEL.has(category) ? { sujet: `Ces ${nom}`, a: "ont", rejette: "rejettent dans l'air pendant leur vie" } : { sujet: `${FEMININ.has(category) ? "Cette" : "Ce"} ${nom}`, a: "a", rejette: "rejette dans l'air pendant sa vie" };
}

/** Le sens de la lettre, pour qui entend la note pour la première fois. */
const SENS: Record<Grade, string> = { A: "C'est la meilleure.", B: "C'est une bonne note.", C: "C'est une note moyenne.", D: "C'est une note faible.", E: "C'est la moins bonne." };
export function noter(category: string, g: Grade): string {
  const { sujet, a } = ceVetement(category);
  return `${sujet} ${a} la note ${g}. ${SENS[g]}`;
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

export const SOURCE: Record<Product["data_source"], string> = {
  registre: "La marque a déclaré ce chiffre au registre français. Il est calculé avec Ecobalyse, la méthode officielle.",
  marque: "Il est calculé avec Ecobalyse, la méthode officielle française, à partir des données du fabricant.",
  etiquette: "C'est une estimation, calculée à partir de l'étiquette avec Ecobalyse, la méthode officielle française.",
  estimation: "C'est une estimation, calculée avec Ecobalyse, la méthode officielle française, et des valeurs habituelles.",
  demo: "Attention : c'est un exemple, ce chiffre est fictif.",
};
/** « LA HALLE » se lit « La Halle » : une voix épellerait les capitales. Les sigles courts (H&M, C&A) restent. */
export const nomMarque = (n: string): string => {
  // la forme de la société n'est pas le nom de la marque
  const court = n.replace(/\s+/g, " ").replace(/^(SOC D'|ETABLISSEMENTS )/i, "").replace(/[\s,-]+(WORK WEAR|FRANCE|EUROPE|SAS|S\.?A\.?|S\.?A\.?R\.?L\.?|S\.?P\.?A\.?|S\.?r\.?l\.?|AG|AS|APS|B\.?V\.?|GMBH|LLC|LTD\.?|LIMITED|HOLDING|INTERNATIONAL|GLOBAL|GROUP|GROUPE|WHOLESALE|WEAR)(?=\s|$)/gi, "").trim() || n;
  return court.length > 4 && court === court.toUpperCase() ? court.toLowerCase().replace(/(^|[\s&-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) : court;
};
/** « [ND] » : le registre ne connaît pas la marque, il n'y a rien à dire. */
const sansMarque = (n: string) => /^\W*(ND|N\/A|NC)\W*$/i.test(n);
/** Ce que veut dire la lettre : la place parmi les vêtements du même type (barème de « Comprendre la note »). */
export const PLACE: Record<Grade, string> = {
  A: "À poids égal, il est parmi les 10 % les moins polluants de son type.",
  B: "À poids égal, il est parmi les 30 % les moins polluants de son type.",
  C: "À poids égal, il est dans la moyenne de son type.",
  D: "À poids égal, au moins 6 vêtements sur 10, du même type, font mieux.",
  E: "À poids égal, il est parmi les 20 % les plus polluants de son type.",
};
export const genre = (t: string, category: string) => (PLURIEL.has(category) ? t.replace("son type", "leur type").replace("il est parmi", "elles sont parmi").replace("il est dans", "elles sont dans") : FEMININ.has(category) ? t.replace(/\bil est\b/, "elle est") : t);

interface Nom {
  /** dans une phrase */
  nom: string;
  /** à l'écran */
  court: string;
  /** quand on la touche */
  detail: string;
}
export const ETAPES: Record<string, Nom> = {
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
const majuscule = (t: string) => t[0].toUpperCase() + t.slice(1);
/** Ce qu'il dit quand on touche une étape. */
export const direColonne = (c: Colonne, liste: readonly Colonne[]): Phrase => ({
  texte: `${majuscule(c.nom)} : ${c.part} % de l'impact. ${c.detail}`,
  vise: `etape${liste.findIndex((x) => x.court === c.court)}`,
  dit: [`${majuscule(c.nom)}.`, DIT.part(c.part), c.detail],
});

// ── à voix haute ────────────────────────────────────────────────────────────────────────────────────────────────────
// Un chiffre arrondi s'entend mieux que « huit cent cinquante-quatre virgule un » ; l'écran et la bulle gardent le chiffre exact.
const arrondir = (n: number) => { const pas = n < 100 ? 5 : n < 1000 ? 10 : n < 10_000 ? 100 : 5000; return Math.max(pas, Math.round(n / pas) * pas); };
/** « 800 grammes », « un peu plus de 4 kilos », « environ 4 kilos et demi », « 12 kilos ». */
function poids(kg: number): string {
  const dixiemes = Math.max(1, Math.round(kg * 10));
  if (dixiemes < 10) return `${dixiemes * 100} grammes`;
  const kilos = (n: number, demi = "") => `${n} kilo${n > 1 ? "s" : ""}${demi}`;
  if (kg >= 100) return kilos(Math.round(kg / 50) * 50);
  const [n, reste] = kg < 9.95 ? [Math.floor(dixiemes / 10), dixiemes % 10] : [Math.round(kg), 0];
  return !reste ? kilos(n) : reste < 4 ? `un peu plus de ${kilos(n)}` : reste < 7 ? `environ ${kilos(n, " et demi")}` : `presque ${kilos(n + 1)}`;
}
/** Les morceaux qui contiennent un chiffre ou un nom : ce qui s'enregistre est exactement ce qui se dit. */
export const DIT = {
  points: (n: number) => `Son impact : environ ${arrondir(n)} points.`,
  poids: (kg: number) => `Il y en a ${poids(kg)}.`,
  large: (m: number) => `À sa vraie taille, la boule fait ${enMetres(m)} de large.`,
  part: (n: number) => `${n} pour cent de l'impact.`,
  marque: (nom: string) => `De la marque ${nomMarque(nom)}.`,
  moins: (n: number) => `Son impact est ${n} pour cent plus faible.`,
  gain: (kg: number) => `C'est ${poids(kg)} de CO₂ en moins.`,
};

/** Le premier vêtement mieux noté dont l'impact est vraiment plus faible. */
export const choisirMieux = <T extends Mieux>(p: Fiche, liste: readonly T[]): T | null => liste.find((x) => x.global_grade < p.global_grade && gain(p, x)) ?? null;

/** Jusqu'où lui arrive une boule de cette taille : il mesure 1,80 m, elle 1,71 m. */
export function jusquOu(metres: number, sexe = "homme"): string {
  if (metres < 0.35) return "";
  const [, ou] = ([[0.75, "m'arrive aux genoux"], [1.25, "m'arrive à la taille"], [1.5, "m'arrive aux épaules"], [1.65, "m'arrive au menton"], [1.73, "m'arrive aux yeux"], [1.95, "est aussi haute que moi"], [Infinity, "est plus haute que moi"]] as const).find(([max]) => (metres * 1.8) / (sexe === "femme" ? 1.71 : 1.8) < max)!;
  return ` Elle ${ou}.`;
}

/** Il l'annonce au milieu de l'image, avant d'aller se placer à côté de l'écran. */
export const BIENVENUE: Phrase = { texte: "Bonjour ! Je vous présente l'impact de votre vêtement.", geste: "saluer" };

/** Tout ce qu'il explique, dans l'ordre. Une partie sans donnée est sautée. */
export function expliquer(p: Fiche, mieux: Mieux | null, sexe = "homme"): Moment[] {
  const { sujet, rejette } = ceVetement(p.category);
  const note: Phrase[] = [{ texte: "Voyons d'abord sa note." }, { texte: noter(p.category, p.global_grade), vise: "lettre" }];
  if (p.eco_cost) note.push({ texte: `Son impact : ${nombre(p.eco_cost)} points.`, vise: "points", dit: [DIT.points(p.eco_cost)] }, { texte: SOURCE[p.data_source], vise: "vetement" });
  else if (p.data_source === "demo") note.push({ texte: SOURCE.demo });
  if (p.social_grade && p.env_grade) note.push({ texte: `Je compte aussi le social. Environnement : ${p.env_grade}. Social : ${p.social_grade}. La note est la moyenne des deux.`, vise: "echelle", dit: ["Je compte aussi le social.", `Environnement : ${p.env_grade}.`, `Social : ${p.social_grade}.`, "La note est la moyenne des deux."] });
  else if (p.env_grade === p.global_grade && p.data_source !== "demo") note.push({ texte: genre(PLACE[p.global_grade], p.category), vise: "echelle" });
  const moments: Moment[] = [{ scene: "note", phrases: note }];

  if (p.climate_kg && p.climate_kg >= 0.1) {
    const large = diametreCO2(p.climate_kg);
    moments.push({
      scene: "climat",
      phrases: [
        { texte: "Parlons du climat." },
        { texte: `Cette boule, c'est tout le CO₂ que ${sujet[0].toLowerCase()}${sujet.slice(1)} ${rejette}.`, vise: "boule" },
        { texte: `Il y en a ${nombre(p.climate_kg, 1)} kg. À sa vraie taille, la boule fait ${enMetres(large)} de large.${jusquOu(large, sexe)}`, vise: "kilos", dit: [DIT.poids(p.climate_kg), DIT.large(large), jusquOu(large, sexe).trim()].filter(Boolean) },
      ],
    });
  }

  const c = colonnes(p);
  if (c.length > 1) {
    const leger = c[c.length - 1];
    moments.push({
      scene: "etapes",
      phrases: [
        { texte: "Et maintenant, d'où vient cet impact ?" },
        { texte: `Tout en haut, le plus lourd : ${c[0].nom}, ${c[0].part} %.`, vise: "etape0", dit: [`Tout en haut, le plus lourd : ${c[0].nom}.`, DIT.part(c[0].part)] },
        ...(c.length > 3 ? [{ texte: `Juste après : ${c[1].nom}, ${c[1].part} %.`, vise: "etape1", dit: [`Juste après : ${c[1].nom}.`, DIT.part(c[1].part)] }] : []),
        ...(leger.part <= 10 ? [{ texte: `Et tout en bas, le plus léger : ${leger.nom}, ${leger.part} %.`, vise: `etape${c.length - 1}`, dit: [`Et tout en bas, le plus léger : ${leger.nom}.`, DIT.part(leger.part)] }] : []),
        { texte: "Touchez une ligne, je vous l'explique. Ou balayez l'écran du doigt." },
      ],
    });
  }

  const g = mieux && gain(p, mieux);
  if (mieux && g)
    moments.push({
      scene: "mieux",
      phrases: [
        { texte: "Et pour finir, une bonne nouvelle : j'ai trouvé mieux !" },
        sansMarque(mieux.brand.name)
          ? { texte: noter(mieux.category, mieux.global_grade), vise: "mieux" }
          : { texte: `${ceVetement(mieux.category).sujet}, de ${nomMarque(mieux.brand.name)}, ${ceVetement(mieux.category).a} la note ${mieux.global_grade}.`, vise: "mieux", dit: [noter(mieux.category, mieux.global_grade), DIT.marque(mieux.brand.name)] },
        { texte: `Son impact est ${g.pourcent} % plus faible.${g.kg ? ` C'est ${nombre(g.kg, 1)} kg de CO₂ en moins.` : ""}`, vise: "gain", dit: [DIT.moins(g.pourcent), ...(g.kg ? [DIT.gain(g.kg)] : [])] },
        { texte: "Voilà pour ce vêtement. À vous de choisir !", geste: "oui" },
      ],
    });
  return moments;
}
