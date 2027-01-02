// Quand la dictée se trompe : « montre-moi les gens » pour « les jeans », « le geste » pour « la veste ». On compare les sons
// et non les lettres, sur les sept types de vêtements du magasin. En cas de doute, le guide redemande, puis il s'en souvient.
import { TYPES } from "./articles.ts";
import { repondre, simplifier, typeDans, type Contexte, type Reponse } from "./parole.ts";

// ── les sons du français, un signe par son ──────────────────────────────────────────────────────────────────────────
// @ an, 3 on, 5 in, 9 eu, u ou, y u, S ch, Z j, N gn
const FIN = "(?![aeiouynm@359A])";
const REGLES: [RegExp, string][] = [
  [/tch/g, "tS"], [/sch|sh|ch/g, "S"], [/ph/g, "f"], [/gn/g, "N"], [/dj/g, "dZ"], [/gu(?=[ei])/g, "G"], [/g(?=[eiy])|j/g, "Z"], [/c(?=[eiy])/g, "s"], [/qu|q|c|k/g, "K"],
  [/eaux|eau|aux(?=$)|au/g, "o"], [/oeu|eu/g, "9"], [/oo|ou/g, "U"], [/oi/g, "wA"],
  [new RegExp(`(?:ain|ein|aim|in|im|yn|un)${FIN}`, "g"), "5"], [new RegExp(`Zean${FIN}`, "g"), "Z@"], [new RegExp(`(?:an|am|en|em)${FIN}`, "g"), "@"], [new RegExp(`(?:on|om)${FIN}`, "g"), "3"],
  [/ai|ei|ay|ey|ee|ea/g, "e"], [/(?:er|ez|et)(?=$)/g, "e"], [/x(?!$)/g, "Ks"], [/(?<=[aeiou9@35AU])s(?=[aeiouy9@35U])/g, "z"], [/w(?!A)/g, "v"], [/h/g, ""],
  // consonnes muettes à la fin ; « test » et « ouest » gardent leur t
  [/s(?=$)/g, ""], [/(?<!s)[dtpxz]+(?=$)/g, ""], [/e(?=$)/g, ""],
];
const SIGNES: Record<string, string> = { y: "i", u: "y", U: "u", A: "a", K: "k", G: "g" };
export function sons(texte: string): string {
  return simplifier(texte)
    .trim()
    .split(" ")
    .map((mot) => [...REGLES.reduce((t, [r, v]) => t.replace(r, v), mot)].map((x) => SIGNES[x] ?? x).join("").replace(/(.)\1+/g, "$1"))
    .join("");
}

const DITS: Record<string, string[]> = {
  "T-shirt": ["tiS9rt", "tiSert", "tiSyrt", "tiSort", "tS9rt"],
  Chemise: ["Semiz", "Smiz"],
  Pull: ["pyl"],
  Jean: ["dZin", "Zin", "Z@", "Z5", "dZ5", "Zan"],
  Pantalon: ["p@tal3"],
  Robe: ["rob"],
  Veste: ["vest"],
};
/** Des sons qui se confondent facilement coûtent moins cher. */
const PROCHES = ["pb", "td", "kg", "fv", "sz", "SZ", "sS", "zZ", "mn", "mb", "lr", "yu", "yi", "ei", "e9", "95", "e5", "i5", "o3", "a@", "@3", "ae", "on", "ou"];
const COUT = new Map(PROCHES.flatMap((p) => [[p, 0.35], [p[1] + p[0], 0.35]] as [string, number][]));
const changer = (a: string, b: string) => (a === b ? 0 : (COUT.get(a + b) ?? 1));
const retirer = (a: string) => (a === "e" || a === "9" ? 0.35 : 0.7);

