import assert from "node:assert/strict";
import { test } from "node:test";
import { gain } from "./gain.ts";
import { nomMarque } from "./marques.ts";
import { teintes } from "./teintes.ts";

test("gain : part du coût et kg de CO₂e en moins (jean Levi's et jean Tuffery du registre)", () => {
  const g = gain({ eco_cost: 4232.3, climate_kg: 19.09 }, { eco_cost: 1639.5, climate_kg: 7.25 })!;
  assert.equal(g.pourcent, 61);
  assert.ok(Math.abs(g.kg! - 11.84) < 0.001);
});

test("gain : rien d'annoncé sans coût, ou quand l'écart est trop faible ou dans le mauvais sens", () => {
  assert.equal(gain(null, { eco_cost: 100, climate_kg: 1 }), null);
  assert.equal(gain({ eco_cost: null, climate_kg: 5 }, { eco_cost: 100, climate_kg: 1 }), null);
  assert.equal(gain({ eco_cost: 1000, climate_kg: 5 }, { eco_cost: 960, climate_kg: 1 }), null);
  assert.equal(gain({ eco_cost: 1000, climate_kg: 5 }, { eco_cost: 1200, climate_kg: 1 }), null);
  assert.deepEqual(gain({ eco_cost: 1000, climate_kg: 5 }, { eco_cost: 500, climate_kg: 5.2 }), { pourcent: 50, kg: null });
});

test("teintes : la couleur nommée par la marque est reprise, deux voisins ne se ressemblent pas", () => {
  const jean = (reference: string | null) => ({ category: "Jean", name: "Jean", reference });
  const [ecru, noir] = teintes([jean("Alphonse Ecru [AE]"), jean("209hx00-fd3x-bb0bb1_noir")]);
  assert.equal(ecru.tissu, "#e9dfc9");
  assert.equal(noir.tissu, "#3a3c42");
  const suite = teintes(Array.from({ length: 12 }, () => jean(null)));
  suite.slice(1).forEach((t, i) => assert.notEqual(t, suite[i]));
});

test("marques du registre : les capitales deviennent lisibles, les noms courts et les sigles restent", () => {
  const attendus: [string, string][] = [
    ["SIX ET SEPT", "Six et Sept"],
    ["LE BON MARCHE  MAISON ARISTIDE BOUCICAUT", "Le Bon Marche Maison Aristide Boucicaut"],
    ["L'IMPERTINENTE", "L'Impertinente"],
    ["TAPE A L'OEIL", "Tape a l'Oeil"],
    ["TRB INTERNATIONAL SA", "TRB International SA"],
    ["IRO", "IRO"],
    ["BA&SH", "BA&SH"],
    ["Atelier Tuffery", "Atelier Tuffery"],
  ];
  for (const [brut, affiche] of attendus) assert.equal(nomMarque(brut), affiche);
});
