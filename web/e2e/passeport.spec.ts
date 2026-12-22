import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, type Page, test } from "@playwright/test";
import { simulerSupabase } from "./supabase";

// Page passeport à l'adresse propre /passeport/<id> (lien de partage avec aperçu) et à l'ancienne adresse #/passeport/<id>.

const ID = "a1b2c3d4e5f6";
const PASSEPORT = {
  id: ID,
  gtin: null,
  company: "Atelier Nour",
  city: "Casablanca",
  country: "Maroc",
  product_name: "T-shirt Atlas",
  reference: "AT-01",
  category: "T-shirt",
  eco_product: "tshirt",
  composition: "100 % coton",
  mass_kg: 0.16,
  country_spinning: "Turquie",
  country_fabric: "Maroc",
  country_dyeing: "Maroc",
  country_making: "Maroc",
  air_transport_ratio: 0,
  eco_cost: 812.4,
  climate_kg: 4.1,
  env_grade: "C",
  carbon_grade: "C",
  carbon_breakdown: [],
  stages: [
    { label: "Matières", ecs: 400, cch: 2 },
    { label: "Confection", ecs: 200, cch: 1 },
  ],
  eco_web_url: null,
  assumptions: [],
  confidence: "haute",
  methodology: "Ecobalyse · VeriTrace notes v2",
  verified: false,
  created_at: "2026-11-05T08:00:00Z",
};

async function simulerPasseports(page: Page, passeports: Record<string, unknown>[]) {
  await simulerSupabase(page);
  // déclaré après simulerSupabase : prioritaire pour la table passports
  await page.route(/supabase\.co\/rest\/v1\/passports/, (route) => {
    const id = new URL(route.request().url()).searchParams.get("id")?.replace(/^eq\./, "");
    const rows = passeports.filter((p) => p.id === id);
    return route.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" }, body: JSON.stringify(rows) });
  });
}

/** Formulaire en 3 étapes : le vêtement, la fabrication, l'entreprise. */
async function continuer(page: Page) {
  await page.getByRole("button", { name: "Continuer" }).click();
}
async function etapeVetement(page: Page, composition = "100 % coton") {
  await page.getByLabel("Nom du produit").fill("T-shirt Atlas");
  await page.getByLabel("Type de vêtement").selectOption("T-shirt");
  await page.getByLabel("Poids (grammes)").fill("160");
  await page.getByLabel("Composition", { exact: true }).fill(composition);
  await continuer(page);
}
async function etapeEntreprise(page: Page, nom: string, email: string) {
  await page.getByLabel("La marque du vêtement").check();
  await page.getByLabel("Nom de l'entreprise").fill(nom);
  await page.getByLabel("E-mail de contact").fill(email);
}

