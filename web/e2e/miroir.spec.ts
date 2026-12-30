import { expect, test, type Page } from "@playwright/test";
import { PRODUIT, simulerSupabase } from "./supabase";

// Le miroir (#/miroir), page d'essai sans lien depuis l'application. La caméra et les moteurs de suivi demandent une carte
// graphique : ici, on vérifie la scène à la souris, avec des mains simulées, et les cas où la caméra manque.

const COUTS: Record<string, [string, string, number, number]> = {
  "5401128708093": ["Jean", "D", 4235.7, 19.18],
  "3760295715924": ["Chemise", "A", 505.3, 2.9],
  "3379583007483": ["T-shirt", "A", 410.7, 1.87],
  "3663791021738": ["Jean", "A", 1143.4, 5.8],
  "3608291932108": ["Pull", "A", 667.5, 3.75],
};
async function registre(page: Page, notes: Record<string, string> = {}) {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Content-Type": "application/json" };
  await page.route(/rpc\/get_product$/, (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const { p_ean } = route.request().postDataJSON() as { p_ean: string };
    const [category, grade, eco_cost, climate_kg] = COUTS[p_ean];
    return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ ...PRODUIT, ean: p_ean, category, eco_cost, climate_kg, global_grade: notes[p_ean] ?? grade }) });
  });
}

test.use({ viewport: { width: 1280, height: 720 } });
test.beforeEach(async ({ page }) => {
  await simulerSupabase(page);
  await registre(page);
});
const sansCamera = async (page: Page) => {
  await page.goto("/#/miroir");
  await page.getByRole("button", { name: /sans caméra/ }).click();
  await expect(page.locator(".miroir-aide")).toBeVisible();
};

test("à la souris : viser ouvre l'étiquette, prendre la garde ouverte, la note vient de la base", async ({ page }) => {
  await registre(page, { "3760295715924": "B" });
  const externes: string[] = [];
  page.on("request", (r) => !/^(http:\/\/localhost|data:|blob:)/.test(r.url()) && !/supabase\.co/.test(r.url()) && externes.push(r.url()));
  await sansCamera(page);
  await page.mouse.move(1280 * 0.262, 200);
  const carte = page.locator(".miroir-etiquette");
  await expect(carte).toContainText("Loom");
  await expect(carte).toContainText("505 points");
  await expect(carte.locator(".grade-badge")).toHaveText("B");
  await expect(page.locator(".miroir-aide")).toContainText("Pince");
  await page.mouse.down();
  await page.mouse.move(700, 300, { steps: 8 });
  await expect(page.locator(".miroir-tenue")).toContainText("Loom");
  await expect(page.locator(".miroir-aide")).toContainText("Ouvre les doigts");
  await page.mouse.up();
  await expect(page.locator(".miroir-tenue")).toHaveCount(0);
  expect(externes).toEqual([]);
});

test("un jean dans chaque main : l'écart est annoncé", async ({ page }) => {
  await sansCamera(page);
  await page.evaluate(() => {
    type P = { x: number; y: number };
    const { scene } = (window as unknown as { __miroir: { scene: { poserMains(l: P[][], dt: number): void } } }).__miroir;
    const main = (x: number, y: number, e: number) => {
      const q = Array.from({ length: 21 }, () => ({ x, y: y + 60 }));
      [q[0], q[9], q[4], q[8]] = [{ x, y: y + 110 }, { x, y: y + 20 }, { x: x - e, y }, { x: x + e, y }];
      return q;
    };
    let t = 0;
    const pas = () => {
      const e = t++ > 10 ? 5 : 45;
      scene.poserMains([main(122, 170, e), main(1158, 170, e)], 0.03);
      requestAnimationFrame(pas);
    };
    pas();
  });
  await expect(page.locator(".miroir-tenue")).toHaveCount(2);
  await expect(page.locator(".miroir-gain")).toContainText("73 % d'impact en moins");
  await expect(page.locator(".miroir-gain")).toContainText("avec le jean 1083, soit environ 13 kg de CO₂e");
});

test("plein écran ou fenêtre agrandie : la scène reprend la forme de l'écran", async ({ page }) => {
  await sansCamera(page);
  await page.setViewportSize({ width: 1500, height: 700 });
  await expect.poll(() => page.locator(".miroir-scene").evaluate((c: HTMLCanvasElement) => Math.round((c.width / c.height) * 100))).toBe(214);
});

test("caméra refusée : message clair, rien n'est téléchargé, la souris reste possible", async ({ page }) => {
  const moteurs: string[] = [];
  page.on("request", (r) => /\/miroir\//.test(r.url()) && moteurs.push(r.url()));
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("non", "NotAllowedError"));
  });
  await page.goto("/#/miroir");
  await page.getByRole("button", { name: "Ouvrir la caméra" }).click();
  await expect(page.getByRole("alert")).toContainText("La caméra est bloquée");
  expect(moteurs).toEqual([]);
  await expect(page.getByRole("button", { name: /sans caméra/ })).toBeEnabled();
});

test("aucun lien vers l'essai depuis l'accueil", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("main")).toBeVisible();
  await expect(page.getByText(/miroir/i)).toHaveCount(0);
});
