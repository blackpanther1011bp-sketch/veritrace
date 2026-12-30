import { expect, test, type Page } from "@playwright/test";
import { simulerSupabase } from "./supabase";

// Magasin 3D (#/magasin, page d'essai) : l'avatar marche, l'étiquette s'ouvre, on prend deux vêtements et on compare.
// Le moteur 3D dessine ici sans carte graphique : on fait passer le temps avec `avancer`, sans attendre les images.

test.use({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false });

interface Essai {
  avancer(dt: number): void;
  ou(): { x: number; z: number; route: number; taches: number };
  mains(): { D: string | null; G: string | null };
}
const etat = (page: Page) => page.evaluate(() => {
  const m = (window as unknown as { __magasin: Essai }).__magasin;
  return { ...m.ou(), mains: m.mains() };
});
const passer = (page: Page, secondes: number) => page.evaluate((n) => {
  for (let i = 0; i < n * 30; i++) (window as unknown as { __magasin: Essai }).__magasin.avancer(1 / 30);
}, secondes);
/** Le temps passe jusqu'à ce qu'il ait fini tout ce qu'on lui a demandé. */
const finir = async (page: Page) => {
  await page.waitForTimeout(100);
  for (let i = 0; i < 40 && (await etat(page)).taches; i++) await passer(page, 1);
  expect((await etat(page)).taches).toBe(0);
  await passer(page, 0.5);
};
const dire = async (page: Page, texte: string) => {
  await page.getByLabel("Ce que tu veux dire au guide").fill(texte);
  await page.keyboard.press("Enter");
};
const bulle = (page: Page) => page.locator(".magasin-bulle");
const [LAGOPED, HALLE] = ["3701541805709", "3616565184887"];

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

test("les flèches font marcher le guide, un rayon l'amène devant ses vêtements", async ({ page }) => {
  const erreurs = await entrer(page);
  await expect(bulle(page)).toContainText("bienvenue au magasin VeriTrace");
  const depart = await etat(page);
  await page.keyboard.down("ArrowLeft");
  await passer(page, 1.5);
  await page.keyboard.up("ArrowLeft");
  expect(depart.x - (await etat(page)).x).toBeGreaterThan(0.5);

  await page.getByRole("button", { name: "Robes" }).click();
  await finir(page);
  await expect(page.getByRole("button", { name: "Robes" })).toHaveAttribute("aria-current", "true");
  await expect(page.locator(".magasin-etiquette")).toBeVisible();
  expect(erreurs).toEqual([]);
});

test("on lui écrit : il décroche, compare, explique, puis raccroche à la même place", async ({ page }) => {
  const erreurs = await entrer(page);
  await dire(page, "décroche le t-shirt le mieux noté");
  await expect(bulle(page)).toContainText("je te décroche le T‑shirt Lagoped");
  await finir(page);
  expect((await etat(page)).mains).toEqual({ D: LAGOPED, G: null });
  await expect(page.getByRole("button", { name: "Reposer T-shirt Lagoped (main droite)" })).toBeVisible();

  await dire(page, "compare avec le moins bon");
  await finir(page);
  expect((await etat(page)).mains).toEqual({ D: LAGOPED, G: HALLE });
  await expect(page.locator(".magasin-gain")).toContainText("73 % d'impact en moins");

  await dire(page, "pourquoi cette note ?");
  await expect(bulle(page)).toContainText("10 % les moins impactants");
  await dire(page, "repose tout");
  await finir(page);
  expect((await etat(page)).mains).toEqual({ D: null, G: null });
  await expect(page.locator(".magasin-gain")).toHaveCount(0);

  await page.getByRole("button", { name: "Sortir" }).click();
  await expect(page.getByRole("heading", { name: "Le magasin" })).toBeVisible();
  // une seconde visite s'ouvre aussi
  await page.getByRole("button", { name: "Entrer dans le magasin" }).click();
  await expect(page.locator("canvas[data-ouvert]")).toBeVisible({ timeout: 60_000 });
  expect(erreurs).toEqual([]);
});

test("on lui parle : le micro ne s'ouvre que sur appui, il comprend et il propose", async ({ page }) => {
  // la dictée du navigateur est remplacée : aucun vrai micro
  await page.addInitScript(() => {
    const w = window as unknown as { SpeechRecognition: unknown; __dictees: { onresult: (e: unknown) => void; onend: () => void }[] };
    w.__dictees = [];
    w.SpeechRecognition = class {
      onresult = () => undefined;
      onend = () => undefined;
      start() {
        w.__dictees.push(this);
      }
      abort() {
        this.onend();
      }
    };
  });
  const erreurs = await entrer(page);
  const dictees = () => page.evaluate(() => (window as unknown as { __dictees: unknown[] }).__dictees.length);
  const parler = (texte: string) =>
    page.evaluate((t) => {
      const d = (window as unknown as { __dictees: { onresult: (e: unknown) => void; onend: () => void }[] }).__dictees.at(-1)!;
      d.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: true })] });
      d.onend();
    }, texte);
  await page.waitForTimeout(500);
  expect(await dictees()).toBe(0);
  await page.getByRole("button", { name: "Parler" }).click();
  await expect(page.getByRole("button", { name: "Je t'écoute" })).toBeVisible();
  await expect(page.getByText("transcrite par le service vocal de ton navigateur")).toBeVisible();
  await expect.poll(dictees).toBeGreaterThan(0);

  await parler("emmène-moi aux jeans");
  await expect(bulle(page)).toContainText("emmène-moi aux jeans");
  await finir(page);
  // il propose le mieux noté : « oui » suffit
  await expect(page.getByRole("button", { name: "Oui, vas-y" })).toBeVisible();
  await page.getByRole("button", { name: "Oui, vas-y" }).click();
  await finir(page);
  expect((await etat(page)).mains.D).toBe("3663791021738");
  await page.getByRole("button", { name: "Je t'écoute" }).click();
  await expect(page.getByRole("button", { name: "Parler" })).toBeVisible();
  expect(erreurs).toEqual([]);
});

test("un navigateur qui annonce une voix sans rien dire : la bulle reste le temps de lire", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.SpeechSynthesisUtterance = class {
      onend: (() => void) | null = null;
      constructor(readonly text: string) {}
    };
    Object.defineProperty(window, "speechSynthesis", { value: { getVoices: () => [{ name: "Microsoft Paul - French (France)", lang: "fr-FR" }], cancel: () => undefined, speak: (u: { onend: (() => void) | null }) => setTimeout(() => u.onend?.(), 1) } });
  });
  await entrer(page);
  await expect(bulle(page)).toContainText("bienvenue");
  await page.waitForTimeout(1500);
  const parle = () => page.evaluate(() => (window as unknown as { __magasin: { corps: { parle: boolean } } }).__magasin.corps.parle);
  expect(await parle()).toBe(true);
  await expect.poll(parle, { timeout: 15_000 }).toBe(false);
});

test("la page d'essai n'a pas de lien dans l'application", async ({ page }) => {
  await simulerSupabase(page);
  for (const adresse of ["/", "/#/boutique", "/#/a-propos"]) {
    await page.goto(adresse);
    await page.waitForTimeout(400);
    expect(await page.locator('a[href*="magasin"]').count()).toBe(0);
  }
});
