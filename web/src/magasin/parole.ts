// Ce que l'avatar comprend et ce qu'il répond. Tout se passe dans le navigateur, avec des règles écrites ici : pas d'IA,
// pas de serveur. Il ne dit que des choses vraies : notes et points des 42 vêtements, et la méthode de VeriTrace.
import { direLesNoms } from "../guide/noms.ts";
import { gain } from "../lib/gain.ts";
import type { Grade } from "../lib/types";
import { demandeAllure, type Demande } from "./allure.ts";
import { TYPES, type Article } from "./articles.ts";

export type Main = "D" | "G";
export type Geste = "expliquer" | "oui" | "non" | "hausser" | "saluer" | "reflechir";
export type Ordre =
  | { fais: "rayon"; type: string }
  | { fais: "aller"; ean: string }
  | { fais: "prendre"; ean: string }
  | { fais: "poser"; ean: string }
  | { fais: "montrer" }
  | { fais: "regarder" }
  | { fais: "pas"; sens: "avant" | "arriere" | "gauche" | "droite" }
  | { fais: "entree" }
  | { fais: "stop" };

export interface Contexte {
  articles: Article[];
  mains: { D: string | null; G: string | null };
  /** rayon où il se trouve */
  rayon: string | null;
  /** vêtement dont l'étiquette est ouverte */
  proche: string | null;
  /** dernier vêtement dont on a parlé */
  sujet: string | null;
  /** ce qu'il vient de proposer : « oui » le fait */
  attente: Ordre[] | null;
}
export interface Reponse {
  /** dit tout de suite */
  texte: string;
  geste?: Geste;
  ordres: Ordre[];
  /** dit une fois les ordres faits */
  apres?: string;
  sujet?: string;
  attente?: Ordre[];
  /** false : il n'a pas compris */
  compris?: boolean;
  /** la phrase nomme une marque du magasin */
  marque?: boolean;
  /** il change d'allure : le panneau s'ouvre */
  allure?: Demande;
}

const FEMININ = /^(Chemise|Robe|Veste)$/;
const nombre = (n: number) => Math.round(n).toLocaleString("fr-FR");
const kilos = (n: number) => (n < 10 ? n.toFixed(1).replace(".", ",").replace(",0", "") : nombre(n));
const pluriel = (type: string) => `${type === "T-shirt" ? type : type.toLowerCase()}s`;
const nom = (type: string) => (type === "T-shirt" ? type : type.toLowerCase());
/** « le T-shirt Lagoped », « la robe Maje » */
export const leVetement = (a: Article) => `${FEMININ.test(a.category) ? "la" : "le"} ${nom(a.category)} ${a.marque}`;
const majuscule = (t: string) => t[0].toUpperCase() + t.slice(1);
const accord = (a: Article, m: string, f: string) => (FEMININ.test(a.category) ? f : m);

