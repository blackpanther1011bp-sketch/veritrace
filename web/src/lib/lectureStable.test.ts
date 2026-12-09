// node --experimental-strip-types --test src/lib/lectureStable.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { FENETRE_MS, LECTURES_REQUISES, lectureStable } from "./lectureStable.ts";

const VRAI = "2001000000012";

test("une seule lecture ne suffit pas : c'est le cas de toutes les fausses lectures observées", () => {
  const l = lectureStable();
  assert.equal(l.vu(VRAI, 0), false);
});

test("le code est confirmé à la lecture requise, sur des images différentes", () => {
  const l = lectureStable(3, 2000);
  assert.equal(l.vu(VRAI, 0), false);
  assert.equal(l.vu(VRAI, 150), false);
  assert.equal(l.vu(VRAI, 300), true);
});

test("deux lectures sur la même image ne comptent qu'une fois (deux étiquettes identiques dans le champ)", () => {
  const l = lectureStable(3, 2000);
  assert.equal(l.vu(VRAI, 0), false);
  assert.equal(l.vu(VRAI, 0), false);
  assert.equal(l.vu(VRAI, 0), false);
  assert.equal(l.vu(VRAI, 100), false);
  assert.equal(l.vu(VRAI, 200), true);
});

test("des lectures trop espacées ne s'additionnent pas", () => {
  const l = lectureStable(3, 2000);
  assert.equal(l.vu(VRAI, 0), false);
  assert.equal(l.vu(VRAI, 1500), false);
  // la lecture à 0 est sortie de la fenêtre : il n'en reste que deux
  assert.equal(l.vu(VRAI, 3000), false);
  assert.equal(l.vu(VRAI, 3100), true);
});

test("un flot de fausses lectures toutes différentes ne confirme rien, et la mémoire reste bornée", () => {
  const l = lectureStable();
  let confirmes = 0;
  for (let i = 0; i < 20_000; i++) {
    const faux = String(1_000_000_000_000 + i * 7919).padStart(13, "0");
    if (l.vu(faux, i * 60)) confirmes++;
  }
  assert.equal(confirmes, 0);
  // ménage une fois par fenêtre : au plus deux fenêtres de codes gardées, quelle que soit la durée de la visite
  assert.ok(l.enAttente() <= 2 * Math.ceil(FENETRE_MS / 60) + 1, `${l.enAttente()} codes en attente`);
});

test("un vrai code reste confirmé au milieu de fausses lectures (planche de codes filmée)", () => {
  const l = lectureStable();
  let confirmeA: number | null = null;
  for (let image = 0; image < 30; image++) {
    const now = image * 120;
    l.vu(String(3_000_000_000_000 + image).padStart(13, "0"), now); // fausse lecture différente à chaque image
    if (l.vu(VRAI, now) && confirmeA === null) confirmeA = image;
  }
  assert.equal(confirmeA, LECTURES_REQUISES - 1);
});
