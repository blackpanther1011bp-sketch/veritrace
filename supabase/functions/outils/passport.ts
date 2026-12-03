// Passeport numérique d'un vêtement, créé par son fabricant : contrôle de la saisie, requête Ecobalyse
// et détail des étapes du cycle de vie. Aucune dépendance ni API propre à Deno (testé avec Node).

import { buildQuery, type BuiltQuery, type Country, DraftError, type DraftInput, mapCountry, parseComposition } from "./core.ts";
import { ecoProductOfCategory, LabelError, readLabelText } from "./label.ts";

/** Étapes de la chaîne pour lesquelles le fabricant peut nommer un atelier. */
export const WORKSHOP_STAGES = ["filature", "tissage", "teinture", "confection"] as const;
export type WorkshopStage = (typeof WORKSHOP_STAGES)[number];

/** Type d'entreprise au sens d'Ecobalyse (durabilité non physique : incitation à la réparation). */
export const BUSINESS_TYPES = ["small-business", "large-business-with-services", "large-business-without-services"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

/** Atelier déclaré par le fabricant : privé par défaut (vu seulement par VeriTrace pour la vérification). */
export interface Workshop {
  stage: WorkshopStage;
  name: string;
  is_public: boolean;
}

export interface PassportInput {
  company: string;
  city: string | null;
  product_name: string;
  reference: string | null;
  gtin: string | null;
  category: string;
  /** composition telle que saisie (affichée sur le passeport) */
  composition: string;
  /** même composition en français, comprise par le calcul (saisie en espagnol, allemand… traduite) */
  composition_eco: string;
  mass_kg: number;
  country_spinning: Country | null;
  country_fabric: Country | null;
  country_dyeing: Country | null;
  country_making: Country;
  air_transport_ratio: number | null;
  /** Durabilité non physique (Ecobalyse) : facultatifs ; sans eux, la valeur la plus défavorable s'applique. */
  price_eur: number | null;
  references: number | null;
  business: BusinessType | null;
  workshops: Workshop[];
  /** Contact privé de la marque, pour la vérification (jamais publié) */
  contact_email: string;
  company_number: string | null;
  /** Marque cliente quand un atelier remplit le passeport pour elle (company est alors l'atelier) */
  client_brand: string | null;
  /** Passeport privé : visible seulement par son lien, jamais au scan, jusqu'à sa publication */
  prive: boolean;
}

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t.length === 0 ? null : t.slice(0, max);
};

/** Clé de contrôle GS1 d'un GTIN (8, 12, 13 ou 14 chiffres). */
export function isValidGtin(code: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)) return false;
  const d = code.split("").map(Number);
  const check = d.pop()!;
  const sum = d.reverse().reduce((s, v, i) => s + v * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

function country(v: unknown, label: string, required = false): Country | null {
  const t = text(v, 40);
  if (!t) {
    if (required) throw new LabelError("pays", `Indiquez le pays de ${label}.`);
    return null;
  }
  try {
    return mapCountry(t);
  } catch (e) {
    if (e instanceof DraftError) throw new LabelError("pays", `Pays de ${label} non reconnu : « ${t} ».`);
    throw e;
  }
}

/**
 * Ateliers facultatifs, un par étape au plus. Un nom vide est ignoré ; « public » doit valoir true pour être
 * publié (tout autre valeur, ou son absence, garde le nom privé).
 */
export function validateWorkshops(v: unknown): Workshop[] {
  if (!Array.isArray(v)) return [];
  const out: Workshop[] = [];
  for (const item of v.slice(0, 8)) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const stage = WORKSHOP_STAGES.find((s) => s === o.stage);
    const name = text(o.name, 120);
    if (!stage || !name || out.some((w) => w.stage === stage)) continue;
    if (name.length < 2) throw new LabelError("atelier", "Le nom d'un atelier doit faire au moins 2 caractères.");
    out.push({ stage, name, is_public: o.public === true });
  }
  return out;
}

/**
 * Composition comprise par le calcul. Saisie en français ou en anglais : telle quelle. Dans une autre langue
 * (« 100 % algodón », « 95 % Bio-Baumwolle, 5 % Elasthan », « 100 % cotone ») : traduite avec le vocabulaire des
 * étiquettes (label.ts, une dizaine de langues). Sinon : message d'erreur du calcul (matière inconnue, total ≠ 100 %).
 */