/** Minuscules, sans accents ni ponctuation, une seule espace entre les mots. */
export function simplifier(t: string): string {
  return ` ${t
    .toLowerCase()
    .replace(/œ/g, "oe")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
}

// ── de quel vêtement parle-t-on ? ───────────────────────────────────────────────────────────────────────────────────
const MOTS_TYPES: [RegExp, string][] = [
  [/ (t|tee|ti|tea) ?shirts? | tishirts? | teeshirts? | maillots? /, "T-shirt"],
  [/ chemis(e|es|ier|iers) | blouses? /, "Chemise"],
  [/ pulls? | pullovers? | pull overs? | sweats? | sweat shirts? | tricots? | poules? /, "Pull"],
  [/ jeans? | jins? | djins? | djinns? | gins? | denims? /, "Jean"],
  [/ pantalons? | chinos? /, "Pantalon"],
  [/ robes? | jupes? /, "Robe"],
  [/ vestes? | manteaux? | blousons? | parkas? /, "Veste"],
];
export const typeDans = (p: string): string | null => MOTS_TYPES.find(([r]) => r.test(p))?.[1] ?? null;

/** Ce que la reconnaissance vocale écrit parfois à la place d'une marque. */
const SONS: Record<string, string> = {
  "la gopede": "Lagoped", "la gopeds": "Lagoped", "lago ped": "Lagoped", "l agoped": "Lagoped", "levi": "Levi's", "levis": "Levi's", "les vis": "Levi's", "qui habite": "Kiabi", "kia bi": "Kiabi", "kiaby": "Kiabi",
  "cash cash": "Cache-Cache", "cache cash": "Cache-Cache", "superdrey": "Superdry", "super dry": "Superdry", "super drive": "Superdry", "mille quatre vingt trois": "1083", "10 83": "1083", "atelier tufferie": "Atelier Tuffery", "tuffery": "Atelier Tuffery", "tufferie": "Atelier Tuffery",
  "monsieur marvis": "MR MARVIS", "mister marvis": "MR MARVIS", "lagerfeld": "Karl Lagerfeld", "le meilleur le mahieu": "Maison Lemahieu", "le mahieu": "Maison Lemahieu", "lemahieu": "Maison Lemahieu", "la hall": "La Halle", "la al": "La Halle", "bila bong": "Billabong", "lum": "Loom", "loum": "Loom", "gemo": "Gémo", "j aimo": "Gémo", "bono beau": "Bonobo", "bonobos": "Bonobo",
  "sessun": "Sessùn", "cessun": "Sessùn", "nobody": "Nobody's Child", "carole": "Caroll", "carol": "Caroll", "pim ki": "Pimkie", "pimki": "Pimkie", "promo d": "Promod", "maj": "Maje", "rouvres": "Rouvre", "breal": "Bréal", "texte": "Tex", "american vintage": "American Vintage", "jule": "Jules",
};
function distance(a: string, b: string): number {
  let ligne = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const suite = [i];
    for (let j = 1; j <= b.length; j++) suite[j] = Math.min(ligne[j] + 1, suite[j - 1] + 1, ligne[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    ligne = suite;
  }
  return ligne[b.length];
}
export function marqueDans(p: string, marques: string[]): string | null {
  for (const m of [...marques].sort((a, b) => b.length - a.length)) if (p.includes(simplifier(m))) return m;
  for (const [son, m] of Object.entries(SONS)) if (p.includes(` ${son} `) && marques.includes(m)) return m;
  // une lettre de travers sur un mot assez long
  const mots = p.trim().split(" ");
  for (const m of marques) {
    const cible = simplifier(m).trim();
    if (cible.length < 5) continue;
    const n = cible.split(" ").length;
    for (let i = 0; i + n <= mots.length; i++) if (distance(mots.slice(i, i + n).join(" "), cible) <= (cible.length > 7 ? 2 : 1)) return m;
  }
  return null;
}

const COULEURS: [RegExp, RegExp][] = [
  [/ rouges? | bordeaux /, /garance/],
  [/ bleue?s? | marine /, /indigo|brut|delave|marine|pastel/],
  [/ jaunes? | moutarde | dores? /, /gaude/],
  [/ verte?s? | kaki /, /sauge/],
  [/ grise?s? /, /gris/],
  [/ noire?s? /, /noir/],
  [/ blanc | blancs | blanches? | beiges? | ecrus? /, /blanc|ecru/],
  [/ marrons? | brune?s? /, /noix/],
];
const RANGS: [RegExp, number][] = [[/ premiere?s? | tout a gauche | plus a gauche | numero (1|un) /, 0], [/ deuxiemes? | seconde? | 2e | numero (2|deux) /, 1], [/ troisiemes? | 3e | numero (3|trois) /, 2], [/ quatriemes? | 4e | numero (4|quatre) /, 3], [/ cinquiemes? | 5e | numero (5|cinq) /, 4], [/ sixiemes? | derniere?s? | tout a droite | plus a droite | 6e | numero (6|six) /, 5]];
const PIRE = / (pires?|plus mauvais|plus mauvaise|moins bons?|moins bonnes?|moins bien( notes?)?|moins bien notees?|moins ecolos?|moins ecologiques?|plus (polluante?s?|impactante?s?|sales?|mal notee?s?|d impact)|mal note(e|s|es)?) /;
const MIEUX = / (meilleure?s?|mieux( notee?s?)?|plus (ecolos?|ecologiques?|propres?|verte?s?|responsables?|durables?)|moins (polluante?s?|impactante?s?|sales?|d impact)|bien note(e|s|es)?) /;
const LETTRE = / (?:note|notee|notes|notees|classe|classee|lettre|grade|etiquette) ([abcde]) | un ([abce]) | une ([abcde]) /;
/** « décroche-le », « celui-ci », « ce vêtement » ; pas « décroche le gens », où un mot suit l'article */
const CELUI = / (celui|celle|ceux|ca|ce (vetement|modele|truc)|cet (article|habit)|(le|la|l|les)( s il (te|vous) plait| maintenant| aussi| alors| svp| stp)? $)/;

interface Choix {
  type: string | null;
  marque: string | null;
  articles: Article[];
  /** la phrase désigne un vêtement précis, pas tout un rayon */
  precis: boolean;
  superlatif: "mieux" | "pire" | null;
}
/** Les vêtements désignés par la phrase, du plus au moins pertinent. */
export function designer(p: string, c: Contexte, exclure: (string | null)[] = []): Choix {
  const marques = [...new Set(c.articles.map((a) => a.marque))];
  const marque = marqueDans(p, marques);
  const type = typeDans(p);
  const lettre = LETTRE.exec(p);
  const note = (lettre?.[1] ?? lettre?.[2] ?? lettre?.[3])?.toUpperCase() as Grade | undefined;
  const couleur = COULEURS.find(([r]) => r.test(p))?.[1];
  const rang = RANGS.find(([r]) => r.test(p))?.[1];
  // « le moins bon » avant « bon » ; « moins polluant » n'est pas « polluant »
  const superlatif = PIRE.test(p) && !/ moins (polluant|impactant|sale)/.test(p) ? "pire" : MIEUX.test(p) ? "mieux" : null;
  const vus = new Set(exclure.filter(Boolean));
  let liste = c.articles.filter((a) => !vus.has(a.ean));
  // sans type, on reste dans le rayon où il est, sauf si une marque ou « magasin » élargit la question
  const partout = / magasin | partout | de tous | du monde /.test(p);
  const zone = type ?? (marque || partout ? null : c.rayon);
  if (zone) liste = liste.filter((a) => a.category === zone);
  const precis = !!marque || !!note || !!couleur || rang !== undefined || !!superlatif;
  if (marque) {
    const ici = liste.filter((a) => a.marque === marque);
    liste = ici.length ? ici.sort((a, b) => Number(b.category === c.rayon) - Number(a.category === c.rayon)) : [];
  }
  if (note) liste = liste.filter((a) => a.grade === note);
  if (couleur) liste = liste.filter((a) => couleur.test(a.photo));
  if (superlatif) liste = [...liste].sort((a, b) => (superlatif === "mieux" ? a.eco_cost - b.eco_cost : b.eco_cost - a.eco_cost));
  if (rang !== undefined && zone) liste = [c.articles.filter((a) => a.category === zone)[rang]].filter(Boolean);
  return { type, marque, articles: liste, precis, superlatif };
}

// ── ce qu'il dit ────────────────────────────────────────────────────────────────────────────────────────────────────
const PLACE: Record<Grade, string> = {
  A: "parmi les 10 % les moins impactants de son type",
  B: "mieux que la plupart des vêtements de son type",
  C: "dans la moyenne de son type",
  D: "plus impactant que la moyenne de son type",
  E: "parmi les 20 % les plus impactants de son type",
};
const chiffres = (a: Article) => `note ${a.grade}, ${nombre(a.eco_cost)} points${a.climate_kg ? `, environ ${kilos(a.climate_kg)} kg de CO₂` : ""}`;

export function comparaison(x: Article, y: Article): string {
  if (x.category !== y.category) return `Là, je tiens ${leVetement(x)} et ${leVetement(y)}. Pour bien comparer, il faut deux vêtements du même type.`;
  const [mieux, moins] = [x, y].sort((a, b) => a.eco_cost - b.eco_cost);
  const g = gain(moins, mieux);
  if (!g) return `${majuscule(leVetement(x))} et ${leVetement(y)} ont presque le même impact.`;
  return `Avec ${leVetement(mieux)}, tu as ${g.pourcent} % d'impact en moins qu'avec ${leVetement(moins)}${g.kg !== null ? `. Ça fait environ ${kilos(g.kg)} kg de CO₂ en moins` : ""}.`;
}

const VERITRACE = "VeriTrace est une application gratuite et sans compte. Tu scannes l'étiquette d'un vêtement et tu vois son vrai impact, noté de A à E, avec de meilleures alternatives.";
const AIDE = "Tu peux me dire : emmène-moi aux jeans, décroche le T-shirt le mieux noté, compare avec le moins bon, pourquoi cette note, ou repose tout.";

export const estOui = (t: string) => /^ (oui|ouais|ok|okay|d accord|vas y|allez|bien sur|volontiers|je veux bien|s il te plait|carrement|yes|pourquoi pas|exact|exactement|c est ca|voila) /.test(simplifier(t));
export const estNon = (t: string) => /^ (non|nan|pas la peine|laisse tomber|ca ira|pas du tout) /.test(simplifier(t)) && simplifier(t).trim().split(" ").length <= 4;

export function repondre(phrase: string, c: Contexte): Reponse {
  const r = reagir(phrase, c);
  if (r.allure) return r;
  return { ...r, marque: !!designer(simplifier(phrase), c).marque };
}
function reagir(phrase: string, c: Contexte): Reponse {
  const p = simplifier(phrase);
  const dit = (r: RegExp) => r.test(p);
  const trouver = (ean: string | null) => c.articles.find((a) => a.ean === ean) ?? null;
  const [droite, gauche] = [trouver(c.mains.D), trouver(c.mains.G)];
  const tenus = [droite, gauche].filter((a): a is Article => !!a);
  const parler = (texte: string, geste: Geste = "expliquer", plus: Partial<Reponse> = {}): Reponse => ({ texte, geste, ordres: [{ fais: "regarder" }], ...plus });
  const allure = demandeAllure(p);
  if (allure) return { texte: Object.keys(allure.change).length ? "Voilà, c'est fait ! Choisis le reste si tu veux." : allure.page === "visage" ? "D'accord. Choisis-moi homme ou femme, puis le visage : peau, coiffure, lunettes." : "D'accord, je me change. Choisis ma tenue et ses couleurs.", geste: "oui", ordres: [], allure };
  const choix = designer(p, c, c.mains.D || c.mains.G ? [c.mains.D, c.mains.G] : []);

  // ── prendre un vêtement, en libérant une main s'il le faut
  const prendre = (a: Article, suite?: { avec?: Article }): Reponse => {
    if (tenus.some((t) => t.ean === a.ean)) return parler(`Je ${accord(a, "le", "la")} tiens déjà : ${chiffres(a)}.`, "oui", { ordres: [{ fais: "montrer" }], sujet: a.ean });
    const ordres: Ordre[] = [];
    let avant = "";
    let reste = tenus;
    if (tenus.length === 2) {
      const libre = tenus.find((t) => t.category !== a.category && t !== suite?.avec) ?? tenus.find((t) => t !== suite?.avec)!;
      ordres.push({ fais: "poser", ean: libre.ean });
      avant = `Je raccroche d'abord ${leVetement(libre)}, puis je`;
      reste = tenus.filter((t) => t !== libre);
    }
    ordres.push({ fais: "prendre", ean: a.ean }, { fais: "montrer" });
    const autre = reste.find((t) => t.category === a.category);
    let apres = `Voilà ${leVetement(a)} : ${chiffres(a)}.`;
    let attente: Ordre[] | undefined;
    if (autre) apres += ` ${comparaison(autre, a)}`;
    else if (a.grade === "D" || a.grade === "E") {
      const mieux = c.articles.filter((x) => x.category === a.category).sort((x, y) => x.eco_cost - y.eco_cost)[0];
      apres += ` Il existe bien mieux. Tu veux que je décroche ${leVetement(mieux)} pour comparer ?`;
      attente = [{ fais: "prendre", ean: mieux.ean }, { fais: "montrer" }];
    }
    const direct = dit(/ (quel|quelle|c est quoi|lequel|laquelle) /) ? `C'est ${leVetement(a)}. Je te ${accord(a, "le", "la")} décroche.` : `D'accord, je te décroche ${leVetement(a)}.`;
    return { texte: avant ? `${avant} te décroche ${leVetement(a)}.` : direct, geste: "oui", ordres, apres, sujet: a.ean, attente };
  };
  const poser = (liste: Article[]): Reponse => ({
    texte: liste.length > 1 ? "Je raccroche les deux à leur place." : `Je raccroche ${leVetement(liste[0])} à sa place.`,
    geste: "oui", ordres: [...liste.map((a): Ordre => ({ fais: "poser", ean: a.ean })), { fais: "regarder" }], apres: liste.length > 1 ? "Voilà, tout est rangé." : "Voilà, c'est rangé.",
  });
  const comparer = (x: Article, y: Article): Reponse => {
    const ordres: Ordre[] = [];
    tenus.filter((t) => t !== x && t !== y).forEach((t) => ordres.push({ fais: "poser", ean: t.ean }));
    [x, y].filter((a) => !tenus.includes(a)).forEach((a) => ordres.push({ fais: "prendre", ean: a.ean }));
    const pret = ordres.length === 0;
    ordres.push({ fais: "montrer" });
    const pire = pret && dit(/ (pollue le plus|plus polluant|pire|moins bon|moins bien) /) ? `${majuscule(leVetement(x.eco_cost > y.eco_cost ? x : y))}. ` : "";
    const manquants = [x, y].filter((a) => !tenus.includes(a));
    return pret ? parler(pire + comparaison(x, y), "expliquer", { ordres }) : { texte: manquants.length === 1 ? `Je vais chercher ${leVetement(manquants[0])} pour comparer.` : `Je décroche ${leVetement(x)} et ${leVetement(y)} pour comparer.`, geste: "oui", ordres, apres: comparaison(x, y), sujet: [x, y].sort((a, b) => a.eco_cost - b.eco_cost)[0].ean };
  };

  // ── oui / non à ce qu'il vient de proposer
  if (c.attente && estOui(phrase) && !choix.precis && !choix.type) {
    const o = c.attente.find((x): x is { fais: "prendre"; ean: string } => x.fais === "prendre");
    const a = o && trouver(o.ean);
    if (a) return prendre(a);
    return { texte: "C'est parti.", geste: "oui", ordres: c.attente };
  }
  if (estNon(phrase)) return parler("Pas de souci. Dis-moi ce que tu veux voir.", "oui");

  // ── devant un public
  if (dit(/ (dis|dire|dites) (bonjour|salut|coucou) /) || dit(/ salue /)) return parler("Bonjour à toutes et à tous, et bienvenue au magasin VeriTrace !", "saluer");
  if (dit(/ (qui t a (cree|fait|fabrique|programme|invente)|ton createur|tes createurs) /)) return parler("Je viens du projet VeriTrace, mené par six étudiants de HESTIM, à Casablanca.");
  if (dit(/ (presente|explique|resume|parle) .*(projet|application|appli) /) || dit(/ (a quoi (sert|ca sert)|c est quoi (cette|l|le|ce) (application|appli|projet|principe|but)) /)) return parler(VERITRACE);
  if (dit(/ (note|lettre|notes|lettres|difference) .* a .* e / ) || dit(/ (veut dire|signifie|c est quoi|correspond) .*(la )?(note|lettre) ([abcde]) /)) {
    const g = / (?:note|lettre) ([abcde]) /.exec(p)?.[1]?.toUpperCase() as Grade | undefined;
    const sens = (x: Grade) => `${x}, c'est ${PLACE[x].replace("de son type", "de leur type").replace("un vêtement ", "")}`;
    return parler(g && !/ e /.test(p.split(" a ")[1] ?? "") ? `La note ${sens(g)}, à poids égal.` : `La note ${sens("A")}. La note ${sens("E")}. Toujours à poids égal.`);
  }

  // ── ordres courts
  if (dit(/ (stop|arrete|arrete toi|attends|ne bouge plus|bouge plus|halte|pause) /) && !choix.type) return { texte: "Je m'arrête.", geste: "oui", ordres: [{ fais: "stop" }, { fais: "regarder" }] };
  if (dit(/ (compar\w*|difference|ecart|versus|vs) /) || dit(/ (lequel|laquelle) (est|des deux|pollue|choisir|vaut)/) && tenus.length === 2) {
    if (tenus.length === 2 && !choix.marque && !choix.type && (!choix.precis || dit(/ (lequel|laquelle) /))) return comparer(tenus[0], tenus[1]);
    const type = choix.type ?? tenus[0]?.category ?? c.rayon;
    const duRayon = c.articles.filter((a) => a.category === type).sort((a, b) => a.eco_cost - b.eco_cost);
    // « compare le meilleur et le pire », « compare Levi's et Kiabi »
    if (type && dit(MIEUX) && dit(PIRE)) return comparer(duRayon[0], duRayon[duRayon.length - 1]);
    if (choix.type && tenus.length && !tenus.some((t) => t.category === choix.type)) return parler(`Je tiens ${leVetement(tenus[0])}. Pour bien comparer, il faut deux vêtements du même type.`, "non");
    const nommes = duRayon.filter((a) => p.includes(simplifier(a.marque)));
    if (nommes.length >= 2) return comparer(nommes[0], nommes[1]);
    if (tenus.length === 1 || (tenus.length === 2 && choix.precis)) {
      const base = tenus.find((t) => t.category === type) ?? tenus[0];
      const autres = c.articles.filter((a) => a.category === base.category && a !== base);
      const autre = choix.precis && choix.articles.some((a) => a.category === base.category) ? choix.articles.find((a) => a.category === base.category)! : [...autres].sort((a, b) => Math.abs(b.eco_cost - base.eco_cost) - Math.abs(a.eco_cost - base.eco_cost))[0];
      return comparer(base, autre);
    }
    if (type) return comparer(duRayon[0], duRayon[duRayon.length - 1]);
    return parler("Je compare quel type de vêtement ? Par exemple : compare le meilleur et le pire jean.", "reflechir");
  }
  if (dit(/ (repose\w*|raccroche\w*|accroche\w*|remet\w*|range\w*|lache\w*|pose\w*|rends|rend|enleve) /) && !dit(/ (questions?|suppose\w*) /)) {
    if (!tenus.length) return parler("Je n'ai rien dans les mains.", "non");
    if (tenus.length === 1 || dit(/ (tout|tous|toutes|les deux|les) /)) return poser(tenus);
    const teinte = COULEURS.find(([x]) => x.test(p))?.[1];
    const vise = tenus.filter((t) => (choix.marque ? t.marque === choix.marque : teinte ? teinte.test(t.photo) : choix.type ? t.category === choix.type : false));
    if (vise.length) return poser(vise.slice(0, 1));
    const tri = [...tenus].sort((a, b) => a.eco_cost - b.eco_cost);
    if (choix.superlatif) return poser([choix.superlatif === "mieux" ? tri[0] : tri[1]]);
    if (dit(/ (droite) /)) return poser([droite!]);
    if (dit(/ (gauche) /)) return poser([gauche!]);
    return poser(tenus);
  }

  // ── questions sur un vêtement
  const vise = (): Article | null => {
    if ((choix.precis || (choix.type && !tenus.length)) && choix.articles.length) return choix.articles[0];
    if (tenus.length === 1) return tenus[0];
    return trouver(c.sujet) ?? trouver(c.proche) ?? tenus[0] ?? null;
  };
  const demande = dit(/ (prends?|prendre|prenez|decroche\w*|attrape\w*|donne\w*|sors|sort|apporte\w*|ramene\w*|passe moi|je veux|je voudrais|j aimerais|montre\w*|fais voir|voir|cherche\w*|trouve\w*) /);
  if (dit(/ pourquoi /) && !dit(/ (croire|confiance) /) || dit(/ (justifie|explique\w*) .*note /)) {
    const a = vise();
    if (dit(/ (cher|chere|prix) /)) return parler("Je ne connais pas les prix. Moi, je te dis l'impact.", "hausser");
    if (tenus.length === 2 && !choix.precis && !choix.type) return parler(`À poids égal, ${tenus.map((t) => `${leVetement(t)} est ${PLACE[t.grade]} : note ${t.grade}`).join(". ").replace(/\. l([ea]) /, ". L$1 ")}.`, "expliquer", { ordres: [{ fais: "montrer" }] });
    if (a) return parler(`${majuscule(leVetement(a))} a ${nombre(a.eco_cost)} points. À poids égal, ${accord(a, "il", "elle")} est ${PLACE[a.grade]} : d'où la note ${a.grade}.`, "expliquer", { sujet: a.ean });
    return parler("Montre-moi un vêtement et je t'explique sa note.", "reflechir");
  }
  if (dit(/ (prix|cout?e?|combien ca coute|combien il coute|combien elle coute|cher|chere|euros?|dirhams?) /) && !dit(/ (cout environnemental|points?|impact) /)) return parler("Je ne connais pas les prix. Moi, je te dis l'impact sur la planète.", "hausser");
  if (dit(/ (qui es tu|t es qui|tu es qui|comment tu t appelles|ton nom|tu t appelles comment|presente toi|c est qui) /)) return parler("Je suis ton guide dans le magasin VeriTrace. Je décroche les vêtements, je lis leur note et je les compare pour toi.", "saluer");
  if (dit(/ (que sais tu faire|tu sais faire quoi|qu est ce que tu (sais|peux) faire|tu peux faire quoi|aide moi|aide|comment ca marche|comment on fait|quoi te dire|que dire) /)) return parler(AIDE);
  if (dit(/ (greenwashing|green washing|blanchiment|ecoblanchiment) /)) return parler("Le greenwashing, c'est quand une marque se dit écologique sans le prouver. Ici, la note vient d'une méthode officielle, pas de la publicité.");
  if (dit(/ (caisse|payer mes|sortie du magasin) /)) return parler("Il n'y a pas de caisse ici : VeriTrace ne vend rien. Je suis là pour t'aider à choisir.", "non");
  if (dit(/ (matieres?|tissus?|coton|polyester|composition|compose\w*|lavage|taille|tailles|pays|fabrique ou|made in|ou (est|sont) fabrique\w*) /) && !demande) return parler("Ça, je ne l'ai pas. Je connais la note, les points et le CO₂ de chaque vêtement.", "hausser");
  if (dit(/ (danse\w*|chante\w*|blague|saute\w*) /)) return parler("Ça, je ne sais pas faire. Mais je sais te trouver le jean qui pollue le moins.", "hausser");
  if (dit(/ (croire|confiance|ecobalyse|methode|calcule\w*|calcul|d ou vien\w*|source|sources|fiable|donnees|registre|officiel\w*) /)) return parler("Le coût environnemental est calculé avec Ecobalyse, la méthode officielle française, et déclaré par la marque au registre officiel. VeriTrace le compare, à poids égal, aux vêtements du même type, et ça donne la note de A à E.");
  if (dit(/ (paye|payer|payent|paient|sponsor\w*|partenaires?|publicite) /)) return parler("Aucune marque ne paie pour être ici, et aucune ne peut acheter sa note.", "non");
  if (dit(/ (c est quoi|que veut dire|ca veut dire quoi|que signifie\w*|qu est ce que c est) .*points? /) || dit(/ les points (c est quoi|ca veut dire)/)) return parler("Les points, c'est le coût environnemental du vêtement. Plus il y en a, plus il pèse sur la planète.");
  if (dit(/ (veritrace|veri trace|verite trace|very trace) /) && !demande) return parler(VERITRACE);
  if (dit(/ (gratuit|gratuite|gratuitement) /)) return parler("Oui, VeriTrace est gratuit et sans compte.", "oui");
  if (dit(/ (photos?|vraie? photo|ressemble) /)) return parler("Les photos montrent le bon type de vêtement, pas l'article exact. Les notes et les points, eux, sont les vrais.");
  if (dit(/ combien (de|d) (vetements?|articles?|rayons?|habits?) /)) return parler(`Il y a ${c.articles.length} vêtements dans ${TYPES.length} rayons : ${TYPES.map((t) => pluriel(t)).join(", ")}.`);
  if (!demande && dit(/ (co2|c o 2|carbone|gaz carbonique|climat|rechauffement) /)) {
    const a = vise();
    if (a) return parler(`${majuscule(leVetement(a))} : environ ${kilos(a.climate_kg)} kg de CO₂.`, "expliquer", { sujet: a.ean });
  }
  if (!demande && dit(/ (il|elle|ca|c|celui la|celle la) est (vraiment )?(bien|bon|bonne|ecolo|ecologique|propre|polluante?) /) && !choix.precis) {
    const a = vise();
    if (a) return parler(`${majuscule(leVetement(a))} : ${chiffres(a)}. ${accord(a, "Il", "Elle")} est ${PLACE[a.grade]}.`, a.grade <= "B" ? "oui" : a.grade >= "D" ? "non" : "expliquer", { sujet: a.ean });
  }
  if (dit(/ notee? combien /) || !demande && dit(/ (quelle|quel|combien|c est quoi|dis moi|donne moi) .*(note|points?|impact|score|pollue\w*) /) || (!demande && dit(/ (sa note|son impact|il pollue|elle pollue|ca pollue|est ce que .* pollue\w*) /))) {
    if (tenus.length === 2 && !choix.precis && !choix.type) return parler(`${majuscule(leVetement(tenus[0]))} : ${chiffres(tenus[0])}. ${majuscule(leVetement(tenus[1]))} : ${chiffres(tenus[1])}.`, "expliquer", { ordres: [{ fais: "montrer" }] });
    const a = vise();
    if (a) return parler(`${majuscule(leVetement(a))} : ${chiffres(a)}.`, "expliquer", { sujet: a.ean });
  }
  if (dit(/ (conseil\w*|recommande\w*|propose\w*|suggere\w*|lequel|laquelle|que choisir|choisir|choisirais|preferes?|acheter) /)) {
    if (tenus.length === 2 && tenus[0].category === tenus[1].category && !choix.type) return comparer(tenus[0], tenus[1]);
    const type = choix.type ?? tenus[0]?.category ?? c.rayon;
    if (!type) return parler("Tu cherches quoi ? Un T-shirt, une chemise, un pull, un jean, un pantalon, une robe ou une veste ?", "reflechir");
    const a = c.articles.filter((x) => x.category === type).sort((x, y) => x.eco_cost - y.eco_cost)[0];
    if (tenus.includes(a)) return parler(`Garde ${leVetement(a)} : c'est ${accord(a, "le mieux noté", "la mieux notée")} du rayon.`, "oui", { ordres: [{ fais: "montrer" }], sujet: a.ean });
    const r = prendre(a);
    return { ...r, texte: `Je te conseille ${leVetement(a)} : c'est ${accord(a, "le mieux noté", "la mieux notée")} du rayon. Je te ${accord(a, "le", "la")} décroche.` };
  }

  // ── aller et prendre
  if (dit(/ (deux|2) /) && choix.type && demande && !choix.precis && tenus.length === 0) {
    const l = c.articles.filter((a) => a.category === choix.type).sort((a, b) => a.eco_cost - b.eco_cost);
    return comparer(l[0], l[l.length - 1]);
  }
  const suivant = dit(/ (a cote|suivante?|un autre|une autre|prochaine?|encore un|encore une) /) ? 1 : dit(/ precedente? /) ? -1 : 0;
  if (suivant && !choix.precis) {
    const base = trouver(c.sujet) ?? tenus[0] ?? trouver(c.proche);
    const rayon = c.articles.filter((a) => a.category === (choix.type ?? base?.category ?? c.rayon));
    const i = base ? rayon.indexOf(base) : -1;
    const libres = rayon.filter((a) => !tenus.includes(a));
    const a = rayon.slice(suivant > 0 ? i + 1 : 0, suivant > 0 ? undefined : Math.max(0, i)).filter((x) => libres.includes(x)).at(suivant > 0 ? 0 : -1) ?? libres[0];
    if (a) return prendre(a);
  }
  if (choix.precis && choix.marque && !choix.articles.length) return parler(`${choix.marque} n'a pas de ${choix.type ? nom(choix.type) : "vêtement"} dans ce magasin.`, "non");
  if (choix.precis && !choix.articles.length && (choix.type || c.rayon)) return parler(`Je n'ai pas ça au rayon ${pluriel(choix.type ?? c.rayon!)}.`, "non");
  if (choix.marque && !demande && !choix.type && !choix.superlatif) {
    const l = c.articles.filter((a) => a.marque === choix.marque);
    if (dit(/ (que penses|tu penses quoi|ton avis|marque|bien) /)) return parler(`${choix.marque} : ${l.map((a) => `${nom(a.category)} noté${accord(a, "", "e")} ${a.grade}`).join(", ")}. Attention, une note vaut pour un article, pas pour toute la marque.`, "expliquer", { sujet: l[0].ean });
    return prendre(choix.articles[0]);
  }
  if (choix.precis && choix.articles.length) return prendre(choix.articles[0]);
  if (choix.type) {
    const l = c.articles.filter((a) => a.category === choix.type).sort((a, b) => a.eco_cost - b.eco_cost);
    // « prends un jean » : le mieux noté ; « montre-moi les jeans » : tout le rayon
    if (dit(/ (prends?|prendre|prenez|decroche\w*|attrape\w*|donne\w*|sors|sort|apporte\w*|passe moi) /) || dit(/ (je veux|je voudrais|j aimerais|montre\w*|cherche\w*|trouve\w*) (moi )?(un|une) /)) {
      const a = l.find((x) => !tenus.includes(x))!;
      const r = prendre(a);
      return { ...r, texte: tenus.length === 2 ? r.texte : `Je te décroche ${accord(a, "le mieux noté", "la mieux notée")} : ${leVetement(a)}.` };
    }
    const t = choix.type;
    return {
      texte: c.rayon === t ? `On y est : les ${pluriel(t)}.` : `D'accord, suis-moi aux ${pluriel(t)}.`, geste: "oui", ordres: [{ fais: "rayon", type: t }], sujet: l[0].ean,
      apres: `Voilà les ${pluriel(t)}, rangés de A à E. ${accord(l[0], "Le mieux noté", "La mieux notée")}, c'est ${leVetement(l[0])}, avec ${nombre(l[0].eco_cost)} points. Je te ${accord(l[0], "le", "la")} décroche ?`.replace("rangés", accord(l[0], "rangés", "rangées")),
      attente: [{ fais: "prendre", ean: l[0].ean }, { fais: "montrer" }],
    };
  }
  if (demande && dit(CELUI)) {
    const a = trouver(c.proche) ?? trouver(c.sujet);
    if (a) return prendre(a);
  }

  if (dit(/ (garde le|garde la|garde les|tiens le|tiens la) /) && tenus.length) return parler("D'accord, je garde ça en main.", "oui");
  if (dit(/ (connais|marques?|as tu|tu as|vous avez) /)) return parler(`Ici, j'ai ${c.articles.length} vêtements de ${new Set(c.articles.map((a) => a.marque)).size} marques, comme Loom, Levi's, Kiabi ou Superdry. Pour les autres, scanne l'étiquette avec l'application.`);

  // ── bouger
  if (dit(/ (entree|debut|depart) /)) return { texte: "Je retourne à l'entrée.", geste: "oui", ordres: [{ fais: "entree" }, { fais: "regarder" }] };
  if (dit(/ (au fond|le fond) /)) return { texte: "Je vais au fond, aux vestes.", geste: "oui", ordres: [{ fais: "rayon", type: "Veste" }] };
  if (dit(/ (regarde moi|amene toi|approche\w*|tourne toi|retourne toi|viens|reviens|ici|face a moi|montre toi) /)) return parler("Je suis là. Je t'écoute.", "oui");
  if (dit(/ (avance\w*|continue|tout droit|marche\w*) /)) return { texte: "J'avance.", geste: "oui", ordres: [{ fais: "pas", sens: "avant" }] };
  if (dit(/ (recule\w*|en arriere) /)) return { texte: "Je recule.", geste: "oui", ordres: [{ fais: "pas", sens: "arriere" }] };
  if (dit(/ a gauche /)) return { texte: "Je vais à gauche.", geste: "oui", ordres: [{ fais: "pas", sens: "gauche" }] };
  if (dit(/ a droite /)) return { texte: "Je vais à droite.", geste: "oui", ordres: [{ fais: "pas", sens: "droite" }] };

  // ── politesse
  if (dit(/ (au revoir|a bientot|bye|bonne (journee|soiree)|ciao|a plus) /)) return parler("À bientôt ! Et n'oublie pas : regarde la note avant d'acheter.", "saluer");
  if (dit(/ (merci|super|parfait|genial|bravo|excellent|bien joue|cool|top) /)) return parler("Avec plaisir ! Tu veux voir autre chose ?", "oui");
  if (dit(/ (ca va|comment vas tu|comment tu vas|tu vas bien|la forme) /)) return parler("Très bien, merci ! Qu'est-ce que je te montre ?", "oui");
  if (dit(/ (bonjour|bonsoir|salut|hello|coucou|hey|yo|wesh|salam) /)) return parler("Salut, et bienvenue ! Dis-moi ce que tu cherches : un jean, une robe, le T-shirt le mieux noté…", "saluer");
  return parler("Je n'ai pas compris. Essaie par exemple : emmène-moi aux jeans, ou décroche la robe la mieux notée.", "hausser", { compris: false });
}

/** Le texte tel que la voix doit le lire. */
export const pourVoix = (t: string) => direLesNoms(t).replace(/[\u00a0\u202f]/g, " ").replace(/(\d) (?=\d{3}\b)/g, "$1").replace(/CO₂/g, "C O 2").replace(/T-shirt/g, "tee-shirt").replace(/VeriTrace/g, "Véritrace").replace(/\bkg\b/g, "kilos");
