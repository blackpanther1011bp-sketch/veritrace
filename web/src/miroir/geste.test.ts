import assert from "node:assert/strict";
import { test } from "node:test";
import { apparier, balancer, lireMain, Lisseur, type Pt, versScene } from "./geste.ts";

const SCENE = { l: 1280, h: 720 };

test("miroir : la main levée à droite de l'image filmée apparaît à gauche", () => {
  assert.deepEqual(versScene({ x: 0.5, y: 0.5 }, { l: 1280, h: 720 }, SCENE), { x: 640, y: 360 });
  assert.equal(versScene({ x: 1, y: 0 }, { l: 1280, h: 720 }, SCENE).x, 0);
  assert.equal(versScene({ x: 0, y: 1 }, { l: 1280, h: 720 }, SCENE).x, 1280);
});

test("une caméra 4:3 remplit la scène : le haut et le bas dépassent", () => {
  assert.deepEqual(versScene({ x: 0, y: 0 }, { l: 640, h: 480 }, SCENE), { x: 1280, y: -120 });
});

const main = (ecart: number): Pt[] => {
  const p = Array.from({ length: 21 }, () => ({ x: 0, y: 0 }));
  p[9] = { x: 0, y: -100 };
  p[4] = { x: 0, y: -120 };
  p[8] = { x: ecart, y: -120 };
  return p;
};

test("pincer : deux seuils, une main qui tremble ne lâche pas le vêtement", () => {
  assert.equal(lireMain(main(20), false).pince, true);
  assert.equal(lireMain(main(45), false).pince, false, "trop ouverte pour prendre");
  assert.equal(lireMain(main(45), true).pince, true, "mais pas assez pour lâcher");
  assert.equal(lireMain(main(80), true).pince, false);
  assert.deepEqual(lireMain(main(20), false).prise, { x: 10, y: -120 });
});

test("pincer ne dépend pas de la distance à la caméra", () => {
  const loin = main(20).map((p) => ({ x: p.x / 4, y: p.y / 4 }));
  assert.equal(lireMain(loin, false).pince, true);
});

test("les deux mains gardent leur numéro quand la caméra les donne dans l'autre ordre", () => {
  const [g, d] = [{ x: 200, y: 300 }, { x: 900, y: 300 }];
  assert.deepEqual(apparier([g, d], [{ x: 905, y: 300 }, { x: 205, y: 300 }], 200), [1, 0]);
  assert.deepEqual(apparier([null, null], [d, g], 200), [0, 1]);
  assert.deepEqual(apparier([g, null], [d], 200), [null, 0], "une main nouvelle prend la place libre");
  assert.deepEqual(apparier([g, d], [], 200), [null, null]);
});

test("lissage : une main immobile qui tremble bouge moins", () => {
  const l = new Lisseur();
  const sorties = Array.from({ length: 60 }, (_, i) => l.passer(100 + (i % 2 ? 3 : -3), 1 / 30));
  const fin = sorties.slice(-10);
  assert.ok(Math.max(...fin) - Math.min(...fin) < 3);
});

test("balancement : le vêtement s'arrête, et ne s'emballe jamais après une image en retard", () => {
  let [a, v] = [0.6, 0];
  for (let i = 0; i < 300; i++) [a, v] = balancer(a, v, 1 / 30);
  assert.ok(Math.abs(a) < 0.01);
  [a, v] = balancer(0.5, 20, 2);
  assert.ok(Number.isFinite(a) && Math.abs(a) <= 0.9);
});