export function compositionForEcobalyse(composition: string): string {
  try {
    parseComposition(composition);
    return composition;
  } catch (e) {
    if (!(e instanceof DraftError)) throw e;
    try {
      const translated = readLabelText(composition).composition;
      parseComposition(translated);
      return translated;
    } catch {
      throw new LabelError("composition", e.message);
    }
  }
}

/** Vérifie la saisie du formulaire fabricant ; message clair en cas d'erreur. */
export function validatePassport(body: Record<string, unknown>): PassportInput {
  const company = text(body.company, 120);
  if (!company || company.length < 2) throw new LabelError("entreprise", "Indiquez le nom de l'entreprise.");
  const product_name = text(body.product_name, 120);
  if (!product_name || product_name.length < 2) throw new LabelError("produit", "Indiquez le nom du produit.");
  const gtinRaw = text(body.gtin, 20)?.replace(/\D/g, "") ?? null;
  const gtin = gtinRaw ? (gtinRaw.length === 12 ? "0" + gtinRaw : gtinRaw) : null;
  if (gtin && !isValidGtin(gtin)) throw new LabelError("gtin", "Code-barres (GTIN) invalide : vérifiez les chiffres.");
  const category = text(body.category, 40) ?? "";
  ecoProductOfCategory(category);
  const composition = text(body.composition, 300);
  if (!composition) throw new LabelError("composition", "Indiquez la composition (ex. « 100 % coton »).");
  const composition_eco = compositionForEcobalyse(composition);
  const massG = Number(String(body.mass_g ?? "").replace(",", "."));
  if (!Number.isFinite(massG) || massG < 10 || massG > 5000) {
    throw new LabelError("poids", "Indiquez le poids du vêtement en grammes (entre 10 et 5 000 g).");
  }
  let air: number | null = null;
  if (body.air_transport_pct !== null && body.air_transport_pct !== undefined && String(body.air_transport_pct).trim() !== "") {
    const pct = Number(String(body.air_transport_pct).replace(",", "."));
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) throw new LabelError("avion", "La part de transport en avion va de 0 à 100 %.");
    air = Math.round(pct) / 100;
  }
  // Durabilité non physique : prix de vente, nombre de modèles au catalogue, type d'entreprise (bornes d'Ecobalyse)
  let price_eur: number | null = null;
  const filled = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";
  if (filled(body.price_eur)) {
    const v = Number(String(body.price_eur).replace(",", ".").replace(/\s|€/g, ""));
    if (!Number.isFinite(v) || v < 1 || v > 1000) throw new LabelError("prix", "Le prix de vente va de 1 à 1 000 €.");
    price_eur = Math.round(v * 100) / 100;
  }
  let references: number | null = null;
  if (filled(body.references)) {
    const v = Number(String(body.references).replace(/\s/g, ""));
    if (!Number.isInteger(v) || v < 1 || v > 999999) throw new LabelError("references", "Le nombre de modèles au catalogue va de 1 à 999 999.");
    references = v;
  }
  // Contact privé pour la vérification : e-mail obligatoire, numéro d'entreprise (SIREN, ICE…) facultatif
  const contact_email = text(body.contact_email, 254)?.toLowerCase() ?? null;
  if (!contact_email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact_email)) {
    throw new LabelError("email", "Indiquez un e-mail de contact valide : VeriTrace l'utilise pour vérifier votre passeport.");
  }
  const company_number = text(body.company_number, 40);
  if (company_number && !/^[\p{L}\p{N}][\p{L}\p{N} .\-\/]{1,39}$/u.test(company_number)) {
    throw new LabelError("numero_entreprise", "Numéro d'entreprise invalide : chiffres et lettres seulement (ex. SIREN ou ICE).");
  }
  // Passeport rempli par un atelier pour une marque cliente
  const byWorkshop = body.filled_by === "atelier";
  const client_brand = byWorkshop ? text(body.client_brand, 120) : null;
  if (byWorkshop && (!client_brand || client_brand.length < 2)) {
    throw new LabelError("marque_cliente", "Indiquez la marque cliente pour laquelle votre atelier fabrique ce vêtement.");
  }
  const businessRaw = text(body.business, 40);
  const business = businessRaw ? BUSINESS_TYPES.find((b) => b === businessRaw) ?? null : null;
  if (businessRaw && !business) throw new LabelError("type_entreprise", "Type d'entreprise inconnu : choisissez-en un dans la liste.");
  return {
    company,
    city: text(body.city, 80),
    product_name,
    reference: text(body.reference, 80),
    gtin,
    category,
    composition,
    composition_eco,
    mass_kg: Math.round(massG) / 1000,
    country_spinning: country(body.country_spinning, "filature"),
    country_fabric: country(body.country_fabric, "tissage ou tricotage"),
    country_dyeing: country(body.country_dyeing, "teinture"),
    country_making: country(body.country_making, "confection", true)!,
    air_transport_ratio: air,
    price_eur,
    references,
    business,
    workshops: validateWorkshops(body.workshops),
    contact_email,
    company_number,
    client_brand,
    prive: body.prive === true,
  };
}

