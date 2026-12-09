// node --experimental-strip-types --test src/lib/etudesCalc.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  avancement,
  compte,
  dateCourte,
  echelle,
  etendueEtiquette,
  etiquettesVisibles,
  fiabilite,
  libellePeriode,
  libellePoint,
  margeErreur,
  pct,
  SEUIL_REPRESENTATIF,
} from "./etudesCalc.ts";

test("fiabilité : indicatif sous 30, tendance jusqu'à 384, représentatif dès 385", () => {
  assert.equal(fiabilite(0), "indicatif");
  assert.equal(fiabilite(29), "indicatif");
  assert.equal(fiabilite(30), "tendance");
  assert.equal(fiabilite(384), "tendance");
  assert.equal(fiabilite(385), "representatif");
  assert.equal(SEUIL_REPRESENTATIF, 385);
});

test("marge d'erreur d'une proportion (95 %, p = 50 %)", () => {
  assert.equal(margeErreur(385), 5); // le seuil représentatif donne ±5 points
  assert.equal(margeErreur(30), 18);
  assert.equal(margeErreur(5), 44);
  assert.equal(margeErreur(1), 98);
  assert.equal(margeErreur(0), null);
  assert.equal(margeErreur(Number.NaN), null);
});

test("avancement vers 385 visites, plafonné à 100", () => {
  assert.equal(avancement(0), 0);
  assert.equal(avancement(29), 8);
  assert.equal(avancement(385), 100);
  assert.equal(avancement(1000), 100);
});

test("pourcentages : arrondis, null sans total", () => {
  assert.equal(pct(4, 5), 80);
  assert.equal(pct(1, 3), 33);
  assert.equal(pct(0, 9), 0);
  assert.equal(pct(3, 0), null);
});

test("accords : 0 et 1 au singulier", () => {
  assert.equal(compte(0, "visite", "visites"), "0 visite");
  assert.equal(compte(1, "visite", "visites"), "1 visite");
  assert.equal(compte(2, "visite", "visites"), "2 visites");
  assert.equal(compte(1385, "visite", "visites").replace(/\s/g, " "), "1 385 visites");
});

test("libellés de période et de point", () => {
  assert.equal(libellePeriode(30), "les 30 derniers jours");
  assert.equal(libellePeriode(0), "tout l'historique");
  assert.equal(libellePeriode(12), "tout l'historique");
  assert.equal(libellePoint("2026-12-08", "jour"), "8 déc.");
  assert.equal(libellePoint("2026-11-02", "semaine"), "sem. du 2 nov.");
  assert.equal(dateCourte("2026-10-26"), "26 oct. 2026");
  assert.equal(dateCourte("pas une date"), "pas une date");
});

test("échelle de l'axe : maximum rond et graduations", () => {
  assert.deepEqual(echelle(0), { max: 1, graduations: [0, 1] });
  assert.deepEqual(echelle(3), { max: 3, graduations: [0, 1, 2, 3] });
  assert.deepEqual(echelle(14), { max: 15, graduations: [0, 5, 10, 15] });
  assert.deepEqual(echelle(19), { max: 20, graduations: [0, 5, 10, 15, 20] });
  assert.deepEqual(echelle(230), { max: 300, graduations: [0, 100, 200, 300] });
});

test("étiquettes de l'axe horizontal : sans chevauchement, premier et dernier gardés", () => {
  assert.deepEqual(etiquettesVisibles(6, 600), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(etiquettesVisibles(1, 300), [0]);
  assert.deepEqual(etiquettesVisibles(0, 300), []);
  const trente = etiquettesVisibles(30, 320); // téléphone : 4 places
  assert.equal(trente[0], 0);
  assert.equal(trente[trente.length - 1], 29);
  assert.ok(trente.length <= 4, `trop d'étiquettes : ${trente}`);
  // écart minimal entre deux étiquettes voisines
  for (let i = 1; i < trente.length; i++) assert.ok(trente[i] - trente[i - 1] >= 5, `étiquettes trop proches : ${trente}`);
});

test("étiquettes de l'axe : jamais de chevauchement au pixel (téléphone, ordinateur, jours et semaines)", () => {
  // cas du téléphone qui chevauchait : 6 semaines sur 290 px, libellés longs
  for (const [n, largeur, etiq] of [
    [6, 290, 109],
    [6, 290, 53],
    [7, 290, 53],
    [30, 290, 46],
    [30, 1100, 46],
    [90, 600, 53],
    [14, 360, 53],
  ] as const) {
    const idx = etiquettesVisibles(n, largeur, etiq);
    assert.equal(idx[idx.length - 1], n - 1, `dernier point toujours étiqueté (${n}, ${largeur})`);
    for (let k = 1; k < idx.length; k++) {
      const avant = etendueEtiquette(idx[k - 1], n, largeur, etiq);
      const apres = etendueEtiquette(idx[k], n, largeur, etiq);
      assert.ok(apres[0] - avant[1] >= 12, `chevauchement entre ${idx[k - 1]} et ${idx[k]} (${n} points, ${largeur} px, ${etiq} px) : ${idx}`);
    }
  }
  // axe trop court pour deux étiquettes : seule la dernière reste
  assert.deepEqual(etiquettesVisibles(2, 100, 60), [1]);
});
