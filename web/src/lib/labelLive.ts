// Lecture de l'étiquette en direct dans la caméra : contrôles faits sur le téléphone, image après image.
//  - compositionInText : la composition est-elle complète (un bloc de 100 %) ? Tant que ce n'est pas le cas,
//    on n'appelle pas le serveur (pas de calcul ni de quota consommé pour une image floue).
//  - labelLines : où se trouve l'étiquette dans l'image (lignes avec pourcentages ou matières), pour y
//    accrocher la note.
// Le serveur (fonction « outils ») refait la lecture complète et calcule la note avec Ecobalyse.
// Aucune dépendance au navigateur : testé avec Node (labelLive.test.ts).

import { chineseGroups, chineseOrigin, isChinese, type LatinWords, tokensOf } from "./labelChinese.ts";

/**
 * Matières courantes des étiquettes, dans les langues les plus fréquentes (minuscules, sans accents), regroupées sous
 * un nom unique compris par le serveur. Matières refusées par la méthode officielle comprises : le serveur l'explique.
 */
const MATERIALS: Record<string, string> = {
  cotton: "cotton coton algodon cotone baumwolle katoen algodao pamuk bawelna bomull bomuld puuvilla",
  polyester: "polyester poliester poliestere polyesteri",
  elastane: "elastane elasthanne elastano elasthan elastan spandex lycra elastodien likra",
  viscose: "viscose viscosa viskose viskoz viskon rayon rayonne",
  modal: "modal lyocell tencel liyosel",
  linen: "linen lin lino leinen linho keten linnen",
  wool: "wool laine lana wolle yun merino merinos",
  acrylic: "acrylic acrylique acrilico acryl akrilik",
  polyamide: "polyamide nylon poliamida poliammide polyamid naylon poliamid",
  hemp: "hemp chanvre canamo canapa hanf kenevir",
  jute: "jute yute juta jut",
  polypropylene: "polypropylene polipropileno polypropylen polipropilen",
  silk: "silk soie seda seta seide zijde ipek",
  cashmere: "cashmere cachemire cachemira kaschmir kasmir",
  leather: "leather cuir cuero pelle leder couro deri",
};
const WORDS = new Map(Object.entries(MATERIALS).flatMap(([name, list]) => list.split(" ").map((w) => [w, name] as const)));

/** Nombre de lettres à changer pour passer d'un mot à l'autre (arrêt dès que la limite est dépassée). */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      low = Math.min(low, next[j]);
    }
    if (low > max) return max + 1;
    row = next;
  }
  return row[b.length];
}

/** Matière d'un mot lu, même avec une ou deux lettres fausses (« polyestor », « elasthanme ») ; null si inconnue. */
function materialWord(word: string): string | null {
  const exact = WORDS.get(word);
  if (exact) return exact;
  // mots courts (lin, soie…) : exacts seulement, trop faciles à confondre
  if (word.length < 6) return null;
  const max = word.length >= 8 ? 2 : 1;
  for (const [known, name] of WORDS) if (known.length >= 6 && distance(word, known, max) <= max) return name;
  return null;
}

const ORGANIC = /^(organic|organico|organik|bio|biologique|biologico|biologisch|ecologico)$/;
const RECYCLED = /^(recycled|recyclee?|reciclad[oa]|riciclat[oa]|recyceltes?|recycelte|gerecycled|donusturulmus)$/;
const GLUE = [...WORDS.keys(), "organic", "organico", "biologique", "biologico", "recycled", "recycle", "recyclee", "reciclado", "riciclato"]
  .filter((w) => w.length >= 4)
  .sort((a, b) => b.length - a.length);

/** Mots collés par le lecteur (« cotoncottonbaumwolle », « organiccotton ») : séparés si tout le mot est connu. */
function unglue(word: string): string[] {
  if (word.length < 9 || WORDS.has(word)) return [word];
  const parts: string[] = [];
  for (let rest = word; rest; ) {
    const known = GLUE.find((w) => rest.startsWith(w));
    if (!known) return parts.length > 0 && parts.some((p) => WORDS.has(p) && p.length >= 5) ? [...parts, rest] : [word];
    parts.push(known);
    rest = rest.slice(known.length);
  }
  return parts;
}