/** Requête Ecobalyse du passeport (données du fabricant : fiabilité haute si tout est renseigné). */
export function passportQuery(p: PassportInput): BuiltQuery {
  const draft: DraftInput = {
    ean: p.gtin ?? "0000000000000",
    brand_id: "fabricant",
    name: p.product_name,
    category: p.category,
    composition: p.composition_eco,
    social_grade: "C",
    data_source: "marque",
    mass_kg: p.mass_kg,
    country_fabric: p.country_fabric?.code ?? null,
    country_dyeing: p.country_dyeing?.code ?? null,
    country_making: p.country_making.code,
    air_transport_ratio: p.air_transport_ratio,
    price_eur: p.price_eur,
  };
  const built = buildQuery(draft, { eco_business: p.business, eco_references: p.references });
  if (p.composition_eco !== p.composition) built.notes.unshift(`composition comprise comme : ${p.composition_eco}`);
  if (p.country_spinning) built.query.countrySpinning = p.country_spinning.code;
  else built.notes.push("pays de filature inconnu : valeur par défaut Ecobalyse");
  // Sans ces informations, Ecobalyse retient la durabilité la plus basse (grande entreprise sans réparation)
  if (!p.business) built.notes.push("type d'entreprise non renseigné : valeur par défaut Ecobalyse (grande entreprise sans service de réparation)");
  if (p.price_eur === null) built.notes.push("prix de vente non renseigné : valeur par défaut Ecobalyse");
  if (p.references === null) built.notes.push("nombre de modèles au catalogue non renseigné : valeur par défaut Ecobalyse");
  return built;
}

export interface Stage {
  label: string;
  ecs: number;
  cch: number;
}

const num = (v: unknown, k: "ecs" | "cch") => {
  const x = (v as Record<string, unknown> | undefined)?.[k];
  return typeof x === "number" && Number.isFinite(x) ? x : 0;
};

/** Étapes du cycle de vie (coût environnemental et climat), transports regroupés à part. */
export function stagesFromLifeCycle(lifeCycle: unknown): Stage[] {
  if (!Array.isArray(lifeCycle)) throw new Error("Réponse Ecobalyse sans cycle de vie détaillé");
  const out: Stage[] = [];
  let tEcs = 0;
  let tCch = 0;
  for (const stage of lifeCycle as Record<string, unknown>[]) {
    const label = String(stage.label ?? "").trim();
    if (!label) continue;
    out.push({ label, ecs: Math.round(num(stage.impacts, "ecs") * 10) / 10, cch: Math.round(num(stage.impacts, "cch") * 1000) / 1000 });
    const t = (stage.transport as Record<string, unknown> | undefined)?.impacts;
    tEcs += num(t, "ecs");
    tCch += num(t, "cch");
  }
  if (tEcs > 0 || tCch > 0) out.push({ label: "Transports (toutes étapes)", ecs: Math.round(tEcs * 10) / 10, cch: Math.round(tCch * 1000) / 1000 });
  return out;
}

/** Identifiant public d'un passeport (12 caractères hexadécimaux). */
export function passportId(random: Uint8Array): string {
  return [...random.slice(0, 6)].map((b) => b.toString(16).padStart(2, "0")).join("");
}


/** Lien de gestion d'un passeport privé : 32 caractères hexadécimaux, donnés une seule fois à l'atelier. */
export function managementKey(random: Uint8Array): string {
  return [...random.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const MANAGEMENT_KEY = /^[0-9a-f]{32}$/;

/** Empreinte SHA-256 (hexadécimal) du lien de gestion : seule cette empreinte est enregistrée. */
export async function managementKeyHash(key: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
