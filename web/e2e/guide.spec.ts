import { expect, type Page, test } from "@playwright/test";
import { ALTERNATIVE, EAN, simulerSupabase } from "./supabase";

// Le guide en réalité augmentée, avec une fausse caméra et de faux capteurs. Sans carte graphique, l'image est trop lente
// pour une vraie marche : le test fait passer le temps lui-même.
test.describe.configure({ timeout: 150_000 });
test.use({ viewport: { width: 390, height: 700 }, deviceScaleFactor: 1, launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] } });

interface Essai {
  avancer(dt: number): void;
  etat(): { scene: string | null; arrive: boolean; montre: string | null; tete: [number, number]; pos: [number, number, number]; colonnes: { nom: string; x: number; y: number }[] };
}
type Fenetre = { __guide: Essai; __avancer: (dt: number) => void; __piste: MediaStreamTrack };

async function ouvrir(page: Page, camera: "oui" | "refusee" = "oui") {
  const erreurs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await simulerSupabase(page);
  await page.addInitScript((refusee) => {
    Object.defineProperty(navigator, "xr", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          if (refusee) throw new DOMException("non", "NotAllowedError");
          const c = document.createElement("canvas");
          [c.width, c.height] = [540, 960];
          const x = c.getContext("2d")!;
          setInterval(() => ((x.fillStyle = "#b9a78c"), x.fillRect(0, 0, 540, 960)), 60);
          const s = c.captureStream(15);
          (window as unknown as Fenetre).__piste = s.getVideoTracks()[0];
          return s;
        },
      },
    });
  }, camera === "refusee");
  await page.goto(`/#/p/${EAN}`);
  await page.getByRole("button", { name: /Voir en réalité augmentée/ }).click();
  await expect(page.getByRole("button", { name: "Ouvrir la caméra" })).toBeVisible({ timeout: 60_000 });
  await page.evaluate(() => {
    const f = window as unknown as Fenetre;
    f.__avancer = f.__guide.avancer.bind(f.__guide);
    f.__guide.avancer = () => undefined;
  });
  return erreurs;
}
const passer = (page: Page, s: number) => page.evaluate((s) => { for (let i = 0; i < s * 30; i++) (window as unknown as Fenetre).__avancer(1 / 30); }, s);
const etat = (page: Page) => page.evaluate(() => (window as unknown as Fenetre).__guide.etat());
const bulle = (page: Page) => page.locator(".guide-bulle");

test("le guide entre dans la pièce et présente le vêtement comme un bulletin météo", async ({ page }) => {
  const erreurs = await ouvrir(page);
  await page.getByRole("button", { name: "Ouvrir la caméra" }).click();
  await expect(page.locator(".guide-ra[data-etape=visite][data-filme]")).toBeVisible();
  expect((await etat(page)).arrive).toBe(false);
  await passer(page, 6);
  await expect(bulle(page)).toHaveText("Bonjour et bienvenue ! Voici le bulletin de votre vêtement.");
  await expect(bulle(page)).toHaveText("Ce T-shirt a la note D.", { timeout: 15_000 });
  // sa main va vers la lettre ; il se tient à gauche, dans l'image, et laisse la place à l'écran
  await passer(page, 4);
  expect((await etat(page)).montre).toBe("lettre");
  const [x, y] = (await etat(page)).tete;
  expect(x).toBeGreaterThan(-0.85);
  expect(x).toBeLessThan(-0.3);
  expect(y).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Le climat" }).click();
  await expect(bulle(page)).toContainText("7,3 kg de CO₂");

  await page.getByRole("button", { name: "Les étapes" }).click();
  await passer(page, 5);
  const { colonnes } = await etat(page);
  expect(colonnes.map((c) => c.nom)).toEqual(["Fabrication", "Teinture", "Matière", "Utilisation", "Transport"]);
  // du doigt, puis au clavier
  const teinture = colonnes[1];
  await page.locator(".guide-toile").click({ position: { x: ((teinture.x + 1) / 2) * 390, y: ((1 - teinture.y) / 2) * 700 } });
  await expect(bulle(page)).toContainText("La teinture et les finitions : 27 % de l'impact");
  await page.getByRole("button", { name: "Transport : 5 %" }).focus();
  await page.keyboard.press("Enter");
  await expect(bulle(page)).toContainText("Le transport : 5 % de l'impact");

  await page.getByRole("button", { name: "Mieux", exact: true }).click();
  await expect(bulle(page)).toContainText("une bonne nouvelle");
  await expect(bulle(page)).toContainText(`de ${ALTERNATIVE.brand.name}, a la note B`, { timeout: 15_000 });

  // fermé : la caméra s'éteint
  await page.getByRole("button", { name: "Fermer" }).click();
  await expect(page.locator(".guide-ra")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as Fenetre).__piste.readyState)).toBe("ended");
  expect(erreurs).toEqual([]);
});

test("il vient là où l'on touche le sol, et revient devant nous", async ({ page }) => {
  await ouvrir(page);
  await page.getByRole("button", { name: "Ouvrir la caméra" }).click();
  await expect(page.locator(".guide-ra[data-etape=visite]")).toBeVisible();
  await passer(page, 6);
  await page.evaluate(() => window.dispatchEvent(Object.assign(new Event("deviceorientation"), { alpha: 0, beta: 62, gamma: 0 })));
  await passer(page, 7);
  const avant = (await etat(page)).pos;
  await page.locator(".guide-toile").click({ position: { x: 40, y: 330 } });
  await passer(page, 7);
  const apres = (await etat(page)).pos;
  expect(Math.hypot(apres[0] - avant[0], apres[2] - avant[2])).toBeGreaterThan(0.4);
  // on tourne le dos : il le signale, puis revient
  await page.evaluate(() => window.dispatchEvent(Object.assign(new Event("deviceorientation"), { alpha: 120, beta: 78, gamma: 0 })));
  await passer(page, 2);
  await expect(page.locator(".guide-cote")).toHaveText("Le guide est à droite");
  await page.getByRole("button", { name: "Devant moi" }).click();
  await passer(page, 8);
  await expect(page.locator(".guide-cote")).toHaveCount(0);
  expect(Math.abs((await etat(page)).tete[0])).toBeLessThan(0.9);
});

test("caméra refusée : il explique quand même ; le panneau 3D reste accessible", async ({ page }) => {
  await ouvrir(page, "refusee");
  await page.getByRole("button", { name: "Ouvrir la caméra" }).click();
  await expect(page.getByText("La caméra n'est pas disponible")).toBeVisible();
  await passer(page, 6);
  await expect(bulle(page)).toHaveText("Bonjour et bienvenue ! Voici le bulletin de votre vêtement.");
  await page.keyboard.press("Escape");
  await expect(page.locator(".guide-ra")).toHaveCount(0);

  await page.getByRole("button", { name: /Voir en réalité augmentée/ }).click();
  await page.getByRole("button", { name: "Voir le panneau 3D" }).click({ timeout: 60_000 });
  await expect(page.locator("model-viewer")).toBeVisible({ timeout: 30_000 });
});
