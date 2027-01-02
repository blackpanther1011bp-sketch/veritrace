// La forme de la bouche à chaque instant. Une bouche ne saute pas d'un son à l'autre : elle prépare déjà le suivant en finissant
// le précédent. On mélange donc les sons voisins, et ceux qui ferment les lèvres (p, b, m) l'emportent toujours.
import { sons as enSons } from "./ouie.ts";

/** Un son : sa forme de bouche, et quand on l'entend, en secondes depuis le début. `lettre` : sa place dans le texte. */
export interface Son {
  forme: string;
  debut: number;
  fin: number;
  lettre?: number;
}
export interface Bouche {
  /** la mâchoire, de 0 à 1 */
  ouverte: number;
  /** de -1, étirée comme sur « i », à 1, en avant comme sur « ou » */
  ronde: number;
  /** les lèvres se pressent : p, b, m */
  serre: number;
  /** la lèvre du bas va toucher les dents : f, v */
  dents: number;
}
/** ouverte, ronde, serre, dents, et son poids face à ses voisins */
const FORMES: Record<string, [number, number, number, number, number]> = {
  a: [1, 0, 0, 0, 1], E: [0.68, -0.35, 0, 0, 1], e: [0.46, -0.55, 0, 0, 1], "9": [0.5, 0.35, 0, 0, 0.9], "8": [0.38, 0.75, 0, 0, 1], O: [0.68, 0.6, 0, 0, 1], o: [0.44, 0.95, 0, 0, 1], i: [0.24, -0.8, 0, 0, 1], y: [0.2, 1, 0, 0, 1.1],
  "@": [0.88, 0.2, 0, 0, 1], "5": [0.74, -0.3, 0, 0, 1], "3": [0.48, 0.85, 0, 0, 1],
  p: [0, 0, 1, 0, 7], f: [0.08, 0, 0, 1, 3.5], S: [0.2, 0.75, 0, 0, 1], s: [0.13, -0.3, 0, 0, 0.9], t: [0.24, -0.05, 0, 0, 0.45], l: [0.34, 0, 0, 0, 0.4], k: [0.32, 0, 0, 0, 0.35],
  _: [0, 0, 0, 0, 1],
};
/** les lèvres se préparent un peu avant le son : c'est ce qu'on a l'habitude de voir */
const AVANCE = 0.035;
/** jusqu'où un son déborde sur ses voisins, en secondes */
const BORD = 0.042;

export function bouche(suite: readonly Son[], t: number, b: Bouche): Bouche {
  b.ouverte = b.ronde = b.serre = b.dents = 0;
  const la = t + AVANCE;
  const n = suite.length;
  if (!n || la < suite[0].debut - 0.2 || la > suite[n - 1].fin + 0.2) return b;
  // le premier son qui peut encore compter
  let [bas, haut] = [0, n];
  while (bas < haut) {
    const m = (bas + haut) >> 1;
    if (suite[m].fin < la - 0.16) bas = m + 1;
    else haut = m;
  }
  let total = 0;
  for (let i = bas; i < n && suite[i].debut < la + 0.16; i++) {
    const { forme, debut, fin } = suite[i];
    const [ouverte, ronde, serre, dents, poids] = FORMES[forme] ?? FORMES.k;
    // dedans, il compte pleinement au milieu, moins vers ses bords
    const milieu = (debut + fin) / 2;
    const loin = Math.max(0, Math.abs(la - milieu) - (fin - debut) * 0.3) / BORD;
    const k = poids * Math.exp(-loin * loin);
    b.ouverte += k * ouverte;
    b.ronde += k * ronde;
    b.serre += k * serre;
    b.dents += k * dents;
    total += k;
  }
  // entre deux phrases, loin de tout son : la bouche se repose
  total = Math.max(total, 0.05);
  b.ouverte /= total;
  b.ronde /= total;
  b.serre /= total;
  b.dents /= total;
  return b;
}

/**
 * Relit ce que scripts/voix-levres.py a mesuré sur un enregistrement : « 4 _5k7a9… ». Le nombre : quand on commence à entendre,
 * en centièmes de seconde ; puis chaque forme et sa durée.
 */
export function relireSons(code: string): { depart: number; sons: Son[] } {
  const [depart, suite] = code.split(" ");
  const sons: Son[] = [];
  let t = 0;
  for (let i = 0; i + 1 < suite.length; i += 2) {
    const fin = t + parseInt(suite[i + 1], 36) / 100;
    const avant = sons[sons.length - 1];
    if (avant?.forme === suite[i] && Math.round((avant.fin - avant.debut) * 100) === 35) avant.fin = fin;
    else sons.push({ forme: suite[i], debut: t, fin });
    t = fin;
  }
  return { depart: Number(depart) / 100, sons };
}

/** les signes de ouie.ts : leur forme de bouche, et leur durée habituelle */
const SIGNES: Record<string, [string, number]> = {
  a: ["a", 0.1], "@": ["@", 0.12], e: ["e", 0.09], "9": ["9", 0.09], "5": ["5", 0.12], o: ["o", 0.1], "3": ["3", 0.12], i: ["i", 0.085], y: ["y", 0.09], u: ["y", 0.09],
  p: ["p", 0.07], b: ["p", 0.07], m: ["p", 0.075], f: ["f", 0.075], v: ["f", 0.065], S: ["S", 0.08], Z: ["S", 0.07], s: ["s", 0.07], z: ["s", 0.06], t: ["t", 0.055], d: ["t", 0.055], n: ["t", 0.055], N: ["t", 0.06], l: ["l", 0.055],
};
/** la voix du téléphone est un peu ralentie (voir voix.ts) */
const LENTEUR = 1 / 0.9;
/** Devine les sons d'un texte, au rythme de la voix du téléphone, qu'on ne peut pas mesurer, ou sur `duree` secondes. */
export function devinerSons(texte: string, duree?: number): Son[] {
  const suite: Son[] = [];
  let t = 0;
  const ajouter = (forme: string, d: number, lettre: number) => suite.push({ forme, debut: t, fin: (t += d), lettre });
  for (const m of texte.matchAll(/[\p{L}\p{N}'’-]+|[,;:.!?…]/gu)) {
    if (/^[,;:.!?…]/.test(m[0])) {
      ajouter("_", /[,;:]/.test(m[0]) ? 0.16 : 0.32, m.index);
      continue;
    }
    // un nombre écrit en chiffres se dit en plusieurs mots
    const mot = /^\d+$/.test(m[0]) ? "a@i9".repeat(Math.min(3, m[0].length)).slice(0, m[0].length * 2) : enSons(m[0]);
    for (const x of mot) ajouter(...(SIGNES[x] ?? (["k", 0.055] as [string, number])), m.index);
  }
  const k = duree && t ? duree / t : LENTEUR;
  return suite.map((x) => ({ ...x, debut: x.debut * k, fin: x.fin * k }));
}