/** Première matière d'un morceau de texte, avec « organic » ou « recycled » : le serveur en tient compte. */
function materialIn(phrase: string): string | null {
  const words = phrase.split(/[^a-z]+/).filter(Boolean).flatMap(unglue);
  for (const w of words) {
    const name = materialWord(w);
    if (!name) continue;
    if (name === "cotton" && words.some((x) => ORGANIC.test(x))) return "organic cotton";
    if (words.some((x) => RECYCLED.test(x))) return `recycled ${name}`;
    return name;
  }
  return null;
}

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Mêmes corrections que le serveur pour les erreurs de lecture des pourcentages. */
export function fixOcr(text: string): string {
  return text
    .replace(/(?<!\d\s?)%\s?(\d{1,3}(?:[.,]\d{1,2})?)/g, "$1%")
    .replace(/(\d)[oO](?=\s*%|\d)/g, "$10")
    .replace(/\b[oO](?=\d)/g, "0")
    .replace(/\b(100|[1-9]?\d)\s?96\b(?=\s*[a-z])/gi, "$1%")
    .replace(/\b(100|[1-9]?\d)\s?(?:o\/o|°\/o|0\/0)/gi, "$1%");
}

export interface Part {
  pct: number;
  name: string;
}

interface Pair {
  /** null : le nombre n'est pas lu avec certitude (« O5 % », « S % ») */
  pct: number | null;
  /** signes lus devant le %, tels quels */
  signs: string;
  name: string;
  at: number;
}

// Étiquettes à plusieurs parties : seule la note du tissu principal compte, pas celle de la doublure
const LINING = /\b(lining|doublure|forro|fodera|futter|voering|astar)\b/g;
const MAIN = /\b(shell|outer|main fabric|exterior|exterieur|tissu principal|dessus|body|corps|cuerpo|corpo|tejido principal)\b/g;

/**
 * Compositions complètes (100 %) dans l'ordre du texte, avec des nombres lus clairement. Une seule erreur est corrigée
 * ici, parce que le total de 100 % la prouve : le signe % lu comme un chiffre (« 59% » pour « 5% » après 95 %).
 * Matière vue sans son chiffre juste avant ou au milieu (« B0% laine, 80% acrylique, 20% polyamide ») : le total de
 * 100 % est un hasard, le bloc est écarté. De même si une matière dépasse le total (30 lu 80), ou revient deux fois.
 */
function blocksOf(pairs: Pair[]): { parts: Part[]; at: number }[] {
  const blocks: { parts: Part[]; at: number }[] = [];
  let cur: Part[] = [];
  let at = 0;
  let sum = 0;
  let lost: string[] = [];
  const close = () => {
    const names = new Set(cur.map((p) => p.name));
    if (names.size === cur.length && lost.every((name) => names.has(name))) blocks.push({ parts: cur, at });
    cur = [];
    sum = 0;
    lost = [];
  };
  pairs.forEach((p, i) => {
    let pct = p.pct;
    const next = pairs[i + 1];
    if (pct === null) {
      lost.push(p.name);
      return;
    }
    if (sum > 0 && sum + pct > 101 && pct >= 10 && sum + Math.floor(pct / 10) === 100) pct = Math.floor(pct / 10);
    if (pct <= 0 || pct > 100) return;
    if (sum + pct > 101) {
      lost.push(...cur.map((q) => q.name));
      cur = [];
      sum = 0;
    }
    if (cur.length === 0) at = p.at;
    cur.push({ pct, name: p.name });
    sum += pct;
    if (sum < 99) return;
    // « 99 % coton » : il manque 1 % ; « 33 + 33 + 33 » : arrondi de l'étiquette
    if (sum === 99 && (cur.length === 1 || next?.name !== undefined && next.pct === 1)) return;
    close();
  });
  return blocks;
}

/** Signes que le moteur de lecture confond avec un chiffre, relevés sur de vraies étiquettes (« O5% », « S%Elastane »). */
const LOOKALIKE: Record<string, string> = { o: "096", q: "9", g: "9", s: "58", $: "5", b: "86", z: "2", l: "1", i: "1", "!": "1" };
const CLEAR = /^(?:100|[1-9]\d?|\d{1,2}[.,]\d{1,2})$/;

