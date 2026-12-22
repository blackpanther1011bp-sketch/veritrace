import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, type Page, test } from "@playwright/test";
import { simulerSupabase } from "./supabase";

// Preuves sociales d'une marque (espace fabricants), note sociale sur la page du passeport et page Équipe.
// La fonction « outils » est simulée : rien n'est envoyé à la vraie base.

const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Content-Type": "application/json" };

async function violationsAxe(page: Page): Promise<string[]> {
  await page.evaluate(axeSource);
  return page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (ctx: Document, opts: unknown) => Promise<{ violations: { id: string }[] }> } }).axe;
    const res = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return res.violations.map((v) => v.id);
  });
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

test.describe("Preuves sociales d'une marque", () => {
  test("formulaire : contrôles, envoi et confirmation", async ({ page }) => {
    await simulerSupabase(page);
    const recus = await simulerOutils(page, () => ({ status: 200, body: { ok: true, id: 7 } }));
    await page.goto("/#/fabricants");
    await page.getByRole("button", { name: "Note sociale de votre marque : envoyer vos preuves" }).click();
    await expect(page).toHaveTitle("Preuves sociales · VeriTrace");

    await page.getByRole("button", { name: "Envoyer mes preuves" }).click();
    await expect(page.getByText("Indiquez le nom de la marque.")).toBeVisible();
    await expect(page.getByText("Donnez au moins un lien vers une preuve publique.")).toBeVisible();
    expect(recus).toHaveLength(0);

    await page.getByLabel("Nom de la marque").fill("Atelier Nord");
    await page.getByLabel("Site de la marque").fill("www.ateliernord.com");
    await page.getByLabel("E-mail de contact").fill("hello@ateliernord.com");
    // une preuve « pour information » seule ne suffit pas : il faut un des cinq critères notés
    await page.getByRole("textbox", { name: "Contrôle par un organisme volontaire", exact: true }).fill("https://www.fairwear.org/brands/atelier-nord");
    await page.getByRole("button", { name: "Envoyer mes preuves" }).click();
    await expect(page.getByText("Donnez au moins un lien vers une preuve publique.")).toBeVisible();
    expect(recus).toHaveLength(0);
    await page.getByRole("textbox", { name: "Accord contraignant signé avec des syndicats", exact: true }).fill("http://internationalaccord.org/x");
    await page.getByRole("button", { name: "Envoyer mes preuves" }).click();
    await expect(page.getByText("Adresse incomplète")).toBeVisible();
    await page.getByRole("textbox", { name: "Accord contraignant signé avec des syndicats", exact: true }).fill("https://internationalaccord.org/signatories");
    await page.getByRole("textbox", { name: "Accord contraignant signé avec des syndicats · Précision pour l'équipe (facultatif)" }).fill("Signataire depuis 2024");
    expect(await violationsAxe(page)).toEqual([]);
    await page.getByRole("button", { name: "Envoyer mes preuves" }).click();

    await expect(page.getByText("Merci, vos preuves ont été envoyées")).toBeVisible();
    expect(recus).toHaveLength(1);
    expect(recus[0]).toMatchObject({
      action: "envoyer_preuves_sociales",
      company: "Atelier Nord",
      website: "www.ateliernord.com",
      email: "hello@ateliernord.com",
      accord_url: "https://internationalaccord.org/signatories",
      accord_note: "Signataire depuis 2024",
      controle_url: "https://www.fairwear.org/brands/atelier-nord",
      usines_url: "",
      salaire_vital_url: "",
    });
  });
});

