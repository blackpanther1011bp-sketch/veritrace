import assert from "node:assert/strict";
import { test } from "node:test";
import { DUREE_MS, estVide, lireBrouillon, type Brouillon } from "./brouillon.ts";

const VIDE = {
  etape: 1,
  form: { company: "", product_name: "", filled_by: "", air_transport_pct: "0" },
  workshops: [{ stage: "teinture", name: "", public: false }, { stage: "confection", name: "", public: false }],
  prive: false,
} as unknown as Brouillon;
const brut = (d: object) => JSON.stringify({ le: 1000, etape: 2, form: { product_name: "Chemise" }, workshops: [], prive: true, ...d });

test("brouillon repris : champs, étape, ateliers, visibilité", () => {
  const b = lireBrouillon(brut({ workshops: [{ stage: "confection", name: "Atelier Casa", public: true }] }), VIDE, 2000)!;
  assert.equal(b.etape, 2);
  assert.equal(b.form.product_name, "Chemise");
  assert.equal(b.form.air_transport_pct, "0"); // champ absent du brouillon : valeur de départ
  assert.deepEqual(b.workshops[1], { stage: "confection", name: "Atelier Casa", public: true });
  assert.equal(b.prive, true);
});

test("brouillon refusé : absent, abîmé, vide, ou de plus de 30 jours", () => {
  assert.equal(lireBrouillon(null, VIDE, 2000), null);
  assert.equal(lireBrouillon("{pas du json", VIDE, 2000), null);
  assert.equal(lireBrouillon(brut({ form: {}, prive: false }), VIDE, 2000), null);
  assert.ok(lireBrouillon(brut({}), VIDE, 1000 + DUREE_MS));
  assert.equal(lireBrouillon(brut({}), VIDE, 1001 + DUREE_MS), null);
});

test("valeurs inattendues écartées : type faux, champ inconnu, rôle inconnu, étape inconnue", () => {
  const b = lireBrouillon(brut({ etape: 9, form: { product_name: "Chemise", company: 12, filled_by: "pirate", autre: "x" } }), VIDE, 2000)!;
  assert.equal(b.etape, 1);
  assert.equal(b.form.company, "");
  assert.equal(b.form.filled_by, "");
  assert.equal("autre" in b.form, false);
});

test("estVide", () => {
  assert.equal(estVide(VIDE, VIDE), true);
  assert.equal(estVide({ ...VIDE, form: { ...VIDE.form, company: "A" } }, VIDE), false);
});
