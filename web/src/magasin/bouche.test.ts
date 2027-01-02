import assert from "node:assert/strict";
import { test } from "node:test";
import { bouche, devinerSons, relireSons, type Bouche, type Son } from "./bouche.ts";

const a = (s: readonly Son[], t: number): Bouche => bouche(s, t, { ouverte: 0, ronde: 0, serre: 0, dents: 0 });

test("les sons mesurés se relisent : une forme, une durée, et les longs silences d'un seul morceau", () => {
  const { depart, sons } = relireSons("4 _5p7aa_z_3");
  assert.equal(depart, 0.04);
  assert.deepEqual(sons.map((s) => [s.forme, Math.round(s.debut * 100), Math.round(s.fin * 100)]), [["_", 0, 5], ["p", 5, 12], ["a", 12, 22], ["_", 22, 60]]);
});

test("« papa ou moi » : les lèvres se ferment sur p et m, s'ouvrent sur a, s'arrondissent sur ou", () => {
  const { sons } = relireSons("0 _ap8ahp8ah_4yf_4p8aj_a");
  const milieu = (i: number) => (sons[i].debut + sons[i].fin) / 2;
  for (const i of [1, 3, 8]) {
    // elle se prépare un peu avant le son
    const b = a(sons, milieu(i) - 0.035);
    assert.ok(b.ouverte < 0.12 && b.serre > 0.8, `${sons[i].forme} : ${JSON.stringify(b)}`);
  }
  for (const i of [2, 4, 9]) assert.ok(a(sons, milieu(i) - 0.035).ouverte > 0.75, `a : ${JSON.stringify(a(sons, milieu(i)))}`);
  const ou = a(sons, milieu(6) - 0.035);
  assert.ok(ou.ronde > 0.8 && ou.ouverte < 0.35, JSON.stringify(ou));
  // avant et après, elle est fermée, et elle ne saute jamais
  assert.equal(a(sons, -1).ouverte, 0);
  assert.equal(a(sons, 9).ouverte, 0);
  let avant = 0;
  for (let t = -0.3; t < 2; t += 1 / 60) {
    const b = a(sons, t);
    assert.ok(Math.abs(b.ouverte - avant) < 0.42, `${t} : ${avant} → ${b.ouverte}`);
    avant = b.ouverte;
  }
});

test("sans mesure, les sons se devinent, sur la durée demandée", () => {
  const s = devinerSons("Ce T-shirt a la note D.", 3);
  assert.ok(Math.abs(s[s.length - 1].fin - 3) < 0.001);
  for (let i = 1; i < s.length; i++) assert.ok(Math.abs(s[i].debut - s[i - 1].fin) < 1e-9);
  assert.ok(s.some((x) => x.forme === "S") && s.some((x) => x.lettre === 3));
});
