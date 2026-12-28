import type { Page, Request } from "@playwright/test";

// Supabase simulé : fiches de démonstration et enregistrement des écritures envoyées par le site.

export const EAN = "2001000000012";
export const EAN_INCONNU = "3616820052587";

const BRAND = {
  id: "urbanline",
  name: "Urbanline",
  kind: "fast_fashion",
  country: "Espagne",
  social_checks: [
    { criterion: "usines", label: "Liste publique des usines", status: "partiel" },
    { criterion: "sous_traitance", label: "Sous-traitance déclarée", status: "partiel" },
    { criterion: "salaire_vital", label: "Salaire vital", status: "non_demontre" },
    { criterion: "syndicats", label: "Syndicats indépendants dans les usines", status: "non_demontre" },
    { criterion: "accord", label: "Accord contraignant signé avec des syndicats", status: "non_demontre" },
    { criterion: "controle", label: "Contrôle par un organisme volontaire (Fair Wear, Fair Labor Association)", status: "non_demontre" },
    { criterion: "entreprise", label: "Certification B Corp", status: "non_demontre" },
  ],
};

export const PRODUIT = {
  ean: EAN,
  name: "T-shirt col rond",
  category: "T-shirt",
  origin_country: "Bangladesh",
  composition: "60 % coton, 40 % polyester",
  transport: "Bateau",
  carbon_grade: "D",
  env_grade: "D",
  social_grade: "E",
  global_grade: "D",
  carbon_breakdown: [
    { label: "Matière première", level: "moyen", share: 22, detail: "Production des fibres : 22 % du coût environnemental" },
    { label: "Fabrication", level: "fort", share: 38, detail: "Filature, tissage ou tricot, confection, accessoires : 38 % du coût environnemental" },
    { label: "Teinture et finitions", level: "moyen", share: 27, detail: "Teinture, impression et apprêts : 27 % du coût environnemental" },
    { label: "Transport", level: "faible", share: 5, detail: "Transports entre les étapes et distribution : 5 % du coût environnemental" },
    { label: "Utilisation et fin de vie", level: "faible", share: 8, detail: "Lavages, séchage, repassage, fin de vie : 8 % du coût environnemental" },
  ],
  is_sample: false,
  data_source: "registre",
  confidence: null,
  source_ref: null,
  source_date: null,
  eco_cost: 1265.8,
  climate_kg: 7.34,
  eco_web_url: null,
  assumptions: [],
  methodology: null,
  scored_at: null,
  brand: BRAND,
};

export const ALTERNATIVE = {
  ...PRODUIT,
  ean: "2005000000010",
  name: "T-shirt col V",
  global_grade: "B",
  env_grade: "B",
  carbon_grade: "B",
  social_grade: "B",
  eco_cost: 612.4,
  brand: { ...BRAND, id: "pulse", name: "Pulse & Co", kind: "responsable" },
};

export interface Ecriture {
  table: string;
  body: Record<string, unknown>;
}

interface Options {
  /** Réponse de get_product : la fiche, null (introuvable) ou « panne » (erreur serveur). */
  produit?: Record<string, unknown> | null | "panne";
  /** Réponse déjà donnée à la question de première ouverture ; null = visiteur qui n'a pas encore répondu. */
  accord?: "oui" | "non" | null;
}

/** Intercepte tous les appels à Supabase ; renvoie la liste des écritures (insert) faites par la page. */
export async function simulerSupabase(page: Page, options: Options = {}): Promise<Ecriture[]> {
  const ecritures: Ecriture[] = [];
  const produit = options.produit === undefined ? PRODUIT : options.produit;
  const accord = options.accord === undefined ? "oui" : options.accord;
  if (accord) {
    await page.addInitScript((c) => {
      if (!localStorage.getItem("vt_accord")) localStorage.setItem("vt_accord", JSON.stringify({ v: 1, choix: c, le: "2026-12-27" }));
    }, accord);
  }
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" };

  await page.route(/supabase\.co\//, async (route) => {
    const req: Request = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const json = (status: number, body: unknown) =>
      route.fulfill({ status, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify(body) });

    if (url.pathname.endsWith("/rpc/get_product")) {
      if (produit === "panne") return json(500, { message: "panne simulée" });
      const ean = (req.postDataJSON() as { p_ean?: string })?.p_ean;
      if (ean === ALTERNATIVE.ean) return json(200, ALTERNATIVE);
      return json(200, produit);
    }
    if (url.pathname.endsWith("/rpc/get_alternatives_json")) return json(200, [ALTERNATIVE]);
    const table = url.pathname.match(/\/rest\/v1\/([a-z_]+)$/)?.[1];
    if (table && req.method() === "POST") {
      const body = req.postDataJSON();
      for (const row of Array.isArray(body) ? body : [body]) ecritures.push({ table, body: row });
      return route.fulfill({ status: 201, headers: cors, body: "" });
    }
    return json(404, { message: "non simulé" });
  });
  return ecritures;
}

/** Attend qu'une écriture dans `table` ait été envoyée et la renvoie. */
export async function ecritureDans(page: Page, ecritures: Ecriture[], table: string): Promise<Record<string, unknown>> {
  for (let i = 0; i < 50; i++) {
    const e = ecritures.find((x) => x.table === table);
    if (e) return e.body;
    await page.waitForTimeout(100);
  }
  throw new Error(`Aucune écriture dans « ${table} » (reçues : ${ecritures.map((e) => e.table).join(", ") || "aucune"})`);
}

