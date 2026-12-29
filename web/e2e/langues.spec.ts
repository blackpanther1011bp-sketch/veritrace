import { expect, test } from "@playwright/test";
import { de } from "../src/lib/i18n-de";
import { en } from "../src/lib/i18n-en";
import { es } from "../src/lib/i18n-es";
import { fr } from "../src/lib/i18n-fr";
import { it } from "../src/lib/i18n-it";
import { pt } from "../src/lib/i18n-pt";
import { tr } from "../src/lib/i18n-tr";
import { zh } from "../src/lib/i18n-zh";
import { PRODUIT, EAN, simulerSupabase } from "./supabase";

// Anglais, espagnol, allemand, portugais, italien, turc et chinois : choix dans le menu, mémorisation, fiche produit traduite, aucun débordement à 390 px.

const LANGUES = [
  { code: "en", dict: en },
  { code: "es", dict: es },
  { code: "de", dict: de },
  { code: "pt", dict: pt },
  { code: "it", dict: it },
  { code: "tr", dict: tr },
  { code: "zh", dict: zh },
] as const;

for (const { code, dict } of LANGUES) {
  test.describe(`Langue ${code}`, () => {
    test("accueil : choix dans le menu, mémorisé au rechargement", async ({ page }) => {
      await simulerSupabase(page);
      await page.goto("/");
      await page.getByRole("combobox", { name: fr["lang.label"] }).selectOption(code);
      await expect(page.locator("html")).toHaveAttribute("lang", code === "zh" ? "zh-CN" : code);
      await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
      await expect(page.getByRole("button", { name: dict["scan.start"] })).toBeVisible();
      await expect(page).toHaveTitle(`${dict["title.scan"]} · VeriTrace`);
      await page.reload();
      await expect(page.getByRole("button", { name: dict["scan.start"] })).toBeVisible();
    });

    test("fiche produit traduite, sans débordement horizontal", async ({ page }) => {
      await page.addInitScript((c) => localStorage.setItem("vt_lang", c), code);
      await simulerSupabase(page);
      await page.goto(`/#/p/${EAN}`);
      await expect(page.getByRole("heading", { name: dict["product.header"] })).toBeVisible();
      await expect(page.getByText(dict["verdict.D.title"])).toBeVisible();
      await expect(page.getByRole("button", { name: dict["product.understand"] })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    });
  });
}

test("téléphone réglé en espagnol : le site s'ouvre en espagnol", async ({ browser }) => {
  const context = await browser.newContext({ locale: "es-ES" });
  const page = await context.newPage();
  await simulerSupabase(page);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.getByRole("button", { name: es["scan.start"] })).toBeVisible();
  await context.close();
});

test("téléphone réglé en chinois ou en turc : le site s'ouvre dans cette langue", async ({ browser }) => {
  for (const [locale, attribut, dict] of [["zh-CN", "zh-CN", zh], ["zh-TW", "zh-CN", zh], ["tr-TR", "tr", tr]] as const) {
    const context = await browser.newContext({ locale });
    const page = await context.newPage();
    await simulerSupabase(page);
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", attribut);
    await expect(page.getByRole("button", { name: dict["scan.start"] })).toBeVisible();
    await context.close();
  }
});

test("turc : les lettres ğ, ş, ı et İ sont dans la police du site", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("vt_lang", "tr"));
  await simulerSupabase(page);
  await page.goto("/");
  await expect(page.getByRole("button", { name: tr["scan.start"] })).toBeVisible();
  // deux fichiers par graisse : l'alphabet latin de base, et les lettres propres au turc
  const fichiers = () => page.evaluate(() => [...document.fonts].filter((f) => f.family.includes("IBM Plex Sans") && f.weight === "400" && f.status === "loaded").length);
  await expect.poll(fichiers).toBe(2);
});

