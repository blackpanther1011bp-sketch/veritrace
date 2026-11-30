// node --experimental-strip-types --test src/lib/version.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { isStaleChunkError, reloadForNewVersion } from "./version.ts";

test("fichier d'une ancienne version du site : reconnu dans les trois navigateurs", () => {
  // Chrome, Firefox, Safari
  assert.ok(isStaleChunkError(new TypeError("Failed to fetch dynamically imported module: https://veritrace-wine.vercel.app/assets/LabelLiveScreen-CHcEv7QM.js")));
  assert.ok(isStaleChunkError(new TypeError("error loading dynamically imported module: https://x/assets/a.js")));
  assert.ok(isStaleChunkError(new TypeError("Importing a module script failed.")));
  assert.ok(isStaleChunkError(new Error("Unable to preload CSS for /assets/index.css")));
  // autres erreurs : l'écran d'erreur habituel
  assert.ok(!isStaleChunkError(new TypeError("Cannot read properties of undefined (reading 'name')")));
  assert.ok(!isStaleChunkError(null));
});

test("rechargement automatique : une fois par minute au plus, jamais en boucle", () => {
  const store = new Map<string, string>();
  let reloads = 0;
  const g = globalThis as unknown as Record<string, unknown>;
  g.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  g.window = { location: { reload: () => void reloads++ } };
  try {
    assert.equal(reloadForNewVersion(), true);
    assert.equal(reloadForNewVersion(), false); // la nouvelle version manque encore : on n'insiste pas
    assert.equal(reloads, 1);
    store.set("veritrace-rechargement", String(Date.now() - 61_000));
    assert.equal(reloadForNewVersion(), true);
    assert.equal(reloads, 2);
  } finally {
    delete g.sessionStorage;
    delete g.window;
  }
});