const ID = "a1b2c3d4e5f6";
const PASSEPORT = {
  id: ID, gtin: null, company: "Atelier Nord", city: "Tanger", country: "Maroc", product_name: "T-shirt Rif", reference: null,
  category: "T-shirt", eco_product: "tshirt", composition: "100 % coton", mass_kg: 0.16, country_spinning: "Turquie",
  country_fabric: "Maroc", country_dyeing: "Maroc", country_making: "Maroc", air_transport_ratio: 0, eco_cost: 812.4,
  climate_kg: 4.1, env_grade: "C", carbon_grade: "C", carbon_breakdown: [], stages: [{ label: "Matières", ecs: 400, cch: 2 }],
  eco_web_url: null, assumptions: [], confidence: "haute", methodology: "Ecobalyse", verified: true, created_at: "2026-12-02T08:00:00Z",
};
const SOCIAL = {
  grade: "E",
  points: 1,
  checks: [
    { criterion: "usines", label: "Liste publique des usines", status: "non_demontre", counts: true, points: 0, detail: "Liste publique des usines : aucune preuve publique démontrée.", source_url: "https://ateliernord.com/", source_title: "Site de la marque", source_period: null, checked_at: "2026-12-16" },
    { criterion: "sous_traitance", label: "Sous-traitance déclarée", status: "non_demontre", counts: true, points: 0, detail: "Sous-traitance déclarée : aucune preuve publique démontrée.", source_url: "https://ateliernord.com/", source_title: "Site de la marque", source_period: null, checked_at: "2026-12-16" },
    { criterion: "salaire_vital", label: "Salaire vital", status: "non_demontre", counts: true, points: 0, detail: "Salaire vital : aucune preuve publique démontrée.", source_url: "https://fashionchecker.org/", source_title: "Fashion Checker (Clean Clothes Campaign)", source_period: null, checked_at: "2026-12-16" },
    { criterion: "syndicats", label: "Syndicats indépendants dans les usines", status: "non_demontre", counts: true, points: 0, detail: "Syndicats indépendants dans les usines : aucune preuve publique démontrée.", source_url: "https://ateliernord.com/", source_title: "Site de la marque", source_period: null, checked_at: "2026-12-16" },
    { criterion: "accord", label: "Accord contraignant signé avec des syndicats", status: "oui", counts: true, points: 1, detail: "Accord contraignant signé avec des syndicats : démontré (lien envoyé par la marque, vérifié par VeriTrace).", source_url: "https://internationalaccord.org/signatories", source_title: "internationalaccord.org – page indiquée par la marque", source_period: null, checked_at: "2026-12-16" },
    { criterion: "controle", label: "Contrôle par un organisme volontaire (Fair Wear, Fair Labor Association)", status: "oui", counts: false, points: 0, detail: "Contrôle par un organisme volontaire : démontré (lien envoyé par la marque, vérifié par VeriTrace). Pour information, ne compte pas dans la note.", source_url: "https://www.fairwear.org/brands/atelier-nord", source_title: "fairwear.org – page indiquée par la marque", source_period: null, checked_at: "2026-12-16" },
  ],
};

async function simulerPasseport(page: Page, passeport: Record<string, unknown>, social: unknown) {
  await simulerSupabase(page);
  await page.route(/supabase\.co\/rest\/v1\/passports/, (route) => route.fulfill({ status: 200, headers: cors, body: JSON.stringify([passeport]) }));
  await page.route(/supabase\.co\/rest\/v1\/passport_workshops/, (route) => route.fulfill({ status: 200, headers: cors, body: "[]" }));
  await page.route(/supabase\.co\/rest\/v1\/rpc\/passport_social/, (route) => route.fulfill({ status: 200, headers: cors, body: JSON.stringify(social) }));
}

test.describe("Note sociale sur la page du passeport", () => {
  test("marque aux preuves validées : note, points et sources", async ({ page }) => {
    await simulerPasseport(page, PASSEPORT, SOCIAL);
    await page.goto(`/#/passeport/${ID}`);
    const bloc = page.getByRole("region", { name: "Note sociale de la marque" });
    await expect(bloc).toContainText("Total : 1 sur 5 · sources publiques");
    const liste = page.getByRole("list", { name: "Critères de la note sociale et leurs sources" });
    await expect(liste.getByRole("listitem")).toHaveCount(5);
    await expect(liste.getByRole("link", { name: "internationalaccord.org – page indiquée par la marque" })).toHaveAttribute("href", "https://internationalaccord.org/signatories");
    // contrôle volontaire : affiché à part, pour information, sans point
    const info = page.getByRole("region", { name: /Affiché pour information, hors calcul/ });
    await expect(info).toContainText("Pour information : ne compte pas dans la note");
    await expect(info.getByRole("link", { name: "fairwear.org – page indiquée par la marque" })).toHaveAttribute("href", "https://www.fairwear.org/brands/atelier-nord");
    await expect(page.getByRole("link", { name: "Vous êtes cette marque ? Envoyez vos preuves sociales" })).toHaveCount(0);
  });

  test("sans preuves : non évaluée, lien vers le formulaire", async ({ page }) => {
    await simulerPasseport(page, { ...PASSEPORT, verified: false }, null);
    await page.goto(`/#/passeport/${ID}`);
    const bloc = page.getByRole("region", { name: "Note sociale de la marque" });
    await expect(bloc).toContainText("Non évaluée");
    await expect(bloc).toContainText("s'affiche une fois le passeport vérifié");
    await bloc.getByRole("link", { name: "Vous êtes cette marque ? Envoyez vos preuves sociales" }).click();
    await expect(page).toHaveTitle("Preuves sociales · VeriTrace");
  });
});

