import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, type Page, test } from "@playwright/test";
import { simulerSupabase } from "./supabase";

// Questionnaire des marques testeuses (pilote de l'espace fabricants) et lecture des avis sur la page Équipe.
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

const question = (page: Page, debut: string) => page.getByRole("group", { name: new RegExp(`^${debut}`) });

test("questionnaire : réponses obligatoires, questions qui s'adaptent, envoi", async ({ page }) => {
  await simulerSupabase(page);
  const recus = await simulerOutils(page, () => ({ status: 200, body: { ok: true, id: 1 } }));
  await page.goto("/#/fabricants");
  await page.getByRole("button", { name: "Pilote : donner votre avis (5 minutes)" }).click();
  await expect(page).toHaveTitle("Votre avis sur le pilote · VeriTrace");

  // rien de rempli : erreurs, rien n'est envoyé, on descend à la première réponse manquante
  await page.getByRole("button", { name: "Envoyer mon avis" }).click();
  await expect(page.getByText("Il manque des réponses : elles sont signalées en rouge.")).toBeVisible();
  await expect(page.getByText("Indiquez le nom de la marque.")).toBeVisible();
  await expect(page.getByText("Répondez à cette question.")).toHaveCount(9);
  await expect(page.getByRole("textbox", { name: "Nom de la marque" })).toBeFocused();
  expect(recus).toHaveLength(0);

  await page.getByRole("textbox", { name: "Nom de la marque" }).fill("Atelier Nord");
  await page.getByLabel("Votre fonction (facultatif)").fill("Fondatrice");
  await page.getByLabel("E-mail de contact").fill("hello@ateliernord.com");
  await question(page, "Nombre de modèles").getByLabel("20 à 100").check();
  await question(page, "2\\.").getByLabel("Nous le préparons").check();
  await question(page, "3\\.").getByLabel("La création d'un passeport numérique").check();
  await question(page, "3\\.").getByLabel("Le QR code du passeport (affiché ou imprimé)").check();
  await question(page, "4\\.").getByLabel("En partie").check();
  await page.getByLabel("Ce qui vous a surpris ou semblé faux (facultatif)").fill("Le poids par défaut surprend.");

  // 5. « Aucune, j'avais tout » exclut les autres informations manquantes
  await question(page, "5\\.").getByLabel("10 à 30 min").check();
  const infos = question(page, "Quelles informations");
  await infos.getByLabel("Le pays de filature").check();
  await infos.getByLabel("Aucune, j'avais tout").check();
  await expect(infos.getByLabel("Le pays de filature")).not.toBeChecked();
  await infos.getByLabel("Le pays de teinture").check();
  await expect(infos.getByLabel("Aucune, j'avais tout")).not.toBeChecked();
  // sans formulaire rempli, la question disparaît
  await question(page, "5\\.").getByLabel("Je ne l'ai pas rempli").check();
  await expect(question(page, "Quelles informations")).toHaveCount(0);
  await question(page, "5\\.").getByLabel("10 à 30 min").check();

  await question(page, "6\\.").getByLabel("Indispensable").check();
  // 8. le prix n'est demandé qu'aux marques prêtes à payer
  await expect(question(page, "Quel prix")).toHaveCount(0);
  await question(page, "8\\.").getByLabel("Peut-être").check();
  await question(page, "Quel prix").getByLabel("20 à 50 €").check();
  await question(page, "Les fonctions").getByLabel("Les statistiques des scans en magasin").check();
  await question(page, "9\\.").getByLabel("Oui").check();
  // 10. la phrase à citer n'est demandée qu'avec l'accord
  await expect(page.getByLabel("Votre avis en une phrase, tel qu'il pourra être cité (facultatif)")).toHaveCount(0);
  await question(page, "10\\.").getByLabel("Oui, sans nommer la marque").check();
  await page.getByLabel("Votre avis en une phrase, tel qu'il pourra être cité (facultatif)").fill("Simple et rapide.");

  await expect(page.getByText("Répondez à cette question.")).toHaveCount(0);
  expect(await violationsAxe(page)).toEqual([]);
  await page.getByRole("button", { name: "Envoyer mon avis" }).click();

  await expect(page.getByText("Merci pour votre avis")).toBeVisible();
  expect(recus).toHaveLength(1);
  expect(recus[0]).toMatchObject({
    action: "envoyer_avis",
    company: "Atelier Nord",
    role: "Fondatrice",
    email: "hello@ateliernord.com",
    references_saison: "20_100",
    affichage: "prepare",
    teste: ["passeport", "qr"],
    note_juste: "partiel",
    temps_formulaire: "10_30",
    infos_manquantes: ["teinture"],
    ateliers_prives: "indispensable",
    payer: "peut_etre",
    prix_mensuel: "20_50",
    fonctions: ["statistiques"],
    recommander: "oui",
    citation: "oui_anonyme",
    avis: "Simple et rapide.",
  });
});

