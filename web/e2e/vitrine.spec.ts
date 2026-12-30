import { expect, test, type Page } from "@playwright/test";
import { ecritureDans, PRODUIT, simulerSupabase } from "./supabase";

// « Voir en boutique » et « La sélection VeriTrace » : liens vers les boutiques, comptage, règle des notes A et B.
// Les vêtements sont de vraies lignes du registre (28 décembre 2026) ; la base reste simulée.

const LIGNES: [ean: string, id: number, marque: string, reference: string, nom: string, category: string, cout: number][] = [
  ["3770026961056", 102, "PangoLin", "HPO-MC-BO-BM", "T-shirt / Polo", "T-shirt", 855.3],
  ["3665010018017", 9, "Atelier Tuffery", "Polo Homme droit lin Écru", "T-shirt / Polo", "T-shirt", 440.2],
  ["3379583007483", 60, "H. LEMAHIEU", "12278", "T-shirt / Polo", "T-shirt", 410.7],
  ["3701593504247", 80, "Loom", "Le t-shirt manches longues homme 1", "T-shirt / Polo", "T-shirt", 737.3],
  ["3665010003525", 9, "Atelier Tuffery", "Alphonse Ecru [AE]", "Jean", "Jean", 1466.2],
  ["3608291931057", 8, "American Vintage", "pus11ae26-casc", "Jean", "Jean", 1235.3],
  ["3663791132878", 1, "1083", "209hx00-fd3x-bb0bb1_noir", "Jean", "Jean", 1217.5],
  ["3663791021738", 1, "1083", "201nx00-do0x-bb0bba_bleu", "Jean", "Jean", 1200],
  ["3701593518329", 80, "Loom", "Le jean droit homme 2", "Jean", "Jean", 1532.1],
];
const FICHES = new Map(
  LIGNES.map(([ean, id, marque, reference, name, category, eco_cost]) => [
    ean,
    {
      ...PRODUIT, ean, name, category, reference, eco_cost,
      composition: "Non publiée par le registre", origin_country: "Non publié", transport: "Non publié",
      carbon_grade: "A", env_grade: "A", global_grade: "A", social_grade: null,
      brand: { id: `registre-${id}`, name: marque, kind: "non_classee", country: "", social_checks: [] },
    },
  ]),
);
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Content-Type": "application/json" };

async function registre(page: Page, notes: Record<string, string> = {}) {
  await page.route(/rpc\/get_product$/, (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const { p_ean } = route.request().postDataJSON() as { p_ean: string };
    const f = FICHES.get(p_ean) ?? { ...PRODUIT, ean: p_ean };
    return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(notes[p_ean] ? { ...f, global_grade: notes[p_ean] } : f) });
  });
}
async function alternatives(page: Page, eans: string[]) {
  await page.route(/rpc\/get_alternatives_json$/, (route) =>
    route.request().method() === "OPTIONS"
      ? route.fulfill({ status: 204, headers: cors })
      : route.fulfill({ status: 200, headers: cors, body: JSON.stringify(eans.map((e) => FICHES.get(e))) }),
  );
}

