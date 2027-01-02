// De la question au sujet. Pas d'intelligence artificielle générative et pas de serveur : un petit classeur, entraîné d'avance
// sur des milliers de façons de poser les questions (scripts/apprendre-guide.ts), choisit dans le téléphone l'une des réponses
// écrites. S'il hésite, il propose trois questions au lieu de deviner. La question n'est envoyée nulle part.
import { ecartSons, sons } from "../magasin/ouie.ts";
import { simplifier } from "../magasin/parole.ts";
import type { Scene } from "./explication";
import { SUJETS, type Petit, type Sujet } from "./savoir.ts";

export type Compris =
  | { sorte: "sujet"; sujet: Sujet }
  /** une partie du vêtement scanné */
  | { sorte: "scene"; scene: Scene }
  | { sorte: "ordre"; ordre: "stop" | "encore" | "suite" }
  /** celle qu'il vient de proposer : 0, la première */
  | { sorte: "choix"; rang: number }
  | { sorte: "petit"; petit: Petit; sujets?: Sujet[] }
  | { sorte: "doute"; sujets: Sujet[] };

// ── ce que la dictée écrit de travers ───────────────────────────────────────────────────────────────────────────────
const NOMS: [string, string[]][] = [
  ["greenwashing", ["grinwaSiN", "grinwaSin", "grinuaSin", "grinoaSin", "grinwuaSin"]],
  ["ecobalyse", ["ekobaliz", "ekobalis"]],
  ["veritrace", ["veritras", "veritres"]],
  ["clearfashion", ["klirfaSion", "klerfaSion", "klirfaS3"]],
  ["oekotex", ["ekoteks"]],
];
const EXPRESSIONS: [RegExp, string][] = [
  [/ (green|grin|grine|gree|gueri|clean|crine|gris|grille|gros) ?(wash\w*|wach\w*|ouach\w*|watch\w*|machine|washington|wasing|wishing|woshing) /g, " greenwashing "],
  [/ (?!social)\w+ washing /g, " greenwashing "], [/ veri? ?(tr[ae]\w*|race) | verite ?trace | very ?tra\w+ /g, " veritrace "], [/ eco ?bal\w+ /g, " ecobalyse "],
  [/ clear ?fashion | claire? fashion /g, " clearfashion "], [/ good ?on ?you /g, " goodonyou "], [/ (oeko|eko|eco|oko) ?tex /g, " oekotex "], [/ b ?corp /g, " bcorp "], [/ rana ?plaza /g, " ranaplaza "], [/ green ?claims? /g, " greenclaims "],
  [/ (ultra )?(fast|faste) ?(fashion|facheune|passion) /g, " fastfashion "], [/ green ?hush\w* /g, " greenhushing "], [/ social ?wash\w* /g, " socialwashing "], [/ codes? ?barres? /g, " codebarres "], [/ (c o 2|co 2) /g, " co2 "], [/ hestime? /g, " hestim "],
];
function corriger(phrase: string): string {
  let p = simplifier(phrase);
  for (const [r, v] of EXPRESSIONS) p = p.replace(r, v);
  // les noms propres mal entendus : on compare les sons, sur un, deux ou trois mots de suite
  const mots = p.trim().split(" ");
  for (let n = 3; n >= 1; n--)
    for (let i = 0; i + n <= mots.length; i++) {
      const bout = mots.slice(i, i + n);
      if (bout.join("").length < 7) continue;
      const s = sons(bout.join(" "));
      const nom = NOMS.find(([, l]) => l.some((x) => ecartSons(s, x) <= 0.2));
      if (nom) mots.splice(i, n, nom[0]);
    }
  return ` ${mots.join(" ")} `;
}