test("questionnaire : refus du serveur affiché", async ({ page }) => {
  await simulerSupabase(page);
  await simulerOutils(page, () => ({ status: 429, body: { ok: false, error: "quota", message: "Nombre maximal d'envois atteint pour aujourd'hui : réessayez demain." } }));
  await page.goto("/#/fabricants/avis");
  await page.getByRole("textbox", { name: "Nom de la marque" }).fill("Atelier Nord");
  await page.getByLabel("E-mail de contact").fill("hello@ateliernord.com");
  for (const [q, r] of [
    ["Nombre de modèles", "Moins de 20"], ["2\\.", "Ce n'est pas prévu pour l'instant"], ["3\\.", "Seulement le code de démonstration"],
    ["4\\.", "Oui"], ["5\\.", "Je ne l'ai pas rempli"], ["6\\.", "Utile"], ["8\\.", "Non"], ["9\\.", "Peut-être"], ["10\\.", "Non, il reste entre nous"],
  ]) {
    await question(page, q).getByLabel(r, { exact: true }).check();
  }
  await page.getByRole("button", { name: "Envoyer mon avis" }).click();
  await expect(page.getByRole("alert")).toHaveText("Nombre maximal d'envois atteint pour aujourd'hui : réessayez demain.");
});

const CODE = "code-de-test-tres-long-2026";

test("page Équipe : avis des marques testeuses", async ({ page }) => {
  await simulerSupabase(page);
  await simulerOutils(page, () => ({
    status: 200,
    body: {
      ok: true, passeports: [], preuves: [], decisions: [],
      avis: [
        {
          id: 1, recu_le: "2026-12-08T10:00:00Z", marque: "Atelier Nord", fonction: "Fondatrice", contact: "hello@ateliernord.com",
          references_saison: "20_100", affichage: "prepare", teste: ["passeport", "qr"], note_juste: "partiel", note_remarque: "Le poids par défaut surprend.",
          temps_formulaire: "10_30", infos_manquantes: ["filature", "teinture"], ateliers_prives: "indispensable", ateliers_condition: null,
          blocages: "Import de la collection", payer: "peut_etre", prix_mensuel: "20_50", fonctions: ["statistiques"], fonction_autre: null,
          recommander: "oui", recommander_pourquoi: null, citation: "oui_anonyme", avis: "Simple et rapide.",
        },
        {
          id: 2, recu_le: "2026-12-09T10:00:00Z", marque: "Bleu Coton", fonction: null, contact: "bonjour@bleucoton.fr",
          references_saison: "moins_20", affichage: "pas_prevu", teste: ["demo"], note_juste: "oui", note_remarque: null,
          temps_formulaire: "pas_rempli", infos_manquantes: [], ateliers_prives: "utile", ateliers_condition: null,
          blocages: null, payer: "oui", prix_mensuel: null, fonctions: [], fonction_autre: null,
          recommander: "peut_etre", recommander_pourquoi: null, citation: "non", avis: null,
        },
      ],
    },
  }));
  await page.addInitScript((c) => localStorage.setItem("vt_equipe_code", c), CODE);
  await page.goto("/#/equipe");
  await expect(page.getByRole("heading", { name: "Avis des marques testeuses 2" })).toBeVisible();
  await expect(page.getByText("Prêtes à payer : 1 oui, 1 peut-être, 0 non")).toBeVisible();
  const carte = page.getByRole("article").filter({ hasText: "Atelier Nord" });
  await expect(carte).toContainText("10 à 30 min. Manquait : le pays de filature, le pays de teinture");
  await expect(carte).toContainText("Peut-être, 20 à 50 € par mois");
  await expect(carte).toContainText("Oui, sans nommer la marque « Simple et rapide. »");
  await expect(carte.getByRole("link", { name: "hello@ateliernord.com" })).toHaveAttribute("href", "mailto:hello@ateliernord.com");
  expect(await violationsAxe(page)).toEqual([]);
});
