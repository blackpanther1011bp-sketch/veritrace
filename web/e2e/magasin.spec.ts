import { expect, test, type Page } from "@playwright/test";
import { simulerSupabase } from "./supabase";

// Magasin 3D (#/magasin, page d'essai) : l'avatar marche, l'étiquette s'ouvre, on prend deux vêtements et on compare.
// Le moteur 3D dessine ici sans carte graphique : on fait passer le temps avec `avancer`, sans attendre les images.

test.use({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false });

interface Essai {
  avancer(dt: number): void;
  ou(): { x: number; z: number; route: number; taches: number };
  mains(): { D: string | null; G: string | null };
  tenue(): string;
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
  test.setTimeout(200_000);
  const erreurs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await simulerSupabase(page);
  await page.goto("/#/magasin");
  await expect(page).toHaveTitle("Le magasin · VeriTrace");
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

test("dans le magasin aussi, il répond sur le projet, les lois et le greenwashing ; l'argent reste à l'équipe", async ({ page }) => {
  const erreurs = await entrer(page);
  await dire(page, "c'est quoi le passeport numérique ?");
  await expect(bulle(page)).toContainText("carte d'identité d'un vêtement");
  await dire(page, "quelles sont les sanctions pour une marque qui ment ?");
  await expect(bulle(page)).toContainText("deux ans de prison");
  await dire(page, "quelles sont vos sources de revenus ?");
  await expect(bulle(page)).toContainText("c'est l'équipe qui en parle");
  // un vêtement reste un vêtement
  await dire(page, "montre-moi les jeans");
  await expect(bulle(page)).toContainText("suis-moi aux jeans");
  expect(erreurs).toEqual([]);
});

test("on personnalise le guide, à la main ou en le lui disant, et il s'en souvient", async ({ page }) => {
  const erreurs = await entrer(page);
  const tenue = () => page.evaluate(() => (window as unknown as { __magasin: Essai }).__magasin.tenue());
  const gardee = () => page.evaluate(() => JSON.parse(localStorage.getItem("vt_allure") ?? "{}") as Record<string, string>);
  expect(await tenue()).toBe("tshirt");

  await page.getByRole("button", { name: "Personnaliser" }).click();
  await expect(page.getByRole("heading", { name: "Ton guide" })).toBeFocused();
  await page.getByRole("group", { name: "Coiffure" }).getByLabel("Afro").check();
  await page.getByRole("button", { name: "Tenue" }).click();
  await page.getByLabel("Pull col V").check();
  await page.getByRole("button", { name: "Couleurs" }).click();
  const haut = page.getByRole("group", { name: "Couleur du haut" });
  await haut.getByLabel("Vert VeriTrace").check();
  await expect.poll(tenue).toBe("pull");
  expect(await gardee()).toMatchObject({ coiffure: "afro", tenue: "pull", haut: "vert", peau: "cacao" });
  // au clavier : les flèches choisissent la couleur, elles ne le font pas marcher
  await page.keyboard.press("ArrowRight");
  await expect(haut.getByLabel("Vert sauge")).toBeChecked();
  await passer(page, 1);
  expect((await etat(page)).route).toBe(0);
  // deux couleurs d'un seul geste, puis l'inverse ; et une couleur à soi
  const accord = page.getByRole("button", { name: "Bleu marine et bordeaux" });
  await accord.click();
  expect(await gardee()).toMatchObject({ haut: "bordeaux", bas: "marine" });
  await accord.click();
  await expect(accord).toHaveAttribute("aria-pressed", "true");
  expect(await gardee()).toMatchObject({ haut: "marine", bas: "bordeaux" });
  await haut.getByLabel("une autre couleur").fill("#12ab9f");
  expect(await gardee()).toMatchObject({ haut: "#12ab9f", bas: "bordeaux" });
  await page.getByRole("button", { name: "Terminer" }).click();
  await expect(page.locator(".magasin-allure")).toHaveCount(0);

  await dire(page, "mets des lunettes de soleil");
  await expect(page.getByLabel("De soleil")).toBeChecked();
  expect(await gardee()).toMatchObject({ lunettes: "soleil", tenue: "pull" });
  // il repart : le panneau se ferme tout seul
  await page.getByRole("button", { name: "Terminer" }).click();
  await dire(page, "change de look");
  await expect(page.locator(".magasin-allure")).toBeVisible();
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(100);
  await passer(page, 1);
  await page.keyboard.up("ArrowUp");
  await expect(page.locator(".magasin-allure")).toHaveCount(0);

  await page.reload();
  await page.getByRole("button", { name: "Entrer dans le magasin" }).click();
  await expect(page.locator("canvas[data-ouvert]")).toBeVisible({ timeout: 60_000 });
  expect(await tenue()).toBe("pull");

  // une femme prend sa place ; « chemise » est aussi dans ses choix à elle
  await dire(page, "je veux une guide femme");
  await expect(page.getByRole("radio", { name: "Femme" })).toBeChecked();
  await expect.poll(tenue, { timeout: 60_000 }).toBe("tshirt");
  await page.getByRole("button", { name: "Terminer" }).click();
  await dire(page, "mets-toi une chemise blanche");
  await expect.poll(tenue, { timeout: 30_000 }).toBe("chemise");
  expect(await gardee()).toMatchObject({ sexe: "femme", tenueF: "chemise", haut: "blanc", tenue: "pull" });
  expect(erreurs).toEqual([]);
});

test("le site a changé pendant que la page était ouverte : elle prend la nouvelle version, puis entre", async ({ page }) => {
  await simulerSupabase(page);
  await page.goto("/#/magasin");
  // le serveur annonce un autre programme que celui de cette page, une seule fois
  let annonces = 0;
  await page.route("**/", (r) => (r.request().resourceType() === "fetch" && annonces++ === 0 ? r.fulfill({ contentType: "text/html", body: '<script type="module" src="/assets/index-nouvelle.js"></script>' }) : r.continue()));
  await page.evaluate(() => ((window as unknown as { ancienne: boolean }).ancienne = true));
  await page.getByRole("button", { name: "Entrer dans le magasin" }).click();
  await expect(page.locator("canvas[data-ouvert]")).toBeVisible({ timeout: 60_000 });
  expect(await page.evaluate(() => "ancienne" in window)).toBe(false);
  expect(annonces).toBe(2);
});

/** La dictée du navigateur est remplacée : aucun vrai micro. */
async function fausseDictee(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { SpeechRecognition: unknown; __dictee: unknown; __ouvertures: number };
    w.__ouvertures = 0;
    w.SpeechRecognition = class {
      onstart = () => undefined;
      onend = () => undefined;
      start() {
        w.__dictee = this;
        w.__ouvertures++;
        setTimeout(() => this.onstart(), 5);
      }
      abort() {
        setTimeout(() => this.onend(), 5);
      }
    };
  });
  return {
    ouvertures: () => page.evaluate(() => (window as unknown as { __ouvertures: number }).__ouvertures),
    /** Quelqu'un parle : la dictée propose une ou plusieurs lectures. */
    parler: async (...lectures: string[]) => {
      await expect(page.getByRole("button", { name: "Je t'écoute" })).toBeVisible({ timeout: 20_000 });
      await page.evaluate((l) => {
        const d = (window as unknown as { __dictee: { onresult: (e: unknown) => void } }).__dictee;
        d.onresult({ resultIndex: 0, results: [Object.assign(l.map((transcript) => ({ transcript })), { isFinal: true })] });
      }, lectures);
    },
    /** La dictée coupe une phrase en deux : les morceaux se suivent sans attendre, même sur une machine lente. */
    parlerEnDeux: async (debut: string, suite: string) => {
      await expect(page.getByRole("button", { name: "Je t'écoute" })).toBeVisible({ timeout: 20_000 });
      await page.evaluate(([debut, suite]) => {
        const d = (window as unknown as { __dictee: { onresult: (e: unknown) => void } }).__dictee;
        for (const transcript of [debut, suite]) d.onresult({ resultIndex: 0, results: [Object.assign([{ transcript }], { isFinal: true })] });
      }, [debut, suite]);
    },
  };
}