test("alternatives : le lien ouvre la page du vêtement chez le marchand, et le clic est compté", async ({ page, context }) => {
  const ecritures = await simulerSupabase(page);
  await registre(page);
  await alternatives(page, ["3701593518329", "3663791132878"]);
  await context.route(/loom\.fr/, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>Loom</title>" }));
  await page.goto("/#/p/3616820052587/alternatives");

  const lien = page.getByRole("link", { name: /Voir en boutique.*loom\.fr.*nouvel onglet/ });
  await expect(lien).toHaveAttribute("href", "https://www.loom.fr/fr-fr/products/jean-droit-homme?utm_source=veritrace&utm_medium=appli");
  await expect(page.getByText("VeriTrace ne vend rien")).toBeVisible();

  const [onglet] = await Promise.all([context.waitForEvent("page"), lien.click()]);
  await expect(onglet).toHaveTitle("Loom");
  await expect(page).toHaveURL(/alternatives$/);
  await expect.poll(() => ecritures.filter((e) => e.body.event === "shop_click").length).toBe(1);
  expect(ecritures.find((e) => e.body.event === "shop_click")!.body).toMatchObject({ ean: "3701593518329", grade: "A", accord: true });

  // boutique sans page d'article connue : annoncée comme la boutique de la marque
  await page.getByRole("button", { name: "Vêtement suivant" }).click();
  await expect(page.getByRole("link", { name: /Voir la boutique 1083/ })).toHaveAttribute("href", /^https:\/\/www\.1083\.fr\/femme\/jeans\.html\?/);
});

test("portant : le vêtement scanné d'abord, puis la première alternative et ce qu'elle fait gagner", async ({ page }) => {
  await simulerSupabase(page);
  await registre(page);
  await alternatives(page, ["3701593504247", "3379583007483"]);
  await page.goto("/#/p/3616820052587/alternatives");
  await expect(page.locator(".cintre")).toHaveCount(3);
  // la barre glisse seule jusqu'à la première alternative : 737 points au lieu de 1 266
  await expect(page.getByRole("heading", { name: "Loom" })).toBeVisible();
  await expect(page.getByText("42 % d'impact en moins")).toBeVisible();
  await expect(page.getByRole("button", { name: "Vêtement suivant" })).toBeEnabled();

  await page.getByRole("button", { name: /Maison Lemahieu, T-shirt \/ Polo · 12278, Note A/ }).click();
  await expect(page.getByRole("heading", { name: "Maison Lemahieu" })).toBeVisible();
  await expect(page.getByText("68 % d'impact en moins")).toBeVisible();
  await expect(page.getByRole("button", { name: "Vêtement suivant" })).toBeDisabled();

  await page.getByRole("button", { name: "Vêtement précédent" }).click();
  await expect(page.getByRole("heading", { name: "Loom" })).toBeVisible();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Vêtement précédent" }).click();
  await expect(page.getByText("Faites glisser : 2 vêtements mieux notés vous attendent.")).toBeVisible();
});

test("animations réduites : la première alternative est là tout de suite, rien ne se balance", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await simulerSupabase(page);
  await registre(page);
  await alternatives(page, ["3701593504247", "3379583007483"]);
  await page.goto("/#/p/3616820052587/alternatives");
  await expect(page.getByRole("heading", { name: "Loom" })).toBeVisible();
  await page.getByRole("button", { name: "Vêtement suivant" }).click();
  await expect(page.getByRole("heading", { name: "Maison Lemahieu" })).toBeVisible();
  expect(await page.locator(".portant-piste").evaluate((e) => Number((e as HTMLElement).style.getPropertyValue("--balance")))).toBe(0);
});

test("portant : le doigt fait glisser la barre jusqu'au vêtement suivant", async ({ page }) => {
  await simulerSupabase(page);
  await registre(page);
  await alternatives(page, ["3701593504247", "3379583007483"]);
  await page.goto("/#/p/3616820052587/alternatives");
  await expect(page.getByRole("heading", { name: "Loom" })).toBeVisible();
  await page.waitForTimeout(1200);
  const doigt = await page.context().newCDPSession(page);
  const envoyer = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) =>
    doigt.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y: 300 }] });
  await envoyer("touchStart", 270);
  for (let x = 270; x >= 100; x -= 10) {
    await envoyer("touchMove", x);
    await page.waitForTimeout(16);
  }
  await envoyer("touchEnd");
  await expect(page.getByRole("heading", { name: "Maison Lemahieu" })).toBeVisible();
});

