// À quoi ressemble le guide : ce qu'on peut choisir, ce qui est gardé sur l'appareil, et les phrases qui ouvrent le panneau.
// Rien n'est envoyé : le choix reste dans ce navigateur. Aucune photo, aucun nom.

export interface Choix {
  id: string;
  nom: string;
  /** couleur montrée et appliquée */
  couleur?: string;
  /** une tenue où l'on voit un vêtement dessous : ce que c'est */
  dessous?: string;
  /** comment nommer le haut, quand ce n'est pas « le haut » */
  haut?: string;
  /** comment un accord de deux couleurs s'y pose (voir accorder) */
  accord?: "costume" | "dessus" | "uni";
  /** elle n'a pas de bas à colorer */
  entiere?: true;
}
/** La même palette pour tout ce qui se porte ; on peut aussi choisir n'importe quelle couleur (« #rrggbb »). */
const PALETTE: Choix[] = [
  { id: "noir", nom: "Noir", couleur: "#26272a" },
  { id: "gris", nom: "Gris", couleur: "#7b7e80" },
  { id: "perle", nom: "Gris clair", couleur: "#a8a5a5" },
  { id: "blanc", nom: "Blanc", couleur: "#e9e5da" },
  { id: "ecru", nom: "Écru", couleur: "#d9cdb4" },
  { id: "champagne", nom: "Champagne", couleur: "#d0b795" },
  { id: "galet", nom: "Galet", couleur: "#bda896" },
  { id: "taupe", nom: "Taupe", couleur: "#a08c80" },
  { id: "beige", nom: "Beige", couleur: "#b09a74" },
  { id: "camel", nom: "Camel", couleur: "#a9784a" },
  { id: "chocolat", nom: "Chocolat", couleur: "#4a3024" },
  { id: "kaki", nom: "Kaki", couleur: "#7b775f" },
  { id: "olive", nom: "Olive", couleur: "#3d4527" },
  { id: "foret", nom: "Vert forêt", couleur: "#1d3a28" },
  { id: "vert", nom: "Vert VeriTrace", couleur: "#1f6b49" },
  { id: "sauge", nom: "Vert sauge", couleur: "#6f8a6a" },
  { id: "poudre", nom: "Bleu poudré", couleur: "#7a869c" },
  { id: "bleu", nom: "Bleu jean", couleur: "#4b6079" },
  { id: "indigo", nom: "Bleu ardoise", couleur: "#3b4f6d" },
  { id: "marine", nom: "Bleu marine", couleur: "#1a2244" },
  { id: "nuit", nom: "Bleu nuit", couleur: "#12182c" },
  { id: "prune", nom: "Prune", couleur: "#4b1c30" },
  { id: "bordeaux", nom: "Bordeaux", couleur: "#681f2b" },
  { id: "garance", nom: "Rouge garance", couleur: "#9c3b30" },
  { id: "terracotta", nom: "Terre cuite", couleur: "#b5654a" },
  { id: "rose", nom: "Vieux rose", couleur: "#b98a8a" },
  { id: "moutarde", nom: "Moutarde", couleur: "#c08a2d" },
];
const parmi = (...ids: string[]) => ids.map((id) => PALETTE.find((c) => c.id === id)!);
export const CHOIX = {
  sexe: [
    { id: "homme", nom: "Homme" },
    { id: "femme", nom: "Femme" },
  ],
  peau: [
    { id: "ebene", nom: "Ébène", couleur: "#38221a" },
    { id: "noix", nom: "Noix", couleur: "#482d21" },
    { id: "cacao", nom: "Cacao", couleur: "#5a3a2a" },
    { id: "acajou", nom: "Acajou", couleur: "#6c4632" },
    { id: "bronze", nom: "Bronze", couleur: "#7f5339" },
    { id: "ambre", nom: "Ambre", couleur: "#936445" },
    { id: "miel", nom: "Miel", couleur: "#a87652" },
    { id: "dore", nom: "Dorée", couleur: "#ba8965" },
    { id: "sable", nom: "Sable", couleur: "#cb9a78" },
    { id: "beige", nom: "Beige", couleur: "#d8ac8e" },
    { id: "rose", nom: "Rosée", couleur: "#e4bda3" },
  ],
  coiffure: [
    { id: "ras", nom: "Rasés" },
    { id: "degrade", nom: "Dégradé" },
    { id: "boucles", nom: "Bouclés" },
    { id: "afro", nom: "Afro" },
  ],
  coiffureF: [
    { id: "longs", nom: "Longs" },
    { id: "carre", nom: "Carré" },
    { id: "courts", nom: "Courts" },
    { id: "chignon", nom: "Chignon" },
    { id: "afro", nom: "Afro" },
    { id: "voile", nom: "Voile" },
  ],
  voile: [{ id: "sable", nom: "Sable", couleur: "#c7ab84" }, ...parmi("noir", "perle", "blanc", "galet", "taupe", "chocolat", "foret", "sauge", "poudre", "indigo", "prune", "rose")],
  cheveux: [
    { id: "noir", nom: "Noirs", couleur: "#1c1512" },
    { id: "brun", nom: "Bruns", couleur: "#32200f" },
    { id: "chatain", nom: "Châtains", couleur: "#4a2d1c" },
    { id: "caramel", nom: "Caramel", couleur: "#744a2a" },
    { id: "roux", nom: "Roux", couleur: "#8a4120" },
    { id: "bordeaux", nom: "Bordeaux", couleur: "#541c22" },
    { id: "blond", nom: "Blonds", couleur: "#ab8a5e" },
    { id: "platine", nom: "Platine", couleur: "#d3c09a" },
    { id: "gris", nom: "Gris", couleur: "#97948d" },
    { id: "blanc", nom: "Blancs", couleur: "#d5d1c8" },
  ],
  barbe: [
    { id: "aucune", nom: "Sans" },
    { id: "naissante", nom: "Naissante" },
    { id: "bouc", nom: "Bouc" },
    { id: "complete", nom: "Complète" },
  ],
  lunettes: [
    { id: "aucune", nom: "Sans" },
    { id: "rectangle", nom: "Rectangulaires" },
    { id: "rondes", nom: "Rondes" },
    { id: "soleil", nom: "De soleil" },
  ],
  tenue: [
    { id: "col", nom: "Costume", accord: "costume", haut: "de la veste", dessous: "de la chemise" },
    { id: "costume", nom: "Costume cravate", accord: "costume", haut: "de la veste", dessous: "de la chemise" },
    { id: "gilet", nom: "Gilet et chemise", accord: "costume", haut: "du gilet", dessous: "de la chemise" },
    { id: "manteau", nom: "Manteau long", accord: "dessus", haut: "du manteau", dessous: "de la chemise" },
    { id: "roule", nom: "Col roulé", accord: "uni" },
    { id: "torsade", nom: "Pull torsadé" },
    { id: "polo", nom: "Polo en maille" },
    { id: "rentree", nom: "Chemise rentrée" },
    { id: "chemise", nom: "Chemise ouverte", dessous: "du T-shirt" },
    { id: "chemisette", nom: "Chemisette" },
    { id: "laine", nom: "Veste en laine", accord: "dessus", haut: "de la veste", dessous: "de la chemise" },
    { id: "veste", nom: "Veste en jean", accord: "dessus", haut: "de la veste", dessous: "du T-shirt" },
    { id: "pull", nom: "Pull col V" },
    { id: "sweat", nom: "Sweat à capuche" },
    { id: "tshirt", nom: "T-shirt" },
    { id: "tunique", nom: "Tunique longue" },
  ],
  tenueF: [
    { id: "tailleur", nom: "Tailleur pantalon", accord: "costume", haut: "de la veste", dessous: "du haut" },
    { id: "jupe", nom: "Tailleur jupe", accord: "costume", haut: "de la veste", dessous: "du haut" },
    { id: "veston", nom: "Gilet de tailleur", haut: "du gilet", dessous: "du haut" },
    { id: "manteau", nom: "Manteau long", accord: "dessus", haut: "du manteau", dessous: "du haut" },
    { id: "blazer", nom: "Blazer et jean", accord: "dessus", haut: "du blazer", dessous: "de la chemise" },
    { id: "roule", nom: "Veste et col roulé", accord: "costume", haut: "de la veste", dessous: "du col roulé" },
    { id: "torsade", nom: "Pull torsadé", dessous: "de la chemise" },
    { id: "cache", nom: "Cache-cœur", dessous: "du haut" },
    { id: "robe", nom: "Robe", haut: "de la robe", entiere: true },
    { id: "chemise", nom: "Chemise et jupe" },
    { id: "gilet", nom: "Gilet long", haut: "du gilet", dessous: "du T-shirt" },
    { id: "ceinture", nom: "Veste ceinturée", haut: "de la veste", dessous: "du haut" },
    { id: "blouson", nom: "Blouson en cuir", haut: "du blouson", dessous: "du T-shirt" },
    { id: "sweat", nom: "Sweat et bermuda" },
    { id: "tshirt", nom: "T-shirt et jean" },
  ],
  haut: PALETTE,
  dessous: PALETTE,
  bas: PALETTE,
} satisfies Record<string, Choix[]>;

