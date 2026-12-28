import { compositionInText, compositionLabel } from "./labelLive.ts";
import { isChinese } from "./labelChinese.ts";

// Ce que le visiteur tape dans sa langue, remis dans une forme que le serveur comprend. Le serveur lit déjà la plupart des
// matières en turc et les pays en français, anglais, espagnol, italien, allemand, portugais et arabe ; il manque les compositions
// en chinois, le « %95 » des étiquettes turques, et les pays en turc et en chinois.

/** Mots des étiquettes turques que le serveur ne connaît pas encore ; le nom le plus long d'abord. */
const TURC: [RegExp, string][] = [
  ["geri dönüştürülmüş yün", "laine recyclée"],
  ["geri dönüştürülmüş poliamid", "polyamide recyclé"],
  ["viskon", "viscose"],
  ["likra", "élasthanne"],
  ["poliamid", "polyamide"],
  ["polipropilen", "polypropylène"],
  ["liyosel", "lyocell"],
  ["jüt", "jute"],
].map(([mot, francais]) => [new RegExp(`(?<!\\p{L})${mot.replace(/i/g, "[iİı]")}(?!\\p{L})`, "giu"), francais]);

/** « 95% 有机棉，5% 氨纶 » → « 95 % coton bio, 5 % élasthanne » ; « %95 pamuk » → « 95 % pamuk » ; sinon, texte inchangé. */
export function compositionSaisie(texte: string): string {
  if (isChinese(texte)) {
    // « 棉，5% 氨纶 » : la virgule entre deux matières ne doit pas être prise pour celle d'un nombre (« 33,3 % »)
    const net = texte.normalize("NFKC").replace(/(?<!\d)[,;、]/g, " ");
    // une seule matière sans pourcentage (« 棉 ») vaut 100 %, comme en français
    const { parts } = compositionInText(/\d/.test(net) ? net : `100% ${net}`);
    return parts ? compositionLabel(parts) : net;
  }
  const lisible = texte.replace(/(?<!\d\s?)%\s?(\d{1,3}(?:[.,]\d{1,2})?)/g, "$1 %");
  return TURC.reduce((t, [motif, francais]) => t.replace(motif, francais), lisible);
}

const cle = (nom: string) =>
  nom
    .trim()
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}]+/gu, " ")
    .trim();

/** Noms courts en usage, absents des données Unicode. */
const USUELS: Record<string, string> = { 孟加拉: "BD", 印尼: "ID", 韩国: "KR", 台湾: "TW", 香港: "HK", 中國: "CN", 印度尼西亞: "ID", 孟加拉國: "BD" };

let index: Map<string, string> | null = null;
/** Nom de pays en turc ou en chinois → nom français. Construit au premier usage, avec les noms Unicode du navigateur. */
function paysParNom(): Map<string, string> {
  if (index) return index;
  index = new Map();
  try {
    const francais = new Intl.DisplayNames(["fr"], { type: "region" });
    const langues = ["tr", "zh-Hans", "zh-Hant"].map((l) => new Intl.DisplayNames([l], { type: "region" }));
    const lettres = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
    for (const code of lettres.flatMap((a) => lettres.map((b) => a + b))) {
      const nom = francais.of(code);
      if (!nom || nom === code) continue;
      for (const l of langues) {
        const k = cle(l.of(code) ?? "");
        if (k && !index.has(k)) index.set(k, nom);
      }
    }
    for (const [nom, code] of Object.entries(USUELS)) index.set(cle(nom), francais.of(code) ?? code);
  } catch {
    // navigateur sans noms de pays : la saisie part telle quelle, le serveur explique ce qu'il ne comprend pas
  }
  return index;
}

/** « Çin », « 土耳其 » → « Chine », « Turquie » ; un nom que le serveur connaît déjà reste tel quel. */
export function paysSaisi(texte: string): string {
  return paysParNom().get(cle(texte)) ?? texte;
}
