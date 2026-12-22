import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, type Page, test } from "@playwright/test";
import { simulerSupabase } from "./supabase";

// Passeports d'atelier (« Fabriqué pour » une marque cliente), passeports privés avec lien de gestion, questionnaire
// des ateliers et page Équipe. La base et la fonction « outils » sont simulées : rien n'est envoyé.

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

const ID = "c1c2c3c4c5c6";
const CLE = "0123456789abcdef0123456789abcdef";
const PASSEPORT = {
  id: ID,
  gtin: "6111234567871",
  company: "Atelier Casa Confection",
  client_brand: "Maison Lumière",
  prive: true,
  city: "Casablanca",
  country: "Maroc",
  product_name: "Chemise Lin",
  reference: null,
  category: "Chemise",
  eco_product: "chemise",
  composition: "100 % lin",
  mass_kg: 0.25,
  country_spinning: null,
  country_fabric: null,
  country_dyeing: null,
  country_making: "Maroc",
  air_transport_ratio: 0,
  eco_cost: 905.2,
  climate_kg: 5.3,
  env_grade: "C",
  carbon_grade: "C",
  carbon_breakdown: [],
  stages: [{ label: "Matières", ecs: 500, cch: 3 }],
  eco_web_url: null,
  assumptions: [],
  confidence: "moyenne",
  methodology: "Ecobalyse · VeriTrace notes v2",
  verified: false,
  created_at: "2026-12-03T08:00:00Z",
  workshops: [],
};

/** Passeport lu par son lien (fonction passeport_par_lien de la base), et fonction « outils » simulée. */
async function simuler(page: Page, passeport: Record<string, unknown> | null, repondre: (body: Record<string, unknown>) => { status: number; body: unknown } = () => ({ status: 500, body: {} })) {
  await simulerSupabase(page);
  await page.route(/supabase\.co\/rest\/v1\/rpc\/passeport_par_lien/, (route) => {
    const { p_id } = route.request().postDataJSON() as { p_id: string };
    const p = passeport && p_id === passeport.id ? passeport : null;
    return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(p) });
  });
  await page.route(/supabase\.co\/rest\/v1\/rpc\/passport_social/, (route) => route.fulfill({ status: 200, headers: cors, body: "null" }));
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

/** Les deux premières étapes du formulaire (le vêtement, la fabrication) : on arrive à « Votre entreprise ». */
async function remplirProduit(page: Page) {
  await page.getByLabel("Nom du produit").fill("Chemise Lin");
  await page.getByLabel("Type de vêtement").selectOption("Chemise");
  await page.getByLabel("Poids (grammes)").fill("250");
  await page.getByLabel("Composition", { exact: true }).fill("100 % lin");
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByLabel("Confection", { exact: true }).fill("Maroc");
  await page.getByRole("button", { name: "Continuer" }).click();
}

