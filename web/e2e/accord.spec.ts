import { expect, test } from "@playwright/test";
import { EAN, ecritureDans, simulerSupabase } from "./supabase";

// Accord sur la mesure d'usage : demandé à la première ouverture. Sans accord, aucun événement ne part.

const evenements = (ecritures: { table: string }[]) => ecritures.filter((e) => e.table === "events");
const question = "Pouvons-nous compter vos scans ?";

test("première ouverture : rien n'est envoyé avant la réponse, puis tout part après « J'accepte »", async ({ page }) => {
  const ecritures = await simulerSupabase(page, { accord: null });
  await page.goto(`/#/p/${EAN}`);
  const fenetre = page.getByRole("dialog", { name: question });
  await expect(fenetre).toBeVisible();
  await expect(fenetre).toContainText("servent à des études anonymes.");
  await expect(fenetre).toContainText("Ce comptage ne contient aucune donnée personnelle.");
  await page.waitForTimeout(500);
  expect(evenements(ecritures)).toHaveLength(0);

  await fenetre.getByRole("button", { name: "J'accepte" }).click();
  await expect(fenetre).toBeHidden();
  const envoye = await ecritureDans(page, ecritures, "events");
  expect(envoye).toMatchObject({ event: "product_view", ean: EAN, accord: true });

  await page.reload();
  await expect(page.getByText("T-shirt col rond").first()).toBeVisible();
  await expect(fenetre).toHaveCount(0);
});

test("refus : l'appli marche, aucun événement ne part, la question ne revient pas", async ({ page }) => {
  const ecritures = await simulerSupabase(page, { accord: null });
  await page.goto(`/#/p/${EAN}`);
  await page.getByRole("dialog", { name: question }).getByRole("button", { name: "Je refuse" }).click();
  await expect(page.getByText("T-shirt col rond").first()).toBeVisible();
  await page.goto(`/#/p/${EAN}/alternatives`);
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(evenements(ecritures)).toHaveLength(0);
});

test("fermée sans réponse : rien n'est compté, la question revient à la visite suivante", async ({ page }) => {
  const ecritures = await simulerSupabase(page, { accord: null });
  await page.goto(`/#/p/${EAN}`);
  await expect(page.getByRole("dialog", { name: question })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(evenements(ecritures)).toHaveLength(0);
  await page.reload();
  await expect(page.getByRole("dialog", { name: question })).toBeVisible();
});

test("les deux réponses ont la même taille et le même style", async ({ page }) => {
  await simulerSupabase(page, { accord: null });
  await page.goto("/");
  const [a, b] = await Promise.all(
    ["J'accepte", "Je refuse"].map((name) =>
      page.getByRole("button", { name }).evaluate((el) => {
        const s = getComputedStyle(el);
        return [el.getBoundingClientRect().width, el.getBoundingClientRect().height, s.backgroundColor, s.color, s.fontWeight].join();
      }),
    ),
  );
  expect(a).toBe(b);
});

test("page Confidentialité : lisible avant de répondre, choix modifiable", async ({ page }) => {
  const ecritures = await simulerSupabase(page, { accord: null });
  await page.goto("/");
  await page.getByRole("dialog", { name: question }).getByRole("link", { name: "En savoir plus" }).click();
  await expect(page).toHaveURL(/#\/confidentialite$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const choix = page.getByRole("region", { name: "Votre choix sur le comptage des scans" });
  await expect(choix).toContainText("Vous n'avez pas encore choisi");
  await choix.getByRole("button", { name: "J'accepte" }).click();
  await expect(choix).toContainText("Vous avez accepté");
  await choix.getByRole("button", { name: "Je refuse" }).click();
  await expect(choix).toContainText("Vous avez refusé");
  const avant = evenements(ecritures).length;
  await page.goto(`/#/p/${EAN}`);
  await expect(page.getByText("T-shirt col rond").first()).toBeVisible();
  await page.waitForTimeout(300);
  expect(evenements(ecritures)).toHaveLength(avant);
});

test("arabe : question traduite, de droite à gauche", async ({ page }) => {
  await simulerSupabase(page, { accord: null });
  await page.addInitScript(() => localStorage.setItem("vt_lang", "ar"));
  await page.goto("/");
  await expect(page.getByRole("dialog", { name: "هل يمكننا عدّ عمليات المسح؟" })).toBeVisible();
  await expect(page.getByRole("button", { name: "أوافق" })).toBeVisible();
});
