import assert from "node:assert/strict";
import { test } from "node:test";
import { CARRURE, JOUR, placerBoule, plateau } from "./plateau.ts";

test("à l'image, il y a toujours un espace entre lui et ce qu'il montre", () => {
  for (const [demi, d] of [[0.84, 3], [0.93, 3.3], [1.1, 3], [1.9, 2.6]]) {
    const { lui, ecran, libre } = plateau(demi, d);
    const sonBord = (lui + CARRURE) / d;
    const bordEcran = (ecran.x - ecran.l / 2) / (d - ecran.z);
    assert.ok(bordEcran - sonBord >= (JOUR - 0.001) / d, `écran ${demi}`);
    assert.ok((ecran.x + ecran.l / 2) / (d - ecran.z) <= Math.min(1.3, demi) / d + 1e-6);
    for (const r of [0.3, 0.8, 1.4]) {
      const { x, z } = placerBoule(r, d, libre);
      const loin = Math.hypot(x, d - z);
      const bordBoule = Math.tan(Math.atan2(x, d - z) - Math.asin(r / loin));
      assert.ok(bordBoule >= libre[0] / d - 1e-6, `boule ${r} : ${bordBoule}`);
      assert.ok(loin >= d + 0.49 && loin <= d + 2.21);
    }
  }
});

test("une boule de taille courante se voit en entier", () => {
  const { libre } = plateau(0.93, 3.3);
  const { x, z } = placerBoule(0.8, 3.3, libre);
  const loin = Math.hypot(x, 3.3 - z);
  assert.ok(Math.tan(Math.atan2(x, 3.3 - z) + Math.asin(0.8 / loin)) <= 0.94 / 3.3);
});
