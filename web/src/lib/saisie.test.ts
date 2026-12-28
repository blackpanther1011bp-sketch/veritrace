import assert from "node:assert/strict";
import { test } from "node:test";
import { compositionSaisie, paysSaisi } from "./saisie.ts";

test("composition tapée en chinois : matières et pourcentages en français", () => {
  assert.equal(compositionSaisie("95% 有机棉，5% 氨纶"), "95 % coton bio, 5 % élasthanne");
  assert.equal(compositionSaisie("棉60％ 聚酯纤维40％"), "60 % coton, 40 % polyester");
  assert.equal(compositionSaisie("100%亚麻"), "100 % lin");
  assert.equal(compositionSaisie("棉"), "100 % coton");
  // total faux : rien n'est inventé, le contrôle des pourcentages le signale
  assert.match(compositionSaisie("棉60% 氨纶5%"), /60%/);
});

test("composition turque : le signe % passe après le nombre, les autres langues ne changent pas", () => {
  assert.equal(compositionSaisie("%95 organik pamuk, %5 elastan"), "95 % organik pamuk, 5 % elastan");
  assert.equal(compositionSaisie("%33,3 pamuk"), "33,3 % pamuk");
  assert.equal(compositionSaisie("%70 VİSKON, %30 poliamid"), "70 % viscose, 30 % polyamide");
  assert.equal(compositionSaisie("%100 geri dönüştürülmüş yün"), "100 % laine recyclée");
  assert.equal(compositionSaisie("%95 pamuk %5 likra"), "95 % pamuk 5 % élasthanne");
  assert.equal(compositionSaisie("100 % poliamida"), "100 % poliamida");
  assert.equal(compositionSaisie("60 % coton, 40 % polyester"), "60 % coton, 40 % polyester");
  assert.equal(compositionSaisie("60% cotton 40% polyester"), "60% cotton 40% polyester");
});

test("pays tapés en turc et en chinois", () => {
  const attendus: [string, string][] = [
    ["Çin", "Chine"], ["cin", "Chine"], ["Hindistan", "Inde"], ["Portekiz", "Portugal"], ["Fas", "Maroc"], ["Mısır", "Égypte"], ["TÜRKİYE", "Turquie"], ["İtalya", "Italie"],
    ["中国", "Chine"], ["土耳其", "Turquie"], ["摩洛哥", "Maroc"], ["孟加拉国", "Bangladesh"], ["孟加拉", "Bangladesh"], ["越南", "Viêt Nam"], ["韩国", "Corée du Sud"],
    ["Maroc", "Maroc"], ["Germany", "Germany"], ["", ""],
  ];
  for (const [saisi, francais] of attendus) assert.equal(paysSaisi(saisi), francais, saisi);
});
