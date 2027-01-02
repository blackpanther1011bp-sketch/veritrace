import assert from "node:assert/strict";
import { test } from "node:test";
import { Rythme } from "./rythme.ts";

/** Un téléphone dont chaque image prend `duree(finesse)` secondes ; renvoie la finesse à la fin. */
function visite(duree: (finesse: number) => number, images = 1200): number {
  const r = new Rythme();
  let f = 2;
  for (let i = 0; i < images; i++) f = r.image(duree(f), f) ?? f;
  return f;
}

test("un téléphone rapide garde toute la finesse", () => assert.equal(visite(() => 1 / 60), 2));
test("un téléphone un peu juste baisse la finesse, et s'arrête dès que le mouvement est fluide", () => {
  const f = visite((f) => Math.max(1 / 60, 0.0075 * f * f));
  assert.ok(f < 2 && f >= 1.4, String(f));
  assert.ok(0.0075 * f * f <= 1 / 50);
});
test("limité à 30 images par seconde par le téléphone lui-même : l'image reste fine", () => assert.equal(visite(() => 1 / 30), 2));
test("jamais en dessous d'un point par pixel ; une pause ne compte pas", () => {
  assert.equal(visite((f) => 0.03 * f), 1);
  const r = new Rythme();
  for (let i = 0; i < 500; i++) assert.equal(r.image(i % 2 ? 1 / 60 : 0.5, 2), null);
});