export type Trait = keyof typeof CHOIX;
export type Allure = Record<Trait, string>;
/** Ce que porte ce guide. */
export const portee = (a: Allure): Choix => (a.sexe === "femme" ? choix("tenueF", a.tenueF) : choix("tenue", a.tenue));
/** Ce qui se choisit pour ce guide : un homme n'a pas de chignon, une robe n'a pas de pantalon, un voile cache les cheveux. */
export function aChoisir(t: Trait, a: Allure): boolean {
  const femme = a.sexe === "femme";
  const voile = femme && a.coiffureF === "voile";
  return t === "coiffure" || t === "barbe" || t === "tenue" ? !femme : t === "coiffureF" || t === "tenueF" ? femme : t === "voile" ? voile : t === "cheveux" ? !voile : t === "bas" ? !portee(a).entiere : t === "dessous" ? !!portee(a).dessous : true;
}
/** Les pages du panneau, et ce que la caméra cadre. */
export type Page = "visage" | "tenue" | "couleurs";
export const PAGES: Record<Page, { nom: string; traits: [Trait, string][] }> = {
  visage: { nom: "Visage", traits: [["peau", "Peau"], ["coiffure", "Coiffure"], ["coiffureF", "Coiffure"], ["cheveux", "Couleur des cheveux"], ["voile", "Couleur du voile"], ["barbe", "Barbe"], ["lunettes", "Lunettes"]] },
  tenue: { nom: "Tenue", traits: [["tenue", "Vêtement"], ["tenueF", "Vêtement"]] },
  couleurs: { nom: "Couleurs", traits: [["haut", "Couleur du haut"], ["dessous", "Couleur"], ["bas", "Couleur du bas"]] },
};
/** Le nom d'une ligne du panneau, selon ce qui est porté : « Couleur de la chemise ». */
export const intitule = (t: Trait, nom: string, a: Allure): string => {
  const mot = t === "haut" ? portee(a).haut : t === "dessous" ? portee(a).dessous : undefined;
  return mot ? `Couleur ${mot}` : nom;
};
export const ALLURE: Allure = { sexe: "homme", peau: "cacao", coiffure: "boucles", coiffureF: "chignon", voile: "sable", cheveux: "noir", barbe: "bouc", lunettes: "aucune", tenue: "tshirt", tenueF: "tshirt", haut: "noir", dessous: "blanc", bas: "kaki" };

