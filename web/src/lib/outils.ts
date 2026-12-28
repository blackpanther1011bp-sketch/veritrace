import { rememberProduct } from "./api";
import { normalizeGtin, isValidGtin } from "./barcode";
import { serverMessage, t } from "./i18n";
import { compositionSaisie, paysSaisi } from "./saisie";
import { supabase, SUPABASE_KEY, SUPABASE_URL } from "./supabase";
import type { Grade, Passport, Product, PublicWorkshop, SocialCheck, WorkshopStage } from "./types";

/** Erreur expliquée par le serveur (message en français, prêt à afficher). */
export class ServiceError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export async function callOutils<T>(body: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/outils`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ServiceError("reseau", t("server.reseau"));
  }
  let data: { ok?: boolean; error?: string; message?: string } & Record<string, unknown>;
  try {
    data = await res.json();
  } catch {
    throw new ServiceError("serveur", t("server.serveur"));
  }
  if (!res.ok || !data.ok) {
    const code = data.error ?? "serveur";
    // en arabe, message traduit d'après le code ; en français, message du serveur (plus précis)
    throw new ServiceError(code, serverMessage(code, data.message ?? t("common.unexpected")));
  }
  return data as T;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export interface LabelResult {
  product: Product;
  code: string;
  method: "texte" | "ia";
  published: boolean;
}

/**
 * Envoie le texte lu sur la photo (et la photo, gardée pour la vérification) : le serveur en tire la
 * composition et le pays, calcule la note avec Ecobalyse et renvoie la fiche prête à afficher.
 */
export async function readLabel(input: { photo: Blob | null; text: string; category: string; ean: string | null; brand: string }): Promise<LabelResult> {
  const result = await callOutils<LabelResult>({
    action: "lire_etiquette",
    text: input.text.slice(0, 4000),
    // la photo est facultative quand l'étiquette a été recopiée à la main
    image: input.photo ? await blobToDataUrl(input.photo) : undefined,
    category: input.category,
    ean: input.ean,
    brand: input.brand.trim() || null,
    client: "web",
  });
  rememberProduct(result.product);
  return result;
}

export interface PassportForm {
  company: string;
  city: string;
  product_name: string;
  reference: string;
  gtin: string;
  category: string;
  composition: string;
  mass_g: string;
  country_spinning: string;
  country_fabric: string;
  country_dyeing: string;
  country_making: string;
  air_transport_pct: string;
  /** durabilité (facultatif) : prix de vente en euros, modèles au catalogue, type d'entreprise au sens d'Ecobalyse */
  price_eur: string;
  references: string;
  business: string;
  /** contact privé de la marque, pour la vérification par VeriTrace (jamais publié) */
  contact_email: string;
  company_number: string;
  /** qui remplit : la marque, ou un atelier qui fabrique pour une marque cliente (vide : pas encore choisi) */
  filled_by: "marque" | "atelier" | "";
  client_brand: string;
}

/** Atelier saisi dans le formulaire fabricant : privé tant que « public » n'est pas coché. */
export interface WorkshopEntry {
  stage: WorkshopStage;
  name: string;
  public: boolean;
}

/** Passeport créé ; un passeport privé vient avec son lien de gestion (donné une seule fois). */
export async function createPassport(
  form: PassportForm,
  workshops: WorkshopEntry[] = [],
  prive = false,
): Promise<{ passport: Passport; key: string | null }> {
  const filled = workshops.filter((w) => w.name.trim().length > 0).map((w) => ({ ...w, name: w.name.trim() }));
  const r = await callOutils<{ passport: Passport; cle_gestion?: string }>({
    action: "creer_passeport",
    ...form,
    composition: compositionSaisie(form.composition),
    country_spinning: paysSaisi(form.country_spinning),
    country_fabric: paysSaisi(form.country_fabric),
    country_dyeing: paysSaisi(form.country_dyeing),
    country_making: paysSaisi(form.country_making),
    workshops: filled,
    prive,
  });
  return { passport: r.passport, key: r.cle_gestion ?? null };
}

/** L'atelier rend public son passeport privé avec son lien de gestion. */
export async function publishPassport(id: string, key: string): Promise<{ alreadyPublic: boolean; verified: boolean }> {
  const r = await callOutils<{ deja_public?: boolean; verified?: boolean }>({ action: "publier_passeport", id, cle: key });
  return { alreadyPublic: r.deja_public === true, verified: r.verified === true };
}

/** Adresse de la page de gestion d'un passeport privé (à garder par l'atelier, jamais dans le QR code). */
export function passportManageLink(id: string, key: string, origin = window.location.origin): string {
  return `${origin}/#/passeport/${id}/gestion/${key}`;
}

/** Ateliers publics d'un passeport (la règle d'accès de la base ne renvoie jamais les ateliers privés). */
async function fetchPublicWorkshops(id: string): Promise<PublicWorkshop[]> {
  const { data, error } = await supabase.from("passport_workshops").select("stage,name").eq("passport_id", id).eq("is_public", true);
  // table absente ou indisponible : la page du passeport s'affiche quand même, sans noms d'ateliers
  if (error) return [];
  return (data as PublicWorkshop[] | null) ?? [];
}

/** Note sociale de la marque d'un passeport : seulement s'il est vérifié et relié à une marque (sinon null). */
export async function fetchPassportSocial(id: string): Promise<{ grade: Grade | null; checks: SocialCheck[] } | null> {
  const { data, error } = await supabase.rpc("passport_social", { p_id: id });
  // fonction absente ou indisponible : la page du passeport s'affiche quand même, note sociale « non évaluée »
  if (error || !data) return null;
  return data as { grade: Grade | null; checks: SocialCheck[] };
}

