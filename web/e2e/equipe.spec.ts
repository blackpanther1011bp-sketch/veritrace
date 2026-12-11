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
    await page.getByRole("textbox", { name: "Contrôle indépendant des usines", exact: true }).fill("http://fairwear.org/x");
    await page.getByRole("button", { name: "Envoyer mes preuves" }).click();
    await expect(page.getByText("Adresse incomplète")).toBeVisible();
    await page.getByRole("textbox", { name: "Contrôle indépendant des usines", exact: true }).fill("https://www.fairwear.org/brands/atelier-nord");
    await page.getByRole("textbox", { name: "Contrôle indépendant des usines · Précision pour l'équipe (facultatif)" }).fill("Membre depuis 2024");
    expect(await violationsAxe(page)).toEqual([]);
    await page.getByRole("button", { name: "Envoyer mes preuves" }).click();

    await expect(page.getByText("Merci, vos preuves ont été envoyées")).toBeVisible();
    expect(recus).toHaveLength(1);
    expect(recus[0]).toMatchObject({
      action: "envoyer_preuves_sociales",
      company: "Atelier Nord",
      website: "www.ateliernord.com",
      email: "hello@ateliernord.com",
      controle_url: "https://www.fairwear.org/brands/atelier-nord",
      controle_note: "Membre depuis 2024",
      usines_url: "",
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
  grade: "D",
  checks: [
    { label: "Liste des usines publiée", status: "non_demontre", detail: "Aucune liste des usines publiée n'a été démontrée.", source_url: "https://ateliernord.com/", source_title: "Site de la marque", source_period: null, checked_at: "2026-12-02" },
    { label: "Contrôle indépendant des usines (Fair Wear, Fair Labor Association)", status: "oui", detail: "Contrôle des usines par un organisme indépendant (lien envoyé par la marque, vérifié par VeriTrace).", source_url: "https://www.fairwear.org/brands/atelier-nord", source_title: "fairwear.org – page indiquée par la marque", source_period: null, checked_at: "2026-12-02" },
    { label: "Certification sociale de l'entreprise (B Corp)", status: "non_demontre", detail: "Aucune certification sociale de l'entreprise (B Corp) n'a été démontrée.", source_url: "https://www.bcorporation.net/en-us/find-a-b-corp/", source_title: "B Lab – annuaire des B Corp", source_period: null, checked_at: "2026-12-02" },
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
    await expect(bloc).toContainText("2 points sur 5");
    const liste = page.getByRole("list", { name: "Critères de la note sociale et leurs sources" });
    await expect(liste.getByRole("listitem")).toHaveCount(3);
    await expect(liste.getByRole("link", { name: "fairwear.org – page indiquée par la marque" })).toHaveAttribute("href", "https://www.fairwear.org/brands/atelier-nord");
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
      usines_url: "https://bleucoton.fr/usines", usines_note: null, controle_url: null, controle_note: null, entreprise_url: null, entreprise_note: null,
      controles: [{ niveau: "info", controle: "Liste des usines", detail: "lien vers bleucoton.fr : à ouvrir" }],
    },
  ],
  decisions: [],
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
    await page.getByRole("combobox", { name: "Décision : Liste des usines publiée" }).selectOption("partiel");
    await page.getByRole("button", { name: "Valider (note sociale E)" }).click();
    await expect(page.getByText("Preuves de Bleu Coton validées")).toBeVisible();
    expect(recus.find((r) => r.op === "valider_social")).toMatchObject({ id: 3, usines: "partiel" });

    expect(await violationsAxe(page)).toEqual([]);
    await page.getByRole("button", { name: "Se déconnecter" }).click();
    await expect(page.getByLabel("Code de l'équipe")).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("vt_equipe_code"))).toBeNull();
  });
});
