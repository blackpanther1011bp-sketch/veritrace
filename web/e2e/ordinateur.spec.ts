import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, type Page, test } from "@playwright/test";
import { EAN, simulerSupabase } from "./supabase";

// Grand écran (ordinateur, partage d'écran) : les écrans larges passent en deux colonnes côte à côte.
// Sur téléphone, les autres tests vérifient que rien ne change (une seule colonne).
test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

const PASSEPORT = {
  id: "a1b2c3d4e5f6", gtin: null, company: "Maison Lumière", city: "Lyon", country: "Maroc", product_name: "T-shirt Atlas",
  reference: "AT-01", category: "T-shirt", eco_product: "tshirt", composition: "100 % coton", mass_kg: 0.16,
  country_spinning: "Turquie", country_fabric: "Portugal", country_dyeing: "Portugal", country_making: "Maroc",
  air_transport_ratio: 0, eco_cost: 812.4, climate_kg: 4.1, env_grade: "B", carbon_grade: "B", carbon_breakdown: [],
  stages: [{ label: "Matières", ecs: 400, cch: 2 }, { label: "Confection", ecs: 200, cch: 1 }], eco_web_url: null,
  assumptions: [], confidence: "haute", methodology: "Ecobalyse · VeriTrace notes v2", verified: false, created_at: "2026-11-30T08:00:00Z",
};

async function deuxColonnes(page: Page, gauche: string, droite: string) {
  const a = await page.locator(gauche).first().boundingBox();
  const b = await page.locator(droite).first().boundingBox();
  expect(a && b).toBeTruthy();
  expect(a!.x + a!.width).toBeLessThan(b!.x); // côte à côte, pas l'un sous l'autre
  expect(Math.abs(a!.y - b!.y)).toBeLessThan(40); // alignés en haut
}

async function accessibilite(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8"));
  const violations = await page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (ctx: Document, opts: unknown) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const res = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return res.violations.map((v) => `${v.id} → ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  });
  expect(violations).toEqual([]);
}

test("ordinateur : accueil en deux colonnes (illustration, actions)", async ({ page }) => {
  await simulerSupabase(page);
  await page.goto("/");
  await deuxColonnes(page, ".viewfinder", ".sheet");
  await accessibilite(page);
});

for (const largeur of [960, 1199, 1200, 1366, 1920]) {
  test(`ordinateur : accueil, la question et l'étiquette ne se chevauchent pas (${largeur} px)`, async ({ page }) => {
    await page.setViewportSize({ width: largeur, height: 768 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await simulerSupabase(page);
    await page.goto("/");
    const titre = (await page.locator(".scan-titre").boundingBox())!;
    const note = (await page.locator(".scan-verdict").boundingBox())!;
    const cadre = (await page.locator(".scan-hero").boundingBox())!;
    expect(note.x >= titre.x + titre.width || note.y >= titre.y + titre.height).toBe(true);
    expect(note.x + note.width).toBeLessThanOrEqual(cadre.x + cadre.width);
    expect(note.x).toBeGreaterThanOrEqual(cadre.x);
  });
}

test("ordinateur : espace fabricants en deux colonnes (présentation, formulaire)", async ({ page }) => {
  await simulerSupabase(page);
  await page.goto("/#/fabricants");
  await deuxColonnes(page, ".maker-intro", "form#maker");
  await accessibilite(page);
});

test("ordinateur : un champ tout en bas de l'écran reste utilisable (aucune barre ne le recouvre)", async ({ page }) => {
  await simulerSupabase(page);
  await page.setViewportSize({ width: 1440, height: 370 });
  await page.goto("/#/fabricants");
  await page.getByLabel("Nom du produit").fill("Chemise Lin");
  await page.getByLabel("Type de vêtement").selectOption("Chemise");
  await page.getByLabel("Poids (grammes)").fill("250");
  await page.getByLabel("Composition", { exact: true }).fill("100 % lin");
  await page.getByRole("button", { name: "Continuer" }).click();
  const champ = page.locator("#f-country_spinning");
  await champ.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - window.innerHeight + 70));
  const box = (await champ.boundingBox())!;
  expect(box.y + box.height).toBeGreaterThan(330); // tout en bas de la fenêtre de 370 px
  await page.mouse.click(box.x + 30, box.y + box.height / 2);
  await expect(champ).toBeFocused();
  await page.keyboard.type("Turquie");
  await expect(champ).toHaveValue("Turquie");
});

test("ordinateur : passeport en deux colonnes (identité et chaîne, coût par étape)", async ({ page }) => {
  await simulerSupabase(page);
  await page.route(/supabase\.co\/rest\/v1\/passports/, (r) =>
    r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" }, body: JSON.stringify([PASSEPORT]) }),
  );
  await page.goto("/passeport/a1b2c3d4e5f6");
  await expect(page.getByText("T-shirt Atlas").first()).toBeVisible();
  await deuxColonnes(page, ".passport-head", ".breakdown");
  await accessibilite(page);
});

