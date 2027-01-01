import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { PHOTOS } from "./teintes.ts";

test("chaque type photographié existe dans les 14 couleurs", () => {
  const types = Object.values(PHOTOS).map((x) => x.photo);
  const couleurs = [...new Set([...readFileSync(new URL("./teintes.ts", import.meta.url), "utf8").matchAll(/nom: "([a-z]+)"/g)].map((m) => m[1]))];
  assert.equal(types.length, 10);
  assert.equal(couleurs.length, 14);
  for (const t of types) for (const c of couleurs) assert.ok(existsSync(new URL(`../../public/vetements/${t}-${c}.webp`, import.meta.url)), `${t}-${c}`);
});