/** 0 : même son ; 1 : rien à voir. */
export function ecartSons(a: string, b: string): number {
  let ligne = [0];
  for (const y of b) ligne.push(ligne[ligne.length - 1] + retirer(y));
  for (const x of a) {
    const suite = [ligne[0] + retirer(x)];
    for (let j = 1; j <= b.length; j++) suite[j] = Math.min(ligne[j] + retirer(x), suite[j - 1] + retirer(b[j - 1]), ligne[j - 1] + changer(x, b[j - 1]));
    ligne = suite;
  }
  return ligne[b.length] / Math.max(a.length, b.length, 1);
}
export function typeQuiSonne(mots: string): { type: string; ecart: number } {
  const s = sons(mots);
  return TYPES.map((type) => ({ type, ecart: Math.min(...DITS[type].map((d) => ecartSons(s, d))) })).sort((a, b) => a.ecart - b.ecart)[0];
}

// ── où devrait être le nom du vêtement ──────────────────────────────────────────────────────────────────────────────
const AVANT = /^(le|la|les|l|un|une|des|aux|au|du|ce|cet|cette|mes|mon|ma|rayon|deux|de|d|meilleure?|pire|premiere?|deuxieme|seconde?|troisieme|quatrieme|cinquieme|sixieme|derniere?|autre)$/;
/** il doit agir : le mot inconnu est sans doute un vêtement */
const ACTE = / (montre\w*|prends?|prendre|decroche\w*|donne\w*|compar\w*|emmene\w*|amene\w*|vas?|aller|allons|voir|cherche\w*|trouve\w*|rayon|veux|voudrais|raccroche\w*|repose\w*|conseil\w*|pire|meilleure?|mieux) /;
const CONNUS = new Set(
  `le la les l un une des aux au du de d et a en y ou mais puis avec pour sur dans par pas plus moins tres bien bon bonne meilleur meilleure mieux pire pires mauvais premier premiere deuxieme seconde second troisieme quatrieme cinquieme sixieme dernier derniere suivant suivante autre autres precedent prochain numero
  note notes notee notees lettre points point impact prix marque marques rayon magasin boutique vetement vetements article articles habit habits modele classe jury monde projet application appli difference entree fond gauche droite cote main mains place tout tous toutes deux trois quatre cinq six sept
  rouge bleu bleue jaune vert verte gris grise noir noire blanc blanche beige marron brun polluant impactant ecologique ecolo propre moi toi lui il elle ca celui celle ci je tu me te se s c qui que quoi quel quelle comment pourquoi combien methode greenwashing registre donnees planete tissu matiere coton caisse camera photo voix nom`
    .split(/\s+/),
);
interface Trou {
  debut: number;
  fin: number;
  mots: string;
}
/** Les mots inconnus qui suivent « le », « les », « aux »… : un à trois mots, car la dictée coupe parfois un mot en deux. */
function trous(p: string): Trou[] {
  const mots = p.trim().split(" ");
  const liste: Trou[] = [];
  mots.forEach((m, i) => {
    if (!AVANT.test(m)) return;
    for (let n = 1; n <= 3 && i + n < mots.length; n++) {
      // « les pour » n'existe pas : le mot qui suit l'article peut être un petit mot mal entendu, pas les suivants
      if (n === 1 ? CONNUS.has(mots[i + 1]) && !/^(pour|par|bien)$/.test(mots[i + 1]) : CONNUS.has(mots[i + n])) break;
      liste.push({ debut: i + 1, fin: i + 1 + n, mots: mots.slice(i + 1, i + 1 + n).join(" ") });
    }
  });
  // un mot tout seul : « gens », « geste »
  if (mots.length <= 2 && !mots.some((m) => CONNUS.has(m))) liste.push({ debut: 0, fin: mots.length, mots: mots.join(" ") });
  return liste;
}
/** Met le vêtement à la place des mots inconnus, dans la phrase telle qu'elle a été écrite. */
function remplacer(phrase: string, t: Trou, type: string): string {
  const mots = [...phrase.matchAll(/[\p{L}\p{N}]+/gu)];
  const [a, b] = [mots[t.debut], mots[t.fin - 1]];
  if (!a || !b) return phrase;
  const plusieurs = /^(les|des|aux|mes|deux)$/i.test(mots[t.debut - 1]?.[0] ?? "les");
  const nom = type === "T-shirt" ? type : type.toLowerCase();
  return phrase.slice(0, a.index) + nom + (plusieurs ? "s" : "") + phrase.slice(b.index + b[0].length);
}

