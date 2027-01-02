import assert from "node:assert/strict";
import { test } from "node:test";
import { auPlusPres, chemin, devantVetement, ecart, glisser, libre, toutDroit } from "./chemin.ts";
import { PLAN } from "./plan.ts";

test("le plan : sept rayons de six vêtements, tous accessibles depuis l'entrée", () => {
  assert.equal(PLAN.rayons.length, 7);
  const entree = { x: 0, z: -1.6 };
  assert.ok(libre(PLAN, entree));
  for (const r of PLAN.rayons) {
    assert.equal(r.places.length, 6, r.titre);
    assert.ok(libre(PLAN, { x: r.devant[0], z: r.devant[1] }), `devant ${r.titre}`);
    for (const p of r.places) {
      const ici = devantVetement(PLAN, r, p);
      assert.ok(Math.hypot(ici.x - p[0], ici.z - p[2]) < 1.4, `${r.titre} : trop loin du cintre`);
      const route = chemin(PLAN, entree, ici);
      assert.ok(route.length > 0, `${r.titre} : pas de chemin`);
      let avant = entree;
      for (const q of route) {
        assert.ok(toutDroit(PLAN, avant, q), `${r.titre} : le chemin traverse un obstacle`);
        avant = q;
      }
    }
  }
});

test("on contourne la table, on glisse le long, on ne traverse jamais", () => {
  const [avant, apres] = [{ x: 0, z: -3.6 }, { x: 0, z: -6.4 }];
  assert.ok(!toutDroit(PLAN, avant, apres), "la table est entre les deux");
  assert.ok(chemin(PLAN, avant, apres).length >= 2);
  let p = { x: 0.3, z: -4 };
  for (let i = 0; i < 200; i++) p = glisser(PLAN, p, { x: 0.02, z: -0.03 });
  assert.ok(libre(PLAN, p) && p.z < -6, JSON.stringify(p));
  assert.ok(libre(PLAN, auPlusPres(PLAN, { x: 0, z: -4.9 })), "un clic sur la table mène à côté");
});

test("écart d'angle : toujours le plus court", () => {
  assert.ok(Math.abs(ecart(3, -3) - (2 * Math.PI - 6)) < 1e-9);
});
