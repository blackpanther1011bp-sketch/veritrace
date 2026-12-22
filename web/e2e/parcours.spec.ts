import { expect, test } from "@playwright/test";
import { ALTERNATIVE, EAN, EAN_INCONNU, ecritureDans, PRODUIT, simulerSupabase } from "./supabase";

test.describe("Scanner un vêtement", () => {
  test("saisie du code-barres, fiche avec le coût et la note VeriTrace", async ({ page }) => {
    const ecritures = await simulerSupabase(page);
    await page.goto("/");
    await expect(page).toHaveTitle("Scanner un vêtement · VeriTrace");
    await expect(page.getByRole("heading", { level: 1, name: "VeriTrace" })).toBeVisible();

    await page.getByRole("button", { name: "Saisir le code à la main" }).click();
    await page.getByRole("textbox", { name: "Code-barres", exact: true }).fill(EAN);
    await page.getByRole("button", { name: "Valider" }).click();

    await expect(page).toHaveURL(new RegExp(`#/p/${EAN}$`));
    await expect(page.getByText(PRODUIT.name).first()).toBeVisible();
    await expect(page.getByText("Note VeriTrace", { exact: true })).toBeVisible();
    const cout = page.getByRole("region", { name: "Coût environnemental" });
    await expect(cout).toContainText("points d'impact");
    await expect(cout).toContainText(/1\s?266/);
    await expect(cout).toContainText("officiel");

    const evenement = await ecritureDans(page, ecritures, "events");
    expect(evenement.session_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  test("exemples de l'accueil : vrais jeans du registre, sans compter dans les études", async ({ page }) => {
    const ecritures = await simulerSupabase(page, { produit: { ...PRODUIT, ean: "5401128708093", name: "Jean" } });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 2, name: "Ce vêtement est-il aussi vert qu'il le dit ?" })).toBeVisible();
    await expect(page.getByText(/fictif|démo/i)).toHaveCount(0);
    await page.getByRole("button", { name: /Levi's/ }).click();
    await expect(page).toHaveURL(/#\/p\/5401128708093$/);
    await expect(page.getByText("Note VeriTrace", { exact: true })).toBeVisible();
    await page.waitForTimeout(500);
    expect(ecritures.filter((e) => e.table === "events")).toEqual([]);
  });

  for (const [largeur, hauteur] of [[320, 568], [375, 667], [390, 844]]) {
    test(`accueil : le bouton Scanner est visible sans défiler (${largeur} × ${hauteur})`, async ({ page }) => {
      await page.setViewportSize({ width: largeur, height: hauteur });
      await simulerSupabase(page);
      await page.goto("/");
      const bouton = (await page.getByRole("button", { name: "Scanner l'article" }).boundingBox())!;
      expect(bouton.y + bouton.height).toBeLessThanOrEqual(hauteur);
    });
  }

  test("code-barres invalide : message d'erreur, on reste sur l'accueil", async ({ page }) => {
    await simulerSupabase(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Saisir le code à la main" }).click();
    await page.getByRole("textbox", { name: "Code-barres", exact: true }).fill("1234567890123");
    await page.getByRole("button", { name: "Valider" }).click();
    await expect(page.getByText("Ce code ne ressemble pas à un code-barres valide")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Code-barres", exact: true })).toHaveAttribute("aria-invalid", "true");
    await expect(page).not.toHaveURL(/#\/p\//);
  });

  test("comprendre la note : barème des lettres, ligne du vêtement mise en avant", async ({ page }) => {
    await simulerSupabase(page);
    await page.goto(`/#/p/${EAN}/details`);
    await expect(page.getByRole("heading", { name: "Comment la lettre est calculée" })).toBeVisible();
    const bareme = page.getByRole("list", { name: "Barème de la note environnement" });
    await expect(bareme.getByRole("listitem")).toHaveCount(5);
    await expect(bareme.getByRole("listitem").filter({ hasText: "Ce vêtement" })).toContainText("Entre 60 et 80 %");
    await expect(page.getByText("arrondie vers la meilleure lettre")).toBeVisible();
  });

  test("alternatives mieux notées", async ({ page }) => {
    await simulerSupabase(page);
    await page.goto(`/#/p/${EAN}/alternatives`);
    await expect(page.getByText(ALTERNATIVE.name).first()).toBeVisible();
    await expect(page.getByText(ALTERNATIVE.brand.name).first()).toBeVisible();
  });

  test("vêtement introuvable : signalement envoyé", async ({ page }) => {
    const ecritures = await simulerSupabase(page, { produit: null });
    await page.goto(`/#/p/${EAN_INCONNU}`);
    await expect(page).toHaveURL(new RegExp(`#/inconnu/${EAN_INCONNU}$`));
    await page.getByLabel("Marque (facultatif)").fill("Marque test");
    await page.getByRole("button", { name: "Signaler cet article" }).click();
    await expect(page.getByText("Merci, c'est envoyé !")).toBeVisible();
    const signalement = await ecritureDans(page, ecritures, "product_reports");
    expect(signalement).toMatchObject({ ean: EAN_INCONNU, brand: "Marque test" });
  });

  test("étiquette recopiée à la main : note calculée tout de suite, ajout envoyé pour vérification", async ({ page }) => {
    const ecritures = await simulerSupabase(page, { produit: null });
    let demande: Record<string, unknown> | null = null;
    await page.route(/supabase\.co\/functions\/v1\/outils/, async (route) => {
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" } });
      demande = route.request().postDataJSON();
      const product = { ...PRODUIT, ean: "L0123456789ab", name: "T-shirt", brand: { ...PRODUIT.brand, name: "Marque test" } };
      return route.fulfill({
        status: 200,
        headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" },
        body: JSON.stringify({ ok: true, code: "L0123456789ab", method: "texte", published: false, product }),
      });
    });
    await page.goto(`/#/ajouter/${EAN_INCONNU}`);
    await expect(page.getByText("sa note est calculée tout de suite")).toBeVisible();
    await page.getByLabel("Marque", { exact: true }).fill("Marque test");
    await page.getByLabel("Nom du vêtement").fill("T-shirt col rond noir");
    await page.getByLabel("Catégorie").selectOption("T-shirt");
    await page.getByLabel("Composition").fill("60 % coton, 40 % polyester");
    await page.getByLabel("Fabriqué en (facultatif)").fill("Maroc");
    await page.getByRole("button", { name: "Calculer la note" }).click();
    await expect(page).toHaveURL(/#\/p\/L0123456789ab$/);
    await expect(page.getByText("Impact élevé")).toBeVisible();
    expect(demande).toMatchObject({ action: "lire_etiquette", text: "60 % coton, 40 % polyester\nMade in Maroc", category: "T-shirt", ean: EAN_INCONNU, brand: "Marque test" });
    expect(demande).not.toHaveProperty("image");
    const ajout = await ecritureDans(page, ecritures, "product_submissions");
    expect(ajout).toMatchObject({ ean: EAN_INCONNU, brand_name: "Marque test", composition: "60 % coton, 40 % polyester" });
  });

  test("étiquette recopiée, calcul impossible : l'ajout part quand même pour vérification", async ({ page }) => {
    const ecritures = await simulerSupabase(page, { produit: null });
    await page.route(/supabase\.co\/functions\/v1\/outils/, (route) =>
      route.fulfill({
        status: 400,
        headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" },
        body: JSON.stringify({ ok: false, error: "matiere_non_prise_en_charge", message: "Matière non prise en charge." }),
      }),
    );
    await page.goto(`/#/ajouter/${EAN_INCONNU}`);
    await page.getByLabel("Marque", { exact: true }).fill("Marque test");
    await page.getByLabel("Nom du vêtement").fill("Veste");
    await page.getByLabel("Catégorie").selectOption("Veste");
    await page.getByLabel("Composition").fill("100 % cuir");
    await page.getByRole("button", { name: "Calculer la note" }).click();
    await expect(page.getByText("Merci, c'est envoyé !")).toBeVisible();
    await ecritureDans(page, ecritures, "product_submissions");
  });

  test("réponse perdue en route : la fiche est redemandée toute seule", async ({ page }) => {
    await simulerSupabase(page);
    let demandes = 0;
    await page.route(/rpc\/get_product$/, async (route) => {
      if (route.request().method() === "POST" && ++demandes === 1) return; // jamais de réponse
      return route.fallback();
    });
    await page.goto(`/#/p/${EAN}`);
    await expect(page.getByText("Note VeriTrace", { exact: true })).toBeVisible({ timeout: 7_000 });
    expect(demandes).toBe(2);
    await expect(page.getByText("Service momentanément indisponible")).toHaveCount(0);
  });

  test("serveur en panne : message clair et bouton Réessayer (sans accuser la connexion)", async ({ page }) => {
    await simulerSupabase(page, { produit: "panne" });
    await page.goto(`/#/p/${EAN}`);
    await expect(page.getByText("Service momentanément indisponible")).toBeVisible();
    await expect(page.getByText("Connexion impossible")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Réessayer" })).toBeVisible();
  });

  test("téléphone hors ligne : message sur la connexion", async ({ page, context }) => {
    await simulerSupabase(page, { produit: "panne" });
    await page.goto("/");
    await context.setOffline(true);
    await page.evaluate((ean) => (window.location.hash = `/p/${ean}`), EAN);
    await expect(page.getByText("Connexion impossible")).toBeVisible();
    await context.setOffline(false);
  });

  test("comprendre la note : les onglets Carbone et Social répondent au doigt", async ({ page }) => {
    await simulerSupabase(page);
    await page.goto(`/#/p/${EAN}/details`);
    const social = page.getByRole("tab", { name: /Social/ });
    await social.click();
    await expect(social).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText(/Engagements sociaux/)).toBeVisible();
    await page.getByRole("tab", { name: /Carbone/ }).click();
    await expect(page.getByRole("tab", { name: /Carbone/ })).toHaveAttribute("aria-selected", "true");
  });
});

test.describe("Pages légales", () => {
  test("confidentialité : formulaire de contact envoyé", async ({ page }) => {
    const ecritures = await simulerSupabase(page);
    await page.goto("/#/confidentialite");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("table")).toContainText("13 mois");

    await page.getByLabel("Sujet").selectOption("Erreur sur un vêtement");
    await page.getByLabel("Message").fill("court");
    await page.getByRole("button", { name: "Envoyer" }).click();
    await expect(page.getByText("Écrivez au moins quelques mots")).toBeVisible();
    expect(ecritures.filter((e) => e.table === "contact_messages")).toHaveLength(0);

    await page.getByLabel("Message").fill("La composition affichée pour ce vêtement est fausse.");
    await page.getByLabel(/Votre e-mail/).fill("test@example.com");
    await page.getByRole("button", { name: "Envoyer" }).click();
    await expect(page.getByText("Message envoyé")).toBeVisible();
    const message = await ecritureDans(page, ecritures, "contact_messages");
    expect(message).toMatchObject({ subject: "Erreur sur un vêtement", reply_email: "test@example.com" });
  });

  for (const depuis of ["/#/mentions-legales", "/#/confidentialite"]) {
    test(`lien « formulaire de contact » depuis ${depuis} : on arrive sur le formulaire`, async ({ page }) => {
      await simulerSupabase(page);
      await page.goto(depuis);
      await page.getByRole("link", { name: "formulaire de contact" }).first().click();
      await expect(page.locator("form#contact")).toBeInViewport();
      await expect(page.locator("#contact-subject")).toBeFocused();
    });
  }

  test("mentions légales : éditeur et hébergeurs", async ({ page }) => {
    await simulerSupabase(page);
    await page.goto("/#/mentions-legales");
    await expect(page.getByText("Bangaly Kanté").first()).toBeVisible();
    await expect(page.getByText(/Vercel, Inc\./)).toBeVisible();
    await expect(page.getByText(/Supabase Pte\. Ltd\./)).toBeVisible();
  });

  test("conditions : la note n'est pas un label", async ({ page }) => {
    await simulerSupabase(page);
    await page.goto("/#/conditions");
    await expect(page.getByText(/label/).first()).toBeVisible();
  });

  test("liens légaux présents sur l'accueil", async ({ page }) => {
    await simulerSupabase(page);
    await page.goto("/");
    for (const nom of ["Confidentialité", "Mentions légales", "Conditions d'utilisation"]) {
      await expect(page.getByRole("link", { name: nom })).toBeVisible();
    }
  });
});