/** Vêtement du registre dont la marque a une note sociale sourcée (méthode v2, 16 décembre 2026 : 2,5 sur 5 → C). */
export const PRODUIT_SOCIAL_SOURCE = {
  ...PRODUIT,
  ean: "4255623498406",
  name: "Chaussettes",
  env_grade: "C",
  carbon_grade: "C",
  social_grade: "C",
  global_grade: "C",
  brand: {
    id: "registre-4",
    name: "ARMEDANGELS",
    kind: "non_classee",
    country: "",
    social_checks: [
      {
        "criterion": "usines",
        "label": "Liste publique des usines",
        "status": "partiel",
        "counts": true,
        "points": 0.5,
        "detail": "Le rapport d'impact 2025 nomme les fabricants de rang 1 et leurs sous-traitants par pays, sans adresse, maison mère ni effectifs ; Fair Wear indique 97 % des sites publiés sur son portail de transparence.",
        "source_url": "https://impactreport25.armedangels.com/?p=12",
        "source_title": "ARMEDANGELS Impact Report 2025 – Traceability & Transparency",
        "source_period": "2025",
        "checked_at": "2026-12-16"
      },
      {
        "criterion": "sous_traitance",
        "label": "Sous-traitance déclarée",
        "status": "oui",
        "counts": true,
        "points": 1,
        "detail": "Fair Wear confirme une politique contre la sous-traitance non autorisée (indicateur 1.5) ; le rapport d'impact 2025 liste nommément les sous-traitants, dont des sites de lavage, teinture et broderie.",
        "source_url": "https://api.fairwear.org/wp-content/uploads/2025/12/ARMEDANGELS-Performance-Check-2024.pdf",
        "source_title": "Fair Wear – Brand Performance Check ARMEDANGELS 2024 (publié avril 2025)",
        "source_period": "2025-04",
        "checked_at": "2026-12-16"
      },
      {
        "criterion": "salaire_vital",
        "label": "Salaire vital",
        "status": "partiel",
        "counts": true,
        "points": 0.5,
        "detail": "Engagement public et projet pilote salaire vital ; comparaison usine par usine aux repères (WageIndicator, Türk-İş) sans montants de salaires publiés ; actions datées T1 2026.",
        "source_url": "https://impactreport25.armedangels.com/social-impact/",
        "source_title": "ARMEDANGELS Impact Report 2025 – Social Impact",
        "source_period": "2025",
        "checked_at": "2026-12-16"
      },
      {
        "criterion": "syndicats",
        "label": "Syndicats indépendants dans les usines",
        "status": "partiel",
        "counts": true,
        "points": 0.5,
        "detail": "Politique de diligence raisonnable publique et cartographie des risques liberté syndicale (Fair Wear) ; plainte possible via la ligne Fair Wear (2 plaintes en 2025). Aucune part d'usines couvertes par syndicat/CCT publiée.",
        "source_url": "https://impactreport25.armedangels.com/social-impact/",
        "source_title": "ARMEDANGELS Impact Report 2025 – Social Impact",
        "source_period": "2025",
        "checked_at": "2026-12-16"
      },
      {
        "criterion": "accord",
        "label": "Accord contraignant signé avec des syndicats",
        "status": "non_demontre",
        "counts": true,
        "points": 0,
        "detail": "ARMEDANGELS n'apparaît pas dans la liste complète des signataires de l'International Accord (liste au 9 décembre 2026).",
        "source_url": "https://docs.google.com/spreadsheets/d/1TXqPmhwfFuhupTm2DqKfF_TsAq14FztTMPIxTwVTgx4/edit",
        "source_title": "International Accord – liste complète des signataires (Google Sheet liée depuis internationalaccord.org/signatories)",
        "source_period": "2026-12-09",
        "checked_at": "2026-12-16"
      },
      {
        "criterion": "controle",
        "label": "Contrôle par un organisme volontaire (Fair Wear, Fair Labor Association)",
        "status": "oui",
        "counts": false,
        "points": 0,
        "detail": "Membre de Fair Wear ; dernière évaluation publiée en 2026.",
        "source_url": "https://www.fairwear.org/brands/armedangels/",
        "source_title": "Fair Wear – fiche de la marque ARMEDANGELS",
        "source_period": "2026-09",
        "checked_at": "2026-11-05"
      },
      {
        "criterion": "entreprise",
        "label": "Certification B Corp",
        "status": "non_demontre",
        "counts": false,
        "points": 0,
        "detail": "Aucune certification B Corp trouvée dans l'annuaire de B Lab.",
        "source_url": "https://www.bcorporation.net/en-us/find-a-b-corp/",
        "source_title": "B Lab – annuaire des B Corp",
        "source_period": null,
        "checked_at": "2026-11-05"
      }
    ],
  },
};

/** Vêtement du registre dont la marque n'a aucune preuve sociale : note sociale non évaluée. */
export const PRODUIT_SOCIAL_NON_EVALUE = {
  ...PRODUIT,
  ean: "3616820052587",
  social_grade: null,
  global_grade: "D",
  brand: { id: "registre-71", name: "KIABI", kind: "non_classee", country: "", social_checks: [] },
};
