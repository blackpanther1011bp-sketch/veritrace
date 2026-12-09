import { expect, type Page, test } from "@playwright/test";
import { EAN, type Ecriture, simulerSupabase } from "./supabase";

/** Lecture brouillée typique : 13 chiffres à clé de contrôle juste, mais aucun code de ce type sur l'étiquette. */
const FAUSSE_LECTURE = "3616820052586";

// Scanner en réalité augmentée avec une fausse caméra (flux d'un canevas) et un faux décodeur dont les lectures sont
// écrites image par image : la dernière ligne du script se répète ensuite. On vérifie ce que le site enregistre.

async function fausseCamera(page: Page, images: string[][]) {
  await page.addInitScript((script: string[][]) => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext("2d")!;
    let n = 0;
    setInterval(() => {
      ctx.fillStyle = n++ % 2 ? "#222" : "#333";
      ctx.fillRect(0, 0, 640, 360);
    }, 40);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: async () => canvas.captureStream(25) },
    });
    let appel = 0;
    const w = window as unknown as { __images: number };
    w.__images = 0;
    class FauxDecodeur {
      static async getSupportedFormats() {
        return ["ean_13", "ean_8", "upc_a", "qr_code", "code_128", "code_39"];
      }
      async detect() {
        const valeurs = script[Math.min(appel++, script.length - 1)];
        w.__images = appel;
        const cornerPoints = [
          { x: 200, y: 150 },
          { x: 440, y: 150 },
          { x: 440, y: 210 },
          { x: 200, y: 210 },
        ];
        return valeurs.map((rawValue) => ({ rawValue, format: "ean_13", boundingBox: new DOMRect(200, 150, 240, 60), cornerPoints }));
      }
    }
    (globalThis as unknown as { BarcodeDetector: unknown }).BarcodeDetector = FauxDecodeur;
  }, images);
}

const scans = (ecritures: Ecriture[]) => ecritures.filter((e) => e.table === "events" && e.body.event === "scan").map((e) => e.body.ean);
const images = (page: Page) => page.evaluate(() => (window as unknown as { __images: number }).__images);

test.describe("Scanner en réalité augmentée", () => {
  test("une fausse lecture isolée n'est pas comptée ; le vrai code, lu image après image, l'est une fois", async ({ page }) => {
    const ecritures = await simulerSupabase(page);
    // image 1 : lecture brouillée (code à clé juste, absent de l'étiquette) ; ensuite, le vrai code sur chaque image
    await fausseCamera(page, [[FAUSSE_LECTURE], [], [EAN]]);
    await page.goto("/#/ar");

    await expect(page.locator(".ar-badge")).toContainText("Note D");
    await expect.poll(() => images(page)).toBeGreaterThan(8);
    expect(scans(ecritures)).toEqual([EAN]);
  });

  test("un code vu sur une seule image puis plus rien : aucun badge, rien d'enregistré", async ({ page }) => {
    const ecritures = await simulerSupabase(page);
    await fausseCamera(page, [[EAN], []]);
    await page.goto("/#/ar");

    await expect.poll(() => images(page)).toBeGreaterThan(8);
    await expect(page.locator(".ar-badge")).toHaveCount(0);
    expect(scans(ecritures)).toEqual([]);
  });
});
