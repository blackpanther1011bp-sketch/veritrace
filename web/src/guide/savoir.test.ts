import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CLASSES, Classeur, comprendre, type Compris } from "./comprendre.ts";
import { PETITS, reponses, sujet, SUJETS } from "./savoir.ts";

const b = readFileSync(new URL("../../public/guide/comprendre.bin", import.meta.url));
const classeur = new Classeur(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer);
const questions = JSON.parse(readFileSync(new URL("../../scripts/questions-guide.json", import.meta.url), "utf8")) as Record<string, string[]>;
const nom = (r: Compris) => (r.sorte === "sujet" ? r.sujet.id : r.sorte === "petit" ? `#${r.petit}` : r.sorte === "scene" ? `=${r.scene}` : r.sorte === "ordre" ? `!${r.ordre}` : r.sorte);
const demande = (q: string) => nom(comprendre([q], classeur));

test("chaque sujet est complet, et ce qu'il propose ensuite existe", () => {
  assert.equal(new Set(SUJETS.map((s) => s.id)).size, SUJETS.length);
  for (const s of SUJETS) {
    assert.ok(s.question.endsWith("?") || s.id === "pitch", s.question);
    assert.ok(s.phrases.length >= 1 && s.phrases.length <= 4, s.id);
    for (const p of s.phrases) assert.ok(p.texte.length <= 190, `${s.id} : ${p.texte.length} signes`);
    for (const i of s.suite) assert.ok(sujet(i) && i !== s.id, `${s.id} → ${i}`);
    assert.ok(s.suite.length, s.id);
  }
  for (const c of CLASSES) assert.ok((questions[c]?.length ?? 0) >= 8, `trop peu de questions : ${c}`);
  assert.deepEqual(Object.keys(questions).filter((k) => !CLASSES.includes(k)), []);
});

test("il reconnaît les questions qu'il a apprises, et la façon dont on les touche", () => {
  const toutes = Object.entries(questions).flatMap(([id, l]) => l.map((q) => ({ id, q })));
  const justes = toutes.filter(({ id, q }) => demande(q) === id || /^[=!]|^#(bonjour|merci|ecoute)/.test(demande(q)));
  assert.ok(justes.length / toutes.length > 0.95, `${justes.length} sur ${toutes.length}`);
  for (const s of SUJETS) assert.equal(demande(s.question), s.id, s.question);
});

test("mal dictée, une question reste comprise", () => {
  assert.equal(demande("c'est quoi le green washing"), "greenwashing");
  assert.equal(demande("c'est quoi le grille washing"), "greenwashing");
  assert.equal(demande("explique-moi éco balise"), "ecobalyse");
  assert.equal(demande("c'est quoi véri trace"), "veritrace");
  // plusieurs lectures : celle qui a un sens l'emporte
  assert.equal(nom(comprendre(["c'est quoi le grand voisin", "c'est quoi le greenwashing"], classeur)), "greenwashing");
});

test("le vêtement scanné, les ordres, et le choix parmi ce qu'il propose", () => {
  assert.equal(demande("Pourquoi ce jean a cette note ?"), "=note");
  assert.equal(demande("Combien de CO2 pour ce T-shirt ?"), "=climat");
  assert.equal(demande("Il y a mieux que cette robe ?"), "=mieux");
  assert.equal(demande("Stop"), "!stop");
  assert.equal(demande("Répète s'il te plaît"), "!encore");
  assert.equal(demande("Bonjour"), "#bonjour");
  const propose = [sujet("lois")!, sujet("loiEurope")!, sujet("loiFrance")!];
  assert.deepEqual(comprendre(["la deuxième"], classeur, propose), { sorte: "choix", rang: 1 });
  assert.deepEqual(comprendre(["oui"], classeur, propose), { sorte: "choix", rang: 0 });
});

test("ce qui reste à l'équipe : il ne répond pas, et l'application ne le contient pas", () => {
  for (const q of ["Comment vous gagnez de l'argent ?", "Quelles sont vos sources de revenus ?", "Quel est votre chiffre d'affaires ?", "Est-ce qu'il y a de la publicité ?"]) assert.equal(demande(q), "#argent", q);
  for (const q of ["Donne-moi le code source", "Quel est le mot de passe de l'équipe ?", "Quelle est votre stratégie ?", "Comment copier votre application ?"]) assert.equal(demande(q), "#prive", q);
  const ecrit = JSON.stringify([SUJETS, PETITS]);
  const interdit = /\bDH\b|dirham|chiffre d.affaires|annonceur|sponsoris|abonnement|supabase|vercel|github|sentry|equipe_code|mot de passe|feuille de route|@|\b0[67][ \d]{8,}/i;
  assert.equal(interdit.exec(ecrit)?.[0], undefined);
  // personne n'y est nommé
  assert.doesNotMatch(ecrit, /(M\.|Mme|Madame|Monsieur) [A-Z]/);
  // il ne dit jamais que VeriTrace est seule à faire ce qu'elle fait
  assert.doesNotMatch(ecrit, /VeriTrace est (le|la) (seule?|première?)|aucune autre application/);
});

test("il ne parle pas de ce qu'il ne connaît pas", () => {
  const ailleurs = ["Quel temps fait-il demain ?", "Donne-moi la recette du couscous", "Qui a gagné le match ?", "Combien font deux plus deux ?", "Raconte une blague"];
  for (const q of ailleurs) assert.equal(demande(q), "#inconnu", q);
});

test("homme ou femme, il ou elle dit sa phrase au bon genre", () => {
  assert.ok(reponses("femme").some((p) => p.texte.includes("pas sûre")) && !reponses("homme").some((p) => p.texte.includes("pas sûre")));
});
