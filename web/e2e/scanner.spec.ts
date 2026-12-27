import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { EAN, type Ecriture, PRODUIT, simulerSupabase } from "./supabase";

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

    await expect(page.locator(".ar-badge")).toContainText("Urbanline");
    await expect(page.locator(".ar-badge .grade-badge")).toHaveText("D");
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

/** Fausse caméra qui filme une étiquette cousue, dessinée dans un canevas, tournée de `degres`. */
async function cameraEtiquette(page: Page, lignes: string[], degres: number) {
  await page.addInitScript(
    ({ lignes, degres }) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1440;
      canvas.height = 2560;
      const ctx = canvas.getContext("2d")!;
      let n = 0;
      setInterval(() => {
        n++;
        ctx.fillStyle = "#3d5578";
        ctx.fillRect(0, 0, 1440, 2560);
        ctx.save();
        ctx.translate(720 + Math.sin(n / 9) * 6, 1020);
        ctx.rotate((degres * Math.PI) / 180);
        ctx.fillStyle = "#f2eee4";
        ctx.fillRect(-360, -190, 720, 380);
        ctx.fillStyle = "#1c1c1c";
        ctx.font = "500 46px Arial, sans-serif";
        lignes.forEach((l, i) => ctx.fillText(l, -320, -105 + i * 78));
        ctx.restore();
      }, 40);
      Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => canvas.captureStream(25) } });
    },
    { lignes, degres },
  );
}

test.describe("Étiquette cousue lue en direct", () => {
  for (const degres of [0, 90, 180, -14]) {
    test(`étiquette tournée de ${degres}° : la composition est lue, puis envoyée quand le type est choisi`, async ({ page }) => {
      test.setTimeout(90_000);
      await simulerSupabase(page);
      const envois: Record<string, unknown>[] = [];
      await page.route(/supabase\.co\/functions\/v1\/outils/, (route) => {
        const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Content-Type": "application/json" };
        if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
        envois.push(route.request().postDataJSON() as Record<string, unknown>);
        const product = { ...PRODUIT, ean: "L39e9d9f7a514", name: "T-shirt", composition: "95 % coton, 5 % élasthanne" };
        return route.fulfill({ status: 200, headers, body: JSON.stringify({ ok: true, product, code: product.ean, method: "texte", published: true }) });
      });
      await cameraEtiquette(page, ["95% COTTON / COTON", "5% ELASTANE", "MADE IN MOROCCO"], degres);
      await page.goto("/#/etiquette-direct");

      // lue avant le choix du type : gardée, rien n'est envoyé
      await expect(page.getByText("Composition lue : 95 % coton, 5 % élasthanne. Choisissez le type de vêtement.")).toBeVisible({ timeout: 60_000 });
      expect(envois).toEqual([]);
      await page.getByRole("radio", { name: "T-shirt" }).click();
      await expect(page.locator(".live-badge .grade-badge")).toHaveText("D", { timeout: 20_000 });
      expect(envois).toHaveLength(1);
      expect(String(envois[0].text)).toMatch(/^5% elastane\n95% cotton\n/);
      expect(String(envois[0].text)).toMatch(/MADE IN MOROCCO/);
    });
  }
});

/** Étiquette en chinois (« 面料：棉60% 聚酯纤维40% », « 产地：广东东莞 »), photographiée de travers. */
const ETIQUETTE_CHINOISE = readFileSync(new URL("./images/etiquette-chinoise.jpg", import.meta.url));

async function serveurOutils(page: Page) {
  const envois: Record<string, unknown>[] = [];
  await page.route(/supabase\.co\/functions\/v1\/outils/, (route) => {
    const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Content-Type": "application/json" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    envois.push(route.request().postDataJSON() as Record<string, unknown>);
    const product = { ...PRODUIT, ean: "L39e9d9f7a514", name: "T-shirt", composition: "60 % coton, 40 % polyester" };
    return route.fulfill({ status: 200, headers, body: JSON.stringify({ ok: true, product, code: product.ean, method: "texte", published: true }) });
  });
  return envois;
}

