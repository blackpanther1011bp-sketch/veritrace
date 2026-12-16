// node --experimental-strip-types --test src/lib/social.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { formatPeriod, formatPoints, gradeForPoints, isSourced, samplePoints, socialPoints, socialScore, splitChecks } from "./social.ts";
import type { CheckStatus, SocialCheck, SocialCriterion } from "./types.ts";

const check = (criterion: SocialCriterion, status: CheckStatus, sourced = true): SocialCheck => ({
  label: criterion,
  criterion,
  status,
  detail: "détail",
  ...(sourced ? { source_url: "https://exemple.org/preuve", source_title: "Preuve", checked_at: "2026-12-16" } : {}),
});

/** Les cinq critères notés, dans l'ordre : usines, sous-traitance, salaire vital, syndicats, accord. */
const five = (statuses: CheckStatus[], sourced = true): SocialCheck[] =>
  (["usines", "sous_traitance", "salaire_vital", "syndicats", "accord"] as const).map((c, i) => check(c, statuses[i], sourced));

test("barème : oui 1 point, partiel 0,5, non démontré 0 ; l'accord n'a pas de partiel", () => {
  assert.equal(socialPoints(check("usines", "oui")), 1);
  assert.equal(socialPoints(check("salaire_vital", "partiel")), 0.5);
  assert.equal(socialPoints(check("syndicats", "non_demontre")), 0);
  assert.equal(socialPoints(check("accord", "partiel")), 0);
});

test("contrôles volontaires et B Corp : affichés, 0 point", () => {
  assert.equal(socialPoints(check("controle", "oui")), 0);
  assert.equal(socialPoints(check("entreprise", "oui")), 0);
  const withInfo = [...five(["partiel", "oui", "partiel", "partiel", "non_demontre"]), check("controle", "oui"), check("entreprise", "oui")];
  assert.deepEqual(socialScore(withInfo), { points: 2.5, grade: "C" });
});

test("lettres : A 4,5 à 5, B 3,5 à 4, C 2,5 à 3, D 1,5 à 2, E 0 à 1", () => {
  assert.deepEqual([5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, 0.5, 0].map(gradeForPoints), ["A", "A", "B", "B", "C", "C", "D", "D", "E", "E", "E"]);
  assert.deepEqual(socialScore(five(["oui", "oui", "oui", "oui", "oui"])), { points: 5, grade: "A" });
  assert.deepEqual(socialScore(five(["oui", "oui", "partiel", "oui", "non_demontre"])), { points: 3.5, grade: "B" });
  assert.deepEqual(socialScore(five(["partiel", "non_demontre", "non_demontre", "partiel", "non_demontre"])), { points: 1, grade: "E" });
});

test("pas de source, pas de note : critères manquants ou données de démonstration", () => {
  assert.equal(socialScore([]), null);
  assert.equal(socialScore(five(["oui", "oui", "oui", "oui", "oui"]).slice(0, 4)), null);
  assert.equal(socialScore(five(["oui", "oui", "oui", "oui", "oui"], false)), null);
  // les deux critères d'information ne remplacent pas un critère noté manquant
  assert.equal(socialScore([...five(["oui", "oui", "oui", "oui", "oui"]).slice(0, 4), check("controle", "oui")]), null);
  assert.equal(isSourced([check("usines", "oui"), check("accord", "non", false)]), false);
});

test("données d'exemple : même barème sur les cinq critères, sans source", () => {
  assert.equal(samplePoints(five(["partiel", "partiel", "non_demontre", "non_demontre", "non_demontre"], false)), 1);
  assert.equal(samplePoints(five(["oui", "oui", "oui", "oui", "oui"], false)), 5);
  // anciennes données d'exemple (trois preuves, sans critère) : pas de total
  assert.equal(samplePoints([{ label: "a", status: "oui" }, { label: "b", status: "oui" }, { label: "c", status: "oui" }]), null);
});

test("ordre d'affichage : critères notés dans l'ordre de la méthode, puis information", () => {
  const { scored, info } = splitChecks([check("entreprise", "oui"), check("accord", "oui"), check("usines", "oui"), check("controle", "partiel")]);
  assert.deepEqual(scored.map((c) => c.criterion), ["usines", "accord"]);
  assert.deepEqual(info.map((c) => c.criterion), ["entreprise", "controle"]);
});

test("points dans la langue de l'interface", () => {
  assert.equal(formatPoints(3.5, "fr-FR"), "3,5");
  assert.equal(formatPoints(3.5, "en-GB"), "3.5");
  assert.equal(formatPoints(4, "fr-FR"), "4");
});

test("dates des sources en français", () => {
  assert.equal(formatPeriod("2022-08"), "août 2022");
  assert.equal(formatPeriod("2025-11-05"), "5 novembre 2025");
  assert.equal(formatPeriod("2019"), "2019");
  assert.equal(formatPeriod(null), null);
  assert.equal(formatPeriod("n'importe quoi"), null);
});
