import assert from "node:assert/strict";
import { test } from "node:test";
import { choisirMieux, colonnes, ceVetement, diametreCO2, direColonne, enMetres, expliquer, jusquOu, nomMarque, type Fiche } from "./explication.ts";

const TSHIRT: Fiche = {
  category: "T-shirt", global_grade: "D", env_grade: "D", social_grade: null, eco_cost: 853.8, climate_kg: 4.07, data_source: "registre",
  carbon_breakdown: [
    { label: "Matière première", level: "moyen", share: 16, detail: "" },
    { label: "Fabrication", level: "faible", share: 10, detail: "" },
    { label: "Teinture et finitions", level: "fort", share: 49, detail: "" },
    { label: "Transport", level: "faible", share: 2, detail: "" },
    { label: "Utilisation et fin de vie", level: "moyen", share: 24, detail: "" },
  ],
};
const MIEUX = { category: "T-shirt", global_grade: "A" as const, eco_cost: 360.4, climate_kg: 1.57, brand: { name: "Lagoped" } };
const dit = (p: Fiche, m: typeof MIEUX | null = null) => expliquer(p, m).flatMap((x) => x.phrases.map((y) => y.texte)).join(" ").replace(/\u00a0/g, " ");

test("il donne la note, le chiffre et son origine", () => {
  const t = dit(TSHIRT, MIEUX);
  for (const x of ["Ce T-shirt a la note D", "854 points", "registre français", "au moins 6 vêtements sur 10, du même type, font mieux", "Cette boule, c'est tout le CO₂ que ce T-shirt rejette dans l'air pendant sa vie.", "Il y en a 4,1 kg", "1 mètre 60", "la teinture et les finitions, 49 %", "l'utilisation et la fin de vie, 24 %", "le transport, 2 %", "m'arrive au menton", "Lagoped, a la note A", "58 % plus faible", "2,5 kg de CO₂ en moins"]) assert.ok(t.includes(x), `${x} — ${t}`);
  assert.deepEqual(expliquer(TSHIRT, MIEUX).map((m) => m.scene), ["note", "climat", "etapes", "mieux"]);
});

test("il ne dit que ce que la fiche contient", () => {
  const vide: Fiche = { ...TSHIRT, eco_cost: null, climate_kg: null, carbon_breakdown: [], data_source: "demo" };
  assert.deepEqual(expliquer(vide, null).map((m) => m.scene), ["note"]);
  assert.match(dit(vide), /fictif/);
  assert.doesNotMatch(dit(vide), /points|CO₂|NaN|null|undefined/);
  assert.match(dit({ ...TSHIRT, data_source: "etiquette" }), /estimation, calculée à partir de l'étiquette/);
});

test("avec une note sociale, il explique la moyenne au lieu du classement", () => {
  const t = dit({ ...TSHIRT, global_grade: "C", social_grade: "B" });
  assert.match(t, /Environnement : D\. Social : B\. La note est la moyenne des deux/);
  assert.doesNotMatch(t, /même type/);
});

test("il accorde les mots", () => {
  assert.deepEqual(["Robe", "Chaussettes", "Cape"].map((c) => `${ceVetement(c).sujet} ${ceVetement(c).a}`), ["Cette robe a", "Ces chaussettes ont", "Ce vêtement a"]);
  assert.match(dit({ ...TSHIRT, category: "Chaussettes" }), /tout le CO₂ que ces chaussettes rejettent dans l'air pendant leur vie\./);
  assert.match(dit({ ...TSHIRT, category: "Robe", global_grade: "A", env_grade: "A" }), /elle est parmi les 10 %/);
  assert.match(dit({ ...TSHIRT, category: "Chaussettes", global_grade: "E", env_grade: "E" }), /elles sont parmi les 20 % les plus polluants de leur type/);
});

test("les noms de marques en capitales se lisent", () => {
  assert.deepEqual(["LAGOPED", "LA HALLE", "H&M", "LEVI'S", "Loom", "MAISON LEMAHIEU", "HELLY HANSEN - WORK WEAR"].map(nomMarque), ["Lagoped", "La Halle", "H&M", "Levi's", "Loom", "Maison Lemahieu", "Helly Hansen"]);
  // le registre ne connaît pas toujours la marque : il ne dit pas « de la marque ND »
  const mieux = { category: "T-shirt", global_grade: "A" as const, eco_cost: 400, climate_kg: 2 };
  const phrases = (name: string) => expliquer({ ...TSHIRT, eco_cost: 850, climate_kg: 4 }, { ...mieux, brand: { name } }, "homme").flatMap((m) => m.phrases).flatMap((p) => p.dit ?? [p.texte]);
  assert.ok(phrases("KIABI").includes("De la marque Kiabi."));
  assert.ok(!phrases("[ND]").some((t) => /marque \[|ND/.test(t)));
  assert.ok(phrases("[ND]").includes("Ce T-shirt a la note A. C'est la meilleure."));
});

test("la boule de CO₂ a la taille du vrai gaz", () => {
  // 1,86 kg de CO₂ occupent 1 m³ à 15 °C : une boule de 1,24 m
  assert.ok(Math.abs(diametreCO2(1.86) - 1.2407) < 0.001);
  assert.equal(enMetres(0.62), "60 centimètres");
  assert.equal(enMetres(1.98), "2 mètres");
  assert.equal(enMetres(1.61), "1 mètre 60");
});

test("les colonnes vont de la plus lourde à la plus légère, et chacune s'explique", () => {
  const c = colonnes(TSHIRT);
  assert.deepEqual(c.map((x) => x.part), [49, 24, 16, 10, 2]);
  assert.equal(direColonne(c[0], c).vise, "etape0");
  assert.equal(direColonne(c[0], c).texte, "La teinture et les finitions : 49 % de l'impact. C'est la teinture, l'impression et les apprêts du tissu.");
});

test("il ne propose mieux que si c'est vraiment mieux", () => {
  assert.equal(choisirMieux(TSHIRT, [{ ...MIEUX, global_grade: "D" as never }, { ...MIEUX, eco_cost: 845 }]), null);
  assert.equal(choisirMieux(TSHIRT, [{ ...MIEUX, eco_cost: 845 }, MIEUX]), MIEUX);
  assert.deepEqual(expliquer(TSHIRT, null).map((m) => m.scene), ["note", "climat", "etapes"]);
});

test("il compare la boule à sa propre taille", () => {
  assert.equal(jusquOu(0.2), "");
  // elle est un peu plus petite
  assert.equal(jusquOu(1.6, "femme"), " Elle m'arrive aux yeux.");
  assert.equal(jusquOu(1.5, "femme"), " Elle m'arrive au menton.");
  assert.deepEqual([0.6, 1, 1.4, 1.6, 1.8, 2.6].map((x) => jusquOu(x)), [" Elle m'arrive aux genoux.", " Elle m'arrive à la taille.", " Elle m'arrive aux épaules.", " Elle m'arrive au menton.", " Elle est aussi haute que moi.", " Elle est plus haute que moi."]);
});