// ── le classeur ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** Les réponses possibles, dans l'ordre du fichier appris. */
export const CLASSES: string[] = [...SUJETS.map((s) => s.id), "#argent", "#prive", "#inconnu"];
export const CASES = 4096;
/** Un mot, et tous ceux qui veulent dire la même chose. */
const FAMILLES: [RegExp, string][] = [
  [/^(ment|mentent|menti|mentir|mensong\w*|menteu\w*|trich\w*|tromp\w*)$/, "mentir"], [/^(pollu\w*|impact\w*|nocif\w*|degat\w*)$/, "pollue"], [/^(loi|lois|regle\w*|reglement\w*|legislat\w*|legal\w*|juridique\w*|directive\w*|norme\w*|decret\w*)$/, "loi"],
  [/^(amende\w*|sanction\w*|puni\w*|peines?|prison|condamn\w*|penal\w*|risque\w*)$/, "sanction"], [/^(interdi\w*|autoris\w*|droit)$/, "interdit"], [/^(vetement\w*|habit\w*|fringue\w*|jean\w*|pull\w*|robe\w*|veste\w*|shirt|chemise\w*|pantalon\w*|manteau\w*)$/, "vetement"],
  [/^(appli|applis|application\w*|app|site|logiciel\w*|outil\w*)$/, "appli"], [/^(concurren\w*|rival\w*|rivaux|benchmark)$/, "concurrent"], [/^(usine\w*|atelier\w*|fabricant\w*)$/, "atelier"], [/^(ouvri\w*|travailleur\w*|salarie\w*|couturier\w*)$/, "ouvrier"],
  [/^(jet\w+|poubelle\w*|dechet\w*|decharge\w*)$/, "dechet"], [/^(occasion\w*|friperie\w*|vinted|fripe\w*)$/, "occasion"], [/^(fiable\w*|confiance|croire|crois|vrai\w*|verite|faux|fausse\w*|preuves?|prouve\w*|sur|sure)$/, "fiable"],
  [/^(gratuit\w*|payant\w*|payer|paie|paye|prix|coute|couter|frais|abonnement)$/, "payer"], [/^(iphone\w*|android|smartphone\w*|telephone\w*|mobile\w*|samsung|ordinateur\w*|telecharg\w*|install\w*)$/, "telephone"], [/^(anglais\w*|arabe|chinois|turc|espagnol|italien|allemand|portugais|tradui\w*|langue\w*)$/, "langue"],
  [/^(climat\w*|carbone|co2|rechauff\w*|serre)$/, "climat"], [/^(litre\w*|eau|eaux)$/, "eau"], [/^(acheteur\w*|consommateur\w*|client\w*|gens)$/, "acheteur"], [/^(france|francais\w*)$/, "france"], [/^(europe\w*|bruxelles)$/, "europe"],
  [/^(polyester|synthetique\w*|nylon|plastique\w*|elasthanne|acrylique)$/, "polyester"], [/^(laine|cuir|cachemire|mouton\w*)$/, "laine"], [/^(viscose|lyocell|modal|tencel|bambou)$/, "viscose"], [/^(certifi\w*|label\w*|logo\w*)$/, "label"], [/^(avion\w*|bateau\w*|transport\w*)$/, "transport"],
  [/^(teint\w*|colorant\w*|couleur\w*)$/, "teinture"], [/^(shein|temu|aliexpress)$/, "shein"], [/^(argent|revenu\w*|recette\w*|gagne\w*|rentab\w*|budget|financ\w*|investi\w*|benefice\w*|publicit\w*|pub|pubs|tarifs?|euros?|dirhams?)$/, "argent"],
  [/^(code\w*|serveur\w*|technique\w*|technolog\w*|programm\w*|algorithme\w*|langage|developpe\w*|heberge\w*)$/, "technique"], [/^(zara|hm|nike|adidas|primark|uniqlo|mango|bershka|waikiki|defacto|levis?|kiabi|celio|decathlon|lacoste|gucci|dior|patagonia|puma)$/, "marqueconnue"],
  [/^(maroc\w*|tanger|fes|casablanca)$/, "maroc"], [/^(lav\w+|repar\w*|sech\w*)$/, "entretien"], [/^(reconna\w*|reper\w*|detect\w*|eviter|mefie\w*|astuce\w*|signes?)$/, "reperer"],
];
/** Les indices d'une phrase : ses mots, deux mots de suite, des bouts de mots, et leurs familles. */
export function indices(phrase: string): Map<number, number> {
  const mots = corriger(phrase).trim().split(" ").filter(Boolean);
  const vus = new Map<string, number>();
  const noter = (x: string, n = 1) => vus.set(x, (vus.get(x) ?? 0) + n);
  mots.forEach((m, i) => {
    noter(`m${m}`);
    noter(`d${mots[i - 1] ?? ""} ${m}`);
    const f = FAMILLES.find(([r]) => r.test(m));
    if (f) noter(`f${f[1]}`);
    const b = ` ${m} `;
    for (const n of [3, 4]) for (let j = 0; j + n <= b.length; j++) noter(b.slice(j, j + n));
  });
  const cases = new Map<number, number>();
  for (const [x, n] of vus) {
    let h = 2166136261;
    for (let i = 0; i < x.length; i++) h = Math.imul(h ^ x.charCodeAt(i), 16777619);
    h ^= h >>> 15;
    // les bouts de mots sont nombreux : chacun pèse moins
    const poids = (/^[mdf]/.test(x) ? 1 : 0.6) * (1 + Math.log(n));
    cases.set((h >>> 0) % CASES, (cases.get((h >>> 0) % CASES) ?? 0) + poids);
  }
  const norme = Math.sqrt([...cases.values()].reduce((t, v) => t + v * v, 0)) || 1;
  for (const [c, v] of cases) cases.set(c, v / norme);
  return cases;
}