const CODE = "code-de-test-tres-long-2026";
const LISTE = {
  ok: true,
  passeports: [
    {
      id: "bbbbbbbbbbb1", cree_le: "2026-12-02T09:00:00Z", marque: "Atelier Nord", produit: "T-shirt Rif", code_barres: "3770000000099",
      contact: "hello@ateliernord.com", numero_entreprise: "443061841", bloquants: 0, a_controler: 1, page: "https://veritrace-wine.vercel.app/passeport/bbbbbbbbbbb1",
      ville: "Tanger", categorie: "T-shirt", composition: "100 % coton", mass_kg: 0.16, note: "C", confection: "Maroc", filature: null, tissage: "Maroc", teinture: "Maroc",
      ateliers: [{ etape: "confection", nom: "Atelier Tanger", public: false }],
      controles: [
        { niveau: "ok", controle: "Numéro d'entreprise", detail: "SIREN français valide : https://annuaire-entreprises.data.gouv.fr/entreprise/443061841" },
        { niveau: "attention", controle: "Chaîne de fabrication", detail: "pays inconnu pour : filature" },
      ],
      marque_reliee: "Atelier Nord", note_sociale: "D", marque_coherente: true,
    },
  ],
  preuves: [
    {
      id: 3, recu_le: "2026-12-02T10:00:00Z", marque: "Bleu Coton", contact: "bonjour@bleucoton.fr", numero_entreprise: null, site: "https://bleucoton.fr/", a_controler: 1,
      usines_url: "https://bleucoton.fr/usines", usines_note: null, sous_traitance_url: null, sous_traitance_note: null,
      salaire_vital_url: null, salaire_vital_note: null, syndicats_url: null, syndicats_note: null, accord_url: null, accord_note: null,
      controle_url: null, controle_note: null, entreprise_url: null, entreprise_note: null,
      controles: [{ niveau: "info", controle: "Liste des usines", detail: "lien vers bleucoton.fr : à ouvrir" }],
    },
  ],
  decisions: [],
};

const ETUDES_VIDES = {
  genere_le: "2026-12-22T15:00:00Z", periode_jours: 0, demo_incluse: false, derniere_activite: null, visites: 0, visites_demo: 0, visites_anormales_exclues: 0,
  evenements: 0, scans: 0, vetements_cherches: 0, vetements_differents: 0, vetements_sans_fiche: 0, fiches_vues: 0, notes: { A: 0, B: 0, C: 0, D: 0, E: 0 },
  apres_mauvaise_note: { vues: 0, quittent: 0, alternatives: 0, details: 0 }, parcours: { cherche: 0, fiche: 0, detail: 0, alternatives: 0 },
  fonctions: { etiquette: 0, realite_augmentee: 0, comparaison: 0, passeport_vu: 0, passeport_cree: 0, contribution: 0, signalement: 0 },
  evolution: { pas: "semaine", points: [] }, sans_fiche_top: [], codes_sans_fiche_differents: 0, codes_sans_fiche_une_visite: 0, archive: { jours: 0, depuis: null },
};

