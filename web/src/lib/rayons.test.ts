// node --experimental-strip-types --test src/lib/rayons.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { filtrer, INCONNU, regrouper, valeurs, type LigneRayon } from "./rayons.ts";

const l = (marque: string | null, type: string | null, note: LigneRayon["note"], vues: number, alternatives = 0): LigneRayon => ({ marque, type, note, vues, alternatives, detail: 0, quittent: 0 });
const LIGNES = [l("Kiabi", "Jean", "D", 20, 10), l("Kiabi", "Pull", "B", 20, 2), l("Zeeman", "Jean", "D", 29, 29), l(null, "Pull", null, 1)];

test("regroupement : sommes par marque, de la plus vue à la moins vue", () => {
  const g = regrouper(LIGNES, (x) => x.marque);
  assert.deepEqual(g.map((x) => [x.cle, x.vues]), [["Kiabi", 40], ["Zeeman", 29], [INCONNU, 1]]);
  assert.equal(g[0].alternatives, 30);
});

test("aucun pourcentage sous 30 vues", () => {
  const zeeman = regrouper(LIGNES, (x) => x.marque)[1];
  assert.deepEqual([zeeman.alternatives, zeeman.detail, zeeman.quittent], [null, null, null]);
});

test("choix d'une marque et d'un type ; vide = tout", () => {
  assert.equal(filtrer(LIGNES, "", "").length, 4);
  assert.equal(filtrer(LIGNES, "Kiabi", "Jean").length, 1);
  assert.equal(filtrer(LIGNES, "Zeeman", "Pull").length, 0);
  assert.deepEqual(valeurs(LIGNES, "marque"), ["Kiabi", "Zeeman"]);
});
