// node --experimental-strip-types --test src/lib/labelLive.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { compositionInText, compositionLabel, compositionMemory, labelLines, madeIn, originSeen, textForServer } from "./labelLive.ts";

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

test("trois matières dont une sans chiffre lisible : pas de note sur les deux autres", () => {
  // étiquette d'essai 50 % laine, 30 % acrylique, 20 % polyamide, photo bougée : « 80 % acrylique, 20 % polyamide »
  assert.equal(compositionInText("B0%LANA /WOOL\nB0% ACRILICO/ ACRYLIC\n20%POLIAMIDA/POLYAMIDE").complete, false);
  assert.equal(compositionInText("B0%LANA /WOOL\n80% ACRILICO/ ACRYLIC\n20%POLIAMIDA/POLYAMIDE").complete, false);
  assert.equal(compositionInText("50%LANA/WOOL/LAINE\nB0%ACRILICO/ ACRYLIC\n20%POLIAMIDA/POLYAMIDE").complete, false);
  assert.equal(compositionInText("50%LANA/WOOL/LAINE\n80%ACRILICO/ ACRYLIC\n20%POLIAMIDA/POLYAMIDE").complete, false);
  assert.equal(compositionInText("羊毛B0%腈纶80%\n锦纶20%").complete, false);
});

test("sens d'écriture : une matière qui revient deux fois trahit le mauvais sens", () => {
  assert.equal(compositionInText("Cotton 40%\nPolyester 60%\nPolyester lining").preview, "40 % cotton, 60 % polyester");
  assert.equal(compositionInText("COTTON T-SHIRT\n60% COTTON\n40% POLYESTER").preview, "60 % cotton, 40 % polyester");
});

test("mots collés par le lecteur", () => {
  assert.equal(compositionInText("99%COTONCOTTONBAUMWOLLE\n1%ELASTHANNEELASTANE").preview, "99 % cotton, 1 % elastane");
  assert.equal(compositionInText("100%ORGANICCOTTON").preview, "100 % organic cotton");
  assert.equal(compositionInText("100%BUTTONHOLECOVER").complete, false);
});

test("% lu comme un chiffre : corrigé, le total de 100 % le prouve", () => {
  assert.equal(compositionInText("95% COTTON\n59% ELASTANE").preview, "95 % cotton, 5 % elastane");
  assert.equal(compositionInText("88% Recycled Polyester\n129% Elastane / Spandex").preview, "88 % recycled polyester, 12 % elastane");
});

test("nombre absent : jamais déduit", () => {
  for (const t of ["95% COTTON\n°% ELASTANE\nMADE IN BANGLADESH", "57% POLYESTER\n% ELASTANE", "70% VISCOSE\n°% POLYAMIDE\n5% ELASTANE", "°% COTTON\n°% ELASTANE"]) {
    assert.equal(compositionInText(t).complete, false, t);
  }
});

test("lectures réelles du 22/12/2026 (étiquette 95 % polyester, 5 % élasthanne) : jamais inversées, à relire une fois", () => {
  // ces deux textes avaient donné « 95 % élasthanne, 5 % polyester » et « 57 % polyester, 43 % élasthanne »
  const lectures = [
    "O5% polyeste)\nS%Elastane\nKAFFEE\nDO NOT BLIACH\nLOW\nTEMPERATURE\nIRONING\nMADE IN CHINA",
    "o57%polycster\nS%Elastane\n\nK= [Zr\nDO NOT BLIEACH\n\nLOVY\nIRONINCS\n$FACHINE WASH\nDRY BY AIFING\nMADE IH CHINA",
  ];
  const m = compositionMemory();
  for (const [i, t] of lectures.entries()) {
    const c = compositionInText(t);
    assert.equal(c.preview, "95 % polyester, 5 % elastane");
    assert.equal(c.sure, false);
    // une seule image ne suffit pas ; la seconde, d'accord, confirme
    assert.equal(m.twice(c.parts!), i === 1);
  }
  // le nombre faux n'entre pas dans le recoupement
  assert.deepEqual(compositionInText(lectures[0]).partial, []);
  assert.equal(compositionInText("95%polyester\n5%Elastane").sure, true);
});

