import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { ALLURE, auHasard, CHOIX, demandeAllure, PAGES, relire, type Trait } from "./allure.ts";
import { articlesDe, TYPES } from "./articles.ts";
import { entendre } from "./ouie.ts";
import { repondre, simplifier, type Contexte } from "./parole.ts";

const contexte: Contexte = { articles: TYPES.flatMap((t) => articlesDe(t)), mains: { D: null, G: null }, rayon: null, proche: null, sujet: null, attente: null };

test("une allure gardée est relue, ce qui est inconnu ou abîmé revient au départ", () => {
  assert.deepEqual(relire(null), ALLURE);
  assert.deepEqual(relire("{abîmé"), ALLURE);
  assert.deepEqual(relire("null"), ALLURE);
  assert.deepEqual(relire('{"tenue":"pull","peau":"violette","autre":1}'), { ...ALLURE, tenue: "pull" });
});

test("chaque trait est dans une page du panneau, chaque tenue a ses fichiers", () => {
  const traits = Object.values(PAGES).flatMap((p) => p.traits.map(([t]) => t));
  assert.deepEqual([...traits].sort(), (Object.keys(CHOIX) as Trait[]).sort());
  for (const { id } of CHOIX.tenue) for (const f of [".glb", ".webp", "-relief.webp", "-zones.webp"]) assert.ok(existsSync(new URL(`../../public/magasin/tenue-${id}${f}`, import.meta.url)), id + f);
});

test("au hasard : toujours une allure possible, jamais la même", () => {
  for (let i = 0; i < 200; i++) {
    const a = auHasard(ALLURE);
    assert.deepEqual(relire(JSON.stringify(a)), a);
    assert.notDeepEqual(a, ALLURE);
  }
  // le hasard retombe sur la même : la couleur du haut change
  const premier = auHasard(ALLURE, () => 0);
  assert.notDeepEqual(auHasard(premier, () => 0), premier);
});

test("on lui demande de changer", () => {
  const cas: [string, ReturnType<typeof demandeAllure>][] = [
    ["mets des lunettes", { page: "visage", change: { lunettes: "rectangle" } }],
    ["Enlève tes lunettes", { page: "visage", change: { lunettes: "aucune" } }],
    ["mets des lunettes de soleil", { page: "visage", change: { lunettes: "soleil" } }],
    ["rase ta barbe", { page: "visage", change: { barbe: "aucune" } }],
    ["je te veux avec un bouc", { page: "visage", change: { barbe: "bouc" } }],
    ["fais-toi une coupe afro", { page: "visage", change: { coiffure: "afro" } }],
    ["des cheveux blonds", { page: "visage", change: { cheveux: "blond" } }],
    ["change de look", { page: "tenue", change: {} }],
    ["habille-toi en rouge", { page: "tenue", change: { haut: "garance" } }],
    ["mets-toi une chemise blanche", { page: "tenue", change: { tenue: "chemise", haut: "blanc" } }],
    ["mets-toi un pantalon beige", { page: "tenue", change: { bas: "beige" } }],
    ["personnalise-toi", { page: "visage", change: {} }],
    ["je veux personnaliser l'avatar", { page: "visage", change: {} }],
  ];
  for (const [phrase, attendu] of cas) {
    assert.deepEqual(demandeAllure(simplifier(phrase)), attendu, phrase);
    assert.deepEqual(entendre([phrase], contexte).reponse.allure, attendu, phrase);
  }
});

test("les demandes sur les vêtements du magasin restent des demandes sur les vêtements", () => {
  for (const phrase of ["décroche la chemise blanche", "emmène-moi aux vestes", "montre-moi le pull rouge", "le jean noir", "change de rayon", "prends un autre T-shirt", "mets-le à sa place", "pourquoi cette note ?", "c'est quoi VeriTrace ?", "les robes vertes", "repose tout"]) assert.equal(repondre(phrase, contexte).allure, undefined, phrase);
});
