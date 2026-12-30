import assert from "node:assert/strict";
import { test } from "node:test";
import { contreJour, mesurerLumiere } from "./lumiere.ts";

test("contre-jour : fond clair et visage sombre seulement", () => {
  assert.equal(contreJour({ visage: 0.08, fond: 0.95 }), 1, "fenêtre derrière");
  assert.equal(contreJour({ visage: 0.24, fond: 0.95 }), 0, "peau foncée bien éclairée devant un mur clair : on n'y touche pas");
  assert.equal(contreJour({ visage: 0.08, fond: 0.3 }), 0, "pièce sombre : ce n'est pas un contre-jour");
});

test("mesure : c'est le visage qui compte, pas le t-shirt noir", () => {
  const [l, h] = [16, 12];
  const image = new Uint8ClampedArray(l * h * 4);
  const masque = new Uint8ClampedArray(l * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < l; x++) {
      const i = (y * l + x) * 4;
      const dedans = y >= 2 && x >= 5 && x < 11;
      image.fill(!dedans ? 230 : y < 5 ? 102 : 5, i, i + 3);
      masque[i + 3] = dedans ? 255 : 0;
    }
  const m = mesurerLumiere(image, masque, l)!;
  assert.ok(Math.abs(m.visage - 0.4) < 0.01 && Math.abs(m.fond - 0.9) < 0.01, JSON.stringify(m));
  assert.equal(mesurerLumiere(image, new Uint8ClampedArray(l * h * 4), l), null, "personne en vue");
});
