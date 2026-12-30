import assert from "node:assert/strict";
import { test } from "node:test";
import { adresseRayon, derniersDeclares, parImpact, parMarque } from "./rayonsBoutique.ts";
import type { Product } from "./types.ts";

const v = (ean: string, marque: string, eco_cost: number | null, source_date: string | null) => ({ ean, brand: { name: marque }, eco_cost, source_date }) as Product;
const marqueDe = (p: Product) => p.brand.name;
const L = [
  v("1", "Loom", 737, "2026-10-05"),
  v("2", "Tuffery", 440, "2026-10-27"),
  v("3", "Tuffery", 541, "2026-10-27"),
  v("4", "1083", 1143, "2025-12-03"),
  v("5", "Loom", 1532, "2026-11-16"),
  v("6", "American Vintage", null, null),
];
const eans = (l: Product[]) => l.map((p) => p.ean).join("");

test("plus petits impacts : le coût officiel décide, sans coût à la fin", () => {
  assert.equal(eans(parImpact(L)), "231456");
  assert.equal(eans(L), "123456", "la liste d'origine n'est pas modifiée");
});

test("derniers déclarés : du plus récent au plus ancien, une seule fois par marque, jamais sans date", () => {
  assert.equal(eans(derniersDeclares(L, marqueDe, 5)), "524");
  assert.equal(eans(derniersDeclares(L, marqueDe, 2)), "52");
});

test("marques : ordre alphabétique, tous leurs vêtements", () => {
  const m = parMarque(L, marqueDe);
  assert.deepEqual(m.map((g) => g.marque), ["1083", "American Vintage", "Loom", "Tuffery"]);
  assert.equal(eans(m[2].produits), "15");
});

test("adresse d'un rayon", () => {
  assert.equal(adresseRayon("T-shirt"), "t-shirt");
  assert.equal(adresseRayon("Mr Marvis"), "mr-marvis");
  assert.equal(adresseRayon("Gérard Darel"), "gerard-darel");
});