test("adresse propre /passeport/<id> : la page du passeport s'affiche", async ({ page }) => {
  await simulerPasseports(page, [PASSEPORT]);
  await page.goto(`/passeport/${ID}`);
  await expect(page).toHaveTitle("Passeport numérique · VeriTrace");
  await expect(page.getByText("T-shirt Atlas").first()).toBeVisible();
  await expect(page.getByText("812 points")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/passeport/${ID}$`));
});

test("ligne Fabricant : nom et ville seulement, jamais le pays par défaut de la base", async ({ page }) => {
  await simulerPasseports(page, [{ ...PASSEPORT, company: "Maison Lumière", city: "Lyon", country: "Maroc" }]);
  await page.goto(`/passeport/${ID}`);
  const ligne = page.locator(".info-row", { hasText: "Fabricant" });
  await expect(ligne.locator(".info-value")).toHaveText("Maison Lumière, Lyon");
});

test("ancienne adresse #/passeport/<id> : toujours valable", async ({ page }) => {
  await simulerPasseports(page, [PASSEPORT]);
  await page.goto(`/#/passeport/${ID}`);
  await expect(page.getByText("T-shirt Atlas").first()).toBeVisible();
});

test("lien à partager et QR code : adresse propre (sans code-barres)", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // pas de feuille de partage du système dans le navigateur de test : le lien est copié
  await page.addInitScript(() => Object.defineProperty(navigator, "share", { value: undefined, configurable: true }));
  await simulerPasseports(page, [PASSEPORT]);
  await page.goto(`/#/passeport/${ID}`);
  const lien = `${baseURL}/passeport/${ID}`;
  await expect(page.getByRole("region", { name: "Partager le passeport" })).toContainText(lien);
  await expect(page.getByRole("img", { name: "QR code du passeport" })).toHaveAttribute("data-lien", lien);
  await page.getByRole("button", { name: "Partager le lien" }).click();
  await expect(page.getByText("Lien copié")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(lien);
});

test("QR code d'un produit avec code-barres : GS1 Digital Link (aperçu aussi servi sur cette adresse)", async ({ page, baseURL }) => {
  await simulerPasseports(page, [{ ...PASSEPORT, gtin: "6111234567871" }]);
  await page.goto(`/passeport/${ID}`);
  await expect(page.getByRole("img", { name: "QR code du passeport" })).toHaveAttribute("data-lien", `${baseURL}/01/06111234567871?passeport=${ID}`);
  await expect(page.getByRole("region", { name: "Partager le passeport" })).toContainText(`${baseURL}/passeport/${ID}`);
});

test("depuis l'adresse propre, la navigation reprend avec # (retour à l'accueil)", async ({ page }) => {
  await simulerPasseports(page, [PASSEPORT]);
  await page.goto(`/passeport/${ID}`);
  await expect(page.getByText("T-shirt Atlas").first()).toBeVisible();
  await page.getByRole("button", { name: "Retour à l'accueil" }).click();
  await expect(page).toHaveURL(/\/#\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "VeriTrace" })).toBeVisible();
});

test("passeport inconnu : message clair", async ({ page }) => {
  await simulerPasseports(page, []);
  await page.goto("/passeport/ffffffffffff");
  await expect(page.getByText("Passeport introuvable")).toBeVisible();
});

test("page passeport : aucune erreur d'accessibilité (WCAG 2.2 AA)", async ({ page }) => {
  await simulerPasseports(page, [PASSEPORT]);
  await page.goto(`/passeport/${ID}`);
  await expect(page.getByText("T-shirt Atlas").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.evaluate(readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8"));
  const violations = await page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (ctx: Document, opts: unknown) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const res = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return res.violations.map((v) => `${v.id} → ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  });
  expect(violations).toEqual([]);
});

test("ateliers : la page ne demande que les ateliers publics et affiche leur nom", async ({ page }) => {
  await simulerPasseports(page, [PASSEPORT]);
  let demande: URL | null = null;
  await page.route(/supabase\.co\/rest\/v1\/passport_workshops/, (route) => {
    demande = new URL(route.request().url());
    return route.fulfill({
      status: 200,
      headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" },
      body: JSON.stringify([{ stage: "confection", name: "Atelier Atlas" }]),
    });
  });
  await page.goto(`/passeport/${ID}`);
  await expect(page.getByText("Atelier Atlas")).toBeVisible();
  await expect(page.getByText("Le nom d'un atelier n'est publié qu'avec l'accord du fabricant.")).toBeVisible();
  expect(demande!.searchParams.get("is_public")).toBe("eq.true");
  expect(demande!.searchParams.get("passport_id")).toBe(`eq.${ID}`);
});

test("ateliers : sans table ou sans atelier public, la page s'affiche normalement", async ({ page }) => {
  await simulerPasseports(page, [PASSEPORT]);
  await page.goto(`/passeport/${ID}`);
  await expect(page.getByText("T-shirt Atlas").first()).toBeVisible();
  await expect(page.getByText("Atelier Atlas")).toHaveCount(0);
});

test("formulaire fabricant : ateliers facultatifs, privés sauf case cochée", async ({ page }) => {
  await simulerPasseports(page, [PASSEPORT]);
  let envoi: Record<string, unknown> | null = null;
  await page.route(/supabase\.co\/functions\/v1\/outils/, (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" } });
    envoi = route.request().postDataJSON();
    return route.fulfill({
      status: 200,
      headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" },
      body: JSON.stringify({ ok: true, id: ID, passport: { ...PASSEPORT, workshops: [{ stage: "confection", name: "Atelier Atlas" }] } }),
    });
  });
  await page.goto("/#/fabricants");
  await etapeVetement(page);
  await page.getByLabel("Confection", { exact: true }).fill("Maroc");
  await page.getByText("Ateliers (facultatif)").click();
  await expect(page.getByText("seule l'équipe VeriTrace voit ces noms")).toBeVisible();
  // pas de case « public » tant qu'aucun nom n'est saisi
  await expect(page.getByLabel("Afficher publiquement")).toHaveCount(0);
  await page.getByLabel("Teinture — Nom de l'atelier").fill("Teinturerie du Nord");
  await page.getByLabel("Confection — Nom de l'atelier").fill("  Atelier Atlas ");
  await expect(page.getByLabel("Afficher publiquement")).toHaveCount(2);
  await expect(page.getByLabel("Afficher publiquement").first()).not.toBeChecked();
  await page.getByLabel("Afficher publiquement").nth(1).check();
  await continuer(page);
  await etapeEntreprise(page, "Atelier Nour", "contact@ateliernour.ma");
  await page.getByRole("button", { name: "Créer le passeport" }).click();
  await expect(page).toHaveURL(new RegExp(`passeport/${ID}$`));
  expect(envoi).toMatchObject({
    action: "creer_passeport",
    workshops: [
      { stage: "teinture", name: "Teinturerie du Nord", public: false },
      { stage: "confection", name: "Atelier Atlas", public: true },
    ],
  });
});

test("formulaire fabricant : pays de confection vide au départ, liste complète des pays, obligatoire", async ({ page }) => {
  await simulerSupabase(page);
  await page.goto("/#/fabricants");
  await page.getByText("Référence et code-barres (facultatif)").click();
  await expect(page.getByLabel("Référence (facultatif)")).toHaveAttribute("placeholder", "Ex. TS-COLROND-BLANC (code du modèle)");
  await etapeVetement(page);
  const confection = page.getByLabel("Confection", { exact: true });
  // aucun pays imposé : la liste des suggestions n'est pas réduite à un seul pays
  await expect(confection).toHaveValue("");
  await expect(confection).toHaveAttribute("placeholder", "Ex. Maroc");
  expect(await page.locator("#f-countries option").count()).toBeGreaterThan(10);
  // toujours obligatoire : message clair si on l'oublie
  await continuer(page);
  await expect(page.getByText("Indiquez le pays de confection.")).toBeVisible();
  await expect(confection).toBeFocused();
});

test("formulaire fabricant : prix, modèles au catalogue et type d'entreprise envoyés (facultatifs, vérifiés)", async ({ page }) => {
  await simulerPasseports(page, [PASSEPORT]);
  let envoi: Record<string, unknown> | null = null;
  await page.route(/supabase\.co\/functions\/v1\/outils/, (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" } });
    envoi = route.request().postDataJSON();
    return route.fulfill({
      status: 200,
      headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" },
      body: JSON.stringify({ ok: true, id: ID, passport: { ...PASSEPORT, workshops: [] } }),
    });
  });
  await page.goto("/#/fabricants");
  await etapeVetement(page, "100 % coton bio");
  await page.getByLabel("Confection", { exact: true }).fill("Maroc");
  await continuer(page);
  await etapeEntreprise(page, "Maison Lumière", "bonjour@maisonlumiere.fr");
  await page.getByText("Durabilité (facultatif)").click();
  await expect(page.getByText("celle d'une grande marque sans service de réparation")).toBeVisible();
  // valeur hors des bornes d'Ecobalyse : message, rien n'est envoyé
  await page.getByLabel("Prix de vente (€)").fill("5000");
  await page.getByRole("button", { name: "Créer le passeport" }).click();
  await expect(page.getByText("Entre 1 et 1 000 €.")).toBeVisible();
  expect(envoi).toBeNull();
  await page.getByLabel("Prix de vente (€)").fill("35");
  await page.getByLabel("Modèles au catalogue").fill("200");
  await page.getByLabel("Type d'entreprise").selectOption("small-business");
  await page.getByRole("button", { name: "Créer le passeport" }).click();
  await expect(page).toHaveURL(new RegExp(`passeport/${ID}$`));
  expect(envoi).toMatchObject({ action: "creer_passeport", price_eur: "35", references: "200", business: "small-business" });
});

test("formulaire fabricant : e-mail de contact obligatoire et numéro d'entreprise, privés, envoyés pour la vérification", async ({ page }) => {
  await simulerPasseports(page, [PASSEPORT]);
  let envoi: Record<string, unknown> | null = null;
  await page.route(/supabase\.co\/functions\/v1\/outils/, (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" } });
    envoi = route.request().postDataJSON();
    return route.fulfill({
      status: 200,
      headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" },
      body: JSON.stringify({ ok: true, id: ID, passport: { ...PASSEPORT, workshops: [] } }),
    });
  });
  await page.goto("/#/fabricants");
  await etapeVetement(page);
  await page.getByLabel("Confection", { exact: true }).fill("Maroc");
  await continuer(page);
  await expect(page.getByText("seule l'équipe VeriTrace voit votre e-mail et votre numéro d'entreprise")).toBeVisible();
  await expect(page.getByText("VeriTrace vous contactera à l'e-mail indiqué")).toBeVisible();
  await etapeEntreprise(page, "Atelier Nour", "");
  // e-mail absent ou invalide : message, rien n'est envoyé
  await page.getByRole("button", { name: "Créer le passeport" }).click();
  await expect(page.getByText("Indiquez un e-mail valide")).toBeVisible();
  await page.getByLabel("E-mail de contact").fill("contact@atelier");
  await page.getByRole("button", { name: "Créer le passeport" }).click();
  await expect(page.getByText("Indiquez un e-mail valide")).toBeVisible();
  expect(envoi).toBeNull();
  await page.getByLabel("E-mail de contact").fill("contact@ateliernour.ma");
  await page.getByText("Ville et numéro d'entreprise (facultatif)").click();
  await page.getByLabel("Numéro d'entreprise (facultatif)").fill("ICE 001234567000089");
  await page.getByRole("button", { name: "Créer le passeport" }).click();
  await expect(page).toHaveURL(new RegExp(`passeport/${ID}$`));
  expect(envoi).toMatchObject({ contact_email: "contact@ateliernour.ma", company_number: "ICE 001234567000089" });
  // jamais affichés sur la page publique du passeport
  await expect(page.getByText("T-shirt Atlas").first()).toBeVisible();
  await expect(page.getByText("contact@ateliernour.ma")).toHaveCount(0);
  await expect(page.getByText("001234567000089")).toHaveCount(0);
});