// Vêtement ajouté à la main : la composition et le pays tapés dans la langue du visiteur arrivent au serveur en clair
for (const [code, dict, composition, pays, envoye] of [
  ["zh", zh, "95% 有机棉，5% 氨纶", "土耳其", "95 % coton bio, 5 % élasthanne\nMade in Turquie"],
  ["tr", tr, "%95 organik pamuk, %5 elastan", "Çin", "95 % organik pamuk, 5 % elastan\nMade in Chine"],
] as const) {
  test(`ajout d'un vêtement en ${code} : composition et pays compris par le serveur`, async ({ page }) => {
    await page.addInitScript((c) => localStorage.setItem("vt_lang", c), code);
    await simulerSupabase(page, { produit: null });
    let demande: { text?: string } | null = null;
    await page.route(/supabase\.co\/functions\/v1\/outils/, async (route) => {
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" } });
      demande = route.request().postDataJSON();
      return route.fulfill({ status: 422, headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" }, body: JSON.stringify({ ok: false, error: "serveur", message: "essai" }) });
    });
    await page.goto("/#/ajouter/3616820052587");
    await page.getByLabel(dict["contrib.brand"], { exact: true }).fill("Marka");
    await page.getByLabel(dict["contrib.name"], { exact: true }).fill("Test");
    await page.getByLabel(dict["contrib.category"], { exact: true }).selectOption("T-shirt");
    await page.getByLabel(dict["common.composition"], { exact: true }).fill(composition);
    await page.getByLabel(dict["contrib.country"], { exact: true }).fill(pays);
    await page.getByRole("button", { name: dict["label.compute"] }).click();
    await expect.poll(() => demande?.text).toBe(envoye);
  });
}

// Tous les écrans publics, sur un petit téléphone : rien ne déborde
for (const [code, dict] of [["zh", zh], ["tr", tr]] as const) {
  test(`écrans publics en ${code} : aucun débordement à 360 px`, async ({ page }) => {
    await page.addInitScript((c) => localStorage.setItem("vt_lang", c), code);
    await simulerSupabase(page);
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/");
    await expect(page.getByRole("button", { name: dict["scan.start"] })).toBeVisible();
    for (const chemin of ["", `p/${EAN}`, `p/${EAN}/details`, `p/${EAN}/details?onglet=social`, `p/${EAN}/alternatives`, "selection", "fabricants", "fabricants/exemple", "fabricants/social", "confidentialite", "mentions-legales", "etiquette", "etiquette-direct", "ajouter/3616820052587", "inconnu/3616820052587"]) {
      await page.goto(`/#/${chemin}`);
      await page.waitForTimeout(500);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, chemin).toBeLessThanOrEqual(1);
    }
  });
}

// Textes fixes de la base (étapes, matières, transport, pays) : plus de français au milieu de la fiche
for (const [code, attendus] of [
  ["zh", ["60% 棉，40% 聚酯纤维", "孟加拉国"]],
  ["tr", ["%60 pamuk, %40 polyester", "Bangladeş"]],
  ["en", ["60% cotton, 40% polyester", "Bangladesh"]],
] as const) {
  test(`fiche et détails en ${code} : matières, pays et étapes traduits`, async ({ page }) => {
    await page.addInitScript((c) => localStorage.setItem("vt_lang", c), code);
    await simulerSupabase(page);
    await page.goto(`/#/p/${EAN}`);
    for (const texte of attendus) await expect(page.getByText(texte, { exact: true })).toBeVisible();
    await page.goto(`/#/p/${EAN}/details`);
    await expect(page.locator(".breakdown")).toBeVisible();
    await expect(page.locator(".breakdown")).not.toContainText(/Matière|Fabrication|Teinture|fin de vie|Production des fibres/);
  });
}

// Le registre officiel ne donne que le type (« Jean ») : il doit être traduit dans la fiche et dans l'historique
for (const [code, attendu] of [["zh", "牛仔裤"], ["tr", "Kot pantolon"]] as const) {
  test(`nom du vêtement en ${code} : traduit dans la fiche et les scans récents`, async ({ page }) => {
    await page.addInitScript((c) => localStorage.setItem("vt_lang", c), code);
    await simulerSupabase(page, { produit: { ...PRODUIT, name: "Jean", category: "Jean" } });
    await page.goto(`/#/p/${EAN}`);
    await expect(page.locator(".product-name")).toHaveText(attendu);
    await page.goto("/#/");
    await expect(page.locator(".list .row-title").first()).toHaveText(attendu);
  });
}

test("français : aucun « : » ni « % » seul au début d'une ligne", async ({ page }) => {
  await simulerSupabase(page);
  for (const chemin of ["details", "details?onglet=social"]) {
    await page.goto(`/#/p/${EAN}/${chemin}`);
    await expect(page.locator("main")).toContainText(chemin === "details" ? "Matière première" : "Engagements sociaux");
    expect(await page.locator("main").evaluate((e) => e.textContent!.match(/.{0,20} [:%]/)?.[0] ?? null), chemin).toBeNull();
  }
});
