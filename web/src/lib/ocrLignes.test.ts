// node --experimental-strip-types --test src/lib/ocrLignes.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { alignBoxes, boundsOf, boxesOf, crop, decode, smallestBox, textOf, type TextBox } from "./ocrLignes.ts";

const presque = (a: number, b: number, marge: number) => assert.ok(Math.abs(a - b) <= marge, `${a} au lieu de ${b}`);

/** Carte de probabilité avec des bandes de texte inclinées. */
function carte(w: number, h: number, bandes: { cx: number; cy: number; l: number; e: number; deg: number }[], valeur = 0.9): Float32Array {
  const map = new Float32Array(w * h);
  for (const b of bandes) {
    const a = (b.deg * Math.PI) / 180;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const [dx, dy] = [x + 0.5 - b.cx, y + 0.5 - b.cy];
        const u = dx * Math.cos(a) + dy * Math.sin(a);
        const v = dy * Math.cos(a) - dx * Math.sin(a);
        if (Math.abs(u) <= b.l / 2 && Math.abs(v) <= b.e / 2) map[y * w + x] = valeur;
      }
    }
  }
  return map;
}

test("plus petit rectangle : le côté long donne l'angle", () => {
  const b = smallestBox([[0, 0], [100, 0], [100, 10], [0, 10], [50, 5]]);
  assert.deepEqual([b.cx, b.cy, b.w, b.h], [50, 5, 100, 10]);
  presque(((b.angle % Math.PI) + Math.PI) % Math.PI, 0, 1e-9);
});

test("lignes inclinées retrouvées, à l'échelle de l'image d'origine ; bruit pâle écarté", () => {
  const map = carte(200, 200, [{ cx: 100, cy: 70, l: 120, e: 8, deg: -14 }, { cx: 100, cy: 110, l: 90, e: 8, deg: -14 }]);
  const pale = carte(200, 200, [{ cx: 60, cy: 180, l: 50, e: 8, deg: 0 }], 0.4);
  const { angle, boxes } = alignBoxes(boxesOf(map.map((v, i) => Math.max(v, pale[i])), 200, 200, 2, 2));
  assert.equal(boxes.length, 2);
  presque((angle * 180) / Math.PI, -14, 1.5);
  presque(boxes[0].cx, 200, 3);
  presque(boxes[0].cy, 140, 3);
  assert.ok(boxes[0].w > 240 && boxes[0].h > 16, "cadre agrandi autour des lettres");
});

test("un mot court prend le sens des autres lignes", () => {
  const box = (cx: number, cy: number, w: number, h: number, angle: number): TextBox => ({ cx, cy, w, h, angle });
  const { boxes } = alignBoxes([box(100, 20, 200, 20, 0), box(10, 60, 24, 20, Math.PI / 2)]);
  presque(boxes[1].angle, 0, 1e-9);
  assert.deepEqual([boxes[1].w, boxes[1].h], [20, 24]);
});

test("ordre de lecture : colonnes « matière … pourcentage » réunies, étiquette à l'envers comprise", () => {
  const ligne = (text: string, cx: number, cy: number) => ({ text, box: { cx, cy, w: 60, h: 20, angle: 0 } });
  const lignes = [ligne("5%", 200, 52), ligne("氨纶", 40, 50), ligne("95%", 200, 20), ligne("棉", 40, 21)];
  assert.equal(textOf(lignes, 0), "棉 95%\n氨纶 5%");
  assert.equal(textOf(lignes, Math.PI), "5% 氨纶\n95% 棉");
});

test("réponse du modèle : une lettre tenue sur plusieurs colonnes n'est écrite qu'une fois", () => {
  const signes = ["a", "b", " "];
  const colonnes = [0, 1, 1, 0, 1, 2, 2, 0];
  const probs = new Float32Array(colonnes.length * 4).fill(0.02);
  colonnes.forEach((c, i) => (probs[i * 4 + c] = 0.94));
  const { text, sure } = decode(probs, colonnes.length, 4, signes);
  assert.equal(text, "aab");
  presque(sure, 0.94, 1e-6);
});

test("ligne redressée : 48 pixels de haut, retournée si besoin", () => {
  // moitié gauche noire, moitié droite blanche
  const [w, h] = [200, 100];
  const rgba = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w / 2; x++) rgba.set([0, 0, 0, 255], (y * w + x) * 4);
  const box = { cx: 100, cy: 50, w: 100, h: 24, angle: 0 };
  const droit = crop(rgba, w, h, box, false);
  assert.equal(droit.width, 200);
  assert.deepEqual([droit.data[5], droit.data[195]], [-1, 1]);
  const envers = crop(rgba, w, h, box, true);
  assert.deepEqual([envers.data[5], envers.data[195]], [1, -1]);
});

test("cadre droit autour d'un cadre incliné", () => {
  const b = boundsOf({ cx: 50, cy: 50, w: 40, h: 20, angle: Math.PI / 2 });
  assert.deepEqual([b.x0, b.y0, b.x1, b.y1].map(Math.round), [40, 30, 60, 70]);
});
