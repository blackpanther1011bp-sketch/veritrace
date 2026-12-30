import assert from "node:assert/strict";
import { test } from "node:test";
import { articlesDe, TYPES } from "./articles.ts";
import { entendre, exercice, inachevee, retenir, sons, typeQuiSonne } from "./ouie.ts";
import type { Contexte } from "./parole.ts";

const articles = TYPES.flatMap((t) => articlesDe(t));
const c: Contexte = { articles, mains: { D: null, G: null }, rayon: null, proche: null, sujet: null, attente: null };
const phrase = (...lectures: string[]) => entendre(lectures, c).phrase;

test("les mots que la dictée écrit à la place d'un vêtement", () => {
  const cas: Record<string, string> = { gens: "Jean", jeanne: "Jean", "gène": "Jean", gin: "Jean", poule: "Pull", pour: "Pull", boule: "Pull", rob: "Robe", rome: "Robe", geste: "Veste", reste: "Veste", west: "Veste", chemin: "Chemise", "chez miss": "Chemise", "pente à long": "Pantalon", ticheurte: "T-shirt" };
  for (const [mot, type] of Object.entries(cas)) {
    const r = typeQuiSonne(mot);
    assert.equal(r.type, type, `${mot} (${sons(mot)})`);
    assert.ok(r.ecart <= 0.3, `${mot} : ${r.ecart.toFixed(2)}`);
  }
});

test("un ordre mal entendu est redressé", () => {
  assert.equal(phrase("emmène-moi aux gens"), "emmène-moi aux jeans");
  assert.equal(phrase("montre-moi les gestes"), "montre-moi les vestes");
  assert.equal(phrase("décroche le boule"), "décroche le pull");
  assert.equal(phrase("décroche le gens le mieux noté"), "décroche le jean le mieux noté");
  assert.equal(phrase("compare le meilleur et le pire gène"), "compare le meilleur et le pire jean");
});

test("parmi les lectures proposées, celle qui nomme un vêtement l'emporte", () => {
  assert.equal(phrase("emmène-moi aux gens", "emmène-moi aux jeans"), "emmène-moi aux jeans");
  assert.equal(phrase("montre-moi les vaches", "montre-moi les vestes"), "montre-moi les vestes");
});

test("dans le doute, il redemande ; sans rapport, il ne devine pas", () => {
  const r = entendre(["décroche les vaches"], c);
  assert.match(r.reponse.texte, /mal entendu.*vestes/);
  assert.deepEqual(r.doute, { phrase: "décroche les vestes", mots: "vaches", type: "Veste" });
  assert.equal(entendre(["montre-moi les chaussures"], c).reponse.compris, false);
  assert.equal(entendre(["quelle heure est-il"], c).reponse.compris, false);
});

test("les phrases bien entendues ne changent pas", () => {
  for (const t of ["dis bonjour aux gens", "c'est quoi le tissu", "où est la caisse", "présente le projet", "pourquoi cette note", "prends le jean Levi's", "le t-shirt numéro 3", "repose tout", "va au fond du magasin", "montre-moi les robes"]) assert.equal(phrase(t), t);
});

test("il retient les mots d'une personne", () => {
  assert.equal(exercice("Jean"), "montre-moi les jeans");
  assert.deepEqual(retenir(["montre-moi les zones", "montre-moi les jaunes", "montrez-moi les jeans"]), ["zones"].concat([]).concat(["jaunes"]));
  assert.equal(entendre(["emmène-moi aux zones"], c, { zones: "Jean" }).phrase, "emmène-moi aux jeans");
});

test("une phrase coupée attend sa suite", () => {
  for (const t of ["montre-moi les", "décroche", "emmène-moi aux", "prends le"]) assert.ok(inachevee(t), t);
  for (const t of ["montre-moi les jeans", "repose tout", "pourquoi cette note", "oui"]) assert.ok(!inachevee(t), t);
});