/** Nombres possibles pour des signes lus devant un % : lui-même s'il est clair, sinon toutes les lectures proches. */
function possible(signs: string): Set<number> {
  const out = new Set<number>();
  const expand = (rest: string, digits: string) => {
    if (!rest) {
      if (/^(?:100|[1-9]\d?)$/.test(digits)) out.add(Number(digits));
      return;
    }
    const c = rest[0];
    // un nombre ne commence jamais par 0 : c'est un 9, un 6 ou un 8 mal lu
    const digitsFor = c === "0" && !digits ? "968" : /\d/.test(c) ? c : (LOOKALIKE[c] ?? "");
    for (const d of digitsFor) expand(rest.slice(1), digits + d);
  };
  expand(signs, "");
  if (signs.length > 1) {
    expand(signs.slice(0, -1), ""); // le signe % lu comme un chiffre de plus
    if (!/^[1-9]/.test(signs)) expand(signs.slice(1), ""); // tache devant le nombre
  }
  return out;
}

/** Au-delà, une matière corrigée est invraisemblable : l'élasthanne ne fait que quelques pour cent d'un vêtement. */
const MAX_ELASTANE = 35;

/**
 * Composition dont un nombre est mal lu : retenue seulement si une seule combinaison de lectures proches fait exactement
 * 100 %. Rien n'est jamais déduit d'un nombre absent : « O5% polyester, S% elastane » avait donné 5 % de polyester et
 * 95 % d'élasthanne, l'inverse de l'étiquette (téléphone réel, 22/12/2026).
 */
function corrected(pairs: Pair[]): { parts: Part[]; at: number } | null {
  for (let i = 0; i < pairs.length; i++) {
    for (let n = 1; n <= 5 && i + n <= pairs.length; n++) {
      const group = pairs.slice(i, i + n);
      if (new Set(group.map((p) => p.name)).size < n) break;
      // une autre matière juste avant ou juste après : ce groupe n'est qu'un morceau de la composition
      if ([pairs[i - 1], pairs[i + n]].some((p) => p && !group.some((q) => q.name === p.name))) continue;
      if (group.every((p) => p.pct !== null)) continue;
      const choices = group.map((p) => [...(p.pct !== null ? new Set([p.pct]) : possible(p.signs))]);
      const found: number[][] = [];
      const walk = (k: number, sum: number, taken: number[]) => {
        if (sum > 100 || found.length > 1) return;
        if (k === choices.length) {
          if (sum === 100) found.push(taken);
          return;
        }
        for (const v of choices[k]) walk(k + 1, sum + v, [...taken, v]);
      };
      walk(0, 0, []);
      if (found.length !== 1) continue;
      const parts = group.map((p, k) => ({ pct: found[0][k], name: p.name }));
      if (parts.some((p) => p.name.endsWith("elastane") && p.pct > MAX_ELASTANE)) continue;
      return { parts, at: group[0].at };
    }
  }
  return null;
}

export interface LiveComposition {
  /** au moins un pourcentage et une matière lus */
  seen: boolean;
  /** un bloc complet (100 %) a été lu : on peut demander la note au serveur */
  complete: boolean;
  /** aperçu lisible, ex. « 60 % cotton, 40 % polyester » */
  preview: string | null;
  /** composition complète du tissu principal */
  parts: Part[] | null;
  /** faux : un nombre a été corrigé d'après le total ; à relire sur une seconde image avant de s'en servir */
  sure: boolean;
  /** lectures partielles du tissu principal, à recouper avec les images suivantes */
  partial: Part[];
}

const previewOf = (parts: Part[]) => parts.map((p) => `${String(p.pct).replace(".", ",")} % ${p.name}`).join(", ");

/** Mots latins d'une étiquette bilingue (« 里料 LINING : 聚酯纤维 POLYESTER 100% »). */
const latinWords: LatinWords = (phrase) => {
  const material = materialIn(phrase);
  if (material) return { material };
  if (phrase.search(LINING) >= 0) return "other";
  return phrase.search(MAIN) >= 0 ? "main" : null;
};

