import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, type Page, test } from "@playwright/test";
import { simulerSupabase } from "./supabase";

// Page Équipe, onglet Études (#/equipe/etudes) : tableau de bord des études anonymes.
// La fonction « outils » est simulée : rien n'est envoyé à la vraie base. Les chiffres ont la forme de la réponse de
// la fonction SQL etudes_tableau (migration 029).

const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Content-Type": "application/json" };
const CODE = "code-equipe-de-test-0123";

async function violationsAxe(page: Page): Promise<string[]> {
  await page.evaluate(axeSource);
  return page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (ctx: Document, opts: unknown) => Promise<{ violations: { id: string }[] }> } }).axe;
    const res = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return res.violations.map((v) => v.id);
  });
}

const aujourdhui = new Date().toISOString().slice(0, 10);
const joursAvant = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

function etudes(jours: number, demo: boolean, extra: Record<string, unknown> = {}) {
  const parJour = jours > 0 && jours <= 31;
  const points = parJour
    ? Array.from({ length: jours }, (_, i) => ({ debut: joursAvant(jours - 1 - i), visites: i % 4 === 0 ? 2 : 0, scans: i === jours - 1 ? 4 : 0 }))
    : [
        { debut: "2026-11-02", visites: 6, scans: 0 },
        { debut: "2026-11-09", visites: 5, scans: 0 },
        { debut: "2026-11-16", visites: 0, scans: 0 },
        { debut: "2026-11-23", visites: 3, scans: 0 },
        { debut: "2026-11-30", visites: 14, scans: 0 },
        { debut: "2026-12-07", visites: 1, scans: 4 },
      ];
  return {
    genere_le: new Date().toISOString(),
    periode_jours: jours,
    demo_incluse: demo,
    derniere_activite: `${aujourdhui}T13:08:29Z`,
    visites: demo ? 52 : 29,
    visites_demo: 32,
    visites_anormales_exclues: 1,
    evenements: demo ? 278 : 97,
    scans: demo ? 69 : 4,
    vetements_cherches: demo ? 75 : 9,
    vetements_differents: demo ? 34 : 9,
    vetements_sans_fiche: demo ? 3 : 1,
    fiches_vues: demo ? 43 : 6,
    notes: demo ? { A: 8, B: 2, C: 0, D: 26, E: 7 } : { A: 1, B: 0, C: 0, D: 1, E: 4 },
    apres_mauvaise_note: demo ? { vues: 33, quittent: 9, alternatives: 15, details: 10 } : { vues: 5, quittent: 4, alternatives: 3, details: 2 },
    parcours: demo ? { cherche: 34, fiche: 31, detail: 14, alternatives: 17 } : { cherche: 7, fiche: 5, detail: 2, alternatives: 3 },
    fonctions: { etiquette: 13, realite_augmentee: 4, comparaison: 0, passeport_vu: 12, passeport_cree: 7, contribution: 3, signalement: 0 },
    evolution: { pas: parJour ? "jour" : "semaine", points },
    sans_fiche_top: [],
    codes_sans_fiche_differents: 1,
    codes_sans_fiche_une_visite: 1,
    archive: { jours: 0, depuis: null },
    rayons: rayons(false),
    rayons_accord: rayons(true),
    ...extra,
  };
}

/** Simule la fonction « outils » ; renvoie les corps de requête reçus. */
async function simulerOutils(page: Page, repondre: (body: Record<string, unknown>) => { status: number; body: unknown }) {
  const recus: Record<string, unknown>[] = [];
  await page.route(/supabase\.co\/functions\/v1\/outils/, (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const body = route.request().postDataJSON() as Record<string, unknown>;
    recus.push(body);
    const r = repondre(body);
    return route.fulfill({ status: r.status, headers: cors, body: JSON.stringify(r.body) });
  });
  return recus;
}

/** Carte du tableau désignée par son titre. */
const carte = (page: Page, titre: string) => page.locator(".et-carte").filter({ has: page.getByRole("heading", { name: titre, exact: true }) });

/** Fiches vues par marque, type et note (etudes_rayons, migration 034, jointe à etudes_tableau) : chiffres de test. */
function rayons(accord: boolean, extra: Record<string, unknown> = {}) {
  const lignes = [
    { marque: "Kiabi", type: "T-shirt / Polo", note: "D", vues: 40, alternatives: 22, detail: 10, quittent: 4 },
    { marque: "Kiabi", type: "Jean", note: "B", vues: 12, alternatives: 1, detail: 2, quittent: 0 },
    { marque: "Zeeman", type: "Jean", note: "E", vues: 5, alternatives: 5, detail: 1, quittent: 0 },
  ];
  return { genere_le: new Date().toISOString(), periode_jours: 0, demo_incluse: false, accord_seulement: accord, vues: accord ? 40 : 58, vues_accord: 40, vues_non_situees: 1, lignes: accord ? lignes.slice(0, 1) : lignes, ...extra };
}

