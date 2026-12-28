import type { Product } from "./types";

// Lien d'un vêtement du registre officiel vers la boutique en ligne de sa marque.
//
// VeriTrace ne vend rien : l'achat se fait chez le marchand. Le lien ne change ni la note ni l'ordre des alternatives.
// Aucune boutique ne paie aujourd'hui ; le jour où un clic sera payé, le dire sous le lien (texte « shop.note »).
//
// Le registre ne donne pas l'adresse des articles. Chaque adresse ci-dessous a été ouverte et vérifiée le
// 28 décembre 2026 : page de l'article quand on la connaît, recherche du modèle quand la boutique la permet, sinon
// page d'accueil ou rayon de la marque. Une marque absente de cette liste n'a pas de bouton.

export interface LienBoutique {
  /** nom de la marque comme sur sa boutique (le registre donne parfois la société : « MR MARVIS Global Holding B.V. ») */
  marque: string;
  url: string;
  /** adresse courte affichée : « loom.fr » */
  site: string;
  /** vrai : page de l'article ou recherche de ce modèle ; faux : boutique de la marque */
  precis: boolean;
}

interface Boutique {
  marque: string;
  /** adresse de l'article ou de la recherche du modèle ; null si on ne sait pas la construire */
  article?: (reference: string, p: Product) => string | null;
  /** boutique ou rayon de la marque */
  rayon: string | ((p: Product) => string);
}

/** « Chemise Femme droite lin Clair » → « chemise-femme-droite-lin-clair » */
const enAdresse = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const q = (s: string) => new URLSearchParams({ q: s }).toString();

/** Articles vus dans la boutique Loom : l'adresse est le nom du registre, sans article ni numéro de version. */
const LOOM = new Set(
  ("jean-droit-homme jean-droit-femme jean-semi-slim-homme chemise-en-jean-homme pantalon-workwear-homme chino-homme boxer-homme sweat-homme " +
    "chemise-en-flanelle-homme jogging-homme t-shirt-heavyweight-homme t-shirt-classique-homme calecon-homme blouson-en-laine-homme " +
    "henley-homme hoodie-homme t-shirt-manches-longues-homme pull-fin-homme chemise-col-officier-homme sweat-a-capuche-homme " +
    "chemise-oxford-homme veste-homme chemise-coton-lin-homme").split(" "),
);

/** Articles vus dans la boutique Atelier Tuffery, dont l'adresse est le nom du registre. */
const TUFFERY = new Set(
  ("chemise-homme-droite-lin-clair chemise-femme-droite-lin-clair chemisette-homme-droite-lin-olive polo-homme-droit-lin-ecru " +
    "chemise-homme-droite-clair chemise-homme-droite-brut chemise-femme-droite-rayee chemise-homme-droite-rayee pantalon-femme-large-rouille " +
    "chemisette-homme-droite-stonewashed surchemise-homme-droite-noir-delave top-femme-court-stonewashed").split(" "),
);
/** … et ceux dont le nom du registre est plus court que l'adresse. */
const TUFFERY_ALIAS: Record<string, string> = {
  "robe-longue-en-lin-rouille": "robe-longue-lin-rouille",
  "surchemise-droite-en-laine-marine": "surchemise-homme-droite-laine-marine",
  "ernest-chino-lin": "chino-homme-droit-ajuste-100-lin-francais",
  "ernest-chino-noir": "chino-homme-droit-ajuste-noir",
  "alphonse-ecru": "jean-homme-droit-ajuste-ecru",
};

/** Chemises en lin MR MARVIS : le registre donne « The Linen Shirt - Felsons ». Les coloris retirés de la vente n'y sont pas. */
const MARVIS: Record<string, string> = {
  felsons: "felsons-the-linen-shirt",
  blackjacks: "blackjacks-the-linen-shirt",
  mavericks: "mavericks-the-linen-shirt",
  antarctics: "antarctics-the-linen-shirt",
  baristas: "baristas-the-linen-shirts",
  avenues: "avenues-the-linen-shirts",
};

/** Jeans 1083 : articles vus en vente, puis modèles femme qui ont encore des articles (la boutique a une page par modèle). */
const J1083: Record<string, string> = {
  "201nx00-do0x-bb0bba_bleu": "201n-denimoriginal-coton-bio-bleu-201nx00-do0x-bb0bba-bleu",
  "201nx00-sd0x-bbcbb0_indigobrut": "201n-superdenim-coton-bio-carde-indigo-brut-201nx00-sd0x-bbcbb0-indigobrut",
  "206hx00-sd0x-bbcbb0_indigobrut": "206h-superdenim-coton-bio-carde-indigo-brut-206hx00-sd0x-bbcbb0-indigobrut",
};
const J1083_FEMME = new Set("201 202 203 204 206 208 211 214 217 223".split(" "));