// Étiquette d'un vêtement vendu en Chine : jamais lue avant le 27/12/2026 (le lecteur ne connaissait que l'alphabet latin).
test.describe("Étiquette cousue en chinois", () => {
  test("photo : composition et pays compris", async ({ page }) => {
    test.setTimeout(90_000);
    await simulerSupabase(page);
    const envois = await serveurOutils(page);
    await page.goto("/#/etiquette");
    await page.locator('input[type="file"]').setInputFiles({ name: "etiquette.jpg", mimeType: "image/jpeg", buffer: ETIQUETTE_CHINOISE });
    await page.getByLabel("Type de vêtement").selectOption("T-shirt");
    await page.getByRole("button", { name: "Calculer la note" }).click();
    await expect.poll(() => envois.length, { timeout: 60_000 }).toBe(1);
    expect(String(envois[0].text)).toMatch(/^40% polyester\n60% cotton\n\nmade in china\n/);
  });

  test("en direct dans la caméra", async ({ page }) => {
    test.setTimeout(90_000);
    await simulerSupabase(page);
    const envois = await serveurOutils(page);
    await page.addInitScript((url) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1440;
      canvas.height = 2560;
      const ctx = canvas.getContext("2d")!;
      const image = new Image();
      image.src = url;
      let n = 0;
      setInterval(() => {
        n++;
        ctx.fillStyle = "#3d5578";
        ctx.fillRect(0, 0, 1440, 2560);
        if (image.complete && image.width) ctx.drawImage(image, 170 + Math.sin(n / 9) * 6, 560, 1100, (1100 * image.height) / image.width);
      }, 40);
      Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => canvas.captureStream(25) } });
    }, `data:image/jpeg;base64,${ETIQUETTE_CHINOISE.toString("base64")}`);
    await page.goto("/#/etiquette-direct");
    await expect(page.getByText("Composition lue : 60 % coton, 40 % polyester. Choisissez le type de vêtement.")).toBeVisible({ timeout: 60_000 });
    await page.getByRole("radio", { name: "T-shirt" }).click();
    await expect(page.locator(".live-badge .grade-badge")).toHaveText("D", { timeout: 20_000 });
    expect(envois).toHaveLength(1);
    expect(String(envois[0].text)).toMatch(/^40% polyester\n60% cotton\n\nmade in china\n/);
  });
});

test("téléphone sans le lecteur principal : le lecteur de secours lit les étiquettes en alphabet latin", async ({ page }) => {
  test.setTimeout(90_000);
  await simulerSupabase(page);
  await page.addInitScript(() => Reflect.deleteProperty(window, "OffscreenCanvas"));
  await cameraEtiquette(page, ["95% COTTON / COTON", "5% ELASTANE", "MADE IN MOROCCO"], -14);
  await page.goto("/#/etiquette-direct");
  await expect(page.getByText("Composition lue : 95 % coton, 5 % élasthanne. Choisissez le type de vêtement.")).toBeVisible({ timeout: 60_000 });
});

// iPhone tourné puis redressé : Safari annonce le changement avant la fin de la mise en page, et la mesure prise à ce
// moment-là (812 × 812 au lieu de 375 × 812) n'était jamais corrigée. Relevé sur un vrai téléphone le 22/12/2026.
async function mesureFausseAuDepart(page: Page, classe: string) {
  await page.addInitScript((classe) => {
    const d = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth")!;
    const debut = Date.now();
    Object.defineProperty(Element.prototype, "clientWidth", {
      configurable: true,
      get() {
        return this.classList?.contains(classe) && Date.now() - debut < 2000 ? 812 : d.get!.call(this);
      },
    });
  }, classe);
}

