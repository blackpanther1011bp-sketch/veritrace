// node --experimental-strip-types --test src/lib/labelLive.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { compositionInText, compositionLabel, compositionMemory, labelLines, madeInFixed, textForServer } from "./labelLive.ts";

test("composition complète en plusieurs langues", () => {
  const r = compositionInText("60% COTTON / COTON / ALGODON\n40% POLYESTER\nMADE IN MOROCCO");
  assert.equal(r.complete, true);
  assert.equal(r.preview, "60 % cotton, 40 % polyester");
});

test("composition incomplète (image floue) : pas d'appel au serveur", () => {
  const r = compositionInText("60% COTTON\n4O% POLY");
  assert.equal(r.seen, true);
  assert.equal(r.complete, false);
});

test("étiquette turque %100 PAMUK", () => {
  assert.equal(compositionInText("%100 PAMUK\nMADE IN TURKEY").complete, true);
});

test("matière avant le pourcentage", () => {
  assert.equal(compositionInText("Cotton 95%\nElastane 5%").complete, true);
});

test("étiquette de prix sans composition", () => {
  const r = compositionInText("BIM 39,95 DH -20% PROMO");
  assert.equal(r.seen, false);
  assert.equal(r.complete, false);
});

test("cadre autour des lignes de composition seulement", () => {
  const box = labelLines([
    { text: "RN 12345 CA 678", bbox: { x0: 0, y0: 0, x1: 500, y1: 20 } },
    { text: "95% COTTON", bbox: { x0: 40, y0: 100, x1: 300, y1: 130 } },
    { text: "5% ELASTANE", bbox: { x0: 40, y0: 140, x1: 320, y1: 170 } },
    { text: "MADE IN MOROCCO", bbox: { x0: 30, y0: 200, x1: 360, y1: 230 } },
  ]);
  assert.deepEqual(box, { x0: 30, y0: 100, x1: 360, y1: 230 });
  assert.equal(labelLines([{ text: "WASH 30", bbox: { x0: 0, y0: 0, x1: 1, y1: 1 } }]), null);
});

test("doublure lue seule : on attend le tissu principal", () => {
  const blurry = compositionInText("SHELL / EXTERIOR\n5% COTTON ALGODON\n5% ELASTANE\nLINING / FORRO / DOUBLURE\n100% POLYESTER\nMADE IN MOROCCO");
  assert.equal(blurry.complete, false);
  const sharp = compositionInText("SHELL / EXTERIOR\n95% COTTON ALGODON\n5% ELASTANE\nLINING / FORRO / DOUBLURE\n100% POLYESTER");
  assert.equal(sharp.complete, true);
  assert.equal(sharp.preview, "95 % cotton, 5 % elastane");
});

test("99 % coton : on attend le 1 % d'élasthanne", () => {
  assert.equal(compositionInText("99% COTON COTTON BAUMWOLLE").complete, false);
  assert.equal(compositionInText("99% COTON COTTON BAUMWOLLE\n1% ELASTHANNE ELASTANE").preview, "99 % cotton, 1 % elastane");
});

test("mots mal lus : une ou deux lettres fausses", () => {
  // vraie lecture d'une étiquette de boxer (12 novembre 2026)
  assert.equal(compositionInText("100% Polyester/Po yeste,\nPolysster/Pollastere;").preview, "100 % polyester");
  assert.equal(compositionInText("80% Polyestor\n20% Elasthanme").preview, "80 % polyester, 20 % elastane");
  // mots proches qui ne sont pas des matières
  assert.equal(compositionInText("100% BUTTON\n100% BOTTOM").complete, false);
});

test("dernier pourcentage illisible ou % lu comme un chiffre : une seule valeur possible", () => {
  assert.equal(compositionInText("95% COTTON\n°% ELASTANE\nMADE IN BANGLADESH").preview, "95 % cotton, 5 % elastane");
  assert.equal(compositionInText("95% COTTON\n59% ELASTANE").preview, "95 % cotton, 5 % elastane");
  assert.equal(compositionInText("88% Recycled Polyester\n129% Elastane / Spandex").preview, "88 % recycled polyester, 12 % elastane");
  // une matière suit encore : on ne devine pas
  assert.equal(compositionInText("70% VISCOSE\n°% POLYAMIDE\n5% ELASTANE").complete, false);
  assert.equal(compositionInText("°% COTTON\n°% ELASTANE").complete, false);
});