/** Clé : identifiant de la marque dans le registre (« registre-80 »), stable d'un mois à l'autre. */
const BOUTIQUES: Record<string, Boutique> = {
  "registre-80": {
    marque: "Loom",
    article: (ref) => {
      const nom = ref.replace(/^(le|la|les|l['’])\s*/i, "").replace(/\s+\d+$/, "");
      const slug = enAdresse(nom);
      return LOOM.has(slug) ? `https://www.loom.fr/fr-fr/products/${slug}` : `https://www.loom.fr/search?${q(nom)}`;
    },
    rayon: "https://www.loom.fr/",
  },
  "registre-9": {
    marque: "Atelier Tuffery",
    article: (ref) => {
      const nom = ref.replace(/\s*[[(].*$/, "").trim();
      const slug = enAdresse(nom);
      const page = TUFFERY_ALIAS[slug] ?? (TUFFERY.has(slug) ? slug : null);
      return page ? `https://www.ateliertuffery.com/products/${page}` : `https://www.ateliertuffery.com/search?${q(nom)}`;
    },
    rayon: "https://www.ateliertuffery.com/",
  },
  "registre-8": {
    marque: "American Vintage",
    // « fux13ae26-astral » : modèle FUX13AE26, coloris astral
    article: (ref) => {
      const modele = ref.split("-")[0].toUpperCase();
      return /^[A-Z]+\d/.test(modele) ? `https://www.americanvintage-store.com/fr/fr/search?${q(modele)}` : null;
    },
    rayon: "https://www.americanvintage-store.com/fr/fr/",
  },
  "registre-4": {
    marque: "ARMEDANGELS",
    // « 30007393-MAARKOS WIKIPEDIA » : le premier mot est le nom du modèle
    article: (ref) => {
      const modele = ref.replace(/^\d+-/, "").split(/\s+/)[0];
      return /AA/.test(modele) ? `https://www.armedangels.com/fr-fr/search?${q(modele.toLowerCase())}` : null;
    },
    rayon: "https://www.armedangels.com/fr-fr",
  },
  "registre-916": {
    marque: "MR MARVIS",
    article: (ref) => {
      const m = ref.match(/^The Linen Shirt - (.+)$/i);
      const page = m && MARVIS[enAdresse(m[1])];
      return page ? `https://www.mrmarvis.com/fr-fr/products/${page}` : null;
    },
    rayon: (p) => (p.category === "Chemise" ? "https://www.mrmarvis.com/fr/collections/all-shirts" : "https://www.mrmarvis.com/fr-fr"),
  },
  "registre-1": {
    marque: "1083",
    article: (ref, p) => {
      if (J1083[ref]) return `https://www.1083.fr/${J1083[ref]}.html`;
      const modele = ref.slice(0, 3);
      return p.category === "Jean" && J1083_FEMME.has(modele) ? `https://www.1083.fr/femme/jeans/filtre/modele-${modele}.html` : null;
    },
    // modèles 1xx : homme ; 2xx : femme
    rayon: (p) =>
      p.category !== "Jean" ? "https://www.1083.fr/" : /^2/.test(p.reference ?? "") ? "https://www.1083.fr/femme/jeans.html" : "https://www.1083.fr/homme/jeans.html",
  },
  "registre-59": {
    marque: "Gerard Darel",
    rayon: (p) => (p.category === "Veste" ? "https://gerarddarel.com/collections/vestes" : "https://gerarddarel.com/collections/pret-a-porter"),
  },
  "registre-79": {
    marque: "Le Slip Français",
    rayon: (p) =>
      p.category === "Maillot de bain"
        ? "https://www.leslipfrancais.fr/collections/maillots-de-bain-homme"
        : p.category === "Sous-vêtement"
          ? "https://www.leslipfrancais.fr/collections/sous-vetements-homme"
          : "https://www.leslipfrancais.fr/",
  },
  // T-shirts en lin vendus sur Greenweez (pas de boutique propre vérifiée)
  "registre-102": { marque: "PangoLin", rayon: "https://www.greenweez.com/marque/pangolin" },
  "registre-60": { marque: "Maison Lemahieu", rayon: "https://www.lemahieu.com/" },
  "registre-124": { marque: "Sessùn", rayon: "https://fr.sessun.com/catalogue/pret-a-porter.html" },
  "registre-125": { marque: "Soeur", rayon: "https://www.soeur.fr/" },
  "registre-49": { marque: "FAGUO", rayon: "https://www.faguo-store.com/collections/vetements" },
  "registre-87": { marque: "Monoprix", rayon: "https://www.monoprix.fr/c/mode-1" },
  "registre-97": { marque: "Picture", rayon: "https://www.picture-organic-clothing.com/fr-fr" },
  "registre-621": { marque: "Another Tomorrow", rayon: "https://anothertomorrow.co/" },
  "registre-113": { marque: "Sandro", rayon: "https://fr.sandro-paris.com/" },
  "registre-84": { marque: "Maje", rayon: "https://fr.maje.com/" },
  "registre-127": { marque: "TBS", rayon: "https://www.tbs.fr/" },
};

/** La boutique voit que le visiteur vient de VeriTrace, sans aucune donnée sur lui. */
function avecOrigine(adresse: string): URL {
  const url = new URL(adresse);
  url.searchParams.set("utm_source", "veritrace");
  url.searchParams.set("utm_medium", "appli");
  return url;
}

/** Boutique où trouver ce vêtement ; null si la marque n'est pas dans la liste vérifiée. */
export function lienBoutique(p: Product): LienBoutique | null {
  if (p.data_source !== "registre") return null;
  const b = BOUTIQUES[p.brand.id];
  if (!b) return null;
  const article = p.reference ? (b.article?.(p.reference, p) ?? null) : null;
  const url = avecOrigine(article ?? (typeof b.rayon === "string" ? b.rayon : b.rayon(p)));
  return { marque: b.marque, url: url.href, site: url.hostname.replace(/^(www|fr)\./, ""), precis: article !== null };
}

/** Le même type de vêtement d'occasion, chez Label Emmaüs (friperie solidaire en ligne) : articles sans note VeriTrace. */
export function lienOccasion(category: string): string | null {
  const mots: Record<string, string> = {
    "T-shirt": "t-shirt",
    Jean: "jean",
    Pantalon: "pantalon",
    Pull: "pull",
    Sweat: "sweat",
    Robe: "robe",
    Chemise: "chemise",
    Veste: "veste",
    "Maillot de bain": "maillot de bain",
  };
  const mot = mots[category];
  return mot ? avecOrigine(`https://www.label-emmaus.co/fr/catalogue/mode/?${q(mot)}`).href : null;
}
