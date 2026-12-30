import { expect, test, type Page } from "@playwright/test";
import { simulerSupabase } from "./supabase";

// Magasin 3D (#/magasin, page d'essai) : l'avatar marche, l'étiquette s'ouvre, on prend deux vêtements et on compare.
// Le moteur 3D dessine ici sans carte graphique : on fait passer le temps avec `avancer`, sans attendre les images.

test.use({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false });

interface Essai {
  avancer(dt: number): void;
  ou(): { x: number; z: number; route: number };
  allerVetement(ean: string): void;
  mains(): { D: string | null; G: string | null };
}
const magasin = <T>(page: Page, f: (m: Essai, x: string) => T, x = "") =>
  page.evaluate(([code, y]) => new Function("m", "x", `return (${code})(m, x)`)((window as unknown as { __magasin: Essai }).__magasin, y) as T, [f.toString(), x] as const);
const passer = (page: Page, secondes: number) => page.evaluate((n) => {
  for (let i = 0; i < n * 30; i++) (window as unknown as { __magasin: Essai }).__magasin.avancer(1 / 30);
}, secondes);

async function entrer(page: Page) {
  test.setTimeout(120_000);
  const erreurs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await simulerSupabase(page);
  await page.goto("/#/magasin");
  await page.getByRole("button", { name: "Entrer dans le magasin" }).click();
  await expect(page.locator("canvas[data-ouvert]")).toBeVisible({ timeout: 60_000 });
  return erreurs;
}

test("les flèches font marcher l'avatar, un rayon l'amène devant ses vêtements", async ({ page }) => {
  const erreurs = await entrer(page);
  const depart = await magasin(page, (m) => m.ou());
  await page.keyboard.down("ArrowUp");
  await passer(page, 1);
  await page.keyboard.up("ArrowUp");
  const apres = await magasin(page, (m) => m.ou());
  expect(depart.z - apres.z).toBeGreaterThan(0.5);
  await expect(page.getByText("Flèches du clavier")).toHaveCount(0);

  await page.getByRole("button", { name: "Robes" }).click();
  await passer(page, 14);
  await expect(page.getByRole("button", { name: "Robes" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("button", { name: /^Prendre/ })).toBeVisible();
  expect(erreurs).toEqual([]);
});

test("deux T-shirts en main : l'écart s'affiche, R repose tout", async ({ page }) => {
  const erreurs = await entrer(page);
  const [lagoped, halle] = ["3701541805709", "3616565184887"];
  await magasin(page, (m, x) => m.allerVetement(x), lagoped);
  await passer(page, 9);
  await expect(page.locator(".magasin-etiquette")).toContainText("Lagoped");
  await expect(page.locator(".magasin-etiquette")).toContainText("360 points");
  await page.keyboard.press("e");
  await passer(page, 2);
  await expect(page.getByRole("button", { name: "Reposer T-shirt Lagoped (main droite)" })).toBeVisible();

  await magasin(page, (m, x) => m.allerVetement(x), halle);
  await passer(page, 7);
  await page.getByRole("button", { name: /^Prendre/ }).click();
  await passer(page, 3);
  expect(await magasin(page, (m) => m.mains())).toEqual({ D: lagoped, G: halle });
  await expect(page.locator(".magasin-gain")).toContainText("73 % d'impact en moins");
  await expect(page.locator(".magasin-gain")).toContainText("avec le t-shirt Lagoped");

  await page.keyboard.press("r");
  await passer(page, 2);
  expect(await magasin(page, (m) => m.mains())).toEqual({ D: null, G: null });
  await expect(page.locator(".magasin-gain")).toHaveCount(0);

  await page.getByRole("button", { name: "Sortir" }).click();
  await expect(page.getByRole("heading", { name: "Le magasin" })).toBeVisible();
  // une seconde visite s'ouvre aussi
  await page.getByRole("button", { name: "Entrer dans le magasin" }).click();
  await expect(page.locator("canvas[data-ouvert]")).toBeVisible({ timeout: 60_000 });
  expect(erreurs).toEqual([]);
});

test("la page d'essai n'a pas de lien dans l'application", async ({ page }) => {
  await simulerSupabase(page);
  for (const adresse of ["/", "/#/boutique", "/#/a-propos"]) {
    await page.goto(adresse);
    await page.waitForTimeout(400);
    expect(await page.locator('a[href*="magasin"]').count()).toBe(0);
  }
});