/** Ce qui a été appris : pour chaque réponse, le poids de chaque indice, puis son départ. Les quatre premiers octets : l'échelle. */
export class Classeur {
  private poids: Int8Array;
  private echelle: number;
  constructor(fichier: ArrayBuffer) {
    if (fichier.byteLength !== 4 + CLASSES.length * (CASES + 1)) throw new Error("Ce classeur ne correspond pas aux sujets : relancer scripts/apprendre-guide.ts");
    this.echelle = new DataView(fichier).getFloat32(0, true);
    this.poids = new Int8Array(fichier, 4);
  }
  /** Les réponses, de la plus probable à la moins probable. */
  juger(phrase: string): { classe: string; p: number }[] {
    const x = [...indices(phrase)];
    const s = CLASSES.map((_, c) => this.echelle * x.reduce((t, [k, v]) => t + v * this.poids[c * (CASES + 1) + k], this.poids[c * (CASES + 1) + CASES]));
    const max = Math.max(...s);
    const e = s.map((v) => Math.exp(v - max));
    const total = e.reduce((a, b) => a + b, 0);
    return CLASSES.map((classe, c) => ({ classe, p: e[c] / total })).sort((a, b) => b.p - a.p);
  }
}

let charge: Promise<Classeur | null> | null = null;
/** Ce qu'il a appris, téléchargé une fois ; rien si le réseau manque. */
export function charger(): Promise<Classeur | null> {
  return (charge ??= fetch("/guide/comprendre.bin")
    .then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      return new Classeur(await r.arrayBuffer());
    })
    .catch((e: unknown) => {
      console.warn("Le guide ne comprend pas les questions libres", e);
      charge = null;
      return null;
    }));
}