/** Les couleurs que l'on peut aussi composer soi-même. */
export const LIBRES: readonly Trait[] = ["haut", "dessous", "bas", "voile"];
export const choix = (trait: Trait, id: string): Choix =>
  LIBRES.includes(trait) && /^#[0-9a-f]{6}$/.test(id) ? { id, nom: "Votre couleur", couleur: id } : ((CHOIX[trait] as Choix[]).find((c) => c.id === id) ?? (CHOIX[trait] as Choix[]).find((c) => c.id === ALLURE[trait])!);

/** Deux couleurs qui vont ensemble, posées d'un seul geste. */
export const ACCORDS: { id: string; nom: string; a: string; b: string }[] = [
  { id: "perle-sauge", nom: "Gris clair et vert sauge", a: "perle", b: "sauge" },
  { id: "taupe-indigo", nom: "Taupe et bleu ardoise", a: "taupe", b: "indigo" },
  { id: "olive-galet", nom: "Olive et galet", a: "olive", b: "galet" },
  { id: "poudre-prune", nom: "Bleu poudré et prune", a: "poudre", b: "prune" },
  { id: "nuit-foret", nom: "Bleu nuit et vert forêt", a: "nuit", b: "foret" },
  { id: "prune-champagne", nom: "Prune et champagne", a: "prune", b: "champagne" },
  { id: "marine-bordeaux", nom: "Bleu marine et bordeaux", a: "marine", b: "bordeaux" },
];
type Accord = (typeof ACCORDS)[number];
/** Un costume est d'une seule couleur, la chemise de l'autre ; un manteau tranche sur le reste ; un pull tranche sur le pantalon. */
function poser({ a, b }: Accord, allure: Allure): Pick<Allure, "haut" | "dessous" | "bas"> {
  const comment = portee(allure).accord;
  return comment === "costume" ? { haut: a, bas: a, dessous: b } : comment === "dessus" ? { haut: b, bas: a, dessous: a } : comment === "uni" ? { haut: a, bas: b, dessous: a } : { haut: b, bas: a, dessous: portee(allure).dessous ? "blanc" : allure.dessous };
}
const meme = (x: Partial<Allure>, a: Allure) => (["haut", "dessous", "bas"] as const).every((t) => !aChoisir(t, a) || x[t] === a[t]);
const envers = (x: Accord): Accord => ({ ...x, a: x.b, b: x.a });
/** L'accord porté en ce moment, dans le sens où il est porté. */
const porte = (a: Allure): Accord | undefined => ACCORDS.flatMap((x) => [x, envers(x)]).find((x) => meme(poser(x, a), a));
export const accordPorte = (a: Allure): string | undefined => porte(a)?.id;
/** Pose cet accord ; s'il est déjà porté, échange les deux couleurs. */
export function accorder(a: Allure, id: string): Allure {
  const x = ACCORDS.find((c) => c.id === id)!;
  return { ...a, ...poser(meme(poser(x, a), a) ? envers(x) : x, a) };
}

