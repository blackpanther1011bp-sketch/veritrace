// Apprend au guide à reconnaître les questions : node scripts/apprendre-guide.ts [--essai]
// scripts/questions-guide.json : pour chaque sujet, des façons de le demander ; « #argent », « #prive » et « #inconnu » pour ce
// dont il ne parle pas. Le résultat, public/guide/comprendre.bin, tient en 400 Ko et marche dans le téléphone, sans réseau.
// « --essai » : n'écrit rien, apprend sur quatre questions sur cinq et se juge sur la cinquième.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { CASES, CLASSES, indices } from "../src/guide/comprendre.ts";

const lire = (f: string) => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8")) as Record<string, string[]>;
type Exemple = { x: [number, number][]; y: number; q: string };
const exemples = (d: Record<string, string[]>): Exemple[] =>
  Object.entries(d).flatMap(([id, l]) => {
    const y = CLASSES.indexOf(id);
    if (y < 0) throw new Error(`Sujet inconnu : ${id}`);
    return l.map((q) => ({ x: [...indices(q)], y, q }));
  });
/** Un hasard toujours pareil : le même texte donne le même fichier. */
function hasard(graine: number) {
  return () => ((graine = Math.imul(graine ^ (graine >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0), ((graine ^ (graine >>> 13)) >>> 0) / 4294967296);
}
/** Régression logistique, un exemple après l'autre, avec des pas qui s'adaptent à chaque poids. */
export function apprendre(liste: Exemple[], tours = 35, oubli = 2.5e-4) {
  const [n, m] = [CLASSES.length, CASES + 1];
  const [w, g] = [new Float32Array(n * m), new Float32Array(n * m).fill(0.05)];
  const suite = liste.map((_, i) => i);
  const tirer = hasard(7);
  const s = new Float64Array(n);
  for (let t = 0; t < tours; t++) {
    for (let i = suite.length - 1; i > 0; i--) {
      const j = Math.floor(tirer() * (i + 1));
      [suite[i], suite[j]] = [suite[j], suite[i]];
    }
    for (const i of suite) {
      const { x, y } = liste[i];
      let max = -Infinity;
      for (let c = 0; c < n; c++) {
        let v = w[c * m + CASES];
        for (const [k, f] of x) v += f * w[c * m + k];
        s[c] = v;
        if (v > max) max = v;
      }
      let total = 0;
      for (let c = 0; c < n; c++) total += s[c] = Math.exp(s[c] - max);
      for (let c = 0; c < n; c++) {
        const e = s[c] / total - (c === y ? 1 : 0);
        if (Math.abs(e) < 1e-4) continue;
        const pas = (k: number, f: number) => {
          const o = c * m + k;
          const d = e * f + oubli * w[o];
          g[o] += d * d;
          w[o] -= (0.35 * d) / Math.sqrt(g[o]);
        };
        for (const [k, f] of x) pas(k, f);
        pas(CASES, 0.3);
      }
    }
  }
  return w;
}
export function ranger(w: Float32Array): ArrayBuffer {
  const max = w.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  const fichier = new ArrayBuffer(4 + w.length);
  new DataView(fichier).setFloat32(0, max / 127, true);
  const p = new Int8Array(fichier, 4);
  w.forEach((v, i) => (p[i] = Math.round((v / max) * 127)));
  return fichier;
}
if (process.argv[1]?.endsWith("apprendre-guide.ts")) {
  const questions = lire("./questions-guide.json");
  if (!process.argv.includes("--essai")) {
    mkdirSync(new URL("../public/guide/", import.meta.url), { recursive: true });
    const f = ranger(apprendre(exemples(questions)));
    writeFileSync(new URL("../public/guide/comprendre.bin", import.meta.url), new Uint8Array(f));
    console.log(`${Object.values(questions).flat().length} questions, ${CLASSES.length} réponses, ${Math.round(f.byteLength / 1024)} Ko`);
  } else {
    const { Classeur } = await import("../src/guide/comprendre.ts");
    const tout = Object.entries(questions);
    const garde = (i: number) => i % 5 !== 4;
    const k = new Classeur(ranger(apprendre(exemples(Object.fromEntries(tout.map(([id, l]) => [id, l.filter((_, i) => garde(i))]))))));
    let [n, un, trois] = [0, 0, 0];
    for (const [id, l] of tout) for (const q of l.filter((_, i) => !garde(i))) {
      const r = k.juger(q);
      n++;
      if (r[0].classe === id) un++;
      if (r.slice(0, 3).some((x) => x.classe === id)) trois++;
    }
    console.log(`${n} questions jamais vues : ${Math.round((100 * un) / n)} % justes, ${Math.round((100 * trois) / n)} % dans les trois premières`);
  }
}
