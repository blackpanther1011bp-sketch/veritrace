import type { Product } from "./types";

// Couleurs des vêtements du portant : celles des teintures végétales. Quand la référence de la marque nomme une couleur
// (« Alphonse Écru », « 209hx00_noir »), la photo la reprend ; sinon la couleur est seulement décorative.

export interface Teinte {
  /** nom de la couleur, repris dans le nom des photos (public/vetements) */
  nom: string;
  tissu: string;
  ombre: string;
  fil: string;
  bouton: string;
}

const T = {
  ecru: { nom: "ecru", tissu: "#e9dfc9", ombre: "#a99a7c", fil: "#b98a4d", bouton: "#8a6a44" },
  blanc: { nom: "blanc", tissu: "#f3f1ea", ombre: "#b3b0a5", fil: "#c9c4b4", bouton: "#cfc9b8" },
  indigo: { nom: "indigo", tissu: "#33508a", ombre: "#1b2c50", fil: "#e0a456", bouton: "#d9c08e" },
  brut: { nom: "brut", tissu: "#2b3a5e", ombre: "#161f36", fil: "#dc9b4c", bouton: "#d9c08e" },
  delave: { nom: "delave", tissu: "#7d9bbf", ombre: "#435a78", fil: "#f0d9ae", bouton: "#c9a36a" },
  noir: { nom: "noir", tissu: "#3a3c42", ombre: "#1c1d21", fil: "#8d8f96", bouton: "#b9b6aa" },
  gris: { nom: "gris", tissu: "#9aa19f", ombre: "#5b6160", fil: "#dfe3e0", bouton: "#e9e6da" },
  garance: { nom: "garance", tissu: "#b5493c", ombre: "#6c2620", fil: "#f0c9a4", bouton: "#f0dcc0" },
  gaude: { nom: "gaude", tissu: "#d9a93a", ombre: "#8e681a", fil: "#fbeec4", bouton: "#5c4320" },
  sauge: { nom: "sauge", tissu: "#8fa884", ombre: "#536a4b", fil: "#e4eedb", bouton: "#4c3a26" },
  noix: { nom: "noix", tissu: "#875d3f", ombre: "#4d3220", fil: "#e6c79c", bouton: "#ead9b8" },
  marine: { nom: "marine", tissu: "#2c4059", ombre: "#152131", fil: "#c6d2de", bouton: "#d8cfb8" },
  pastel: { nom: "pastel", tissu: "#8fb0c9", ombre: "#4d6a80", fil: "#eef4f8", bouton: "#5a4630" },
} satisfies Record<string, Teinte>;

const NOMMEES: [RegExp, Teinte][] = [
  [/[ée]cru|natur|craie|beige|sable/, T.ecru],
  [/blanc|white|snow/, T.blanc],
  [/noir|black/, T.noir],
  [/marron|brown|noix|camel|argil/, T.noix],
  [/marine|navy|nuit/, T.marine],
  [/gris|grey|gray|anthracite/, T.gris],
  [/stone|clair|light|bleach/, T.delave],
  [/brut|raw/, T.brut],
  [/bleu|blue|indigo/, T.indigo],
  [/rouge|\bred\b|brique|bordeaux|rouille|rust/, T.garance],
  [/jaune|yellow|moutarde|ocre/, T.gaude],
  [/vert|green|kaki|khaki|olive/, T.sauge],
];

const PALETTES: Record<string, Teinte[]> = {
  Jean: [T.brut, T.delave, T.ecru, T.indigo, T.gris],
  Pantalon: [T.noix, T.sauge, T.ecru, T.marine, T.garance],
  Veste: [T.indigo, T.sauge, T.gaude, T.marine, T.garance],
};
const PALETTE = [T.garance, T.pastel, T.gaude, T.ecru, T.sauge, T.marine];

/** Le vêtement scanné, sans éclat à côté des autres. */
export const TERNE: Teinte = { nom: "terne", tissu: "#7c8580", ombre: "#454c48", fil: "#a7aeaa", bouton: "#5a615d" };

/** Une teinte par vêtement ; deux voisins sans couleur connue n'ont jamais la même. */
export function teintes(produits: readonly Pick<Product, "category" | "reference" | "name">[]): Teinte[] {
  let rang = 0;
  let avant: Teinte | null = null;
  return produits.map((p) => {
    // « rn » et « _ » collent les mots des références : « 209hx00_noir »
    const texte = `${p.reference ?? ""} ${p.name}`.toLowerCase().replace(/[_\-./]/g, " ");
    const nommee = NOMMEES.find(([motif]) => motif.test(texte))?.[1];
    const palette = PALETTES[p.category] ?? PALETTE;
    let choix = nommee;
    while (!choix) {
      const essai = palette[rang++ % palette.length];
      if (essai !== avant) choix = essai;
    }
    avant = choix;
    return choix;
  });
}

/** Une couleur fixe par type, pour reconnaître les rayons de la sélection d'un écran à l'autre. */
export const COULEURS_TYPES: Record<string, Teinte> = {
  "T-shirt": T.garance,
  Jean: T.delave,
  Chemise: T.gaude,
  Pull: T.ecru,
  Robe: T.pastel,
  Veste: T.marine,
  Pantalon: T.sauge,
};

/** Début du nom des photos de public/vetements, par type, et la façon dont le vêtement est pendu. */
export const PHOTOS: Record<string, { photo: string; pinces?: boolean; capuche?: boolean }> = {
  "T-shirt": { photo: "t-shirt" },
  Chemise: { photo: "chemise" },
  Pull: { photo: "pull" },
  Sweat: { photo: "sweat", capuche: true },
  Robe: { photo: "robe" },
  Veste: { photo: "veste" },
  Jean: { photo: "jean", pinces: true },
  Pantalon: { photo: "pantalon", pinces: true },
  "Maillot de bain": { photo: "maillot", pinces: true },
  "Sous-vêtement": { photo: "debardeur" },
};
