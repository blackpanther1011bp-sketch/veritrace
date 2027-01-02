import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { ACCORDS, accorder, accordPorte, aChoisir, adapter, ALLURE, auHasard, changerTrait, choix, CHOIX, demandeAllure, intitule, PAGES, relire, type Trait } from "./allure.ts";
import { articlesDe, TYPES } from "./articles.ts";
import { entendre } from "./ouie.ts";
import { repondre, simplifier, type Contexte } from "./parole.ts";

const contexte: Contexte = { articles: TYPES.flatMap((t) => articlesDe(t)), mains: { D: null, G: null }, rayon: null, proche: null, sujet: null, attente: null };

test("une allure gardée est relue, ce qui est inconnu ou abîmé revient au départ", () => {
  assert.deepEqual(relire(null), ALLURE);
  assert.deepEqual(relire("{abîmé"), ALLURE);
  assert.deepEqual(relire("null"), ALLURE);
  assert.deepEqual(relire('{"tenue":"pull","peau":"violette","autre":1}'), { ...ALLURE, tenue: "pull" });
  // une couleur composée soi-même ne vaut que pour ce qui se porte
  assert.deepEqual(relire('{"haut":"#12ab9f","peau":"#12ab9f","bas":"#12ab9","voile":"url(x)"}'), { ...ALLURE, haut: "#12ab9f" });
  assert.equal(choix("haut", "#12ab9f").couleur, "#12ab9f");
});

test("il y a du choix, et aucun doublon", () => {
  assert.ok(CHOIX.tenue.length >= 16 && CHOIX.tenueF.length >= 15 && CHOIX.haut.length >= 27);
  for (const t of Object.keys(CHOIX) as Trait[]) assert.equal(new Set(CHOIX[t].map((c) => c.id)).size, CHOIX[t].length, t);
});

test("un accord pose ses deux couleurs là où elles vont, un deuxième appui les échange", () => {
  const couleurs = (a: typeof ALLURE) => [a.haut, a.dessous, a.bas];
  const pose = (x: Partial<typeof ALLURE>) => accorder({ ...ALLURE, ...x }, "marine-bordeaux");
  // le costume est d'une couleur, sa chemise de l'autre
  assert.deepEqual(couleurs(pose({ tenue: "col" })), ["marine", "bordeaux", "marine"]);
  // le manteau tranche sur le reste, le pull sur le pantalon
  assert.deepEqual(couleurs(pose({ tenue: "manteau" })), ["bordeaux", "marine", "marine"]);
  assert.deepEqual([pose({ tenue: "polo" }).haut, pose({ tenue: "polo" }).bas], ["bordeaux", "marine"]);
  for (const sexe of ["homme", "femme"])
    for (const tenue of CHOIX.tenue)
      for (const tenueF of sexe === "femme" ? CHOIX.tenueF.filter((c) => !("entiere" in c)) : CHOIX.tenueF.slice(0, 1))
        for (const { id } of ACCORDS) {
          const une = accorder({ ...ALLURE, sexe, tenue: tenue.id, tenueF: tenueF.id }, id);
          const deux = accorder(une, id);
          assert.equal(accordPorte(une), id);
          assert.equal(accordPorte(deux), id);
          assert.notEqual(une.haut, deux.haut);
          assert.deepEqual(accorder(deux, id), une);
          assert.deepEqual(relire(JSON.stringify(une)), une);
        }
  assert.equal(accordPorte({ ...ALLURE, haut: "garance" }), undefined);
});

test("un costume est d'une seule couleur, tant qu'on n'a pas choisi autrement", () => {
  const costume = changerTrait(ALLURE, "tenue", "col");
  assert.equal(costume.bas, costume.haut);
  const marine = changerTrait(costume, "haut", "marine");
  assert.equal(marine.bas, "marine");
  const depareille = changerTrait(changerTrait(marine, "bas", "beige"), "haut", "prune");
  assert.deepEqual([depareille.haut, depareille.bas], ["prune", "beige"]);
  assert.equal(changerTrait(ALLURE, "haut", "marine").bas, ALLURE.bas);
  // l'accord suit d'une tenue à l'autre, dans le même sens
  const accorde = accorder(accorder(costume, "marine-bordeaux"), "marine-bordeaux");
  const manteau = changerTrait(accorde, "tenue", "manteau");
  assert.deepEqual([accorde.haut, accorde.dessous, accorde.bas], ["bordeaux", "marine", "bordeaux"]);
  assert.deepEqual([manteau.haut, manteau.dessous, manteau.bas], ["marine", "bordeaux", "bordeaux"]);
  assert.deepEqual(changerTrait(manteau, "tenue", "col"), accorde);
});