/**
 * Change un trait. L'accord porté suit d'une tenue à l'autre ; un costume reste d'une seule couleur, de la veste au pantalon,
 * tant qu'on n'a pas choisi autrement.
 */
export function changerTrait(a: Allure, trait: Trait, id: string): Allure {
  const b = { ...a, [trait]: id };
  const accord = (trait === "tenue" || trait === "tenueF") && !portee(a).entiere && porte(a);
  if (accord) return { ...b, ...poser(accord, b) };
  const costume = portee(b).accord === "costume";
  const avant = portee(a).accord === "costume" && a.bas === a.haut;
  return costume && (trait === "tenue" || trait === "tenueF" || (trait === "haut" && avant)) ? { ...b, bas: b.haut } : b;
}

/** Relit une allure gardée : tout ce qui est inconnu revient au choix de départ. */
export function relire(brut: string | null): Allure {
  let lu: Partial<Record<Trait, unknown>> = {};
  try {
    lu = (JSON.parse(brut ?? "{}") as typeof lu) ?? {};
  } catch {
    // texte abîmé : l'allure de départ
  }
  return Object.fromEntries((Object.keys(CHOIX) as Trait[]).map((t) => [t, choix(t, String(lu[t])).id])) as Allure;
}

const CLE = "vt_allure";
export function garder(a: Allure) {
  try {
    localStorage.setItem(CLE, JSON.stringify(a));
  } catch {
    // stockage refusé : l'allure tient le temps de la visite
  }
}
export function gardee(): Allure {
  try {
    return relire(localStorage.getItem(CLE));
  } catch {
    return { ...ALLURE };
  }
}