const repondreEtudes = (extra: Record<string, unknown> = {}) => (b: Record<string, unknown>) =>
  b.op === "etudes"
    ? { status: 200, body: { ok: true, etudes: etudes(Number(b.jours), b.demo === true, extra) } }
    : { status: 200, body: { ok: true, passeports: [], preuves: [], decisions: [], avis: [], avis_ateliers: [], prives: [] } };

async function ouvrir(page: Page, extra: Record<string, unknown> = {}) {
  await simulerSupabase(page);
  const recus = await simulerOutils(page, repondreEtudes(extra));
  await page.addInitScript((c) => localStorage.setItem("vt_equipe_code", c), CODE);
  await page.goto("/#/equipe/etudes");
  await expect(page.getByRole("heading", { name: "Visites par semaine" })).toBeVisible();
  return recus;
}

test.describe("Tableau des études anonymes", () => {
  test("chiffres réels, démo exclue par défaut, fiabilité affichée, accessible", async ({ page }) => {
    const recus = await ouvrir(page);
    expect(recus[0]).toEqual({ action: "equipe", code: CODE, op: "etudes", jours: 0, demo: false });

    await expect(page).toHaveTitle("Équipe · VeriTrace");
    await expect(page.getByRole("link", { name: "Études" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Visites réelles · tout l'historique")).toBeVisible();
    await expect(page.locator(".et-hero-valeur")).toHaveText("29");
    await expect(page.getByRole("img", { name: "29 visites sur les 385 d'un échantillon représentatif (8 %)" })).toBeVisible();
    await expect(page.getByText("Encore 356 visites pour un échantillon représentatif")).toBeVisible();
    await expect(page.getByText("Lectures du code de démonstration exclues (32 visites concernées)")).toBeVisible();
    await expect(page.getByText("1 visite anormale écartée (plus de 50 codes lus en une visite)")).toBeVisible();

    // tuiles et effet d'une mauvaise note : un seul nombre au bout de chaque barre
    await expect(page.locator(".et-tuile", { hasText: "Cherchés sans fiche" })).toContainText("11 %");
    const effet = carte(page, "Après une note D ou E");
    await expect(effet.getByRole("listitem").filter({ hasText: "Quittent l'appli" })).toContainText("80 %");
    await expect(effet.getByRole("listitem").filter({ hasText: "Quittent l'appli" })).toContainText("4 sur 5");
    await expect(effet).toContainText("marge d'erreur ±44 points");
    await expect(effet.locator(".et-fiab")).toHaveText("Indicatif");

    // notes A à E : pastille de note + valeur
    const notes = carte(page, "Notes affichées");
    await expect(notes.getByRole("listitem")).toHaveCount(5);
    await expect(notes.getByRole("listitem").filter({ hasText: "Note E" }).locator(".viz-valeur")).toHaveText("4");

    // aucun code classé : explication plutôt que tableau vide
    await expect(page.getByText("Aucun code cherché par au moins 2 visites pour l'instant.")).toBeVisible();

    expect(await violationsAxe(page)).toEqual([]);
  });

  test("bascule démo et période : nouvelle demande, tout le tableau suit", async ({ page }) => {
    const recus = await ouvrir(page);

    await page.getByLabel("Inclure le code de démonstration").check();
    await expect(page.locator(".et-hero-valeur")).toHaveText("52");
    await expect(page.getByText("Visites, démonstration comprise · tout l'historique")).toBeVisible();
    expect(recus.at(-1)).toMatchObject({ op: "etudes", jours: 0, demo: true });

    await page.getByRole("button", { name: "30 j" }).click();
    await expect(page.getByRole("heading", { name: "Visites par jour" })).toBeVisible();
    await expect(page.getByRole("button", { name: "30 j" })).toHaveAttribute("aria-pressed", "true");
    expect(recus.at(-1)).toMatchObject({ op: "etudes", jours: 30, demo: true });

    // la courbe a son tableau de chiffres (30 jours)
    await page.getByText("Voir les chiffres").click();
    const lignes = page.locator(".et-details tbody tr");
    await expect(lignes).toHaveCount(30);
    await expect(lignes.last()).toContainText("4"); // aujourd'hui : 4 scans
  });

  test("courbe au clavier : les flèches parcourent les points et les annoncent", async ({ page }) => {
    await ouvrir(page);
    const courbe = page.getByRole("group", { name: /Visites par semaine, tout l'historique\./ });
    await courbe.focus();
    // au focus : le dernier point (semaine en cours)
    await expect(courbe.locator(".viz-bulle")).toContainText("1 visite");
    await expect(courbe.locator(".viz-bulle")).toContainText("sem. du 7 déc.");
    await page.keyboard.press("ArrowLeft");
    await expect(courbe.locator(".viz-bulle")).toContainText("14 visites");
    await expect(courbe.locator("[aria-live]")).toHaveText("sem. du 30 nov. : 14 visites, 0 scan");
    await page.keyboard.press("Home");
    await expect(courbe.locator(".viz-bulle")).toContainText("sem. du 2 nov.");
  });

  test("codes cherchés sans fiche : classement et suite à donner", async ({ page }) => {
    await ouvrir(page, {
      codes_sans_fiche_differents: 5,
      codes_sans_fiche_une_visite: 3,
      sans_fiche_top: [
        { ean: "3616565174130", recherches: 4, derniere: `${aujourdhui}T10:00:00Z`, signale: true, au_catalogue: false },
        { ean: "5711453591681", recherches: 2, derniere: `${aujourdhui}T09:00:00Z`, signale: false, au_catalogue: true },
      ],
    });
    const codes = carte(page, "Codes-barres cherchés sans fiche");
    await expect(codes).toContainText("5 codes réels cherchés sans trouver de fiche, dont 3 cherchés par une seule visite (non classés)");
    const rangs = codes.locator("tbody tr");
    await expect(rangs).toHaveCount(2);
    await expect(rangs.first()).toContainText("3616565174130");
    await expect(rangs.first()).toContainText("Déjà signalé : à vérifier");
    await expect(rangs.nth(1)).toContainText("Ajouté au catalogue depuis");
  });

  test("mode présentation : plein écran sans les commandes, puis retour", async ({ page }) => {
    await ouvrir(page);
    await page.getByRole("button", { name: "Présenter en plein écran" }).click();
    const quitter = page.getByRole("button", { name: "Quitter la présentation" });
    await expect(quitter).toBeVisible();
    await expect(page.getByRole("button", { name: "Actualiser" })).toBeHidden();
    await expect(page.locator(".et-hero-valeur")).toHaveText("29");
    await quitter.click();
    await expect(page.getByRole("button", { name: "Actualiser" })).toBeVisible();
  });

  for (const [cas, script] of [
    ["refusé", "Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('Permissions check failed'));"],
    ["sans réponse", "Element.prototype.requestFullscreen = () => new Promise(() => {});"],
    ["absent", "delete Element.prototype.requestFullscreen; Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false });"],
  ]) {
    test(`mode présentation : fonctionne aussi quand le plein écran est ${cas}`, async ({ page }) => {
      await page.addInitScript(script);
      await ouvrir(page);
      await page.getByRole("button", { name: "Présenter en plein écran" }).click();
      await expect(page.getByRole("button", { name: "Quitter la présentation" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Actualiser" })).toBeHidden();
      await expect(page.getByRole("alert")).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "Actualiser" })).toBeVisible();
    });
  }

  test("en direct : relu chaque minute, sans atténuer le tableau", async ({ page }) => {
    await page.clock.install();
    const recus = await ouvrir(page);
    const avant = recus.length;
    await page.clock.runFor(61_000);
    await expect.poll(() => recus.length).toBe(avant + 1);
    expect(recus.at(-1)).toMatchObject({ op: "etudes", jours: 0, demo: false });
  });

  test("code refusé : retour au formulaire avec le message du serveur", async ({ page }) => {
    await simulerSupabase(page);
    await simulerOutils(page, () => ({ status: 401, body: { ok: false, error: "code", message: "Code de l'équipe incorrect." } }));
    await page.goto("/#/equipe/etudes");
    await page.getByLabel("Code de l'équipe").fill("mauvais-code-de-test-00");
    await page.getByRole("button", { name: "Entrer" }).click();
    await expect(page.getByRole("alert")).toHaveText("Code de l'équipe incorrect.");
    await expect(page.locator(".et-grille")).toHaveCount(0);
  });

  test("depuis la page Équipe, l'onglet Études ouvre le tableau", async ({ page }) => {
    await simulerSupabase(page);
    await simulerOutils(page, repondreEtudes());
    await page.addInitScript((c) => localStorage.setItem("vt_equipe_code", c), CODE);
    await page.goto("/#/equipe");
    await expect(page.getByRole("link", { name: "À vérifier" })).toHaveAttribute("aria-current", "page");
    await page.getByRole("link", { name: "Études" }).click();
    await expect(page).toHaveURL(/#\/equipe\/etudes$/);
    await expect(page.locator(".et-hero-valeur")).toHaveText("29");
  });

  test("par marque et par type : regroupement, seuil de 30 vues, accord seulement", async ({ page }) => {
    await ouvrir(page);
    const rayon = page.getByRole("region", { name: "Par marque et par type", exact: true });
    const lignes = rayon.locator("tbody tr");
    await expect(lignes).toHaveCount(2);
    await expect(lignes.first()).toContainText("T-shirt / Polo");
    await expect(lignes.first()).toContainText("55 %");
    // 17 jeans vus : trop peu pour un pourcentage
    await expect(lignes.nth(1)).toContainText("Jean");
    await expect(lignes.nth(1)).not.toContainText("%");

    await rayon.getByRole("button", { name: "Par marque" }).click();
    await expect(lignes.first()).toContainText("Kiabi");
    await expect(lignes.first()).toContainText("52");
    await rayon.getByLabel("Avec accord seulement").check();
    await expect(lignes).toHaveCount(1);
  });

  test("base pas encore à jour : seule la carte par marque et par type le dit", async ({ page }) => {
    await ouvrir(page, { rayons: undefined, rayons_accord: undefined });
    await expect(page.locator(".et-hero-valeur")).toHaveText("29");
    await expect(page.getByText("Cette partie demande la dernière version du serveur.")).toBeVisible();
  });
});

test.describe("Étude pro (page privée de l'équipe)", () => {
  async function ouvrirPro(page: Page) {
    await simulerSupabase(page);
    await simulerOutils(page, repondreEtudes());
    await page.addInitScript((c) => localStorage.setItem("vt_equipe_code", c), CODE);
    await page.goto("/#/equipe/etude-pro");
    await expect(page.getByRole("heading", { name: "L'étude anonyme, vue par un professionnel" })).toBeVisible();
  }

  test("sans code : rien ne s'affiche, et aucune page publique n'y mène", async ({ page }) => {
    await simulerSupabase(page);
    await simulerOutils(page, () => ({ status: 401, body: { ok: false, error: "code", message: "Code de l'équipe incorrect." } }));
    await page.goto("/#/equipe/etude-pro");
    await expect(page.getByLabel("Code de l'équipe")).toBeVisible();
    await expect(page.getByText("Karim")).toHaveCount(0);
    for (const chemin of ["/", "/#/fabricants", "/#/confidentialite"]) {
      await page.goto(chemin);
      await expect(page.locator('a[href*="etude-pro"]')).toHaveCount(0);
    }
  });

  test("place du vêtement, exemple simulé, faisabilité ; accessible", async ({ page }) => {
    await ouvrirPro(page);
    await expect(page.getByRole("link", { name: "Étude pro" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("À 640 points, votre vêtement fait mieux que 65 % du rayon.")).toBeVisible();
    await page.getByLabel("Coût de votre vêtement").fill("860");
    await expect(page.getByText("À 860 points, votre vêtement fait mieux que 24 % du rayon.")).toBeVisible();
    await page.getByLabel("Type de vêtement").selectOption("Jean");
    await expect(page.getByText(/votre vêtement fait mieux que 65 % du rayon/)).toBeVisible();

    const gestes = page.getByRole("table", { name: "Gestes des acheteurs devant trois t-shirts, exemple simulé" });
    await expect(gestes.getByRole("row").last()).toContainText("49 %");
    await expect(carte(page, "Que font les acheteurs devant ma note ?")).toContainText("Simulé");

    await expect(page.getByText(/92 marques sur 208 ont assez de vues/)).toBeVisible();
    await page.getByRole("button", { name: "Fin 2027" }).click();
    await page.getByRole("button", { name: "1 mois" }).click();
    await expect(page.getByText(/17 marques sur 208 ont assez de vues/)).toBeVisible();

    await expect(carte(page, "Où en sommes-nous ?")).toContainText("6");
    expect(await violationsAxe(page)).toEqual([]);
  });

  test("données réelles : avec accord seulement, par marque, sans pourcentage sous 30 vues", async ({ page }) => {
    await ouvrirPro(page);
    await page.getByRole("button", { name: "Données réelles" }).click();
    await expect(page.getByText("40 vues avec l'accord du visiteur, sur 385 pour une étude fiable.")).toBeVisible();
    const reels = page.getByRole("table", { name: "Gestes des visiteurs selon la note, données réelles" });
    await expect(reels.getByRole("row").last()).toContainText("Vêtements notés D");
    await expect(reels.getByRole("row").last()).toContainText("55 %");
  });
});
