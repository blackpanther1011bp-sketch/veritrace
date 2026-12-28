import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, type Page, test } from "@playwright/test";
import { simulerSupabase } from "./supabase";

// Espace fabricants : formulaire en 3 étapes, champs manquants montrés, brouillon gardé sur l'appareil, exemple de
// passeport. La base et la fonction « outils » sont simulées : rien n'est envoyé.

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Content-Type": "application/json" };
const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
async function violationsAxe(page: Page): Promise<string[]> {
  await page.evaluate(axeSource);
  return page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (ctx: Document, opts: unknown) => Promise<{ violations: { id: string }[] }> } }).axe;
    const res = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return res.violations.map((v) => v.id);
  });
}
async function refuser(page: Page, code: string, message: string) {
  const recus: unknown[] = [];
  await page.route(/supabase\.co\/functions\/v1\/outils/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    recus.push(r.request().postDataJSON());
    return r.fulfill({ status: 400, headers: cors, body: JSON.stringify({ ok: false, error: code, message }) });
  });
  return recus;
}
const suite = (page: Page) => page.getByRole("button", { name: "Continuer" }).click();
const etape = (page: Page, nom: string) => expect(page.getByRole("heading", { level: 2, name: nom })).toBeFocused();
async function vetement(page: Page) {
  await page.getByLabel("Nom du produit").fill("Chemise Lin");
  await page.getByLabel("Type de vêtement").selectOption("Chemise");
  await page.getByLabel("Poids (grammes)").fill("250");
  await page.getByLabel("Composition", { exact: true }).fill("100 % lin");
}

for (const [nom, width, height] of [["téléphone", 390, 844], ["petit téléphone", 360, 640], ["ordinateur", 1440, 900]] as const) {
  test(`${nom} : champs manquants visibles tout de suite, premier champ activé, rien sous le bouton`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await simulerSupabase(page);
    await page.goto("/#/fabricants");
    await suite(page);
    const alerte = page.getByRole("alert");
    await expect(alerte).toHaveText("À compléter : Nom du produit, Type de vêtement, Poids (grammes), Composition.");
    await expect(alerte).toBeInViewport({ ratio: 1 });
    const champ = page.getByLabel("Nom du produit");
    await expect(champ).toBeFocused();
    await expect(page.getByText("Indiquez le nom du produit.")).toBeInViewport({ ratio: 1 });
    const c = (await champ.boundingBox())!;
    const a = (await alerte.boundingBox())!;
    expect(c.y + c.height).toBeLessThan(a.y);
    expect(await violationsAxe(page)).toEqual([]);
    // chaque champ corrigé disparaît de la liste
    await vetement(page);
    await expect(alerte).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test("trois étapes : on avance quand l'étape est complète, on revient sans rien perdre", async ({ page }) => {
  await simulerSupabase(page);
  await page.goto("/#/fabricants");
  // sauter à la fin : ramené à ce qui manque
  await page.getByRole("button", { name: "Votre entreprise" }).click();
  await expect(page.getByLabel("Nom du produit")).toBeFocused();
  await vetement(page);
  await suite(page);
  await etape(page, "La fabrication");
  await expect(page.locator("#maker")).toBeInViewport();
  expect(await violationsAxe(page)).toEqual([]);
  await page.getByRole("button", { name: "Retour", exact: true }).click();
  await etape(page, "Le vêtement");
  await expect(page.getByLabel("Nom du produit")).toHaveValue("Chemise Lin");
  // code-barres facultatif, mais vérifié : le groupe se déplie sur l'erreur
  await page.getByText("Référence et code-barres (facultatif)").click();
  await page.getByLabel("Code-barres (facultatif)").fill("6111234567870");
  await page.getByText("Référence et code-barres (facultatif)").click();
  await suite(page);
  await expect(page.getByText("Code-barres invalide : vérifiez les chiffres.")).toBeVisible();
  await expect(page.getByLabel("Code-barres (facultatif)")).toBeFocused();
  await page.getByLabel("Code-barres (facultatif)").fill("6111234567871");
  await suite(page);
  await page.getByLabel("Confection", { exact: true }).fill("Maroc");
  await suite(page);
  await etape(page, "Votre entreprise");
  expect(await violationsAxe(page)).toEqual([]);
});

test("refus du serveur : message affiché, on revient à l'étape du champ, le brouillon reste", async ({ page }) => {
  await simulerSupabase(page);
  const recus = await refuser(page, "pays", "Pays de confection non reconnu : « Marroc ».");
  await page.goto("/#/fabricants");
  await vetement(page);
  await suite(page);
  await page.getByLabel("Confection", { exact: true }).fill("Marroc");
  await suite(page);
  await page.getByLabel("La marque du vêtement").check();
  await page.getByLabel("Nom de l'entreprise").fill("Maison Lumière");
  await page.getByLabel("E-mail de contact").fill("bonjour@maisonlumiere.fr");
  await page.getByRole("button", { name: "Créer le passeport" }).click();
  await expect(page.getByRole("alert")).toHaveText("Pays de confection non reconnu : « Marroc ».");
  await expect(page.getByLabel("Confection", { exact: true })).toHaveValue("Marroc");
  expect(recus).toHaveLength(1);
  await page.reload();
  await expect(page.getByLabel("Confection", { exact: true })).toHaveValue("Marroc");
});

test("brouillon : repris après fermeture, à la même étape ; « Tout effacer » demande confirmation", async ({ page }) => {
  await simulerSupabase(page);
  await page.goto("/#/fabricants");
  await expect(page.getByText("Brouillon gardé sur cet appareil")).toHaveCount(0);
  await vetement(page);
  await expect(page.getByText("Brouillon gardé sur cet appareil")).toBeVisible();
  await suite(page);
  await page.getByLabel("Teinture", { exact: true }).fill("Portugal");
  await page.goto("/");
  await page.goto("/#/fabricants");
  await expect(page.getByText("Votre brouillon est repris là où vous l'aviez laissé.")).toBeVisible();
  await expect(page.getByLabel("Teinture", { exact: true })).toHaveValue("Portugal");
  await page.getByRole("button", { name: "Tout effacer" }).click();
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByLabel("Teinture", { exact: true })).toHaveValue("Portugal");
  await page.getByRole("button", { name: "Tout effacer" }).click();
  await page.getByRole("button", { name: "Oui, effacer" }).click();
  await expect(page.getByLabel("Nom du produit")).toHaveValue("");
  await page.reload();
  await expect(page.getByText("Votre brouillon est repris")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("vt_brouillon_passeport"))).toBeNull();
});