test("signe douteux : corrigé seulement si une seule combinaison fait 100 %, et vraisemblable", () => {
  assert.equal(compositionInText("92% COTTON\nS% ELASTANE").preview, "92 % cotton, 8 % elastane");
  assert.equal(compositionInText("l00% LINEN").preview, "100 % linen");
  assert.equal(compositionInText("85% COTTON\nS% ELASTANE").complete, false); // aucune combinaison
  assert.equal(compositionInText("O% COTTON\nO% POLYESTER").complete, false);
  assert.equal(compositionInText("S% POLYESTER\n9O% ELASTANE\n5% MODAL").complete, false); // 90 % d'élasthanne corrigé : refusé
  // lu clairement, un maillot gainant à 40 % reste accepté
  assert.equal(compositionInText("60% POLYAMIDE\n40% ELASTANE").preview, "60 % polyamide, 40 % elastane");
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
  assert.equal(textForServer([{ pct: 99, name: "cotton" }, { pct: 1, name: "elastane" }], "MADE IN TUNISIA"), "1% elastane\n99% cotton\n\nmade in tunisia\n\nMADE IN TUNISIA");
});

test("pays coupé par l'impression : corrigé seulement s'il ne ressemble qu'à un seul pays", () => {
  // lectures réelles d'une étiquette « 95%polyester 5%Elastane … MADE IN CHINA » photographiée au téléphone
  for (const lu of ["MADE IN CI{INA", "MADE IN CI4INA", "MADE IN CHIINA", "MADE IN CIIINA", "MADE In Cl4INA i", "MADE IH CHlNA", "MADE IN CHIN\u0410"]) assert.equal(madeIn(`DRY BY AIRING\n${lu}\ni —`), "china", lu);
  assert.equal(madeIn("MADE IN BANGLADFSH"), "bangladesh");
  assert.equal(madeIn("MADE IN TUNISlA"), "tunisia");
  assert.equal(madeIn("MADE IN CHINA"), "china");
  assert.equal(madeIn("MADE IN INDIA"), "india");
  // inconnu ou illisible : on n'invente rien (le serveur lit le texte brut)
  for (const lu of ["MADE IN KENYA", "MADE IN IRAN", "MADE IN XQZTW", "MADE IN EU", "DRY BY AIRING"]) assert.equal(madeIn(lu), null, lu);
  assert.equal(textForServer([{ pct: 95, name: "polyester" }, { pct: 5, name: "elastane" }], "MADE IN CI{INA"), "5% elastane\n95% polyester\n\nmade in china\n\nMADE IN CI{INA");
});

test("pays lu sur une image précédente : gardé pour l'envoi", () => {
  const parts = [{ pct: 100, name: "cotton" }];
  assert.equal(textForServer(parts, "100% COTTON", "china"), "100% cotton\n\nmade in china\n\n100% COTTON");
  assert.equal(textForServer(parts, "MADE IN INDIA", "china"), "100% cotton\n\nmade in india\n\nMADE IN INDIA");
  assert.equal(originSeen("Fabriqué au Maroc"), true);
  assert.equal(originSeen("DRY BY AIRING"), false);
});

test("étiquettes turques : viskon, poliamid, likra, matières recyclées, « Türk malı »", () => {
  const lue = (t: string) => { const { parts } = compositionInText(t); return parts ? compositionLabel(parts) : null; };
  assert.equal(lue("%70 VİSKON %30 POLİAMİD"), "70 % viscose, 30 % polyamide");
  assert.equal(lue("%95 PAMUK %5 LİKRA"), "95 % coton, 5 % élasthanne");
  assert.equal(lue("%95 ORGANİK PAMUK %5 ELASTAN"), "95 % coton bio, 5 % élasthanne");
  assert.equal(lue("%100 GERİ DÖNÜŞTÜRÜLMÜŞ POLYESTER"), "100 % polyester recyclé");
  assert.equal(lue("%60 KENEVİR %40 PAMUK"), "60 % chanvre, 40 % coton");
  assert.equal(madeIn("%100 PAMUK\nTÜRK MALI"), "turkey");
  assert.equal(madeIn("Türkiye'de üretilmiştir"), "turkey");
});