test("on lui parle : micro sur appui seulement, mots mal entendus redressés, « oui » suffit", async ({ page }) => {
  const { ouvertures, parler, parlerEnDeux } = await fausseDictee(page);
  const erreurs = await entrer(page);
  await page.waitForTimeout(500);
  expect(await ouvertures()).toBe(0);
  await page.getByRole("button", { name: "Parler" }).click();
  await expect(page.getByText("transcrite par le service vocal de ton navigateur")).toBeVisible();

  // la dictée a écrit « gens », puis la phrase arrive en deux morceaux
  await parler("emmène-moi aux gens");
  await expect(bulle(page)).toContainText("emmène-moi aux jeans");
  await finir(page);
  await page.getByRole("button", { name: "Oui, vas-y" }).click();
  await finir(page);
  expect((await etat(page)).mains.D).toBe("3663791021738");
  await parlerEnDeux("montre-moi les", "robes");
  await expect(bulle(page)).toContainText("montre-moi les robes");
  await finir(page);

  // un doute : il redemande, puis il s'en souvient
  await parler("décroche les vaches");
  await expect(bulle(page)).toContainText("Tu parles des vestes");
  await parler("oui");
  await finir(page);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("vt_voix")!) as unknown)).toEqual({ vaches: "Veste" });
  expect(erreurs).toEqual([]);
});

test("il apprend une voix en sept phrases", async ({ page }) => {
  const { parler } = await fausseDictee(page);
  const erreurs = await entrer(page);
  await page.getByRole("button", { name: "Parler" }).click();
  await page.getByRole("button", { name: "Apprends-lui ta voix" }).click();
  await expect(bulle(page)).toContainText("Répète après moi : montre-moi les T‑shirts");
  for (const mot of ["tichettes", "chemises", "poules", "zones", "pantalons", "ondes", "listes"]) await parler(`montre-moi les ${mot}`);
  await expect(bulle(page)).toContainText("je reconnais mieux ta voix");
  await parler("emmène-moi aux zones");
  await expect(bulle(page)).toContainText("emmène-moi aux jeans");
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