/** Une allure au hasard, différente de celle qu'il a ; un homme reste un homme, une femme une femme. */
export function auHasard(de: Allure, hasard: () => number = Math.random): Allure {
  const a = Object.fromEntries((Object.keys(CHOIX) as Trait[]).map((t) => [t, CHOIX[t][Math.floor(hasard() * CHOIX[t].length)].id])) as Allure;
  a.sexe = de.sexe;
  // des couleurs qui vont ensemble, trois fois sur quatre
  if (hasard() < 0.75) Object.assign(a, accorder(a, ACCORDS[Math.floor(hasard() * ACCORDS.length)].id));
  if (JSON.stringify(a) === JSON.stringify(de)) a.haut = CHOIX.haut[(CHOIX.haut.findIndex((c) => c.id === a.haut) + 1) % CHOIX.haut.length].id;
  return a;
}

// ── quand on le lui demande ─────────────────────────────────────────────────────────────────────────────────────────
export interface Demande {
  page: Page;
  /** ce qu'il change tout de suite ; vide : il ouvre seulement le panneau */
  change: Partial<Allure>;
}
/** Ce que l'on demande à une femme : une chemise, des cheveux courts… se trouvent dans ses propres choix. */
export function adapter(change: Partial<Allure>, a: Allure): Partial<Allure> {
  const { coiffure, tenue, ...reste } = change;
  if ((change.sexe ?? a.sexe) !== "femme") {
    const { tenueF, coiffureF, ...sien } = change;
    return tenueF === "tailleur" ? { ...sien, tenue: "col" } : sien;
  }
  const C: Record<string, string> = { ras: "courts", degrade: "courts", boucles: "chignon", afro: "afro" };
  const T: Record<string, string> = {
    tshirt: "tshirt", chemise: "chemise", rentree: "chemise", chemisette: "chemise", pull: "torsade", torsade: "torsade", polo: "torsade", roule: "roule", sweat: "sweat", tunique: "robe",
    col: "tailleur", costume: "tailleur", gilet: "veston", manteau: "manteau", laine: "ceinture", veste: "blouson",
  };
  return { ...(coiffure && { coiffureF: C[coiffure] }), ...(tenue && { tenueF: T[tenue] }), ...reste };
}
const TEINTES: [RegExp, string][] = [
  [/ bordeaux | lie de vin /, "bordeaux"], [/ (prune|violette?s?|aubergine) /, "prune"], [/ (bleu )?marines? | bleu fonce /, "marine"], [/ bleu nuit /, "nuit"], [/ bleu (poudre|clair|ciel) /, "poudre"], [/ sauge /, "sauge"], [/ (vert )?olives? /, "olive"],
  [/ vert (foret|fonce|sapin) /, "foret"], [/ kakis? /, "kaki"], [/ gris clair | perle /, "perle"], [/ taupe /, "taupe"], [/ galet /, "galet"], [/ champagne /, "champagne"], [/ (camel|caramel) /, "camel"], [/ beiges? | sable /, "beige"], [/ (ecru|creme) /, "ecru"],
  [/ (marron|marrons|chocolat|bruns?|brune?s?) /, "chocolat"], [/ (terracotta|terre cuite|brique|orange|oranges) /, "terracotta"], [/ roses? /, "rose"], [/ noire?s? /, "noir"], [/ (blanc|blanche)s? /, "blanc"], [/ grise?s? /, "gris"], [/ bleue?s? | indigo | ardoise /, "indigo"],
  [/ verte?s? /, "vert"], [/ rouges? | garance /, "garance"], [/ jaunes? | moutarde /, "moutarde"],
];
const POILS: [RegExp, string][] = [[/ noirs? /, "noir"], [/ chatains? | bruns? | marrons? /, "chatain"], [/ roux | rousse /, "roux"], [/ blonds? /, "blond"], [/ gris | blancs? /, "gris"]];
const trouve = (p: string, l: [RegExp, string][]) => l.find(([r]) => r.test(p))?.[1];

/**
 * « mets des lunettes », « enlève la barbe », « habille-toi en rouge », « change de look » : on parle de lui, pas d'un vêtement
 * du magasin. `p` : la phrase sans accents, une espace entre les mots et à chaque bout (voir simplifier dans parole.ts).
 */
