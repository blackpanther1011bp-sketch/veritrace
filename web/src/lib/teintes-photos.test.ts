import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

// Une photo manquante laisserait un cintre vide dans la vitrine : on compte les fichiers pour chaque type et chaque couleur.
test("chaque type photographié existe dans les 14 couleurs", () => {
  const lire = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");
  const couleurs = [...lire("./teintes.ts").matchAll(/nom: "(\w+)"/g)].map((m) => m[1]);
  const types = [...lire("../components/Vetement.tsx").matchAll(/photo: "([\w-]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(couleurs).size, 14);
  assert.equal(types.length, 10);
  for (const t of types) for (const c of couleurs) assert.ok(existsSync(new URL(`../../public/vetements/${t}-${c}.webp`, import.meta.url)), `${t}-${c}`);
});
