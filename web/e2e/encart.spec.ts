import { expect, test } from "@playwright/test";
import { EAN, simulerSupabase } from "./supabase";

// Encart « Sponsorisé » de l'accueil et page « La publicité sur VeriTrace ». La règle des notes A et B est testée dans lib/encarts.test.ts.

test("accueil : l'encart est signalé, noté, et mène à l'explication", async ({ page }) => {
  await simulerSupabase(page);
  await page.goto("/");
  const encart = page.locator(".encart");
  await expect(encart).toHaveCount(1);
  await expect(encart.getByText("Sponsorisé", { exact: true })).toBeVisible();
  await expect(encart.getByText("Exemple", { exact: true })).toBeVisible();
  await expect(encart.locator(".grade-badge")).toHaveText("B");
  await expect.poll(() => encart.locator("img").evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(640);
  // le scan passe avant la publicité
  const scan = await page.getByRole("button", { name: "Scanner l'article" }).boundingBox();
  expect(scan!.y).toBeLessThan((await encart.boundingBox())!.y);
  await encart.getByRole("button", { name: "Découvrir" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("La publicité sur VeriTrace");
  await expect(page.getByText("aucune marque ne paie")).toBeVisible();
  await expect(page.locator(".regles dt")).toHaveCount(5);
  await page.getByRole("button", { name: "Nous écrire" }).click();
  await expect(page.locator("#contact-subject")).toHaveValue("Publicité");
});

test("aucun encart sur la fiche d'un vêtement, ni dans ses alternatives", async ({ page }) => {
  await simulerSupabase(page);
  await page.goto(`/#/p/${EAN}`);
  await expect(page.locator(".product-name")).toBeVisible();
  await expect(page.locator(".encart")).toHaveCount(0);
  await page.goto(`/#/p/${EAN}/alternatives`);
  await expect(page.locator("main")).toBeVisible();
  await expect(page.locator(".encart")).toHaveCount(0);
});

for (const langue of ["ar", "de", "es", "tr", "zh"]) {
  test(`encart en ${langue} : aucun débordement sur un petit téléphone`, async ({ page }) => {
    await page.addInitScript((c) => localStorage.setItem("vt_lang", c), langue);
    await simulerSupabase(page);
    await page.setViewportSize({ width: 320, height: 640 });
    for (const chemin of ["/", "/#/publicite"]) {
      await page.goto(chemin);
      await expect(page.locator(".encart")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      // le nom et le titre de la marque restent entiers, dans l'image
      const dedans = await page.locator(".encart-visuel").evaluate((v) => {
        const cadre = v.getBoundingClientRect();
        return [...v.querySelectorAll("p")].every((p) => {
          const r = p.getBoundingClientRect();
          return p.scrollWidth <= p.clientWidth + 1 && r.top >= cadre.top && r.bottom <= cadre.bottom && r.left >= cadre.left && r.right <= cadre.right;
        });
      });
      expect(dedans).toBe(true);
    }
  });
}
