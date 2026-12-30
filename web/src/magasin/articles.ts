import { teintes } from "../lib/teintes.ts";
import type { Grade } from "../lib/types";

/** Un vêtement du magasin : article réel du registre officiel. La photo montre un vrai vêtement du même type, pas le modèle. */
export interface Article {
  ean: string;
  marque: string;
  category: string;
  grade: Grade;
  eco_cost: number;
  climate_kg: number;
  /** nom du fichier dans public/vetements */
  photo: string;
  /** pendu par des pinces (jean, pantalon) ou par une capuche ? sinon cintre ordinaire */
  pinces: boolean;
}

// Six vêtements par type, de la meilleure à la moins bonne note, de six marques différentes. Choisis par VeriTrace
// pour montrer toute l'échelle, points et notes dans le même ordre : aucune marque ne paie pour y figurer. Notes et coûts relevés dans la base le
// 30 décembre 2026 ; ils sont relus quand l'étiquette s'ouvre.
type Ligne = [ean: string, marque: string, grade: Grade, eco_cost: number, climate_kg: number, reference: string];
const LIGNES: Record<string, Ligne[]> = {
  "T-shirt": [
    ["3701541805709", "Lagoped", "A", 360.4, 1.57, "TEEREC FLAG"],
    ["3379583007483", "Maison Lemahieu", "A", 410.7, 1.87, "12278"],
    ["3612533782918", "Cache-Cache", "B", 616.4, 3.63, "DAJOURNOUVO"],
    ["5401157461532", "Levi's", "C", 699.2, 3.07, "TEES A8794 white"],
    ["3616035430933", "Kiabi", "D", 853.8, 4.07, "FUN35"],
    ["3616565184887", "La Halle", "E", 1340, 5.62, "TPIETRA_SPHINX"],
  ],
  Chemise: [
    ["3760295715924", "Loom", "A", 505.3, 2.9, "La chemise coton-lin homme"],
    ["3612511431517", "Morgan", "B", 509.4, 3.53, "CEEBAVY ANTIQUE WHITE"],
    ["3253634262307", "Bréal", "B", 563.2, 3.93, "OPLI_MARINE"],
    ["8103945143008", "Jules", "C", 926.8, 5.8, "100903118000"],
    ["3616751767481", "Billabong", "D", 1608.2, 8.58, "EBYWT03021"],
    ["3616039053626", "Kiabi", "E", 1717.7, 9.03, "FVU55 MIX KENT"],
  ],
  Pull: [
    ["3608291932108", "American Vintage", "A", 667.5, 3.75, "fux03ae26"],
    ["3701593506029", "Loom", "A", 985.3, 5.05, "Le sweat homme gris"],
    ["3612522141665", "Bonobo", "B", 1006.5, 6.42, "POCKETSWEAF"],
    ["3616038010774", "Kiabi", "C", 1204.9, 7.36, "GEH85 BLEU"],
    ["5401157460986", "Levi's", "D", 2368.3, 8.52, "SWEATSHIRTS A8790"],
    ["3676983874968", "Gémo", "E", 3319.2, 14.83, "50061602 marine"],
  ],
  Jean: [
    ["3663791021738", "1083", "A", 1143.4, 5.8, "201nx00 bleu"],
    ["3665010003563", "Atelier Tuffery", "A", 1466.2, 5.83, "Alphonse Écru"],
    ["3612521989633", "Bonobo", "B", 2631.5, 12.56, "AH25 brut"],
    ["3616036409181", "Kiabi", "C", 3502.9, 16.25, "GJN32 marron"],
    ["5401128708093", "Levi's", "D", 4235.7, 19.18, "JEANS 04511-5856 bleu"],
    ["8721449218024", "Karl Lagerfeld", "E", 4389.3, 21.45, "B4M10025"],
  ],
  Pantalon: [
    ["8721101215422", "MR MARVIS", "A", 1271.6, 7.7, "The Easies Defenders navy"],
    ["3701593517421", "Loom", "A", 1311.8, 5.67, "Le pantalon workwear homme"],
    ["3612511527586", "Morgan", "B", 1675.9, 11.2, "PEFOLD_JET BLACK"],
    ["3616035839613", "Kiabi", "C", 1769.2, 11.37, "FWV02 GRIS"],
    ["3612533802616", "Cache-Cache", "D", 2059.9, 10.22, "SHANGNO-TYCO_MOREL"],
    ["3617703377697", "Tex", "E", 3458.3, 17.72, "3617703377697"],
  ],
  Robe: [
    ["3606530831502", "Sessùn", "A", 755.4, 3.45, "ONDINE Moka marron"],
    ["5056825420009", "Nobody's Child", "B", 1020, 5.91, "D255356PNK"],
    ["3596774947940", "Caroll", "B", 1050.9, 7.83, "RCHRISTINE"],
    ["3615061886639", "Pimkie", "C", 1275.3, 8.68, "691479I55A02 noir"],
    ["3606235107650", "Promod", "D", 1466.1, 10.11, "SRLAGOON BLEU"],
    ["3661601027994", "Maje", "E", 2029.9, 10.57, "MFPRO04859"],
  ],
  Veste: [
    ["3665010016785", "Atelier Tuffery", "A", 1256.4, 5.96, "Surchemise droite en laine Marine"],
    ["3700772388739", "Rouvre", "A", 1944, 12.33, "MAN2413AUGUSTE noir"],
    ["3612522038644", "Bonobo", "B", 2245, 13.81, "AH25_6309005"],
    ["3612533742066", "Cache-Cache", "C", 2377.1, 14.84, "PARKALIGHT_INCENSE"],
    ["5401043522064", "Levi's", "D", 3381.5, 18.01, "TRUCKERS A3174 indigo"],
    ["5063068533939", "Superdry", "E", 5739.6, 33.44, "W5011861A"],
  ],
};
const PHOTO: Record<string, string> = { "T-shirt": "t-shirt", Chemise: "chemise", Pull: "pull", Jean: "jean", Pantalon: "pantalon", Robe: "robe", Veste: "veste" };

/** Les articles d'un rayon, dans l'ordre des cintres. */
export function articlesDe(type: string): Article[] {
  const lignes = LIGNES[type];
  const couleurs = teintes(lignes.map(([, , , , , reference]) => ({ category: type, reference, name: type })));
  return lignes.map(([ean, marque, grade, eco_cost, climate_kg], i) => ({
    ean, marque, category: type, grade, eco_cost, climate_kg, photo: `${PHOTO[type]}-${couleurs[i].nom}`, pinces: type === "Jean" || type === "Pantalon",
  }));
}

/** Le rayon où l'écart est le plus grand entre le premier et le dernier cintre : { type, fois }. */
export function plusGrandEcart(): { type: string; fois: number } {
  return Object.entries(LIGNES)
    .map(([type, l]) => ({ type, fois: Math.max(...l.map((x) => x[3])) / Math.min(...l.map((x) => x[3])) }))
    .sort((a, b) => b.fois - a.fois)[0];
}
export const TYPES = Object.keys(LIGNES);
