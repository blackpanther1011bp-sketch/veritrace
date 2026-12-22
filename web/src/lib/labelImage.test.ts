// node --experimental-strip-types --test src/lib/labelImage.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanInk, findText } from "./labelImage.ts";

const W = 500;
const H = 490;

/** Étiquette dessinée au pixel : lignes de « lettres » (petits traits verticaux) sur un papier posé sur un tissu. */
function etiquette(degres: number, papier: number, encre: number): Uint8Array {
  const out = new Uint8Array(W * H);
  const [c, s] = [Math.cos((degres * Math.PI) / 180), Math.sin((degres * Math.PI) / 180)];
  let graine = 7;
  const alea = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = (x - W / 2) * c + (y - H / 2) * s;
      const v = (y - H / 2) * c - (x - W / 2) * s;
      let g = 90;
      if (Math.abs(u) < 150 && Math.abs(v) < 80) {
        g = papier;
        const ligne = Math.floor((v + 66) / 34);
        const dansLigne = v + 66 - ligne * 34;
        // quatre lignes de longueurs différentes, hautes de 13 pixels
        if (ligne >= 0 && ligne < 4 && dansLigne < 13 && u > -135 && u < 40 + ligne * 25 && ((u + 200) % 9) + ((ligne * 7 + Math.floor((u + 200) / 9)) % 3) < 4) g = encre;
      }
      out[y * W + x] = Math.max(0, Math.min(255, g + (alea() - 0.5) * 16));
    }
  }
  return out;
}

for (const [papier, encre, nom] of [[238, 30, "claire"], [28, 225, "noire"]] as const) {
  for (const degres of [0, 7, -14, 35, 88]) {
    test(`étiquette ${nom} penchée de ${degres}° : lignes trouvées`, () => {
      const zone = findText(etiquette(degres, papier, encre), W, H);
      assert.ok(zone, "aucune ligne trouvée");
      assert.ok(Math.abs(zone.angle - degres) <= 2, `angle trouvé : ${zone.angle}`);
      // la zone entoure le texte (environ 175 à 250 de large), pas le tissu autour
      assert.ok(zone.box.x1 - zone.box.x0 > 150 && zone.box.x1 - zone.box.x0 < 300, `largeur : ${zone.box.x1 - zone.box.x0}`);
      assert.ok(zone.box.y1 - zone.box.y0 < 170, `hauteur : ${zone.box.y1 - zone.box.y0}`);
    });
  }
}

test("tissu uni, sans étiquette : rien à lire", () => {
  assert.equal(findText(new Uint8Array(W * H).fill(120), W, H), null);
});

test("nettoyage : encre foncée sur fond blanc, même pour une étiquette noire", () => {
  for (const [papier, encre] of [[238, 30], [28, 225]]) {
    const image = etiquette(0, papier, encre);
    const net = cleanInk(image, W, H);
    const lettres: number[] = [];
    const fond: number[] = [];
    for (let y = H / 2 - 60; y < H / 2 + 60; y++) {
      for (let x = W / 2 - 120; x < W / 2 + 30; x++) (Math.abs(image[y * W + x] - encre) < 20 ? lettres : fond).push(net[y * W + x]);
    }
    const moyenne = (t: number[]) => t.reduce((a, b) => a + b, 0) / t.length;
    assert.ok(moyenne(lettres) < 60, `lettres : ${moyenne(lettres)}`);
    assert.ok(moyenne(fond) > 220, `fond : ${moyenne(fond)}`);
  }
});
