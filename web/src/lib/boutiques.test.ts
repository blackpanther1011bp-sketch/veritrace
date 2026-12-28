import assert from "node:assert/strict";
import { test } from "node:test";
import { lienBoutique, lienOccasion } from "./boutiques.ts";
import type { Product } from "./types.ts";

// Liens vers les boutiques : références réelles du registre (28 décembre 2026).

const p = (id: number, reference: string | null, category = "Jean", data_source = "registre") =>
  ({ ean: "1", reference, category, data_source, brand: { id: `registre-${id}`, name: "X" } }) as unknown as Product;
/** Adresse sans l'origine ajoutée par VeriTrace. */
const adresse = (x: Product) => {
  const u = new URL(lienBoutique(x)!.url);
  assert.equal(u.searchParams.get("utm_source"), "veritrace");
  u.searchParams.delete("utm_source");
  u.searchParams.delete("utm_medium");
  return u.href;
};

test("page de l'article quand elle est connue", () => {
  assert.equal(adresse(p(80, "Le jean droit homme 2")), "https://www.loom.fr/fr-fr/products/jean-droit-homme");
  assert.equal(adresse(p(80, "La chemise coton-lin homme 1")), "https://www.loom.fr/fr-fr/products/chemise-coton-lin-homme");
  assert.equal(adresse(p(80, "Le t-shirt manches longues homme 1")), "https://www.loom.fr/fr-fr/products/t-shirt-manches-longues-homme");
  assert.equal(adresse(p(9, "Polo Homme droit lin Écru")), "https://www.ateliertuffery.com/products/polo-homme-droit-lin-ecru");
  assert.equal(adresse(p(9, "Ernest Chino Lin [AE]")), "https://www.ateliertuffery.com/products/chino-homme-droit-ajuste-100-lin-francais");
  assert.equal(adresse(p(9, "Alphonse Ecru [AE]")), "https://www.ateliertuffery.com/products/jean-homme-droit-ajuste-ecru");
  assert.equal(adresse(p(916, "The Linen Shirt - Felsons", "Chemise")), "https://www.mrmarvis.com/fr-fr/products/felsons-the-linen-shirt");
  assert.equal(adresse(p(1, "201nx00-do0x-bb0bba_bleu")), "https://www.1083.fr/201n-denimoriginal-coton-bio-bleu-201nx00-do0x-bb0bba-bleu.html");
});

test("sinon recherche du modèle dans la boutique", () => {
  assert.equal(adresse(p(80, "La marinière femme 1")), "https://www.loom.fr/search?q=marini%C3%A8re+femme");
  assert.equal(adresse(p(9, "Désiré Chanvre [AE]")), "https://www.ateliertuffery.com/search?q=D%C3%A9sir%C3%A9+Chanvre");
  assert.equal(adresse(p(8, "fux13ae26-astral")), "https://www.americanvintage-store.com/fr/fr/search?q=FUX13AE26");
  assert.equal(adresse(p(4, "30007393-MAARKOS WIKIPEDIA")), "https://www.armedangels.com/fr-fr/search?q=maarkos");
  assert.equal(adresse(p(1, "202nx00-sd0x-bb0bb0_noir")), "https://www.1083.fr/femme/jeans/filtre/modele-202.html");
  assert.equal(lienBoutique(p(8, "fux13ae26-astral"))!.precis, true);
});

test("sinon boutique ou rayon de la marque, annoncé comme tel", () => {
  for (const x of [p(916, "The Linen Shirt - Limoncellos", "Chemise"), p(916, "The Flannels - Hudsons", "Pantalon"), p(4, "30009190-FLORAL BARREL JEAN"), p(59, "ddv07d0164201", "Veste"), p(80, null)]) {
    assert.equal(lienBoutique(x)!.precis, false);
  }
  assert.equal(adresse(p(1, "209hx00-fd3x-bb0bb1_noir")), "https://www.1083.fr/femme/jeans.html");
  assert.equal(adresse(p(1, "111nx00-sd0x-bb0bb0_noir")), "https://www.1083.fr/homme/jeans.html");
  assert.equal(adresse(p(59, "x", "Veste")), "https://gerarddarel.com/collections/vestes");
  assert.equal(lienBoutique(p(102, "HPO", "T-shirt"))!.site, "greenweez.com");
});

test("aucun lien pour une marque inconnue, une démonstration ou une étiquette lue", () => {
  assert.equal(lienBoutique(p(709, "501")), null);
  assert.equal(lienBoutique(p(80, "Le jean droit homme 2", "Jean", "etiquette")), null);
  assert.equal(lienBoutique(p(80, "Le jean droit homme 2", "Jean", "demo")), null);
});

test("une référence piégée ne change pas de site", () => {
  for (const ref of ["https://exemple.test/", "../../@exemple.test", "javascript:alert(1)", "?q=x&utm_source=autre", "Le \"><script>"]) {
    for (const id of [80, 9, 8, 4, 916, 1]) {
      const l = lienBoutique(p(id, ref))!;
      assert.match(l.url, /^https:\/\/(www\.loom\.fr|www\.ateliertuffery\.com|www\.americanvintage-store\.com|www\.armedangels\.com|www\.mrmarvis\.com|www\.1083\.fr)\//);
      assert.equal(new URL(l.url).searchParams.getAll("utm_source").join(), "veritrace");
    }
  }
});

test("occasion : recherche du même type chez Label Emmaüs", () => {
  assert.match(lienOccasion("Maillot de bain")!, /^https:\/\/www\.label-emmaus\.co\/fr\/catalogue\/mode\/\?q=maillot\+de\+bain&/);
  assert.equal(lienOccasion("Chaussettes"), null);
});
