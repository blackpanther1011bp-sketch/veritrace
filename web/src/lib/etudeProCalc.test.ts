// node --experimental-strip-types --test src/lib/etudeProCalc.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { graduations, mieuxQue, noteDuCentile, piles, pretes, vuesMarque } from "./etudeProCalc.ts";
import { EXEMPLE, MARQUES, PLAN, RAYONS } from "./etudeProDonnees.ts";

const tshirt = RAYONS[0];

test("données : 11 types de vêtement, 99 centiles croissants, 208 marques, 1 200 vues simulées", () => {
  assert.equal(RAYONS.length, 11);
  for (const r of RAYONS) {
    assert.equal(r.points.length, 99);
    assert.ok(r.points.every((p, i) => i === 0 || p >= r.points[i - 1]), r.type);
  }
  assert.equal(MARQUES.length, 208);
  assert.equal(MARQUES.reduce((s, n) => s + n, 0), 1_062_917);
  assert.equal(EXEMPLE.reduce((s, e) => s + e.vues, 0), 1200);
});

test("note : mêmes seuils que l'appli (10, 30, 60 et 80 % du registre), l'exemple tombe sur sa note", () => {
  assert.deepEqual([1, 10, 11, 30, 31, 60, 61, 80, 81, 99].map(noteDuCentile), ["A", "A", "B", "B", "C", "C", "D", "D", "E", "E"]);
  for (const e of EXEMPLE) assert.equal(noteDuCentile(100 - mieuxQue(tshirt.points, e.points)), e.note);
});

test("place d'un vêtement : part du rayon qui fait moins bien, bornée de 1 à 99 %", () => {
  assert.equal(mieuxQue(tshirt.points, 640), 65);
  assert.equal(mieuxQue(tshirt.points, 1), 99);
  assert.equal(mieuxQue(tshirt.points, 999_999), 1);
});

test("nuage : les 99 points sont tous placés, dans des colonnes valides", () => {
  for (const colonnes of [15, 44]) {
    const p = piles(tshirt.points, colonnes);
    assert.equal(p.length, 99);
    assert.ok(p.every((d) => d.colonne >= 0 && d.colonne < colonnes && d.rang >= 0));
    assert.equal(new Set(p.map((d) => `${d.colonne}/${d.rang}`)).size, 99);
  }
});

test("marques prêtes : 17 à 110 marques selon l'audience et la durée, repère de 385 vues", () => {
  assert.equal(pretes(PLAN["fin 2027"].scans, 1, 385).marques, 17);
  assert.equal(pretes(PLAN["fin 2027"].scans, 3, 385).marques, 48);
  assert.deepEqual(pretes(PLAN["fin 2028"].scans, 3, 385), { marques: 92, types: 11 });
  assert.equal(pretes(PLAN["fin 2029"].scans, 3, 385).marques, 110);
  assert.equal(pretes(PLAN["fin 2027"].scans, 1, 385).types, 10);
  assert.equal(Math.round(vuesMarque(MARQUES[29], 25_000)), 240);
});

test("graduations : rondes, dans l'intervalle", () => {
  assert.deepEqual(graduations(360, 1265, 7), [400, 600, 800, 1000, 1200]);
  for (const r of RAYONS) {
    const g = graduations(r.points[0], r.points[95], 6);
    assert.ok(g.length >= 2 && g.length <= 8, `${r.type} ${g}`);
    assert.ok(g.every((v) => v >= r.points[0] && v <= r.points[95]));
  }
});