test("téléphone tourné puis redressé : le cadre revient à l'écran et l'étiquette est lue", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 375, height: 812 });
  await simulerSupabase(page);
  await mesureFausseAuDepart(page, "label-live");
  await cameraEtiquette(page, ["95%polyester", "5%Elastane", "MADE IN CHINA"], 0);
  // type gardé de la dernière fois, loin dans la liste : amené à l'écran
  await page.addInitScript(() => localStorage.setItem("vt_live_category", "Veste"));
  const envois: Record<string, unknown>[] = [];
  await page.route(/supabase\.co\/functions\/v1\/outils/, (route) => {
    const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Content-Type": "application/json" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    envois.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({ status: 200, headers, body: JSON.stringify({ ok: true, product: { ...PRODUIT, ean: "L39e9d9f7a514" }, code: "L39e9d9f7a514", method: "texte", published: true }) });
  });
  await page.goto("/#/etiquette-direct");
  const choisi = page.getByRole("radio", { name: "Veste" });
  await expect(choisi).toBeChecked();
  await expect(choisi).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".live-badge .grade-badge")).toHaveText("D", { timeout: 60_000 });
  expect(String(envois[0].text)).toMatch(/^5% elastane\n95% polyester\n/);
  // le cadre vert entoure l'étiquette, dans l'écran
  await expect
    .poll(async () => {
      const c = await page.locator(".live-box").boundingBox();
      return c !== null && c.x > 0 && c.x + c.width < 375;
    }, { timeout: 15_000 })
    .toBe(true);
  // note affichée : l'image s'arrête sur l'étiquette (plus aucun calcul), et repart pour l'étiquette suivante
  const enPause = () => page.locator("video.ar-video").evaluate((v: HTMLVideoElement) => v.paused);
  expect(await enPause()).toBe(true);
  expect(envois).toHaveLength(1);
  expect(String(envois[0].text)).toContain("made in china");
  await page.getByRole("button", { name: "Lire une autre étiquette" }).click();
  await expect.poll(enPause).toBe(false);
});

test("téléphone tourné puis redressé : le cadre de visée tient dans l'écran", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await simulerSupabase(page);
  await mesureFausseAuDepart(page, "label-live");
  await cameraEtiquette(page, [], 0); // rien à lire : le cadre de visée reste affiché
  await page.goto("/#/etiquette-direct");
  const cadre = page.locator(".live-guide");
  await expect(cadre).toBeVisible();
  await expect.poll(async () => { const c = await cadre.boundingBox(); return c ? c.x + c.width : 0; }, { timeout: 30_000 }).toBeLessThan(375);
  const c = (await cadre.boundingBox())!;
  expect(Math.abs(c.x - (375 - c.x - c.width))).toBeLessThan(2); // centré
  const bas = (await page.locator(".live-bottom").boundingBox())!;
  expect(c.y + c.height).toBeLessThan(bas.y); // au-dessus des boutons
});

test("panneau 3D en arabe : il reste dans son cadre", async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => localStorage.setItem("vt_lang", "ar"));
  await simulerSupabase(page);
  await page.goto(`/#/p/${EAN}?ra=1`);
  const vue = page.locator("model-viewer");
  await expect(vue).toBeVisible({ timeout: 30_000 });
  await expect(vue).toHaveCSS("direction", "ltr");
});

test("deux vêtements dans la caméra : la marque du meilleur est écrite en entier", async ({ page }) => {
  await simulerSupabase(page);
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Content-Type": "application/json" };
  const jean = (ean: string, brand: string, note: string, eco_cost: number) => ({ ...PRODUIT, ean, name: "Jean", category: "Jean", global_grade: note, env_grade: note, eco_cost, brand: { ...PRODUIT.brand, id: brand, name: brand } });
  const jeans = { "4251934854924": jean("4251934854924", "ARMEDANGELS", "B", 2464), "3616039289001": jean("3616039289001", "KIABI", "D", 4236) };
  await page.route(/rpc\/get_product$/, (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const { p_ean } = route.request().postDataJSON() as { p_ean: keyof typeof jeans };
    return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(jeans[p_ean]) });
  });
  // le premier seul (invitation à comparer), puis les deux ensemble
  await fausseCamera(page, [...Array(25).fill(["3616039289001"]), ["3616039289001", "4251934854924"]]);
  await page.goto("/#/ar");
  await expect(page.getByText("Placez un autre vêtement à côté : le mieux noté reçoit la couronne.")).toBeVisible();
  const titre = page.locator(".compare-title");
  await expect(titre).toHaveText("Le meilleur ici : Jean ARMEDANGELS (B)");
  await expect(page.getByText("Placez un autre vêtement à côté")).toHaveCount(0);
  expect(await titre.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
});
