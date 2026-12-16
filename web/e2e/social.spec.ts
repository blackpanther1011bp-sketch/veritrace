import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import { EAN, PRODUIT_SOCIAL_NON_EVALUE, PRODUIT_SOCIAL_SOURCE, simulerSupabase } from "./supabase";

// Note sociale sourcée, méthode v2 (docs/methode-note-sociale.md) : cinq critères notés avec leur source, ou « non évaluée ».

const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

test.describe("Note sociale sourcée", () => {
  test("marque évaluée : critères, sources cliquables et dates", async ({ page }) => {
    await simulerSupabase(page, { produit: PRODUIT_SOCIAL_SOURCE });
    await page.goto(`/#/p/${PRODUIT_SOCIAL_SOURCE.ean}/details?onglet=social`);
    const liste = page.getByRole("list", { name: "Critères de la note sociale et leurs sources" });
    await expect(liste.getByRole("listitem")).toHaveCount(5);
    await expect(liste).toContainText("Liste publique des usines");
    await expect(liste).toContainText("Accord contraignant signé avec des syndicats");
    await expect(liste).toContainText("Non démontré");
    await expect(liste).toContainText("0,5 point sur 1");
    await expect(liste).toContainText("vérifié le 16 décembre 2026");
    const lien = liste.getByRole("link", { name: "ARMEDANGELS Impact Report 2025 – Traceability & Transparency" });
    await expect(lien).toHaveAttribute("href", "https://impactreport25.armedangels.com/?p=12");
    await expect(lien).toHaveAttribute("target", "_blank");
    await expect(page.getByText("Note sociale VeriTrace : 2,5 sur 5", { exact: false })).toBeVisible();
    // contrôle volontaire et B Corp : affichés à part, sans point
    const info = page.getByRole("region", { name: /Affiché pour information, hors calcul/ });
    await expect(info.getByRole("listitem")).toHaveCount(2);
    await expect(info).toContainText("Certification B Corp");
    await expect(info.getByRole("link", { name: "Fair Wear – fiche de la marque ARMEDANGELS" })).toHaveAttribute("href", "https://www.fairwear.org/brands/armedangels/");

    // Accessibilité de l'onglet avec ses sources
    await page.evaluate(axeSource);
    const violations = await page.evaluate(async () => {
      const axe = (window as unknown as { axe: { run: (ctx: Document, opts: unknown) => Promise<{ violations: { id: string }[] }> } }).axe;
      const res = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
      return res.violations.map((v) => v.id);
    });
    expect(violations).toEqual([]);
  });

  test("marque évaluée : la fiche résume la note sociale", async ({ page }) => {
    await simulerSupabase(page, { produit: PRODUIT_SOCIAL_SOURCE });
    await page.goto(`/#/p/${PRODUIT_SOCIAL_SOURCE.ean}`);
    await expect(page.getByText("Total : 2,5 sur 5 · sources publiques")).toBeVisible();
    await expect(page.getByText("Note environnement seule")).toHaveCount(0);
  });

  test("marque sans preuve : non évaluée, note environnement seule", async ({ page }) => {
    await simulerSupabase(page, { produit: PRODUIT_SOCIAL_NON_EVALUE });
    await page.goto(`/#/p/${PRODUIT_SOCIAL_NON_EVALUE.ean}`);
    await expect(page.getByText("Note environnement seule : note sociale non évaluée.")).toBeVisible();
    await expect(page.getByText("Non évaluée : aucune source publique vérifiable")).toBeVisible();

    await page.goto(`/#/p/${PRODUIT_SOCIAL_NON_EVALUE.ean}/details?onglet=social`);
    await expect(page.getByText("Note sociale non évaluée : aucune source publique vérifiable pour cette marque.", { exact: false })).toBeVisible();
    await expect(page.getByRole("list", { name: "Critères de la note sociale et leurs sources" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Une preuve manque ? Écrivez-nous." })).toHaveAttribute("href", "#/confidentialite?contact=1");
  });

  test("exemple fictif : les cinq critères et le même barème, sans source", async ({ page }) => {
    await simulerSupabase(page);
    await page.goto(`/#/p/${EAN}/details?onglet=social`);
    const liste = page.getByRole("list", { name: "Critères de la note sociale et leurs sources" });
    await expect(liste.getByRole("listitem")).toHaveCount(5);
    await expect(liste).toContainText("Liste publique des usines");
    await expect(liste).toContainText("Salaire vital");
    await expect(liste.getByRole("link")).toHaveCount(0);
    await expect(page.getByRole("region", { name: /Affiché pour information, hors calcul/ })).toContainText("Certification B Corp");
    await expect(page.getByText("(total : 1 sur 5)", { exact: false })).toBeVisible();
  });

  test("autre langue : critères traduits, points au format de la langue", async ({ page }) => {
    await simulerSupabase(page, { produit: PRODUIT_SOCIAL_SOURCE });
    await page.addInitScript(() => localStorage.setItem("vt_lang", "en"));
    await page.goto(`/#/p/${PRODUIT_SOCIAL_SOURCE.ean}/details?onglet=social`);
    const liste = page.getByRole("list", { name: "Social rating criteria and their sources" });
    await expect(liste).toContainText("Living wage");
    await expect(liste).toContainText("0.5 of 1 point");
    await expect(page.getByText("VeriTrace social rating: 2.5 out of 5", { exact: false })).toBeVisible();
  });
});