test("garder un vêtement : retrouvé dans la sélection après rechargement, puis retiré", async ({ page }) => {
  await simulerSupabase(page);
  await registre(page);
  await alternatives(page, ["3701593504247"]);
  await page.goto("/#/p/3616820052587/alternatives");
  await expect(page.getByRole("heading", { name: "Loom" })).toBeVisible();
  await page.getByRole("button", { name: "Garder" }).click();
  await expect(page.getByRole("button", { name: "Gardé" })).toHaveAttribute("aria-pressed", "true");

  await page.goto("/#/selection");
  await page.reload();
  await page.getByRole("button", { name: /^Gardés.*1 vêtement sur cet appareil/ }).click();
  await expect(page.locator(".cintre")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Loom" })).toBeVisible();
  await page.getByRole("button", { name: "Gardé", exact: true }).click();
  await page.reload();
  await expect(page.locator(".mur-place", { hasText: "Jean" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Gardés/ })).toHaveCount(0);
});

test("refus de la mesure d'usage : le lien marche, rien n'est compté", async ({ page, context }) => {
  const ecritures = await simulerSupabase(page, { accord: "non" });
  await registre(page);
  await alternatives(page, ["3701593518329"]);
  await context.route(/loom\.fr/, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>Loom</title>" }));
  await page.goto("/#/p/3616820052587/alternatives");
  const [onglet] = await Promise.all([context.waitForEvent("page"), page.getByRole("link", { name: /Voir en boutique/ }).click()]);
  await expect(onglet).toHaveTitle("Loom");
  await page.waitForTimeout(400);
  expect(ecritures.filter((e) => e.table === "events")).toEqual([]);
});

test("accueil → sélection : un vêtement par marque, le type se change, la fiche s'ouvre", async ({ page }) => {
  await simulerSupabase(page);
  await registre(page);
  await page.goto("/");
  await page.getByRole("button", { name: /La sélection VeriTrace/ }).click();
  await expect(page).toHaveTitle("La sélection VeriTrace · VeriTrace");
  await expect(page.locator(".mur-place")).toHaveCount(8);
  await page.locator(".mur-place", { hasText: "T-shirt" }).click();
  await expect(page).toHaveURL(/#\/selection\/t-shirt$/);
  await expect(page.locator(".cintre")).toHaveCount(4);
  await expect(page.getByRole("link", { name: /Voir la boutique PangoLin/ })).toBeVisible();

  await page.getByRole("button", { name: "Jean", exact: true }).click();
  await expect(page.getByRole("button", { name: "Jean", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Atelier Tuffery" })).toBeVisible();
  await expect(page.locator(".vitrine-modele")).toHaveText("Jean · Alphonse Ecru");
  await expect(page.getByText("HPO-MC-BO-BM")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Chercher d'occasion/ })).toHaveAttribute("href", /label-emmaus\.co\/fr\/catalogue\/mode\/\?q=jean&/);

  await page.getByRole("button", { name: /Loom, Jean · Le jean droit homme 2/ }).focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("heading", { name: "Loom" })).toBeVisible();
  await page.getByRole("button", { name: "Voir la fiche" }).click();
  await expect(page).toHaveURL(/#\/p\/3701593518329$/);
  await expect(page.getByRole("link", { name: /Voir en boutique/ })).toBeVisible();
});

test("sélection : un vêtement qui n'est plus noté A ou B disparaît", async ({ page }) => {
  await simulerSupabase(page);
  await registre(page, { "3770026961056": "C", "3665010018017": "B" });
  await page.goto("/#/selection");
  await expect(page.locator(".marque", { hasText: "Atelier Tuffery" })).toBeVisible();
  await expect(page.locator(".marque", { hasText: "PangoLin" })).toHaveCount(0);
  await page.goto("/#/selection/t-shirt");
  await expect(page.locator(".vitrine-modele")).toHaveText(/Polo Homme droit lin Écru/);
  await expect(page.locator(".cintre")).toHaveCount(3);
  await expect(page.getByText("HPO-MC-BO-BM")).toHaveCount(0);
});

test("fiche d'un vêtement mal noté : pas de lien vers sa boutique", async ({ page }) => {
  const ecritures = await simulerSupabase(page);
  await registre(page, { "3701593518329": "D" });
  await page.goto("/#/p/3701593518329");
  await ecritureDans(page, ecritures, "events");
  await expect(page.getByText("Note VeriTrace", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /boutique/ })).toHaveCount(0);
});

for (const [langue, sens] of [["ar", "rtl"], ["de", "ltr"]]) {
  test(`sélection en ${langue} : aucun débordement`, async ({ page }) => {
    await page.addInitScript((c) => localStorage.setItem("vt_lang", c), langue);
    await simulerSupabase(page);
    await registre(page);
    await page.setViewportSize({ width: 360, height: 740 });
    const deborde = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.goto("/#/selection");
    await expect(page.locator("html")).toHaveAttribute("dir", sens);
    await expect(page.locator("button.rayon-carte").first()).toBeVisible();
    expect(await deborde()).toBeLessThanOrEqual(1);
    await page.goto("/#/selection/t-shirt");
    await expect(page.locator(".cintre")).toHaveCount(4);
    await expect(page.locator(".lien-boutique")).toHaveCount(1);
    expect(await deborde()).toBeLessThanOrEqual(1);
  });
}

test("portant : une vraie photo pour chaque vêtement, annoncée comme illustration ; les chaussettes restent dessinées", async ({ page }) => {
  await simulerSupabase(page);
  await registre(page);
  await alternatives(page, ["3701593518329", "3663791132878"]);
  await page.goto("/#/p/3616820052587/alternatives");
  await expect(page.locator(".portant-mention")).toHaveText("Photo d'illustration");
  await expect(page.getByText(/pas le modèle exact/)).toBeVisible();
  // la même photo sert au vêtement et à son ombre : on compte les fichiers différents
  const photos = [...new Set(await page.locator(".cintre image").evaluateAll((l) => l.map((i) => i.getAttribute("href")!)))];
  expect(photos).toHaveLength(3);
  for (const p of photos) {
    const r = await page.request.get(p);
    expect(r.headers()["content-type"], p).toBe("image/webp");
  }

  await registre(page);
  await page.route(/rpc\/get_alternatives_json$/, (route) =>
    route.fulfill({ status: 200, headers: cors, body: JSON.stringify([{ ...FICHES.get("3701593504247"), category: "Chaussettes" }]) }),
  );
  await page.reload();
  await expect(page.locator(".cintre")).toHaveCount(2);
  await expect(page.locator(".cintre").nth(1).locator("image")).toHaveCount(0);
  await expect(page.locator(".portant-mention")).toHaveCount(0);
  await expect(page.getByText(/Dessins VeriTrace/)).toBeVisible();
});

test("rayons : du plus petit impact au plus grand, une marque ouvre son rayon, retour ramène aux rayons", async ({ page }) => {
  await simulerSupabase(page);
  await registre(page);
  await page.goto("/#/selection");
  const impacts = page.locator(".rayon", { has: page.getByRole("heading", { name: "Les plus petits impacts" }) });
  await expect(impacts.locator(".rayon-note").first()).toHaveText(/411 pts/);
  const points = (await impacts.locator(".rayon-note").allTextContents()).map((x) => Number(x.replace(/\D/g, "")));
  expect(points).toEqual([...points].sort((a, b) => a - b));
  // aucun rayon ne prétend vendre
  await expect(page.getByText(/meilleures ventes|best.?sellers/i)).toHaveCount(0);

  await page.getByRole("button", { name: "Loom", exact: true }).click();
  await expect(page).toHaveURL(/#\/selection\/marque\/loom$/);
  await expect(page.getByRole("heading", { level: 1, name: "Loom" })).toBeVisible();
  await expect(page.locator(".cintre")).toHaveCount(2);
  await page.getByRole("button", { name: "Retour aux rayons" }).click();
  await expect(page).toHaveURL(/#\/selection$/);

  // changer de type ne remplit pas l'historique : « retour » ramène aux rayons
  await page.locator(".mur-place", { hasText: "Jean" }).click();
  await page.getByRole("button", { name: "T-shirt", exact: true }).click();
  await expect(page).toHaveURL(/#\/selection\/t-shirt$/);
  await page.getByRole("button", { name: "Retour aux rayons" }).click();
  await expect(page).toHaveURL(/#\/selection$/);
});
