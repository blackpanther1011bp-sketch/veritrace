import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { aChoisir, adapter, ALLURE, auHasard, CHOIX, demandeAllure, PAGES, relire, type Trait } from "./allure.ts";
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
  // homme ou femme se choisit au-dessus des deux pages
  assert.deepEqual(["sexe", ...traits].sort(), (Object.keys(CHOIX) as Trait[]).sort());
  const present = (nom: string, fins: string[]) => fins.forEach((f) => assert.ok(existsSync(new URL(`./fichiers/${nom}${f}`, import.meta.url)), nom + f));
  for (const { id } of CHOIX.tenue) present(`tenue-${id}`, [".glb", ".webp", "-relief.webp", "-zones.webp"]);
  for (const { id } of CHOIX.tenueF) present(`femme-tenue-${id}`, [".glb", ".webp", "-relief.webp", "-zones.webp"]);
  for (const { id } of CHOIX.coiffureF) present(`femme-tete-${id}`, [".glb", ".webp", "-relief.webp", "-zones.webp", "-meches.webp"]);
  present("femme", [".glb"]);
  present("avatar", [".glb"]);
});

test("on ne propose que ce qui lui va", () => {
  const proposes = (a: Partial<typeof ALLURE>) => (Object.keys(CHOIX) as Trait[]).filter((t) => aChoisir(t, { ...ALLURE, ...a }));
  assert.deepEqual(proposes({}), ["sexe", "peau", "coiffure", "cheveux", "barbe", "lunettes", "tenue", "haut", "bas"]);
  assert.deepEqual(proposes({ sexe: "femme" }), ["sexe", "peau", "coiffureF", "cheveux", "lunettes", "tenueF", "haut", "bas"]);
  assert.deepEqual(proposes({ sexe: "femme", coiffureF: "voile", tenueF: "robe" }), ["sexe", "peau", "coiffureF", "voile", "lunettes", "tenueF", "haut"]);
});

test("ce qu'on demande à une femme se trouve dans ses choix à elle", () => {
  const elle = { ...ALLURE, sexe: "femme" };
  for (const { id } of CHOIX.tenue) assert.ok(CHOIX.tenueF.some((c) => c.id === adapter({ tenue: id }, elle).tenueF), id);
  for (const { id } of CHOIX.coiffure) assert.ok(CHOIX.coiffureF.some((c) => c.id === adapter({ coiffure: id }, elle).coiffureF), id);
  assert.deepEqual(adapter({ tenue: "chemise", haut: "blanc" }, elle), { tenueF: "chemise", haut: "blanc" });
  assert.deepEqual(adapter({ tenue: "chemise", haut: "blanc" }, ALLURE), { tenue: "chemise", haut: "blanc" });
  assert.deepEqual(adapter({ coiffureF: "voile" }, ALLURE), {});
  assert.deepEqual(adapter({ sexe: "femme" }, ALLURE), { sexe: "femme" });
});

test("au hasard : toujours une allure possible, jamais la même, et toujours un homme ou toujours une femme", () => {
  for (let i = 0; i < 20; i++) assert.equal(auHasard({ ...ALLURE, sexe: "femme" }).sexe, "femme");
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
    ["je veux une guide femme", { page: "visage", change: { sexe: "femme" } }],
    ["transforme-toi en homme", { page: "visage", change: { sexe: "homme" } }],
    ["mets un voile", { page: "visage", change: { coiffureF: "voile" } }],
    ["mets-toi un costume bleu", { page: "tenue", change: { tenue: "costume", haut: "indigo" } }],
    ["habille-toi avec une robe rouge", { page: "tenue", change: { tenueF: "robe", haut: "garance" } }],
    ["personnalise-toi", { page: "visage", change: {} }],
    ["je veux personnaliser l'avatar", { page: "visage", change: {} }],
  ];
  for (const [phrase, attendu] of cas) {
    assert.deepEqual(demandeAllure(simplifier(phrase)), attendu, phrase);
    assert.deepEqual(entendre([phrase], contexte).reponse.allure, attendu, phrase);
  }
});

test("les demandes sur les vêtements du magasin restent des demandes sur les vêtements", () => {
  for (const phrase of ["décroche la chemise blanche", "emmène-moi aux vestes", "montre-moi le pull rouge", "le jean noir", "change de rayon", "prends un autre T-shirt", "mets-le à sa place", "pourquoi cette note ?", "c'est quoi VeriTrace ?", "les robes vertes", "une robe pour femme", "les chemises homme", "repose tout"]) assert.equal(repondre(phrase, contexte).allure, undefined, phrase);
});