test("ordinateur : pointeur d'application (flèche sur les textes fixes, barre seulement dans les champs)", async ({ page }) => {
  await simulerSupabase(page);
  await page.goto("/#/fabricants");
  const cursor = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).cursor);
  expect(await cursor("main p")).toBe("default");
  expect(await cursor(".maker-title")).toBe("default");
  expect(await cursor("#f-product")).toBe("text");
  expect(await cursor("#f-category")).toBe("pointer");
  expect(await cursor("button[type=submit][form=maker]")).toBe("pointer");
  expect(await cursor(".topbar button")).toBe("pointer");
  // le texte d'un bouton ne se surligne pas au double-clic ; un texte fixe reste copiable
  expect(await page.locator("button[type=submit][form=maker]").evaluate((el) => getComputedStyle(el).userSelect)).toBe("none");
  expect(await page.locator("main p").first().evaluate((el) => getComputedStyle(el).userSelect)).not.toBe("none");
});

test.describe("grand écran (1920 px)", () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  // Chaque écran : le fond et la barre du haut occupent toute la fenêtre, le contenu reste centré et lisible
  for (const [nom, adresse, barre, contenu, largeurMax] of [
    ["accueil", "/", ".brandbar", ".scan-screen main > *:first-child", 1400],
    ["espace fabricants", "/#/fabricants", ".topbar", "form#maker", 1400],
    ["photo de l'étiquette", "/#/etiquette", ".topbar", "main.content > *:first-child", 800],
    ["vêtement inconnu", "/#/inconnu/3666666666666", ".topbar", "main.content > *:first-child", 800],
    ["confidentialité", "/#/confidentialite", ".topbar", "main.content > *:first-child", 800],
  ] as const) {
    test(`plein écran : ${nom}`, async ({ page }) => {
      await simulerSupabase(page);
      await page.goto(adresse);
      await expect(page.locator(barre).first()).toBeVisible();
      const ecran = (await page.locator(".screen").first().boundingBox())!;
      expect(ecran.x).toBe(0);
      expect(ecran.width).toBeGreaterThanOrEqual(1900); // toute la fenêtre (moins la barre de défilement)
      const haut = (await page.locator(barre).first().boundingBox())!;
      expect(haut.width).toBeGreaterThanOrEqual(1900);
      const bloc = (await page.locator(contenu).first().boundingBox())!;
      expect(bloc.x).toBeGreaterThan(100); // centré, pas collé au bord
      expect(bloc.x + bloc.width).toBeLessThanOrEqual((1920 + largeurMax) / 2 + 1);
    });
  }
});

test("ordinateur : fiche vêtement en deux colonnes (note, détails)", async ({ page }) => {
  await simulerSupabase(page);
  await page.goto(`/#/p/${EAN}`);
  await expect(page.locator(".verdict")).toBeVisible();
  await deuxColonnes(page, ".product-card", ".ar3d-open");
  await accessibilite(page);
});

test("ordinateur : preuves sociales en deux colonnes (présentation, formulaire)", async ({ page }) => {
  await simulerSupabase(page);
  await page.goto("/#/fabricants/social");
  await deuxColonnes(page, ".maker-intro", "form.form");
  await accessibilite(page);
});

test("ordinateur : page Équipe en deux colonnes (passeports, preuves sociales)", async ({ page }) => {
  await simulerSupabase(page);
  const ctrl = [{ niveau: "info", controle: "Contact", detail: "à vérifier" }];
  const liste = {
    ok: true,
    passeports: [{
      id: "bbbbbbbbbbb1", cree_le: "2026-12-02T09:00:00Z", marque: "Atelier Nord", produit: "T-shirt Rif", code_barres: null,
      contact: "hello@ateliernord.com", numero_entreprise: null, bloquants: 0, a_controler: 0, page: "https://veritrace-wine.vercel.app/passeport/bbbbbbbbbbb1",
      ville: null, categorie: "T-shirt", composition: "100 % coton", mass_kg: 0.16, note: "C", confection: "Maroc", filature: null, tissage: null,
      teinture: null, ateliers: [], controles: ctrl, marque_reliee: null, note_sociale: null, marque_coherente: true,
    }],
    preuves: [{
      id: 3, recu_le: "2026-12-02T10:00:00Z", marque: "Bleu Coton", contact: "bonjour@bleucoton.fr", numero_entreprise: null, site: "https://bleucoton.fr/",
      a_controler: 0, usines_url: "https://bleucoton.fr/usines", usines_note: null, controle_url: null, controle_note: null, entreprise_url: null,
      entreprise_note: null, controles: ctrl,
    }],
    decisions: [],
  };
  await page.route(/supabase\.co\/functions\/v1\/outils/, (route) =>
    route.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" }, body: JSON.stringify(liste) }));
  await page.addInitScript(() => localStorage.setItem("vt_equipe_code", "code-de-test-tres-long-2026"));
  await page.goto("/#/equipe");
  await expect(page.getByText("1 passeport et 1 dépôt de preuves à vérifier")).toBeVisible();
  await deuxColonnes(page, ".team-layout > .col:nth-of-type(2) .team-card", ".team-layout > .col:nth-of-type(3) .team-card");
  await accessibilite(page);
});
