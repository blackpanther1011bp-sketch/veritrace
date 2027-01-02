import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { test } from "node:test";
import { bouche, relireSons } from "../magasin/bouche.ts";
import { adresse, empreinte, morceaux, tous } from "./enregistres.ts";
import { BIENVENUE, colonnes, CONNUS, direColonne, ETAPES, expliquer, type Fiche } from "./explication.ts";

const MARQUES = JSON.parse(readFileSync(new URL("../../scripts/voix-marques.json", import.meta.url), "utf8")) as string[];

test("quoi qu'il dise d'un vêtement, c'est enregistré, pour l'homme et pour la femme", () => {
  let graine = 7;
  const h = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  const un = <T,>(l: readonly T[]) => l[Math.floor(h() * l.length)];
  const grand = (a: number, b: number) => a * (b / a) ** h();
  for (const sexe of ["homme", "femme"]) {
    const prets = new Set(tous(MARQUES, sexe));
    for (let i = 0; i < 3000; i++) {
      const global_grade = un(["A", "B", "C", "D", "E"] as const);
      const parts = Object.keys(ETAPES).map(() => h() ** 2);
      const total = parts.reduce((a, b) => a + b);
      const fiche = {
        category: un([...CONNUS, "Lot de produits"]), global_grade, env_grade: un(["A", "B", "C", "D", "E"] as const), social_grade: un([null, null, "B", "E"]), eco_cost: h() < 0.05 ? null : grand(20, 90_000), climate_kg: h() < 0.05 ? null : grand(0.1, 640),
        data_source: un(["registre", "etiquette", "demo"]), carbon_breakdown: h() < 0.1 ? [] : Object.keys(ETAPES).map((label, k) => ({ label, share: Math.round((100 * parts[k]) / total), level: "moyen", detail: "" })),
      } as unknown as Fiche;
      const baisse = h();
      const mieux = h() < 0.3 ? null : { category: fiche.category, global_grade: "A" as const, eco_cost: (fiche.eco_cost ?? 900) * baisse, climate_kg: (fiche.climate_kg ?? 5) * baisse, brand: { name: un(MARQUES) } };
      const c = colonnes(fiche);
      for (const p of [BIENVENUE, ...expliquer(fiche, mieux, sexe).flatMap((m) => m.phrases), ...c.map((x) => direColonne(x, c))])
        for (const t of morceaux(p)) assert.ok(prets.has(t), `${sexe} : « ${t} » (${p.texte})`);
    }
  }
});

test("chaque morceau a ses lèvres : les sons mesurés durent autant que l'enregistrement", () => {
  for (const sexe of ["homme", "femme"]) {
    const levres = JSON.parse(readFileSync(new URL(`../../public/voix/levres-${sexe}.json`, import.meta.url), "utf8")) as Record<string, string>;
    const textes = tous(MARQUES, sexe);
    assert.equal(Object.keys(levres).length, textes.length);
    for (const t of textes) {
      const { depart, sons } = relireSons(levres[empreinte(t)]);
      // MP3 à 40 kbit/s : 5 000 octets par seconde
      const duree = statSync(new URL(`../../public${adresse(t, sexe)}`, import.meta.url)).size / 5000;
      const fin = sons[sons.length - 1].fin;
      assert.ok(Math.abs(fin - duree) < 0.25 && depart < 0.3, `${sexe} : « ${t} » ${fin} ${duree} ${depart}`);
      const b = { ouverte: 0, ronde: 0, serre: 0, dents: 0 };
      assert.ok(sons.some((s) => bouche(sons, (s.debut + s.fin) / 2, b).ouverte > 0.25), t);
    }
  }
});

test("chaque morceau a son fichier, et aucun fichier n'est en trop", () => {
  for (const sexe of ["homme", "femme"]) {
    const textes = tous(MARQUES, sexe);
    assert.equal(new Set(textes.map(empreinte)).size, textes.length);
    for (const t of textes) {
      const f = new URL(`../../public${adresse(t, sexe)}`, import.meta.url);
      assert.ok(existsSync(f) && statSync(f).size > 1500, `${sexe} : « ${t} »`);
    }
    assert.equal(readdirSync(new URL(`../../public/voix/${sexe}/`, import.meta.url)).length, textes.length, sexe);
  }
});