test("exemple de passeport : annoncé comme exemple, rien n'est lu, compté ni partageable", async ({ page }) => {
  await simulerSupabase(page);
  const appels: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("supabase.co")) appels.push(`${r.url()} ${r.postData() ?? ""}`);
  });
  await page.goto("/#/fabricants");
  await page.getByRole("link", { name: "Voir le passeport complet" }).click();
  await expect(page.getByText("Ceci est un exemple")).toBeVisible();
  await expect(page.getByText("427 points")).toBeVisible();
  await expect(page.locator(".qr")).toHaveAttribute("data-lien", /#\/fabricants\/exemple$/);
  await expect(page.getByRole("button", { name: "Partager le lien" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Télécharger le QR code" })).toHaveCount(0);
  expect(appels.filter((a) => /passport_view|passeport|passport/.test(a))).toEqual([]);
  await page.getByRole("button", { name: "Créer le passeport" }).click();
  await expect(page.getByLabel("Nom du produit")).toBeVisible();
});

for (const largeur of [360, 390, 960, 1440]) {
  test(`noms des étapes et de la chaîne : rien ne déborde, dans les 9 langues (${largeur} px)`, async ({ page }) => {
    await page.setViewportSize({ width: largeur, height: 844 });
    await simulerSupabase(page);
    await page.goto("/#/fabricants");
    for (const langue of ["fr", "ar", "en", "es", "de", "pt", "it", "tr", "zh"]) {
      await page.evaluate((l) => localStorage.setItem("vt_lang", l), langue);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("lang", new RegExp(`^${langue}`));
      const deborde = await page.locator(".maker-etapes li, .maker-exemple-chaine > span").evaluateAll((els) =>
        els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
      );
      expect(deborde, langue).toEqual([]);
    }
  });
}