/** Étiquette en chinois : même réponse que pour les autres langues ; null si aucune matière n'y est écrite en chinois. */
function compositionInChinese(raw: string): LiveComposition | null {
  const tokens = tokensOf(fixOcr(raw.normalize("NFKC")), latinWords);
  if (!tokens.some((t) => t.kind === "material" && t.chinese)) return null;
  const groups = chineseGroups(tokens).map((g) => ({
    ...g,
    pairs: g.pairs.map((p): Pair => ({ ...p, pct: CLEAR.test(p.signs) ? Number(p.signs.replace(",", ".")) : null })),
  }));
  // sans tissu principal annoncé ni lu, une étiquette qui ne parle que de doublure ou de garnissage ne suffit pas
  const main = groups.filter((g) => g.main);
  const plausible = (parts: Part[]) => !parts.some((p) => p.name.endsWith("elastane") && p.pct > MAX_ELASTANE);
  const read = main.filter((g) => g.whole).flatMap((g) => blocksOf(g.pairs)).find((b) => plausible(b.parts));
  const guess = read ? null : main.filter((g) => g.whole).map((g) => corrected(g.pairs)).find(Boolean);
  const first = read ?? guess ?? undefined;
  return {
    seen: groups.length > 0,
    complete: Boolean(first),
    preview: first ? previewOf(first.parts) : null,
    parts: first?.parts ?? null,
    sure: Boolean(read),
    partial: main.filter((g) => g.whole || g.nameFirst).flatMap((g) => g.pairs).filter((p) => p.pct !== null && p.pct > 0 && p.pct <= 100).map((p) => ({ pct: p.pct!, name: p.name })),
  };
}

