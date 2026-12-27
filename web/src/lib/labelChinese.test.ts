// node --experimental-strip-types --test src/lib/labelChinese.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { chineseOrigin } from "./labelChinese.ts";
import { compositionInText, labelLines, madeIn, textForServer } from "./labelLive.ts";

const lu = (text: string) => {
  const r = compositionInText(text);
  return r.sure ? r.preview : null;
};

test("matière puis pourcentage, ou l'inverse", () => {
  assert.equal(lu("成分：棉 95%\n氨纶 5%\n中国制造"), "95 % cotton, 5 % elastane");
  assert.equal(lu("95%棉\n5%氨纶\n中国制造MADE IN CHINA"), "95 % cotton, 5 % elastane");
  assert.equal(lu("100%聚酯纤维\n不可干洗低温熨烫"), "100 % polyester");
  assert.equal(lu("面料成分\n粘纤63%\n锦纶32%\n氨纶5%\n30°C以下水洗不可漂白"), "63 % viscose, 32 % polyamide, 5 % elastane");
  assert.equal(lu("棉６５％ 涤纶３５％"), "65 % cotton, 35 % polyester"); // signes pleine largeur
});

test("carte volante complète : les autres nombres ne gênent pas", () => {
  const r = "品名：男士T恤\n号型：175/92A\n面料：棉60%聚酯纤维40%\n执行标准：GB/T22849-2014\n安全类别：GB18401B类\n产地：广东东莞";
  assert.equal(lu(r), "60 % cotton, 40 % polyester");
  assert.equal(madeIn(r), "china");
});

test("doublure et garnissage : jamais pris pour le tissu principal", () => {
  assert.equal(lu("面料：聚酯纤维100%\n里料：聚酯纤维65%棉35%\n填充物：白鸭绒90%"), "100 % polyester");
  assert.equal(lu("里料：聚酯纤维100%\n面料：羊毛80%锦纶20%"), "80 % wool, 20 % polyamide");
  assert.equal(compositionInText("里料：聚酯纤维100%\n填充物：聚酯纤维100%").complete, false);
  assert.equal(compositionInText("填充物：喷胶棉100%").complete, false);
});

test("chinois traditionnel, matières recyclées ou biologiques", () => {
  assert.equal(lu("棉 65%\n聚酯纖維 35%\n中國製造"), "65 % cotton, 35 % polyester");
  assert.equal(lu("有机棉95%氨纶5%"), "95 % organic cotton, 5 % elastane");
  assert.equal(lu("再生聚酯纤维100%"), "100 % recycled polyester");
});

test("signes proches confondus par le lecteur (lectures réelles des essais)", () => {
  assert.equal(lu("羊毛50%晴纶30%\n锦纶20%"), "50 % wool, 30 % acrylic, 20 % polyamide");
  assert.equal(lu("棉65%\n聚酯鐵維35%"), "65 % cotton, 35 % polyester");
  assert.equal(lu("棉65%\n聚酯維35%\n中國製造"), "65 % cotton, 35 % polyester");
});

test("étiquette bilingue", () => {
  assert.equal(lu("棉COTTON80%\n聚酯纤维POLYESTER20%\n手洗不可漂白\nMADE IN CHINA"), "80 % cotton, 20 % polyester");
  assert.equal(lu("里料 LINING: 聚酯纤维100%\n面料 SHELL: 棉100%"), "100 % cotton");
});

test("rien de deviné : matière inconnue, chiffre perdu, total faux", () => {
  for (const t of ["苎麻55%棉45%", "棉55%苎麻45%", "苎麻60%涤纶40%\n棉", "棉%氨纶5%", "棉95%氨纶%", "棉60%涤纶30%", "氨纶95%棉5%", "涤棉100%", "30°C以下水洗\n不可漂白\n中国制造"]) {
    assert.equal(compositionInText(t).complete, false, t);
  }
});

test("étiquette latine avec un signe chinois parasite : lecture habituelle", () => {
  assert.equal(lu("LINING: 100% POLYESTER\nSHELL: 100% COTTON\n口"), "100 % cotton");
});

test("pays de fabrication", () => {
  assert.equal(chineseOrigin("中国制造"), "china");
  assert.equal(chineseOrigin("产地：浙江宁波"), "china");
  assert.equal(chineseOrigin("原产国：越南"), "vietnam");
  assert.equal(chineseOrigin("孟加拉国制造"), "bangladesh");
  assert.equal(chineseOrigin("印度尼西亚制造"), "indonesia");
  assert.equal(chineseOrigin("制造商：某某（中国）有限公司"), null);
  assert.match(textForServer([{ pct: 95, name: "cotton" }, { pct: 5, name: "elastane" }], "棉95%氨纶5%\n中国制造"), /^5% elastane\n95% cotton\n\nmade in china\n/);
});

test("cadre autour des lignes utiles", () => {
  const box = labelLines([
    { text: "执行标准：GB/T22849-2014", bbox: { x0: 0, y0: 0, x1: 500, y1: 20 } },
    { text: "棉95%", bbox: { x0: 40, y0: 100, x1: 300, y1: 130 } },
    { text: "氨纶5%", bbox: { x0: 40, y0: 140, x1: 320, y1: 170 } },
    { text: "中国制造", bbox: { x0: 30, y0: 200, x1: 360, y1: 230 } },
  ]);
  assert.deepEqual(box, { x0: 30, y0: 100, x1: 360, y1: 230 });
});
