import assert from "node:assert/strict";
import { test } from "node:test";
import { pagesDEssai } from "./router.ts";

test("le magasin en 3D reste hors du site public", () => {
  for (const h of ["veritrace-wine.vercel.app", "veritrace-studiokante.vercel.app", "veritrace-git-main-studiokante.vercel.app"]) assert.equal(pagesDEssai(h), false);
  for (const h of ["localhost", "veritrace-git-essai-magasin-studiokante.vercel.app"]) assert.equal(pagesDEssai(h), true);
});