/** La composition lue dans le texte de l'image est-elle complète ? */
export function compositionInText(raw: string): LiveComposition {
  const chinese = isChinese(raw) ? compositionInChinese(raw) : null;
  if (chinese) return chinese;
  // « # » devant chaque nombre suivi d'un %, même mal lu (« s%elastane ») : il ne se colle pas au mot précédent
  const clean = normalize(fixOcr(raw))
    .replace(/[|#]/g, " ")
    .replace(/(?<![a-z\d.,])([\doqgsbzli$!]{1,4})(?=\s*%)/g, "#$1");
  const pair = (signs: string, name: string, at: number): Pair => ({ pct: CLEAR.test(signs) ? Number(signs.replace(",", ".")) : null, signs, name, at });
  const a: Pair[] = [];
  for (const m of clean.matchAll(/(?:#([\doqgsbzli$!]{1,4})|(?<!\d)(\d{1,3}(?:[.,]\d{1,2})?))?\s*%\s*([a-z][a-z /,-]{1,60})/g)) {
    const name = materialIn(m[3]);
    if (name) a.push(pair(m[1] ?? m[2] ?? "", name, m.index ?? 0));
  }
  const b: Pair[] = [];
  for (const m of clean.matchAll(/([a-z][a-z -]{1,30}?)[\s:]*(?:#([\doqgsbzli$!]{1,4})|(\d{1,3}(?:[.,]\d{1,2})?))\s*%/g)) {
    const name = materialIn(m[1]);
    if (name) b.push(pair(m[2] ?? m[3], name, m.index ?? 0));
  }
  // « 95% coton » ou « coton 95% » ? Lecture complète d'abord ; sinon, ce qui est écrit en premier sur l'étiquette décide
  const numberFirst = b.length === 0 || (a.length > 0 && a[0].at < b[0].at);
  const [wholeA, wholeB] = [blocksOf(a).length > 0, blocksOf(b).length > 0];
  // un seul sens donne 100 %, mais l'autre, écrit en premier, explique plus de pourcentages : ce total est un hasard
  const luck = wholeA !== wholeB && (wholeA ? !numberFirst && b.length > a.length : numberFirst && a.length > b.length);
  const useA = wholeA === wholeB || luck ? numberFirst : wholeA;
  const pairs = useA ? a : b;
  const exact = blocksOf(pairs);
  const linings = [...clean.matchAll(LINING)].map((m) => m.index ?? 0);
  const mains = [...clean.matchAll(MAIN)].map((m) => m.index ?? 0);
  const inLining = (at: number) => {
    const l = Math.max(-1, ...linings.filter((i) => i < at));
    const m = Math.max(-1, ...mains.filter((i) => i < at));
    return l >= 0 && l > m;
  };
  // tissu principal lu en entier ; une doublure lue seule ne suffit pas tant que le tissu principal
  // (pourcentages placés avant la mention « doublure ») reste incomplet
  const main = exact.find((blk) => !inLining(blk.at));
  const mainPending = linings.length > 0 && pairs.some((p) => p.at < linings[0]);
  const read = main ?? (mainPending ? undefined : exact[0]);
  const guess = read ? null : corrected(pairs.filter((p) => !inLining(p.at)));
  const first = read ?? guess ?? undefined;
  return {
    seen: pairs.some((p) => p.pct !== null || p.signs !== ""),
    complete: Boolean(first),
    preview: first ? previewOf(first.parts) : null,
    parts: first?.parts ?? null,
    sure: Boolean(read),
    partial: pairs.filter((p) => p.pct !== null && p.pct > 0 && p.pct <= 100 && !inLining(p.at)).map((p) => ({ pct: p.pct!, name: p.name })),
  };
}

/** Images gardées en mémoire et nombre de lectures identiques demandées pour croire un pourcentage. */
const MEMORY = 8;
const VOTES = 2;

/**
 * Recoupe les images successives : une étiquette longue ou qui bouge est rarement lue en entier d'un seul coup.
 * Chaque pourcentage doit avoir été lu au moins deux fois, et l'ensemble faire exactement 100 %.
 */
export function compositionMemory() {
  let frames: Part[][] = [];
  let guesses: string[] = [];
  return {
    clear() {
      frames = [];
      guesses = [];
    },
    /** Composition corrigée : vraie seulement si une autre image récente a donné exactement la même. */
    twice(parts: Part[]): boolean {
      const key = parts.map((p) => `${p.name}|${p.pct}`).sort().join();
      const known = guesses.includes(key);
      guesses = [...guesses, key].slice(-MEMORY);
      return known;
    },
    add(partial: Part[]): Part[] | null {
      // plus rien à lire : on a peut-être changé d'étiquette, les anciennes images s'effacent peu à peu
      if (partial.length === 0) {
        frames = frames.slice(1);
        return null;
      }
      frames = [...frames, partial].slice(-MEMORY);
      const votes = new Map<string, Map<number, number>>();
      const order: string[] = [];
      for (const frame of frames) {
        for (const key of new Set(frame.map((p) => `${p.name}|${p.pct}`))) {
          const [name, pct] = key.split("|");
          if (!votes.has(name)) {
            votes.set(name, new Map());
            order.push(name);
          }
          const v = votes.get(name)!;
          v.set(Number(pct), (v.get(Number(pct)) ?? 0) + 1);
        }
      }
      const parts: Part[] = [];
      for (const name of order) {
        const [first, second] = [...votes.get(name)!].sort((x, y) => y[1] - x[1]);
        // une matière vue une seule fois est sans doute une erreur ; deux valeurs à égalité : on attend
        if (first[1] < VOTES) continue;
        if (second && second[1] === first[1]) return null;
        parts.push({ pct: first[0], name });
      }
      return parts.length > 0 && parts.reduce((n, p) => n + p.pct, 0) === 100 ? parts.sort((x, y) => y.pct - x.pct) : null;
    },
  };
}

export const compositionPreview = previewOf;

const FRENCH: Record<string, string> = {
  cotton: "coton", elastane: "élasthanne", linen: "lin", wool: "laine", acrylic: "acrylique", hemp: "chanvre", polypropylene: "polypropylène",
  silk: "soie", cashmere: "cachemire", leather: "cuir", "organic cotton": "coton bio", "recycled wool": "laine recyclée",
};

/** Composition affichée pendant la lecture, en français comme sur la fiche : « 95 % coton, 5 % élasthanne ». */
export function compositionLabel(parts: Part[]): string {
  const name = (n: string) => FRENCH[n] ?? (n.startsWith("recycled ") ? `${FRENCH[n.slice(9)] ?? n.slice(9)} recyclé` : n);
  return parts.map((p) => `${String(p.pct).replace(".", ",")} % ${name(p.name)}`).join(", ");
}

/** Pays de fabrication les plus courants des étiquettes (noms anglais, sans accents), compris par le serveur. */
const MAKERS = "china bangladesh turkey india pakistan vietnam cambodia tunisia morocco egypt indonesia myanmar portugal spain italy france romania bulgaria poland thailand madagascar ethiopia jordan mauritius".split(" ");
const MADE_IN = /\bmade\s*[il1][nhm]\s*:?\s*([^\n]{4,24})/gi;
const OTHER_ORIGIN = /\b(?:fabrique (?:en|au|aux)|confectionne (?:en|au)|fabricado (?:en|no|na)|hecho en|producido en|prodotto in|fabbricato in|hergestellt in|gemaakt in)\s+[a-z]{4,}/;

/**
 * Pays de fabrication lu sur l'image, en anglais. « MADE IN CI{INA » : sur une étiquette usée, une lettre est souvent
 * coupée ; le nom est corrigé seulement s'il ne ressemble qu'à un seul pays de la liste, à une lettre près (deux pour
 * un nom long). null si rien de sûr.
 */
export function madeIn(raw: string): string | null {
  const chinese = isChinese(raw) ? chineseOrigin(raw) : null;
  if (chinese) return chinese;
  // « TÜRK MALI », « Türkiye'de üretilmiştir »
  if (/turk mal[iı]|turkiye.{0,3}de uretil/.test(normalize(raw))) return "turkey";
  for (const m of raw.matchAll(MADE_IN)) {
    const read = normalize(m[1]).replace(/[^a-z]/g, "");
    const exact = MAKERS.find((c) => read.startsWith(c));
    if (exact) return exact;
    // barre du H effacée : « CIIINA »
    const split = MAKERS.find((c) => read.replace("ii", "h").startsWith(c));
    if (split) return split;
    const close = MAKERS.filter((c) => {
      const max = c.length >= 8 ? 2 : 1;
      // un signe en trop ou en moins : la longueur lue peut varier d'autant
      return [0, -1, 1].some((d) => distance(read.slice(0, c.length + d), c, max) <= max);
    });
    if (close.length === 1) return close[0];
  }
  return null;
}

/** Une mention d'origine est lisible (dans une autre langue, le serveur la comprend) : inutile d'attendre une autre image. */
export function originSeen(raw: string): boolean {
  return madeIn(raw) !== null || OTHER_ORIGIN.test(normalize(raw));
}

/**
 * Texte envoyé au serveur : la composition vérifiée d'abord (il retient le premier bloc de 100 %), le pays, puis le
 * texte brut, où il cherche le pays s'il manque. Du plus petit pourcentage au plus grand : « 1 % élasthanne,
 * 99 % coton » fait bien 100 %. `country` : pays déjà lu sur une image précédente.
 */
export function textForServer(parts: Part[], raw: string, country: string | null = null): string {
  const composition = [...parts].sort((x, y) => x.pct - y.pct).map((p) => `${p.pct}% ${p.name}`).join("\n");
  const made = madeIn(raw) ?? country;
  return `${composition}\n\n${made ? `made in ${made}\n\n` : ""}${raw}`;
}

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Lignes de l'étiquette utiles (pourcentage ou matière) et cadre qui les entoure ; null si aucune. */
export function labelLines(lines: ReadonlyArray<{ text: string; bbox: Rect }>): Rect | null {
  let box: Rect | null = null;
  for (const line of lines) {
    const t = normalize(fixOcr(line.text));
    const chinese = isChinese(line.text) && (tokensOf(line.text, latinWords).some((x) => x.kind === "material") || chineseOrigin(line.text) !== null);
    if (!chinese && !/\d\s*%/.test(t) && !materialIn(t) && !/made in|fabrique|hecho en|origin/.test(t)) continue;
    const b = line.bbox;
    box = box ? { x0: Math.min(box.x0, b.x0), y0: Math.min(box.y0, b.y0), x1: Math.max(box.x1, b.x1), y1: Math.max(box.y1, b.y1) } : { ...b };
  }
  return box;
}
