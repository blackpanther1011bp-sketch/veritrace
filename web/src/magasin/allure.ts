// À quoi ressemble le guide : ce qu'on peut choisir, ce qui est gardé sur l'appareil, et les phrases qui ouvrent le panneau.
// Rien n'est envoyé : le choix reste dans ce navigateur. Aucune photo, aucun nom.

export interface Choix {
  id: string;
  nom: string;
  /** couleur montrée et appliquée */
  couleur?: string;
}
export const CHOIX = {
  peau: [
    { id: "ebene", nom: "Très foncée", couleur: "#38221a" },
    { id: "cacao", nom: "Foncée", couleur: "#5a3a2a" },
    { id: "bronze", nom: "Brune", couleur: "#7f5339" },
    { id: "miel", nom: "Mate", couleur: "#a87652" },
    { id: "sable", nom: "Claire", couleur: "#cb9a78" },
    { id: "rose", nom: "Très claire", couleur: "#e4bda3" },
  ],
  coiffure: [
    { id: "ras", nom: "Rasés" },
    { id: "degrade", nom: "Dégradé" },
    { id: "boucles", nom: "Bouclés" },
    { id: "afro", nom: "Afro" },
  ],
  cheveux: [
    { id: "noir", nom: "Noirs", couleur: "#1c1512" },
    { id: "chatain", nom: "Châtains", couleur: "#4a2d1c" },
    { id: "roux", nom: "Roux", couleur: "#8a4120" },
    { id: "blond", nom: "Blonds", couleur: "#ab8a5e" },
    { id: "gris", nom: "Gris", couleur: "#97948d" },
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
    { id: "tshirt", nom: "T-shirt" },
    { id: "chemise", nom: "Chemise" },
    { id: "pull", nom: "Pull" },
    { id: "veste", nom: "Veste en jean" },
  ],
  haut: [
    { id: "noir", nom: "Noir", couleur: "#26272a" },
    { id: "blanc", nom: "Blanc", couleur: "#e9e5da" },
    { id: "gris", nom: "Gris", couleur: "#85888a" },
    { id: "indigo", nom: "Bleu indigo", couleur: "#3b4f6d" },
    { id: "sauge", nom: "Vert sauge", couleur: "#6f8a6a" },
    { id: "vert", nom: "Vert VeriTrace", couleur: "#1f6b49" },
    { id: "garance", nom: "Rouge garance", couleur: "#9c3b30" },
    { id: "moutarde", nom: "Moutarde", couleur: "#c08a2d" },
  ],
  bas: [
    { id: "kaki", nom: "Kaki", couleur: "#7b775f" },
    { id: "bleu", nom: "Bleu", couleur: "#4b6079" },
    { id: "noir", nom: "Noir", couleur: "#25262a" },
    { id: "beige", nom: "Beige", couleur: "#b09a74" },
    { id: "gris", nom: "Gris", couleur: "#6f7275" },
  ],
} satisfies Record<string, Choix[]>;

export type Trait = keyof typeof CHOIX;
export type Allure = Record<Trait, string>;
/** Les deux pages du panneau, et ce que la caméra cadre. */
export type Page = "visage" | "tenue";
export const PAGES: Record<Page, { nom: string; traits: [Trait, string][] }> = {
  visage: { nom: "Visage", traits: [["peau", "Peau"], ["coiffure", "Coiffure"], ["cheveux", "Couleur des cheveux"], ["barbe", "Barbe"], ["lunettes", "Lunettes"]] },
  tenue: { nom: "Tenue", traits: [["tenue", "Vêtement"], ["haut", "Couleur du haut"], ["bas", "Couleur du pantalon"]] },
};
export const ALLURE: Allure = { peau: "cacao", coiffure: "boucles", cheveux: "noir", barbe: "bouc", lunettes: "aucune", tenue: "tshirt", haut: "noir", bas: "kaki" };

export const choix = (trait: Trait, id: string): Choix => (CHOIX[trait] as Choix[]).find((c) => c.id === id) ?? (CHOIX[trait] as Choix[]).find((c) => c.id === ALLURE[trait])!;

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

/** Une allure au hasard, différente de celle qu'il a. */
export function auHasard(de: Allure, hasard: () => number = Math.random): Allure {
  const a = Object.fromEntries((Object.keys(CHOIX) as Trait[]).map((t) => [t, CHOIX[t][Math.floor(hasard() * CHOIX[t].length)].id])) as Allure;
  if (JSON.stringify(a) === JSON.stringify(de)) a.haut = CHOIX.haut[(CHOIX.haut.findIndex((c) => c.id === a.haut) + 1) % CHOIX.haut.length].id;
  return a;
}

// ── quand on le lui demande ─────────────────────────────────────────────────────────────────────────────────────────
export interface Demande {
  page: Page;
  /** ce qu'il change tout de suite ; vide : il ouvre seulement le panneau */
  change: Partial<Allure>;
}
const TEINTES: [RegExp, string][] = [[/ noire?s? /, "noir"], [/ (blanc|blanche)s? /, "blanc"], [/ grise?s? /, "gris"], [/ bleue?s? | indigo /, "indigo"], [/ sauge /, "sauge"], [/ verte?s? /, "vert"], [/ rouges? | garance /, "garance"], [/ jaunes? | moutarde /, "moutarde"]];
const BAS: [RegExp, string][] = [[/ kakis? | verte?s? /, "kaki"], [/ bleue?s? | jeans? /, "bleu"], [/ noire?s? /, "noir"], [/ beiges? /, "beige"], [/ grise?s? /, "gris"]];
const POILS: [RegExp, string][] = [[/ noirs? /, "noir"], [/ chatains? | bruns? | marrons? /, "chatain"], [/ roux | rousse /, "roux"], [/ blonds? /, "blond"], [/ gris | blancs? /, "gris"]];
const trouve = (p: string, l: [RegExp, string][]) => l.find(([r]) => r.test(p))?.[1];

/**
 * « mets des lunettes », « enlève la barbe », « habille-toi en rouge », « change de look » : on parle de lui, pas d'un vêtement
 * du magasin. `p` : la phrase sans accents, une espace entre les mots et à chaque bout (voir simplifier dans parole.ts).
 */
export function demandeAllure(p: string): Demande | null {
  const sans = / (enleve|enleves|enlever|retire|retires|retirer|ote|sans|pas de|plus de|rase|raser) /.test(p);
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
    const pantalon = / (pantalon|jean|bas) /.test(p) && !/ (veste|t ?shirt|tee shirt|chemise|pull) /.test(p);
    const tenue = trouve(p, [[/ chemises? /, "chemise"], [/ pulls? | pullover /, "pull"], [/ vestes? /, "veste"], [/ t ?shirts? | tee shirts? /, "tshirt"]]);
    const teinte = trouve(p, pantalon ? BAS : TEINTES);
    return { page: "tenue", change: { ...(tenue && { tenue }), ...(teinte && (pantalon ? { bas: teinte } : { haut: teinte })) } };
  }
  return null;
}