test("chaque couleur dit ce qu'elle colore", () => {
  assert.equal(intitule("haut", "Couleur du haut", ALLURE), "Couleur du haut");
  assert.equal(intitule("haut", "Couleur du haut", { ...ALLURE, tenue: "manteau" }), "Couleur du manteau");
  assert.equal(intitule("dessous", "Couleur", { ...ALLURE, tenue: "col" }), "Couleur de la chemise");
  assert.equal(intitule("haut", "Couleur du haut", { ...ALLURE, sexe: "femme", tenueF: "robe" }), "Couleur de la robe");
});

test("chaque trait est dans une page du panneau, chaque tenue a ses fichiers", () => {
  const traits = Object.values(PAGES).flatMap((p) => p.traits.map(([t]) => t));
  // homme ou femme se choisit au-dessus des pages
  assert.deepEqual(["sexe", ...traits].sort(), (Object.keys(CHOIX) as Trait[]).sort());
  const present = (nom: string, fins: string[]) => fins.forEach((f) => assert.ok(existsSync(new URL(`./fichiers/${nom}${f}`, import.meta.url)), nom + f));
  for (const nom of [...CHOIX.tenue.map((c) => `tenue-${c.id}`), ...CHOIX.tenueF.map((c) => `femme-tenue-${c.id}`)]) {
    present(nom, [".glb", ".webp", "-relief.webp", "-zones.webp"]);
    assert.ok(existsSync(new URL(`./vignettes/${nom}.webp`, import.meta.url)), nom);
  }
  for (const { id } of CHOIX.coiffureF) present(`femme-tete-${id}`, [".glb", ".webp", "-relief.webp", "-zones.webp", "-meches.webp"]);
  present("femme", [".glb"]);
  present("avatar", [".glb"]);
});

test("on ne propose que ce qui lui va", () => {
  const proposes = (a: Partial<typeof ALLURE>) => (Object.keys(CHOIX) as Trait[]).filter((t) => aChoisir(t, { ...ALLURE, ...a }));
  assert.deepEqual(proposes({}), ["sexe", "peau", "coiffure", "cheveux", "barbe", "lunettes", "tenue", "haut", "bas"]);
  assert.deepEqual(proposes({ sexe: "femme" }), ["sexe", "peau", "coiffureF", "cheveux", "lunettes", "tenueF", "haut", "bas"]);
  assert.deepEqual(proposes({ sexe: "femme", coiffureF: "voile", tenueF: "robe" }), ["sexe", "peau", "coiffureF", "voile", "lunettes", "tenueF", "haut"]);
  assert.deepEqual(proposes({ tenue: "col" }).slice(-3), ["haut", "dessous", "bas"]);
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
    ["habille-toi en rouge", { page: "couleurs", change: { haut: "garance" } }],
    ["mets-toi une chemise blanche", { page: "tenue", change: { tenue: "rentree", haut: "blanc" } }],
    ["mets-toi un col roulé bordeaux", { page: "tenue", change: { tenue: "roule", haut: "bordeaux" } }],
    ["habille-toi avec un manteau camel", { page: "tenue", change: { tenue: "manteau", haut: "camel" } }],
    ["mets-toi un costume cravate", { page: "tenue", change: { tenue: "costume" } }],
    ["mets-toi un jean bleu", { page: "couleurs", change: { bas: "bleu" } }],
    ["mets-toi un pantalon beige", { page: "couleurs", change: { bas: "beige" } }],
    ["je veux une guide femme", { page: "visage", change: { sexe: "femme" } }],
    ["transforme-toi en homme", { page: "visage", change: { sexe: "homme" } }],
    ["mets un voile", { page: "visage", change: { coiffureF: "voile" } }],
    ["mets-toi un costume bleu", { page: "tenue", change: { tenue: "col", haut: "indigo", bas: "indigo" } }],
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