export function demandeAllure(p: string): Demande | null {
  const sans = / (enleve|enleves|enlever|retire|retires|retirer|ote|sans|pas de|plus de|rase|raser) /.test(p);
  const qui = / (?:deviens|sois|(?:transforme|change) toi en|(?:un|une) (?:guide|avatar|personnage)|(?:guide|avatar|personnage)) (?:(?:un|une) )?(homme|femme) /.exec(p)?.[1];
  if (qui) return { page: "visage", change: { sexe: qui } };
  if (/ (voile|hijab|foulard) /.test(p)) return { page: "visage", change: sans ? { coiffureF: "longs" } : { coiffureF: "voile" } };
  if (/ lunettes? /.test(p)) return { page: "visage", change: { lunettes: sans ? "aucune" : / soleil | noires? /.test(p) ? "soleil" : / rondes? /.test(p) ? "rondes" : "rectangle" } };
  if (/ (barbe|barbu|moustache|bouc) /.test(p)) return { page: "visage", change: { barbe: sans ? "aucune" : / (bouc|moustache) /.test(p) ? "bouc" : / (courte|petite|naissante|legere|3 jours|trois jours) /.test(p) ? "naissante" : "complete" } };
  if (/ (cheveux|coiffures?|coiffe|afro|crane|degrade) /.test(p)) {
    const coiffure = / afro /.test(p) ? "afro" : / degrade /.test(p) ? "degrade" : / (rase|rases|ras|raser|crane) /.test(p) ? "ras" : / (boucle|boucles|courts?) /.test(p) ? "boucles" : null;
    const cheveux = trouve(p, POILS);
    return { page: "visage", change: { ...(coiffure && { coiffure }), ...(cheveux && { cheveux }) } };
  }
  if (/ (ta peau|ton visage|ta tete|avatar|apparence|personnalis\w*|me ressembles?|ressemble moi|a qui tu ressembles) /.test(p)) return { page: "visage", change: {} };
  const surLui = / (habille toi|rhabille toi|habille le|mets toi|met toi|mais toi|change toi|porte|tu portes) /.test(p);
  if (surLui || / (look|ta tenue|de tenue|ton style|de style|tes (vetements|habits)|de (vetements?|habits?)) /.test(p) && / (change|changer|changes|autre|nouveau|nouvelle|choisir|modifie) /.test(p)) {
    const pantalon = / (pantalon|jean|bas) /.test(p) && !/ (veste|t ?shirt|tee shirt|chemise|pull|costume|manteau|gilet|sweat|polo) /.test(p);
    const tenue = trouve(p, [
      [/ cols? roules? /, "roule"], [/ manteaux? /, "manteau"], [/ gilets? /, "gilet"], [/ cravates? /, "costume"], [/ costumes? | costards? | tailleurs? | blazers? /, "col"], [/ (sweats?|capuche|hoodie) /, "sweat"], [/ polos? /, "polo"], [/ torsades? /, "torsade"],
      [/ chemisettes? /, "chemisette"], [/ chemises? /, "rentree"], [/ pulls? | pullover /, "pull"], [/ vestes? (en|de) laine /, "laine"], [/ vestes? | blousons? /, "veste"], [/ tuniques? | djellabas? | qamis /, "tunique"], [/ t ?shirts? | tee shirts? /, "tshirt"],
    ]);
    const teinte = pantalon && / (bleue?s?|jeans?) /.test(p) ? "bleu" : trouve(p, TEINTES);
    const assorti = tenue === "col" || tenue === "costume" || tenue === "gilet"; // un costume est d'une seule couleur
    return { page: teinte && !tenue && !/ robes? /.test(p) ? "couleurs" : "tenue", change: { ...(/ robes? /.test(p) && { tenueF: "robe" }), ...(tenue && { tenue }), ...(teinte && (pantalon ? { bas: teinte } : assorti ? { haut: teinte, bas: teinte } : { haut: teinte })) } };
  }
  return null;
}