// ── décider ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const ICI = / (ce|cet|cette|ces|mon|ma) (vetement|jean|pull|t ?shirt|tee ?shirt|robe|veste|pantalon|chemise|sweat|jupe|article|habit|chaussettes?) | celui ci | celle ci | (sa|cette) note /;
const PAROLES: [RegExp, number, Extract<Compris, { sorte: "ordre" | "petit" }>][] = [
  [/ (stop|tais toi|taisez vous|silence|arrete|arretez|chut|pause) /, 5, { sorte: "ordre", ordre: "stop" }],
  [/ (repete\w*|redis|redites|pas (bien )?(compris|entendu)|encore une fois) /, 6, { sorte: "ordre", ordre: "encore" }],
  [/ (continue\w*|la suite|en savoir plus|dis m en plus|dites m en plus|et apres|plus de details?) $/, 6, { sorte: "ordre", ordre: "suite" }],
  [/^ (bonjour|salut|coucou|bonsoir|hello|salam\w*)( (a tous|a toi|monsieur|madame|le guide|ca va))? $/, 5, { sorte: "petit", petit: "bonjour" }],
  [/ (au revoir|a bientot|bye|ciao|bonne journee) /, 5, { sorte: "petit", petit: "aurevoir" }],
  [/^ (super |ok |d accord |tres bien )?(merci|bravo|super|parfait|genial|d accord|tres bien)( beaucoup| a toi| bien)? $/, 4, { sorte: "petit", petit: "merci" }],
  [/ (j ai une (autre )?question|tu m entends|vous m entendez) /, 7, { sorte: "petit", petit: "ecoute" }],
];
const RANGS = [/ (premiere?|un|une|1) /, / (deuxieme|seconde?|deux|2) /, / (troisieme|derniere?|trois|3) /];

/** Ce que veut la personne. La dictée propose plusieurs lectures : on garde celle qui a le plus de sens. */
export function comprendre(lectures: string[], classeur: Classeur, propose: readonly Sujet[] = []): Compris {
  const dites = lectures.map(simplifier);
  const dit = (r: RegExp) => dites.some((t) => r.test(t));
  const court = (dites[0] ?? "").trim().split(" ").length;
  // il vient de proposer des questions : « la deuxième », « oui »
  if (propose.length && court <= 4) {
    if (propose.length === 1 || dit(/^ (oui|ouais|exact\w*|c est ca) /)) return { sorte: "choix", rang: 0 };
    const rang = RANGS.findIndex((r) => dit(r));
    if (rang >= 0 && rang < propose.length) return { sorte: "choix", rang };
  }
  const parole = PAROLES.find(([r, long]) => court <= long && dit(r));
  if (parole) return parole[2];
  // le vêtement scanné
  if (dit(ICI) && !dit(/ marques? /)) {
    if (dit(/ (mieux|meilleure?s?|alternatives?|remplacer|a la place) /)) return { sorte: "scene", scene: "mieux" };
    if (dit(/ (etapes?|pese) /)) return { sorte: "scene", scene: "etapes" };
    if (dit(/ (co2|c o 2|carbone|climat|gaz|pollue\w*|rejette) /)) return { sorte: "scene", scene: "climat" };
    if (dit(/ (notes?|notee?|points?) /)) return { sorte: "scene", scene: "note" };
  }
  const essais = lectures.map((t) => classeur.juger(t));
  const r = essais.reduce((a, b) => (b[0].p > a[0].p + 0.1 && b[0].classe !== "#inconnu" ? b : a));
  const [un, deux] = r;
  const proches = r.filter((x) => x.classe[0] !== "#").slice(0, 3).map((x) => SUJETS.find((s) => s.id === x.classe)!);
  const sur = un.p >= 0.45 || (un.p >= 0.28 && un.p >= 2.5 * deux.p);
  if (sur && un.classe[0] !== "#") return { sorte: "sujet", sujet: proches[0] };
  if (un.classe === "#argent" && un.p >= 0.25) return { sorte: "petit", petit: "argent" };
  if (un.classe === "#prive" && un.p >= 0.25) return { sorte: "petit", petit: "prive" };
  if (sur || un.p < 0.12) return { sorte: "petit", petit: "inconnu", sujets: proches };
  return { sorte: "doute", sujets: proches };
}
