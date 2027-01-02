import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { articlesDe, plusGrandEcart, TYPES } from "./articles.ts";

test("chaque rayon va de A à E, les points montent avec la note, six marques différentes", () => {
  const vus = new Set<string>();
  for (const type of TYPES) {
    const a = articlesDe(type);
    assert.equal(a.length, 6);
    assert.equal(a.map((x) => x.grade).join(""), a.map((x) => x.grade).sort().join(""), type);
    assert.equal(a[0].grade + a[5].grade, "AE", type);
    for (let i = 1; i < 6; i++) assert.ok(a[i].eco_cost > a[i - 1].eco_cost, `${type} : ${a[i].marque}`);
    assert.equal(new Set(a.map((x) => x.marque)).size, 6, type);
    a.forEach((x) => {
      assert.match(x.ean, /^\d{13}$/);
      assert.ok(!vus.has(x.ean));
      vus.add(x.ean);
      assert.ok(existsSync(`public/vetements/${x.photo}.webp`), x.photo);
    });
  }
});

test("l'écart montré à l'écran est celui du rayon", () => {
  const { type, fois } = plusGrandEcart();
  const c = articlesDe(type).map((x) => x.eco_cost);
  assert.equal(fois, Math.max(...c) / Math.min(...c));
  assert.ok(fois > 3);
});