test("atelier : marque cliente obligatoire, passeport privé par défaut, page de gestion après création", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const recus = await simuler(page, PASSEPORT, (b) =>
    b.action === "creer_passeport" ? { status: 200, body: { ok: true, id: ID, passport: PASSEPORT, cle_gestion: CLE } } : { status: 500, body: {} },
  );
  await page.goto("/#/fabricants");
  await remplirProduit(page);
  // rien de coché d'office : le choix est demandé avant d'envoyer
  await expect(page.getByLabel("La marque du vêtement")).not.toBeChecked();
  await expect(page.getByLabel("Un atelier qui fabrique pour une marque")).not.toBeChecked();
  await expect(page.getByLabel("Marque cliente")).toHaveCount(0);
  await expect(page.getByLabel("Passeport privé, à montrer d'abord à mon client")).not.toBeChecked();

  await page.getByRole("button", { name: "Créer le passeport" }).click();
  await expect(page.getByText("Choisissez une réponse.")).toBeVisible();
  await expect(page.getByLabel("La marque du vêtement")).toBeFocused();
  await page.getByLabel("Un atelier qui fabrique pour une marque").check();
  await expect(page.getByLabel("Passeport privé, à montrer d'abord à mon client")).toBeChecked();
  await page.getByLabel("Nom de l'entreprise").fill("Atelier Casa Confection");
  await page.getByLabel("E-mail de contact").fill("contact@ateliercasa.ma");
  await page.getByRole("button", { name: "Créer le passeport" }).click();
  await expect(page.getByText("Indiquez la marque cliente.")).toBeVisible();
  expect(recus).toHaveLength(0);

  await page.getByLabel("Marque cliente").fill("Maison Lumière");
  await page.getByRole("button", { name: "Créer le passeport" }).click();
  await expect(page).toHaveURL(new RegExp(`#/passeport/${ID}/gestion/${CLE}$`));
  expect(recus[0]).toMatchObject({ action: "creer_passeport", filled_by: "atelier", client_brand: "Maison Lumière", prive: true });

  await expect(page).toHaveTitle("Gestion du passeport · VeriTrace");
  await expect(page.getByText("Votre passeport privé est prêt")).toBeVisible();
  await expect(page.getByText("Privé : visible seulement par son lien")).toBeVisible();
  const lienPasseport = page.getByRole("region", { name: "Lien du passeport, à envoyer à votre client" });
  await expect(lienPasseport).toContainText(`/passeport/${ID}`);
  const lienGestion = page.getByRole("region", { name: "Votre lien de gestion" });
  await expect(lienGestion).toContainText(`/#/passeport/${ID}/gestion/${CLE}`);
  await lienGestion.getByRole("button", { name: "Copier" }).click();
  await expect(lienGestion.getByText("Lien copié.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`/gestion/${CLE}`);
  // les textes ne touchent pas le bord des cartes
  for (const carte of await page.locator(".manage-card").all()) {
    const c = (await carte.boundingBox())!;
    const p = (await carte.locator("p").first().boundingBox())!;
    expect(p.x - c.x).toBeGreaterThanOrEqual(12);
    expect(p.y - c.y).toBeGreaterThanOrEqual(12);
  }
  expect(await violationsAxe(page)).toEqual([]);
});

test("une marque qui remplit son passeport : rien ne change (public, pas de lien de gestion)", async ({ page }) => {
  const publicP = { ...PASSEPORT, company: "Maison Lumière", client_brand: null, prive: false };
  const recus = await simuler(page, publicP, (b) =>
    b.action === "creer_passeport" ? { status: 200, body: { ok: true, id: ID, passport: publicP } } : { status: 500, body: {} },
  );
  await page.goto("/#/fabricants");
  await remplirProduit(page);
  await page.getByLabel("La marque du vêtement").check();
  await page.getByLabel("Nom de l'entreprise").fill("Maison Lumière");
  await page.getByLabel("E-mail de contact").fill("bonjour@maisonlumiere.fr");
  await page.getByRole("button", { name: "Créer le passeport" }).click();
  await expect(page).toHaveURL(new RegExp(`passeport/${ID}$`));
  expect(recus[0]).toMatchObject({ filled_by: "marque", prive: false });
  await expect(page.getByText("Passeport privé")).toHaveCount(0);
});

test("lien de gestion : rendre public après confirmation", async ({ page }) => {
  const recus = await simuler(page, PASSEPORT, (b) =>
    b.action === "publier_passeport" ? { status: 200, body: { ok: true, id: ID, verifie: false } } : { status: 500, body: {} },
  );
  await page.goto(`/#/passeport/${ID}/gestion/${CLE}`);
  const bloc = page.getByRole("region", { name: "Rendre le passeport public" });
  await bloc.getByRole("button", { name: "Rendre public" }).click();
  await expect(bloc.getByText("Le passeport deviendra public, et ce choix est définitif. Confirmer ?")).toBeVisible();
  // annuler : rien n'est envoyé
  await bloc.getByRole("button", { name: "Annuler" }).click();
  expect(recus).toHaveLength(0);
  await bloc.getByRole("button", { name: "Rendre public" }).click();
  await bloc.getByRole("button", { name: "Oui, rendre public" }).click();
  await expect(page.getByText("Le passeport est public.")).toBeVisible();
  await expect(page.getByText("Public", { exact: true })).toBeVisible();
  expect(recus).toEqual([{ action: "publier_passeport", id: ID, cle: CLE }]);
});

test("lien de gestion invalide : message du serveur, le passeport reste privé", async ({ page }) => {
  await simuler(page, PASSEPORT, () => ({ status: 403, body: { ok: false, error: "lien_gestion", message: "Lien de gestion invalide : vérifiez le lien reçu à la création du passeport." } }));
  await page.goto(`/#/passeport/${ID}/gestion/${CLE}`);
  await page.getByRole("button", { name: "Rendre public" }).click();
  await page.getByRole("button", { name: "Oui, rendre public" }).click();
  await expect(page.getByRole("alert")).toHaveText("Lien de gestion invalide : vérifiez le lien reçu à la création du passeport.");
  await expect(page.getByText("Privé : visible seulement par son lien")).toBeVisible();
});

test("adresse de gestion mal formée : pas de page de gestion", async ({ page }) => {
  await simuler(page, PASSEPORT);
  await page.goto(`/#/passeport/${ID}/gestion/pas-une-cle`);
  await expect(page.getByText("Votre lien de gestion")).toHaveCount(0);
});

test("page du passeport privé : marque cliente en tête, « Fabriqué pour », note de confidentialité", async ({ page }) => {
  await simuler(page, PASSEPORT);
  await page.goto(`/passeport/${ID}`);
  await expect(page.locator(".overline-brand").first()).toHaveText("Maison Lumière");
  await expect(page.locator(".info-row", { hasText: "Fabriqué pour" }).locator(".info-value")).toHaveText("Maison Lumière");
  await expect(page.locator(".info-row", { hasText: "Fabricant" }).locator(".info-value")).toHaveText("Atelier Casa Confection, Casablanca");
  await expect(page.getByText("Visible seulement par ce lien : il n'apparaît pas quand on scanne le vêtement.")).toBeVisible();
  // le lien de gestion n'apparaît jamais sur la page du passeport
  await expect(page.getByText(CLE)).toHaveCount(0);
  expect(await violationsAxe(page)).toEqual([]);
});

const question = (page: Page, debut: string) => page.getByRole("group", { name: new RegExp(`^${debut}`) });

test("questionnaire des ateliers : réponses obligatoires, questions qui s'adaptent, envoi", async ({ page }) => {
  const recus = await simuler(page, null, () => ({ status: 200, body: { ok: true, id: 1 } }));
  await page.goto("/#/fabricants");
  await page.getByRole("button", { name: "Atelier : donner votre avis (5 minutes)" }).click();
  await expect(page).toHaveTitle("Avis des ateliers sur le pilote · VeriTrace");

  await page.getByRole("button", { name: "Envoyer mon avis" }).click();
  await expect(page.getByText("Il manque des réponses : elles sont signalées en rouge.")).toBeVisible();
  await expect(page.getByText("Indiquez le nom de l'atelier.")).toBeVisible();
  await expect(page.getByText("Répondez à cette question.")).toHaveCount(6);
  await expect(page.getByRole("textbox", { name: "Nom de l'atelier" })).toBeFocused();
  expect(recus).toHaveLength(0);

  await page.getByRole("textbox", { name: "Nom de l'atelier" }).fill("Atelier Casa Confection");
  await page.getByLabel("Ville (facultatif)").fill("Casablanca");
  await page.getByLabel("E-mail de contact").fill("contact@ateliercasa.ma");
  await question(page, "1\\.").getByLabel("Espagne").check();
  await question(page, "1\\.").getByLabel("France").check();
  // « Jamais » : pas de question 3
  await question(page, "2\\.").getByLabel("Jamais pour l'instant").check();
  await expect(question(page, "3\\.")).toHaveCount(0);
  await question(page, "2\\.").getByLabel("Oui, souvent").check();
  await question(page, "3\\.").getByLabel("La composition des fibres").check();
  await question(page, "3\\.").getByLabel("Les audits sociaux (amfori BSCI, SMETA…)").check();
  // « Pas encore » : pas de question 5 ; sinon elle devient obligatoire
  await question(page, "4\\.").getByLabel("Pas encore").check();
  await expect(question(page, "5\\.")).toHaveCount(0);
  await question(page, "4\\.").getByLabel("J'ai créé au moins un passeport").check();
  await question(page, "5\\.").getByLabel("En partie").check();
  await page.getByLabel("Ce qui manque pour vos clients (facultatif)").fill("Le numéro d'audit BSCI.");
  // « Aucune » exclut les autres certifications
  await question(page, "6\\.").getByLabel("amfori BSCI").check();
  await question(page, "6\\.").getByLabel("Aucune pour l'instant").check();
  await expect(question(page, "6\\.").getByLabel("amfori BSCI")).not.toBeChecked();
  await question(page, "6\\.").getByLabel("amfori BSCI").check();
  await expect(question(page, "6\\.").getByLabel("Aucune pour l'instant")).not.toBeChecked();
  await question(page, "6\\.").getByLabel("Autre").check();
  await page.getByLabel("Lesquels ? (facultatif)").fill("Inditex");
  await question(page, "7\\.").getByLabel("200 à 1 000").check();
  // prix seulement si « Oui » ou « Peut-être »
  await question(page, "8\\.").getByLabel("Non").check();
  await expect(question(page, "Quel prix")).toHaveCount(0);
  await question(page, "8\\.").getByLabel("Peut-être").check();
  await question(page, "Quel prix").getByLabel("200 à 500 DH").check();
  await question(page, "9\\.").getByLabel("Oui, sans nommer l'atelier").check();
  await page.getByLabel("Votre avis en une phrase, tel qu'il pourra être cité (facultatif)").fill("Utile pour nos clients espagnols.");
  expect(await violationsAxe(page)).toEqual([]);

  await page.getByRole("button", { name: "Envoyer mon avis" }).click();
  await expect(page.getByText("Merci pour votre avis")).toBeVisible();
  expect(recus).toHaveLength(1);
  expect(recus[0]).toMatchObject({
    action: "envoyer_avis_atelier",
    atelier: "Atelier Casa Confection",
    ville: "Casablanca",
    email: "contact@ateliercasa.ma",
    pays_clients: ["espagne", "france"],
    demandes: "souvent",
    donnees_demandees: ["composition", "audits"],
    teste: "passeport_cree",
    correspond: "partiel",
    certifications: ["bsci", "autre"],
    certification_autre: "Inditex",
    modeles_an: "200_1000",
    payer: "peut_etre",
    prix_mensuel: "200_500",
    citation: "oui_anonyme",
    avis: "Utile pour nos clients espagnols.",
  });
});

const CODE = "code-de-test-tres-long-2026";

test("page Équipe : passeports d'atelier, passeports privés à rendre publics, avis des ateliers", async ({ page }) => {
  const prive = { id: ID, cree_le: "2026-12-03T08:00:00Z", atelier: "Atelier Casa Confection", marque_cliente: "Maison Lumière", produit: "Chemise Lin", verifie: true, contact: "contact@ateliercasa.ma" };
  let publie = false;
  const recus = await simuler(page, PASSEPORT, (b) => {
    if (b.op === "publier") {
      publie = true;
      return { status: 200, body: { ok: true, message: `Passeport ${ID} rendu public.` } };
    }
    return {
      status: 200,
      body: {
        ok: true, passeports: [], preuves: [], decisions: [], avis: [],
        prives: publie ? [] : [prive],
        avis_ateliers: [
          {
            id: 1, recu_le: "2026-12-10T10:00:00Z", atelier: "Atelier Casa Confection", ville: "Casablanca", contact: "contact@ateliercasa.ma",
            pays_clients: ["espagne", "france"], demandes: "souvent", donnees_demandees: ["composition", "audits"], teste: "passeport_cree",
            correspond: "partiel", manque: "Le numéro d'audit BSCI.", certifications: ["bsci", "autre"], certification_autre: "Inditex",
            modeles_an: "200_1000", payer: "peut_etre", prix_mensuel: "200_500", citation: "oui_anonyme", avis: "Utile pour nos clients espagnols.",
          },
        ],
      },
    };
  });
  await page.addInitScript((c) => localStorage.setItem("vt_equipe_code", c), CODE);
  await page.goto("/#/equipe");

  await expect(page.getByRole("heading", { name: "Passeports privés 1" })).toBeVisible();
  const carte = page.getByRole("article").filter({ hasText: "Chemise Lin" });
  await expect(carte).toContainText("Maison Lumière (atelier Atelier Casa Confection)");
  await expect(carte).toContainText("vérifié");

  await expect(page.getByRole("heading", { name: "Avis des ateliers testeurs 1" })).toBeVisible();
  await expect(page.getByText("Prêts à payer : 0 oui, 1 peut-être, 0 non")).toBeVisible();
  const avis = page.getByRole("article").filter({ hasText: "Le numéro d'audit BSCI." });
  await expect(avis).toContainText("Espagne, France");
  await expect(avis).toContainText("Oui, souvent : la composition des fibres, les audits sociaux (amfori BSCI, SMETA…)");
  await expect(avis).toContainText("amfori BSCI, Inditex");
  await expect(avis).toContainText("Peut-être, 200 à 500 DH par mois");
  expect(await violationsAxe(page)).toEqual([]);

  await carte.getByRole("button", { name: "Rendre public" }).click();
  await expect(page.getByText(`Passeport ${ID} rendu public.`)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Passeports privés 0" })).toBeVisible();
  expect(recus.find((b) => b.op === "publier")).toEqual({ action: "equipe", code: CODE, op: "publier", id: ID });
});