test.describe("Page Équipe", () => {
  test("bouton « Espace équipe » de l'accueil : absent pour un visiteur", async ({ page }) => {
    await simulerSupabase(page);
    await page.goto("/");
    await expect(page.getByRole("button", { name: /Vous êtes fabricant/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Espace équipe" })).toHaveCount(0);
  });

  test("bouton « Espace équipe » de l'accueil : visible avec le code gardé, ouvre la page Équipe", async ({ page }) => {
    await simulerSupabase(page);
    await page.addInitScript((c) => localStorage.setItem("vt_equipe_code", c), CODE);
    await page.goto("/");
    await page.getByRole("button", { name: "Espace équipe" }).click();
    await expect(page).toHaveURL(/#\/equipe$/);
    await expect(page).toHaveTitle("Équipe · VeriTrace");
  });

  test("code, liste, demande de justificatifs et décisions", async ({ page }) => {
    await simulerSupabase(page);
    const recus = await simulerOutils(page, (b) => {
      if (b.code !== CODE) return { status: 401, body: { ok: false, error: "code", message: "Code de l'équipe incorrect." } };
      if (b.op === "liste") return { status: 200, body: LISTE };
      if (b.op === "justificatifs") return { status: 200, body: { ok: true, message: "Objet : Vérification de votre passeport\n\nBonjour,\n- une preuve" } };
      if (b.op === "verifier") return { status: 200, body: { ok: true, message: "Passeport bbbbbbbbbbb1 vérifié : il apparaît désormais au scan" } };
      if (b.op === "valider_social") return { status: 200, body: { ok: true, message: "Preuves de Bleu Coton validées : note sociale D" } };
      return { status: 400, body: { ok: false, error: "action", message: "Opération inconnue." } };
    });
    await page.goto("/#/equipe");
    await expect(page).toHaveTitle("Équipe · VeriTrace");

    await page.getByLabel("Code de l'équipe").fill("faux");
    await page.getByRole("button", { name: "Entrer" }).click();
    await expect(page.getByText("Code de l'équipe incorrect.")).toBeVisible();

    await page.getByLabel("Code de l'équipe").fill(CODE);
    await page.getByRole("button", { name: "Entrer" }).click();
    await expect(page.getByText("1 passeport et 1 dépôt de preuves à vérifier")).toBeVisible();
    await expect(page.getByText("confection : Atelier Tanger (privé)")).toBeVisible();
    // chaîne dessinée dans l'ordre de fabrication, pays inconnu écrit en toutes lettres
    await expect(page.getByRole("list", { name: "Chaîne de fabrication" }).getByRole("listitem")).toHaveText([
      "Filaturenon renseigné",
      "Tissage ou tricotageMaroc",
      "TeintureMaroc",
      "ConfectionMaroc",
    ]);
    await expect(page.getByText("Atelier Nord (note sociale D)")).toBeVisible();
    await expect(page.getByRole("link", { name: "annuaire-entreprises.data.gouv.fr/entreprise/443061841" })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("vt_equipe_code"))).toBe(CODE);

    await page.getByRole("button", { name: "Demander des justificatifs" }).click();
    const mail = page.getByRole("link", { name: "Ouvrir dans ma messagerie" });
    await expect(mail).toHaveAttribute("href", /^mailto:hello@ateliernord\.com\?subject=V%C3%A9rification/);

    await page.getByRole("button", { name: "Vérifier", exact: true }).click();
    await expect(page.getByText("Passeport bbbbbbbbbbb1 vérifié")).toBeVisible();
    expect(recus.find((r) => r.op === "verifier")).toMatchObject({ id: "bbbbbbbbbbb1", forcer: false });

    const valider = page.getByRole("button", { name: "Valider", exact: true });
    await expect(valider).toBeDisabled();
    await expect(page.getByText("Choisissez une décision pour chaque lien avant de valider.")).toBeVisible();
    await page.getByRole("combobox", { name: "Décision : Liste publique des usines" }).selectOption("partiel");
    await page.getByRole("button", { name: "Valider (note sociale E, 0,5 sur 5)" }).click();
    await expect(page.getByText("Preuves de Bleu Coton validées")).toBeVisible();
    expect(recus.find((r) => r.op === "valider_social")).toMatchObject({ id: 3, usines: "partiel" });

    expect(await violationsAxe(page)).toEqual([]);
    await page.getByRole("button", { name: "Se déconnecter" }).click();
    await expect(page.getByLabel("Code de l'équipe")).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("vt_equipe_code"))).toBeNull();
  });

  // un réglage de la page À vérifier avait étiré les onglets de la page Études (280 px de haut)
  for (const largeur of [390, 637, 960, 1050, 1440]) {
    test(`onglets À vérifier / Études : même hauteur sur les deux pages (${largeur} px)`, async ({ page }) => {
      await page.setViewportSize({ width: largeur, height: 800 });
      await simulerSupabase(page);
      await simulerOutils(page, (b) => ({ status: 200, body: b.op === "liste" ? LISTE : { ok: true, etudes: ETUDES_VIDES } }));
      await page.addInitScript((c) => localStorage.setItem("vt_equipe_code", c), CODE);
      for (const adresse of ["/#/equipe", "/#/equipe/etudes"]) {
        await page.goto(adresse);
        const onglets = page.getByRole("navigation", { name: "Espace équipe" });
        await expect(onglets).toBeVisible();
        expect((await onglets.boundingBox())!.height).toBeLessThan(60);
      }
    });
  }

  test("rien en attente : la page le dit, sans zone vide ni défaut d'accessibilité", async ({ page }) => {
    await simulerSupabase(page);
    await simulerOutils(page, () => ({ status: 200, body: { ok: true, passeports: [], preuves: [], decisions: [], prives: [], avis: [], avis_ateliers: [] } }));
    await page.addInitScript((c) => localStorage.setItem("vt_equipe_code", c), CODE);
    await page.goto("/#/equipe");
    await expect(page.getByRole("heading", { name: "Rien à vérifier : tout est à jour" })).toBeVisible();
    await expect(page.getByText("Aucun passeport en attente.")).toBeVisible();
    expect(await violationsAxe(page)).toEqual([]);
  });
});