test("composition répétée en plusieurs langues sur la même ligne", () => {
  assert.equal(compositionInText("EN 78% POLYAMIDE 22% ELASTANE\nFR 78% POLYAMIDE 22% ELASTHANNE").preview, "78 % polyamide, 22 % elastane");
});

test("coton bio et polyester recyclé gardés pour le serveur", () => {
  assert.equal(compositionInText("60% ORGANIC COTTON\n40% RECYCLED POLYESTER").preview, "60 % organic cotton, 40 % recycled polyester");
});

test("recoupement de plusieurs images : chaque pourcentage lu deux fois, total de 100 %", () => {
  const m = compositionMemory();
  const lire = (t: string) => m.add(compositionInText(t).partial);
  assert.equal(lire("70% Viscose"), null);
  assert.equal(lire("25% Polyamide\n5% Elastane"), null);
  assert.equal(lire("70% Viscose\n25% Polyamide\n9% Elastane"), null);
  assert.deepEqual(lire("5% Elastane"), [{ pct: 70, name: "viscose" }, { pct: 25, name: "polyamide" }, { pct: 5, name: "elastane" }]);
  m.clear();
  assert.equal(lire("5% Elastane"), null);
});

test("recoupement : deux étiquettes différentes ne se mélangent pas", () => {
  const m = compositionMemory();
  const lire = (t: string) => m.add(compositionInText(t).partial);
  lire("95% COTTON");
  lire("95% COTTON");
  for (let i = 0; i < 3; i++) assert.equal(lire("WASH 30"), null); // on passe à l'autre étiquette
  assert.equal(lire("5% ELASTANE"), null);
  assert.equal(lire("5% ELASTANE"), null);
});

test("composition affichée en français, comme sur la fiche", () => {
  assert.equal(compositionLabel([{ pct: 60, name: "organic cotton" }, { pct: 35, name: "recycled polyester" }, { pct: 5, name: "elastane" }]), "60 % coton bio, 35 % polyester recyclé, 5 % élasthanne");
});

test("texte envoyé au serveur : composition vérifiée d'abord, texte brut ensuite pour le pays", () => {
  assert.equal(textForServer([{ pct: 99, name: "cotton" }, { pct: 1, name: "elastane" }], "MADE IN TUNISIA"), "1% elastane\n99% cotton\n\nMADE IN TUNISIA");
});

test("pays coupé par l'impression : corrigé seulement s'il ne ressemble qu'à un seul pays", () => {
  // lectures réelles d'une étiquette « 95%polyester 5%Elastane … MADE IN CHINA » photographiée au téléphone
  for (const lu of ["MADE IN CI{INA", "MADE IN CI4INA", "MADE IN CHIINA", "MADE IN CIIINA", "MADE IN CHIN\u0410"]) assert.equal(madeInFixed(`DRY BY AIRING\n${lu}\ni —`), "china", lu);
  assert.equal(madeInFixed("MADE IN BANGLADFSH"), "bangladesh");
  assert.equal(madeInFixed("MADE IN TUNISlA"), "tunisia");
  // déjà juste, inconnu ou illisible : on ne touche à rien
  for (const lu of ["MADE IN CHINA", "MADE IN INDIA", "MADE IN KENYA", "MADE IN IRAN", "MADE IN XQZTW", "MADE IN EU", "DRY BY AIRING"]) assert.equal(madeInFixed(lu), null, lu);
  assert.equal(textForServer([{ pct: 95, name: "polyester" }, { pct: 5, name: "elastane" }], "MADE IN CI{INA"), "5% elastane\n95% polyester\n\nmade in china\n\nMADE IN CI{INA");
});