/** Ce que cette personne dit, tel que la dictée l'écrit → le type de vêtement. Rien d'autre n'est gardé, et rien ne part. */
export type Appris = Record<string, string>;
function avecAppris(phrase: string, appris: Appris): string {
  const p = simplifier(phrase);
  if (typeDans(p)) return phrase;
  for (const t of trous(p).sort((a, b) => b.mots.length - a.mots.length)) if (appris[t.mots]) return remplacer(phrase, t, appris[t.mots]);
  return phrase;
}

/** La phrase s'arrête au milieu : « montre-moi les… ». On attend la suite avant de répondre. */
export function inachevee(phrase: string): boolean {
  const p = simplifier(phrase);
  return / (le|la|les|l|un|une|des|aux|au|du|de|d|et|avec|rayon|prends|prend|prendre|decroche|montre|montre moi|compare|amene|amene moi|emmene|emmene moi|va|aller|vers|cherche|je veux|je voudrais|voir|raccroche|repose) $/.test(p) && !typeDans(p);
}

export interface Entendu {
  /** la phrase telle qu'il l'a comprise */
  phrase: string;
  reponse: Reponse;
  /** il n'est pas sûr : la phrase à refaire si on lui dit oui, et le mot à retenir */
  doute?: { phrase: string; mots: string; type: string };
}
const SUR = 0.3;
const PEUT_ETRE = 0.5;

/** La dictée propose plusieurs lectures de ce qu'elle a entendu : on garde celle qui a un sens dans ce magasin. */
export function entendre(lectures: string[], c: Contexte, appris: Appris = {}): Entendu {
  const lues = lectures.map((t) => avecAppris(t, appris));
  const essais = lues.map((phrase) => ({ phrase, reponse: repondre(phrase, c), p: simplifier(phrase) }));
  const compris = essais.filter((e) => e.reponse.compris !== false);
  // on parle de lui : « mets des lunettes »
  const lui = compris.find((e) => e.reponse.allure);
  if (lui) return lui;
  // une lecture qui nomme un vêtement l'emporte
  const nomme = compris.find((e) => typeDans(e.p));
  if (nomme) return nomme;
  // puis une lecture claire : pas de mot inconnu à la place du vêtement dans un ordre
  const clair = compris.find((e) => e.reponse.marque || !ACTE.test(e.p) || !trous(e.p).length);
  if (clair) return clair;
  const m = essais.flatMap((e) => trous(e.p).map((t) => ({ e, t, ...typeQuiSonne(t.mots) }))).sort((a, b) => a.ecart - b.ecart)[0];
  if (m && m.ecart <= PEUT_ETRE) {
    const phrase = remplacer(m.e.phrase, m.t, m.type);
    const reponse = repondre(phrase, c);
    if (reponse.compris !== false) {
      if (m.ecart <= SUR) return { phrase, reponse };
      const noms = m.type === "T-shirt" ? "T-shirts" : `${m.type.toLowerCase()}s`;
      return { phrase: lectures[0], reponse: { texte: `J'ai mal entendu. Tu parles des ${noms} ?`, geste: "reflechir", ordres: [{ fais: "regarder" }] }, doute: { phrase, mots: m.t.mots, type: m.type } };
    }
  }
  return compris[0] ?? essais[0];
}

// ── apprendre une voix ──────────────────────────────────────────────────────────────────────────────────────────────
/** Ce que la dictée a écrit quand la personne a dit « montre-moi les … » : les mots à retenir pour ce type. */
export function retenir(lectures: string[]): string[] {
  const mots = lectures.map((l) => {
    const p = simplifier(l).trim();
    return (/(?:^|.* )(?:les|le|la|l|des|aux) (.+)$/.exec(p)?.[1] ?? p.split(" ").slice(-1)[0]).trim();
  });
  return [...new Set(mots)].filter((m) => m && m.split(" ").length <= 3 && !CONNUS.has(m) && !typeDans(` ${m} `));
}
export const exercice = (type: string) => `montre-moi les ${type === "T-shirt" ? "T-shirts" : `${type.toLowerCase()}s`}`;