export interface SocialProofsForm {
  company: string;
  email: string;
  company_number: string;
  website: string;
  usines_url: string;
  usines_note: string;
  sous_traitance_url: string;
  sous_traitance_note: string;
  salaire_vital_url: string;
  salaire_vital_note: string;
  syndicats_url: string;
  syndicats_note: string;
  accord_url: string;
  accord_note: string;
  /** pour information (0 point) */
  controle_url: string;
  controle_note: string;
  entreprise_url: string;
  entreprise_note: string;
}

/** Preuves sociales d'une marque : gardées en attente jusqu'à leur vérification par l'équipe VeriTrace. */
export async function sendSocialProofs(form: SocialProofsForm): Promise<void> {
  await callOutils<{ id: number }>({ action: "envoyer_preuves_sociales", ...form });
}

/**
 * Passeport par son lien : public ou privé (l'identifiant de 12 caractères fait office de clé), avec ses ateliers
 * publics. Si la fonction n'existe pas encore dans la base, lecture directe (passeports publics seulement).
 */
export async function fetchPassport(id: string): Promise<Passport | null> {
  const { data, error } = await supabase.rpc("passeport_par_lien", { p_id: id });
  if (!error) return (data as Passport | null) ?? null;
  const [direct, workshops] = await Promise.all([supabase.from("passports").select("*").eq("id", id).maybeSingle(), fetchPublicWorkshops(id)]);
  if (direct.error) throw direct.error;
  return direct.data ? { ...(direct.data as Passport), workshops } : null;
}

// ---------------------------------------------------------------------------------------------
// QR codes : GS1 Digital Link et passeports VeriTrace

export type ScannedCode = { kind: "gtin"; gtin: string } | { kind: "passport"; id: string };

/**
 * Interprète un code scanné : code-barres classique, QR code GS1 Digital Link (…/01/<GTIN>…, format des
 * futurs passeports numériques européens) ou QR code d'un passeport VeriTrace. null si inconnu.
 */
export function parseScannedCode(raw: string): ScannedCode | null {
  const value = raw.trim();
  if (/^\d{8,14}$/.test(value)) {
    const gtin = normalizeGtin(value.length === 14 && value.startsWith("0") ? value.slice(1) : value);
    return isValidGtin(gtin) ? { kind: "gtin", gtin } : null;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const passport =
    url.searchParams.get("passeport") ??
    url.hash.match(/#\/passeport\/([0-9a-f]{12})/)?.[1] ??
    url.pathname.match(/^\/passeport\/([0-9a-f]{12})\/?$/)?.[1] ??
    null;
  if (passport && /^[0-9a-f]{12}$/.test(passport)) return { kind: "passport", id: passport };
  const dl = url.pathname.match(/(?:^|\/)01\/(\d{8,14})(?:\/|$)/);
  if (dl) {
    const digits = dl[1].length === 14 && dl[1].startsWith("0") ? dl[1].slice(1) : dl[1];
    const gtin = normalizeGtin(digits);
    if (isValidGtin(gtin)) return { kind: "gtin", gtin };
  }
  return null;
}

/**
 * Adresse encodée dans le QR code du passeport : GS1 Digital Link quand le produit a un code-barres (format des
 * futurs passeports européens ; le site sert aussi l'aperçu de partage sur cette adresse), sinon l'adresse propre.
 */
export function passportLink(p: Pick<Passport, "id" | "gtin">, origin = window.location.origin): string {
  if (p.gtin) return `${origin}/01/${p.gtin.padStart(14, "0")}?passeport=${p.id}`;
  return passportShareLink(p, origin);
}

/** Adresse à partager (WhatsApp, e-mail…) : le site y sert un aperçu (titre, coût, image) puis la page du passeport. */
export function passportShareLink(p: Pick<Passport, "id">, origin = window.location.origin): string {
  return `${origin}/passeport/${p.id}`;
}

/** Données du passeport, structurées comme les champs attendus du passeport numérique européen. */
export function passportJson(p: Passport, link: string) {
  return {
    format: "VeriTrace — aperçu de passeport numérique produit (format provisoire, le format européen officiel n'est pas encore publié)",
    id: p.id,
    url: link,
    product: {
      gtin: p.gtin,
      name: p.product_name,
      reference: p.reference,
      category: p.category,
      fibre_composition: p.composition,
      mass_kg: p.mass_kg,
    },
    manufacturer: { name: p.company, city: p.city },
    // marque qui met le vêtement sur le marché, quand un atelier a rempli le passeport pour elle
    ...(p.client_brand ? { brand: { name: p.client_brand } } : {}),
    supply_chain: {
      spinning: p.country_spinning,
      weaving_knitting: p.country_fabric,
      dyeing_finishing: p.country_dyeing,
      making: p.country_making,
      air_transport_share: p.air_transport_ratio,
    },
    environmental_footprint: {
      method: "Ecobalyse — méthode officielle française de l'affichage environnemental des vêtements",
      methodology: p.methodology,
      environmental_cost_points: p.eco_cost,
      climate_change_kg_co2e: p.climate_kg,
      grade_veritrace: p.env_grade,
      life_cycle_stages: p.stages,
      calculation_url: p.eco_web_url,
      assumptions: p.assumptions,
      data_confidence: p.confidence,
    },
    declared_by_manufacturer: true,
    verified_by_veritrace: p.verified,
    issued_at: p.created_at,
  };
}
