// Fonction « outils » : services appelés directement par les apps (web et Flutter).
//
//  - lire_etiquette : photo et/ou texte de l'étiquette cousue d'un vêtement → composition, pays → note
//    Ecobalyse. Le texte lu sur le téléphone est essayé d'abord (gratuit) ; l'IA de vision prend le relais.
//    Avec un code-barres, le résultat est gardé en attente de vérification (publication automatique
//    désactivée par défaut, réglage etiquette_publication_auto).
//  - creer_passeport : formulaire d'un fabricant ou d'un atelier → coût environnemental officiel → passeport numérique
//    public, ou privé (visible seulement par son lien, avec un lien de gestion pour le publier plus tard).
//  - envoyer_preuves_sociales : liens vers les preuves sociales d'une marque, gardés en attente de vérification.
//  - envoyer_avis : réponses d'une marque testeuse au questionnaire du pilote (privées, lues par l'équipe).
//  - envoyer_avis_atelier : réponses d'un atelier testeur au questionnaire du pilote (privées, lues par l'équipe).
//  - publier_passeport : un atelier rend public son passeport privé avec son lien de gestion.
//  - equipe : page Équipe du site (passeports et preuves à vérifier, tableau des études anonymes), protégée par le
//    code EQUIPE_CODE.
//
// Secrets : ECOBALYSE_TOKEN (déjà utilisé par ecobalyse-score) ; ANTHROPIC_API_KEY facultatif (sans elle, seule la
// lecture de texte faite sur l'appareil est utilisée : gratuite, c'est le fonctionnement par défaut).
// EQUIPE_CODE : code de la page Équipe (16 caractères au moins ; sans lui, la page reste fermée).
// RESEND_API_KEY et EQUIPE_EMAIL, facultatifs : alerte par e-mail à chaque passeport, dépôt de preuves sociales ou avis.
// Réglages (table app_settings) : quotas journaliers, publication automatique des étiquettes.
// Appelée sans compte utilisateur (verify_jwt désactivé) : quotas par jour et par connexion contre les abus.

import postgres from "npm:postgres@3.4.5";
import { buildQuery, type BuiltQuery, scoreResponse, SCORING_VERSION, type Thresholds } from "./core.ts";
import {
  AI_PROMPT,
  AI_TOOL,
  type AiReading,
  checkComposition,
  ecoProductOfCategory,
  fromAiReading,
  type LabelReading,
  LabelError,
  readLabelText,
} from "./label.ts";
import { isValidGtin, MANAGEMENT_KEY, managementKey, managementKeyHash, passportId, passportQuery, stagesFromLifeCycle, validatePassport } from "./passport.ts";
import { alertText, etudesParams, MIN_CODE_LENGTH, motif, sameCode, socialChoice, validateSocial } from "./equipe.ts";
import { validateAvis } from "./avis.ts";
import { validateAvisAtelier } from "./avis_atelier.ts";
import { clientIp, ipQuotaKey, ipSource } from "./reseau.ts";
import { reportError, reportWarning } from "./suivi.ts";

// Adresses modifiables pour les tests locaux uniquement (faux serveurs)
const ECOBALYSE = Deno.env.get("ECOBALYSE_API_URL") ?? "https://ecobalyse.beta.gouv.fr/api";
const AI_URL = Deno.env.get("ANTHROPIC_API_URL") ?? "https://api.anthropic.com";
const AI_MODEL = Deno.env.get("LABEL_AI_MODEL") ?? "claude-haiku-5-5";
const MAX_IMAGE_B64 = 4_000_000;

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 3, idle_timeout: 20 });

// En-têtes CORS de base (sans l'origine : ajoutée par withCors seulement pour les origines autorisées).
const CORS = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Sites autorisés à appeler la fonction depuis un navigateur : le site VeriTrace, ses préversions Vercel et le dev local.
// Une app native (Flutter) n'envoie pas d'en-tête Origin : le CORS ne s'applique pas à elle, elle passe.
const ORIGIN_OK = /^https:\/\/veritrace[a-z0-9-]*\.vercel\.app$/;
const ORIGIN_DEV = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
function originAllowed(origin: string): boolean {
  return ORIGIN_OK.test(origin) || ORIGIN_DEV.test(origin) || origin === Deno.env.get("SITE_URL");
}
/** Ajoute l'en-tête d'origine CORS à la réponse, seulement si l'origine est connue (sinon le navigateur bloque). */
function withCors(req: Request, res: Response): Response {
  const origin = req.headers.get("origin");
  if (origin && originAllowed(origin)) res.headers.set("Access-Control-Allow-Origin", origin);
  res.headers.append("Vary", "Origin");
  return res;
}

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });

// ---------------------------------------------------------------------------------------------
// Réglages, quotas

async function settings(): Promise<Record<string, unknown>> {
  const rows = await sql`select key, value from public.app_settings`;
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

const limit = (s: Record<string, unknown>, key: string, fallback: number) => {
  const v = Number(s[key]);
  return Number.isFinite(v) && v >= 0 ? v : fallback;
};

async function takeQuota(bucket: string, max: number): Promise<boolean> {
  const [r] = await sql`select public.take_quota(${bucket}, ${max}) as ok`;
  return r.ok === true;
}

// Clé secrète de l'empreinte : sans elle, on ne peut pas retrouver une adresse en essayant toutes les adresses IP
let pepperKey: Promise<CryptoKey> | null = null;
const pepper = () =>
  pepperKey ??= crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(Deno.env.get("QUOTA_PEPPER") ?? Deno.env.get("SUPABASE_DB_URL") ?? ""),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

/** Empreinte de la connexion (HMAC secret), renouvelée chaque jour : aucune adresse IP n'est stockée. */
async function clientBucket(req: Request, kind: string): Promise<string> {
  const ip = ipQuotaKey(clientIp(req.headers));
  const data = new TextEncoder().encode(`${ip}|${new Date().toISOString().slice(0, 10)}`);
  const hash = new Uint8Array(await crypto.subtle.sign("HMAC", await pepper(), data));
  return `${kind}:${[...hash.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

// ---------------------------------------------------------------------------------------------
// Ecobalyse

let apiVersion: string | null | undefined;
async function ecobalyseVersion(): Promise<string | null> {
  if (apiVersion !== undefined) return apiVersion;
  try {
    const doc = await (await fetch(ECOBALYSE, { signal: AbortSignal.timeout(8_000) })).json();
    apiVersion = typeof doc?.info?.version === "string" ? doc.info.version : null;
  } catch {
    apiVersion = null;
  }
  return apiVersion ?? null;
}

async function thresholds(product: string): Promise<{ ecs: Thresholds; cch: Thresholds }> {
  const rows = await sql`select metric, a_max, b_max, c_max, d_max from public.grade_thresholds where eco_product = ${product}`;
  const pick = (metric: string) => {
    const r = rows.find((x) => x.metric === metric);
    return r ? { a_max: Number(r.a_max), b_max: Number(r.b_max), c_max: Number(r.c_max), d_max: Number(r.d_max) } : null;
  };
  const ecs = pick("ecs");
  const cch = pick("cch");
  if (!ecs || !cch) throw new LabelError("categorie", "Ce type de vêtement n'est pas encore calibré : choisissez-en un autre.");
  return { ecs, cch };
}

const UNAVAILABLE = "Le calcul officiel (Ecobalyse) ne répond pas pour le moment : réessayez dans un instant.";

async function ecobalyseDetailed(query: Record<string, unknown>): Promise<Record<string, unknown>> {
  const token = Deno.env.get("ECOBALYSE_TOKEN")?.trim();
  if (!token) {
    console.error("Secret ECOBALYSE_TOKEN manquant");
    throw new LabelError("ecobalyse_indisponible", UNAVAILABLE);
  }
  let res: Response;
  try {
    res = await fetch(`${ECOBALYSE}/textile/simulator/detailed`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(query),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    console.error("Ecobalyse injoignable :", e);
    throw new LabelError("ecobalyse_indisponible", UNAVAILABLE);
  }
  const text = await res.text();
  if (!res.ok) {
    console.error(`Ecobalyse HTTP ${res.status} :`, text.slice(0, 400));
    throw new LabelError("ecobalyse_indisponible", UNAVAILABLE);
  }
  const body = JSON.parse(text) as Record<string, unknown>;
  const ecs = (body.impacts as Record<string, unknown> | undefined)?.ecs;
  if (typeof ecs !== "number" || !(ecs > 0)) {
    console.error("Ecobalyse : impacts vides (jeton ECOBALYSE_TOKEN non reconnu ?)");
    throw new LabelError("ecobalyse_indisponible", UNAVAILABLE);
  }
  return body;
}

// ---------------------------------------------------------------------------------------------
// IA de vision

async function aiRead(image: string, mediaType: string): Promise<AiReading> {
  const key = Deno.env.get("ANTHROPIC_API_KEY")?.trim();
  if (!key) {
    // Sans clé IA (cas par défaut), seule la lecture de texte sur l'appareil est disponible
    throw new LabelError("illisible", "Aucun texte lisible sur la photo : reprenez-la de plus près, bien à plat et sans reflet.");
  }
  let res: Response;
  try {
    res = await fetch(`${AI_URL}/v1/messages`, {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: AI_MODEL,
        max_tokens: 1024,
        tools: [AI_TOOL],
        tool_choice: { type: "tool", name: AI_TOOL.name },
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: mediaType, data: image } },
              { type: "text", text: AI_PROMPT },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(45_000),
    });
  } catch (e) {
    console.error("IA injoignable :", e);
    throw new LabelError("ia_indisponible", "La lecture automatique ne répond pas : réessayez dans un instant.");
  }
  const text = await res.text();
  if (!res.ok) {
    console.error(`IA HTTP ${res.status} :`, text.slice(0, 400));
    if (res.status === 401 || res.status === 403) console.error("Clé ANTHROPIC_API_KEY refusée ou sans crédit");
    throw new LabelError("ia_indisponible", "La lecture automatique est indisponible pour le moment : réessayez plus tard.");
  }
  const data = JSON.parse(text) as { content?: { type: string; name?: string; input?: unknown }[] };
  const block = data.content?.find((b) => b.type === "tool_use" && b.name === AI_TOOL.name);
  if (!block || typeof block.input !== "object" || block.input === null) {
    throw new LabelError("illisible", "Étiquette illisible : reprenez la photo de plus près, bien à plat et sans reflet.");
  }
  return block.input as AiReading;
}

// ---------------------------------------------------------------------------------------------
// Lecture d'étiquette

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

function decodeImage(raw: unknown): { b64: string; type: string } | null {
  if (typeof raw !== "string" || raw.length === 0) return null;
  const m = raw.match(/^data:(image\/(?:jpeg|png|webp));base64,(.*)$/s);
  const b64 = (m ? m[2] : raw).replace(/\s/g, "");
  const type = m ? m[1] : "image/jpeg";
  if (b64.length > MAX_IMAGE_B64) throw new LabelError("image", "Photo trop lourde : réessayez (l'app la réduit automatiquement).");
  if (!/^[A-Za-z0-9+/]+=*$/.test(b64)) throw new LabelError("image", "Photo illisible : réessayez.");
  return { b64, type };
}

async function storePhoto(id: string, image: { b64: string; type: string }): Promise<string | null> {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  const path = `lectures/${id}.${image.type === "image/png" ? "png" : image.type === "image/webp" ? "webp" : "jpg"}`;
  try {
    const bytes = Uint8Array.from(atob(image.b64), (c) => c.charCodeAt(0));
    const res = await fetch(`${url}/storage/v1/object/etiquettes/${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, apikey: key, "Content-Type": image.type, "x-upsert": "false" },
      body: bytes,
      signal: AbortSignal.timeout(15_000),
    });
    return res.ok ? path : null;
  } catch {
    return null;
  }
}

async function readLabel(body: Record<string, unknown>, req: Request): Promise<Response> {
  const category = str(body.category, 40) ?? "";
  const ecoProduct = ecoProductOfCategory(category);
  const image = decodeImage(body.image);
  const text = str(body.text, 4000);
  if (!image && !text) throw new LabelError("image", "Ajoutez la photo de l'étiquette.");
  const eanRaw = str(body.ean, 20)?.replace(/\D/g, "") ?? null;
  const ean = eanRaw && isValidGtin(eanRaw) ? (eanRaw.length === 12 ? "0" + eanRaw : eanRaw) : null;
  let brand = str(body.brand, 80);

  const conf = await settings();
  if (!(await takeQuota(await clientBucket(req, "etiquette"), limit(conf, "etiquette_par_appareil_par_jour", 40)))) {
    throw new LabelError("quota", "Vous avez atteint le nombre de lectures du jour : réessayez demain.");
  }
  // Plafond global : protège le calcul Ecobalyse et la base même si le quota par appareil était contourné
  if (!(await takeQuota("etiquettes", limit(conf, "etiquettes_par_jour", 2000)))) {
    throw new LabelError("quota", "Le service a atteint sa limite de lectures pour aujourd'hui : réessayez demain.");
  }

  // 1. Texte lu sur l'appareil (gratuit : navigateur ou téléphone) ;
  // 2. IA de vision si le texte ne suffit pas, seulement si une clé IA est configurée (facultatif)
  let reading: LabelReading | null = null;
  let method: "texte" | "ia" = "texte";
  let rawText = text ?? "";
  let textError: unknown = null;
  if (text) {
    try {
      reading = readLabelText(text);
    } catch (e) {
      if (!(e instanceof LabelError)) throw e;
      textError = e;
    }
  }
  const aiConfigured = Boolean(Deno.env.get("ANTHROPIC_API_KEY")?.trim());
  if (!reading && image && (aiConfigured || !textError)) {
    if (!(await takeQuota("etiquette_ia", limit(conf, "etiquette_ia_par_jour", 300)))) {
      throw new LabelError("quota", "La lecture automatique a atteint sa limite du jour : réessayez demain.");
    }
    const ai = await aiRead(image.b64, image.type);
    const r = fromAiReading(ai);
    reading = r;
    brand = brand ?? r.brand;
    method = "ia";
    rawText = String(ai.raw_text ?? "");
  }
  if (!reading) throw textError ?? new LabelError("illisible", "Étiquette illisible : reprenez la photo.");
  checkComposition(reading.composition);

  const built: BuiltQuery = buildQuery({
    ean: ean ?? "0000000000000",
    brand_id: "etiquette",
    name: category,
    category,
    composition: reading.composition,
    social_grade: "C",
    data_source: "etiquette",
    country_making: reading.country?.code ?? null,
    eco_product: ecoProduct,
  });
  const response = await ecobalyseDetailed(built.query);
  const score = scoreResponse(built, response, await thresholds(built.product));
  const version = await ecobalyseVersion();
  const notes = [
    method === "ia" ? `composition lue par IA (${AI_MODEL}) sur la photo de l'étiquette` : "composition lue sur le téléphone (reconnaissance de texte)",
    ...reading.notes,
    ...built.notes,
  ];

  // Une lecture d'étiquette n'est rattachée au code-barres (visible par tous) que si la publication automatique
  // est explicitement activée ; sinon elle reste visible par son auteur seul (code L…) jusqu'à validation.
  const publish = conf.etiquette_publication_auto === true;
  const [row] = await sql`
    insert into public.label_readings (
      ean, brand_name, name, category, eco_product, composition, country_making, method, model, extracted,
      confidence, eco_cost, climate_kg, env_grade, carbon_grade, carbon_breakdown, eco_web_url, assumptions, methodology
    ) values (
      ${publish ? ean : null}, ${brand}, ${category}, ${category}, ${built.product}, ${reading.composition},
      ${reading.country?.label ?? null}, ${method}, ${method === "ia" ? AI_MODEL : null},
      ${sql.json({ raw_text: rawText.slice(0, 500), ean_saisi: ean, client: str(body.client, 20) })},
      ${built.confidence}, ${score.ecoCost}, ${score.climateKg}, ${score.envGrade}, ${score.carbonGrade},
      ${sql.json(score.breakdown as unknown as postgres.JSONValue)}, ${score.webUrl}, ${sql.json(notes)},
      ${`Ecobalyse${version ? ` (API ${version})` : ""} · ${SCORING_VERSION} · étiquette lue (${method})`}
    )
    returning id, code`;
  if (image) {
    const path = await storePhoto(row.id, image);
    if (path) await sql`update public.label_readings set photo_path = ${path} where id = ${row.id}`;
  }
  const [{ p }] = await sql`select public.label_product_json(${row.code}) as p`;
  return reply(200, { ok: true, code: row.code, method, published: Boolean(publish && ean), product: p });
}

// ---------------------------------------------------------------------------------------------
// Passeport numérique

async function createPassport(body: Record<string, unknown>, req: Request): Promise<Response> {
  const input = validatePassport(body);
  const conf = await settings();
  if (!(await takeQuota(await clientBucket(req, "passeport"), limit(conf, "passeports_par_appareil_par_jour", 10))) || !(await takeQuota("passeports", limit(conf, "passeports_par_jour", 200)))) {
    throw new LabelError("quota", "Nombre maximal de passeports atteint pour aujourd'hui : réessayez demain.");
  }
  const built = passportQuery(input);
  const response = await ecobalyseDetailed(built.query);
  const score = scoreResponse(built, response, await thresholds(built.product));
  const stages = stagesFromLifeCycle(response.lifeCycle);
  // coefficient de durabilité retenu par Ecobalyse (0,67 : fast fashion ; 1,45 : marque la plus vertueuse)
  if (typeof response.durability === "number" && Number.isFinite(response.durability)) {
    built.notes.push(`coefficient de durabilité Ecobalyse : ${String(Math.round(response.durability * 100) / 100).replace(".", ",")} (de 0,67 à 1,45)`);
  }
  const version = await ecobalyseVersion();
  const id = passportId(crypto.getRandomValues(new Uint8Array(6)));
  // passeport privé : lien de gestion donné une seule fois à l'atelier (la base n'en garde que l'empreinte)
  const key = input.prive ? managementKey(crypto.getRandomValues(new Uint8Array(16))) : null;
  const keyHash = key ? await managementKeyHash(key) : null;
  // passeport, ateliers et contact enregistrés ensemble (ateliers privés et contact : tables non lisibles par le public)
  const row = await sql.begin(async (tx) => {
    const [created] = await tx`
    insert into public.passports (
      id, gtin, company, city, product_name, reference, category, eco_product, composition, mass_kg,
      country_spinning, country_fabric, country_dyeing, country_making, air_transport_ratio,
      eco_query, eco_cost, climate_kg, env_grade, carbon_grade, carbon_breakdown, stages, eco_web_url,
      assumptions, confidence, methodology, client_brand, prive
    ) values (
      ${id}, ${input.gtin}, ${input.company}, ${input.city}, ${input.product_name}, ${input.reference}, ${input.category},
      ${built.product}, ${input.composition}, ${input.mass_kg},
      ${input.country_spinning?.label ?? null}, ${input.country_fabric?.label ?? null}, ${input.country_dyeing?.label ?? null},
      ${input.country_making.label}, ${input.air_transport_ratio},
      ${sql.json(built.query as postgres.JSONValue)}, ${score.ecoCost}, ${score.climateKg}, ${score.envGrade}, ${score.carbonGrade},
      ${sql.json(score.breakdown as unknown as postgres.JSONValue)}, ${sql.json(stages as unknown as postgres.JSONValue)}, ${score.webUrl},
      ${sql.json(built.notes)}, ${built.confidence}, ${`Ecobalyse${version ? ` (API ${version})` : ""} · ${SCORING_VERSION}`},
      ${input.client_brand}, ${input.prive}
    )
    returning *`;
    for (const w of input.workshops) {
      await tx`
        insert into public.passport_workshops (passport_id, stage, name, is_public)
        values (${id}, ${w.stage}, ${w.name}, ${w.is_public})`;
    }
    // contact de la marque : table privée, lue seulement par l'équipe VeriTrace pour la vérification
    await tx`
      insert into public.passport_contacts (passport_id, email, company_number, cle_gestion_hash)
      values (${id}, ${input.contact_email}, ${input.company_number}, ${keyHash})`;
    return created;
  });
  const who = input.client_brand ? `${input.company} pour ${input.client_brand}` : input.company;
  await alertTeam("passeport", `${who} – ${input.product_name}${input.prive ? " (privé)" : ""}`);
  // la réponse ne renvoie que les ateliers publics, comme la page publique du passeport
  const publicWorkshops = input.workshops.filter((w) => w.is_public).map(({ stage, name }) => ({ stage, name }));
  return reply(200, { ok: true, id, passport: { ...row, workshops: publicWorkshops }, ...(key ? { cle_gestion: key } : {}) });
}

/** Publication d'un passeport privé par l'atelier, avec son lien de gestion (20 essais faux par jour et par connexion). */
async function publishPassport(body: Record<string, unknown>, req: Request): Promise<Response> {
  const id = typeof body.id === "string" && /^[0-9a-f]{12}$/.test(body.id) ? body.id : null;
  const key = typeof body.cle === "string" && MANAGEMENT_KEY.test(body.cle) ? body.cle : null;
  const bucket = await clientBucket(req, "gestion_echec");
  if ((await failures(bucket)) >= 20) {
    throw new LabelError("quota", "Trop d'essais aujourd'hui : réessayez demain ou écrivez à l'équipe VeriTrace.");
  }
  if (id && key) {
    const rows = await sql`
      update public.passports p set prive = false
        from public.passport_contacts c
       where c.passport_id = p.id and p.id = ${id} and p.prive and c.cle_gestion_hash = ${await managementKeyHash(key)}
      returning p.id, p.verified, p.gtin`;
    if (rows.length === 1) {
      await alertTeam("passeport", `passeport ${id} rendu public par l'atelier`);
      return reply(200, { ok: true, verified: rows[0].verified, gtin: rows[0].gtin });
    }
    const [r] = await sql`
      select p.prive, c.cle_gestion_hash = ${await managementKeyHash(key)} as bonne_cle
        from public.passports p left join public.passport_contacts c on c.passport_id = p.id
       where p.id = ${id}`;
    if (r && !r.prive && r.bonne_cle) return reply(200, { ok: true, deja_public: true });
  }
  await takeQuota(bucket, 20);
  throw new LabelError("lien_gestion", "Lien de gestion invalide : vérifiez qu'il est complet, ou écrivez à l'équipe VeriTrace.");
}

// ---------------------------------------------------------------------------------------------
// Alertes de l'équipe (facultatives : secrets RESEND_API_KEY et EQUIPE_EMAIL)

const SITE = Deno.env.get("SITE_URL") ?? "https://veritrace-wine.vercel.app";

async function alertTeam(kind: "passeport" | "social" | "avis", name: string): Promise<void> {
  const key = Deno.env.get("RESEND_API_KEY")?.trim();
  const to = Deno.env.get("EQUIPE_EMAIL")?.trim();
  if (!key || !to) return;
  const { subject, text } = alertText(kind, name, SITE);
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ from: Deno.env.get("EQUIPE_EMAIL_FROM") ?? "VeriTrace <onboarding@resend.dev>", to: [to], subject, text }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) await reportWarning(`Alerte e-mail refusée (HTTP ${res.status})`, "outils");
  } catch {
    // l'alerte est un confort : le passeport ou le dépôt est enregistré quand même
    await reportWarning("Alerte e-mail impossible", "outils");
  }
}

// ---------------------------------------------------------------------------------------------
// Preuves sociales envoyées par une marque (espace fabricants)

async function sendSocialProofs(body: Record<string, unknown>, req: Request): Promise<Response> {
  const input = validateSocial(body);
  if (!(await takeQuota(await clientBucket(req, "social"), 5)) || !(await takeQuota("preuves_sociales", 100))) {
    throw new LabelError("quota", "Nombre maximal d'envois atteint pour aujourd'hui : réessayez demain.");
  }
  const [row] = await sql`
    insert into public.social_submissions (
      company, email, company_number, website, usines_url, usines_note, sous_traitance_url, sous_traitance_note,
      salaire_vital_url, salaire_vital_note, syndicats_url, syndicats_note, accord_url, accord_note,
      controle_url, controle_note, entreprise_url, entreprise_note
    ) values (
      ${input.company}, ${input.email}, ${input.company_number}, ${input.website}, ${input.usines_url}, ${input.usines_note},
      ${input.sous_traitance_url}, ${input.sous_traitance_note}, ${input.salaire_vital_url}, ${input.salaire_vital_note},
      ${input.syndicats_url}, ${input.syndicats_note}, ${input.accord_url}, ${input.accord_note},
      ${input.controle_url}, ${input.controle_note}, ${input.entreprise_url}, ${input.entreprise_note}
    )
    returning id`;
  await alertTeam("social", input.company);
  return reply(200, { ok: true, id: Number(row.id) });
}

// ---------------------------------------------------------------------------------------------
// Questionnaire des marques testeuses (pilote de l'espace fabricants)

async function sendAvis(body: Record<string, unknown>, req: Request): Promise<Response> {
  const a = validateAvis(body);
  if (!(await takeQuota(await clientBucket(req, "avis"), 3)) || !(await takeQuota("avis_marques", 100))) {
    throw new LabelError("quota", "Nombre maximal d'envois atteint pour aujourd'hui : réessayez demain.");
  }
  const [row] = await sql`
    insert into public.avis_marques (
      company, role, email, references_saison, affichage, teste, note_juste, note_remarque, temps_formulaire,
      infos_manquantes, ateliers_prives, ateliers_condition, blocages, payer, prix_mensuel, fonctions, fonction_autre,
      recommander, recommander_pourquoi, citation, avis
    ) values (
      ${a.company}, ${a.role}, ${a.email}, ${a.references_saison}, ${a.affichage}, ${a.teste}::text[], ${a.note_juste},
      ${a.note_remarque}, ${a.temps_formulaire}, ${a.infos_manquantes}::text[], ${a.ateliers_prives}, ${a.ateliers_condition},
      ${a.blocages}, ${a.payer}, ${a.prix_mensuel}, ${a.fonctions}::text[], ${a.fonction_autre}, ${a.recommander},
      ${a.recommander_pourquoi}, ${a.citation}, ${a.avis}
    )
    returning id`;
  await alertTeam("avis", a.company);
  return reply(200, { ok: true, id: Number(row.id) });
}

// Questionnaire des ateliers testeurs (pilote de l'espace fabricants)

async function sendAvisAtelier(body: Record<string, unknown>, req: Request): Promise<Response> {
  const a = validateAvisAtelier(body);
  if (!(await takeQuota(await clientBucket(req, "avis"), 3)) || !(await takeQuota("avis_ateliers", 100))) {
    throw new LabelError("quota", "Nombre maximal d'envois atteint pour aujourd'hui : réessayez demain.");
  }
  const [row] = await sql`
    insert into public.avis_ateliers (
      atelier, ville, email, pays_clients, demandes, donnees_demandees, teste, correspond, manque, certifications,
      certification_autre, modeles_an, payer, prix_mensuel, citation, avis
    ) values (
      ${a.atelier}, ${a.ville}, ${a.email}, ${a.pays_clients}::text[], ${a.demandes}, ${a.donnees_demandees}::text[], ${a.teste},
      ${a.correspond}, ${a.manque}, ${a.certifications}::text[], ${a.certification_autre}, ${a.modeles_an}, ${a.payer},
      ${a.prix_mensuel}, ${a.citation}, ${a.avis}
    )
    returning id`;
  await alertTeam("avis", `atelier ${a.atelier}`);
  return reply(200, { ok: true, id: Number(row.id) });
}

// ---------------------------------------------------------------------------------------------
// Page Équipe : passeports et preuves sociales à vérifier. Accès par le code EQUIPE_CODE (10 essais faux par jour
// et par connexion, 50 au total) ; les décisions passent par les fonctions SQL de l'équipe (migrations 023, 024).

const MAX_FAILS_PER_DEVICE = 10;
const MAX_FAILS_TOTAL = 50;

async function failures(bucket: string): Promise<number> {
  const [r] = await sql`select coalesce((select n from public.usage_counters where day = current_date and bucket = ${bucket}), 0) as n`;
  return Number(r.n);
}

async function teamList(): Promise<Response> {
  const passeports = await sql`
    select q.id, q.cree_le, q.marque, q.produit, q.code_barres, q.contact, q.numero_entreprise, q.bloquants, q.a_controler, q.page,
           p.city as ville, p.category as categorie, p.composition, p.mass_kg, p.env_grade as note, p.country_making as confection,
           p.client_brand as marque_cliente, p.prive,
           p.country_spinning as filature, p.country_fabric as tissage, p.country_dyeing as teinture,
           (select coalesce(jsonb_agg(jsonb_build_object('etape', w.stage, 'nom', w.name, 'public', w.is_public)), '[]'::jsonb)
              from public.passport_workshops w where w.passport_id = q.id) as ateliers,
           (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.controles_passeport(q.id) x) as controles,
           -- marque à laquelle la vérification reliera le passeport (sa note sociale s'affichera dessus)
           m.name as marque_reliee, public.maker_social(m.id) ->> 'grade' as note_sociale,
           (m.id is null or public.meme_marque(m.name, q.marque)) as marque_coherente
      from public.passeports_a_verifier q
      join public.passports p on p.id = q.id
      left join public.maker_brands m on m.id = public.marque_du_contact(q.contact, q.numero_entreprise)`;
  const preuves = await sql`
    select q.id::int as id, q.recu_le, q.marque, q.contact, q.numero_entreprise, q.site, q.a_controler,
           q.usines_url, s.usines_note, s.sous_traitance_url, s.sous_traitance_note, s.salaire_vital_url, s.salaire_vital_note,
           s.syndicats_url, s.syndicats_note, s.accord_url, s.accord_note,
           q.controle_url, s.controle_note, q.entreprise_url, s.entreprise_note,
           (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.controles_preuves_sociales(q.id) x) as controles
      from public.preuves_sociales_a_verifier q
      join public.social_submissions s on s.id = q.id`;
  const decisions = await sql`
    select * from (
      (select 'passeport' as type, r.passport_id as id, p.company as marque, p.product_name as produit, r.decision, r.motif, r.decided_at
         from public.passport_reviews r join public.passports p on p.id = r.passport_id
        order by r.decided_at desc limit 15)
      union all
      (select 'social', s.id::text, s.company, null, case s.statut when 'validee' then 'verifie' else 'refuse' end, s.motif, s.decided_at
         from public.social_submissions s where s.statut <> 'en_attente'
        order by s.decided_at desc limit 15)
    ) d order by decided_at desc limit 20`;
  // avis des marques testeuses : les 50 derniers (e-mail visible par l'équipe seulement)
  const avis = await sql`
    select id::int as id, created_at as recu_le, company as marque, role as fonction, email as contact, references_saison, affichage,
           teste, note_juste, note_remarque, temps_formulaire, infos_manquantes, ateliers_prives, ateliers_condition, blocages,
           payer, prix_mensuel, fonctions, fonction_autre, recommander, recommander_pourquoi, citation, avis
      from public.avis_marques
     order by created_at desc
     limit 50`;
  // avis des ateliers testeurs : les 50 derniers
  const avis_ateliers = await sql`
    select id::int as id, created_at as recu_le, atelier, ville, email as contact, pays_clients, demandes, donnees_demandees,
           teste, correspond, manque, certifications, certification_autre, modeles_an, payer, prix_mensuel, citation, avis
      from public.avis_ateliers
     order by created_at desc
     limit 50`;
  // passeports privés (vérifiés ou non) : l'équipe peut les rendre publics à la demande de l'atelier
  const prives = await sql`
    select p.id, p.created_at as cree_le, p.company as atelier, p.client_brand as marque_cliente, p.product_name as produit,
           p.verified as verifie, c.email as contact
      from public.passports p
      left join public.passport_contacts c on c.passport_id = p.id
     where p.prive
     order by p.created_at desc
     limit 50`;
  return reply(200, { ok: true, passeports, preuves, decisions, avis, avis_ateliers, prives });
}

async function team(body: Record<string, unknown>, req: Request): Promise<Response> {
  const expected = Deno.env.get("EQUIPE_CODE") ?? "";
  if (expected.length < MIN_CODE_LENGTH) {
    return reply(503, { ok: false, error: "equipe_fermee", message: `Espace équipe fermé : créez le secret EQUIPE_CODE (${MIN_CODE_LENGTH} caractères au moins) dans Supabase.` });
  }
  const device = await clientBucket(req, "equipe_echec");
  if ((await failures(device)) >= MAX_FAILS_PER_DEVICE || (await failures("equipe_echec")) >= MAX_FAILS_TOTAL) {
    return reply(429, { ok: false, error: "quota", message: "Trop d'essais de code aujourd'hui : réessayez demain." });
  }
  if (!(await sameCode(body.code, expected))) {
    await takeQuota(device, MAX_FAILS_PER_DEVICE);
    await takeQuota("equipe_echec", MAX_FAILS_TOTAL);
    return reply(401, { ok: false, error: "code", message: "Code de l'équipe incorrect." });
  }
  const id = typeof body.id === "string" ? body.id : "";
  const socialId = Number.isInteger(body.id) ? Number(body.id) : 0;
  try {
    switch (body.op) {
      case "liste":
        return await teamList();
      case "etudes": {
        // tableau des études anonymes (migration 029) : agrégats seulement, aucun identifiant de visite
        const p = etudesParams(body);
        const [r] = await sql`select public.etudes_tableau(${p.jours}::int, ${p.demo}::boolean) as t`;
        return reply(200, { ok: true, etudes: r.t });
      }
      case "verifier": {
        const [r] = await sql`select public.verifier_passeport(${id}::text, ${motif(body.motif)}::text, ${body.forcer === true}::boolean) as m`;
        return reply(200, { ok: true, message: r.m });
      }
      case "refuser": {
        const [r] = await sql`select public.refuser_passeport(${id}::text, ${motif(body.motif)}::text) as m`;
        return reply(200, { ok: true, message: r.m });
      }
      case "publier": {
        const [r] = await sql`select public.publier_passeport(${id}::text) as m`;
        return reply(200, { ok: true, message: r.m });
      }
      case "justificatifs": {
        const [r] = await sql`select public.demande_justificatifs(${id}::text) as m`;
        return reply(200, { ok: true, message: r.m });
      }
      case "valider_social": {
        const [r] = await sql`select public.valider_preuves_sociales(
          p_id => ${socialId}::bigint, p_usines => ${socialChoice(body.usines)}::text,
          p_sous_traitance => ${socialChoice(body.sous_traitance)}::text, p_salaire_vital => ${socialChoice(body.salaire_vital)}::text,
          p_syndicats => ${socialChoice(body.syndicats)}::text, p_accord => ${socialChoice(body.accord)}::text,
          p_controle => ${socialChoice(body.controle)}::text, p_entreprise => ${socialChoice(body.entreprise)}::text,
          p_motif => ${motif(body.motif)}::text) as m`;
        return reply(200, { ok: true, message: r.m });
      }
      case "refuser_social": {
        const [r] = await sql`select public.refuser_preuves_sociales(${socialId}::bigint, ${motif(body.motif)}::text) as m`;
        return reply(200, { ok: true, message: r.m });
      }
      default:
        return reply(400, { ok: false, error: "action", message: "Opération inconnue." });
    }
  } catch (e) {
    // refus expliqué par la base (point bloquant, motif manquant…) : message destiné à l'équipe
    if ((e as { code?: string })?.code === "P0001") return reply(422, { ok: false, error: "refus", message: (e as Error).message });
    throw e;
  }
}

// ---------------------------------------------------------------------------------------------

/** Diagnostic des quotas : d'où vient l'adresse retenue et son empreinte tronquée (jamais l'adresse elle-même).
 *  Deux appels depuis deux connexions différentes doivent donner deux empreintes différentes. */
async function quotaCheck(req: Request) {
  const bucket = await clientBucket(req, "etat");
  return reply(200, {
    ok: true,
    ip_source: ipSource(req.headers),
    xff_valeurs: (req.headers.get("x-forwarded-for") ?? "").split(",").filter((v) => v.trim()).length,
    empreinte: bucket.slice(-6),
  });
}

// Enveloppe : ajoute l'en-tête CORS d'origine (seulement pour une origine autorisée) à chaque réponse.
Deno.serve((req) => handle(req).then((res) => withCors(req, res)));

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method === "GET" && new URL(req.url).searchParams.get("action") === "etat") return await quotaCheck(req);
  if (req.method !== "POST") return reply(405, { ok: false, error: "methode", message: "Méthode non autorisée." });
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply(400, { ok: false, error: "requete", message: "Requête illisible." });
  }
  try {
    switch (body?.action) {
      case "lire_etiquette":
        return await readLabel(body, req);
      case "creer_passeport":
        return await createPassport(body, req);
      case "envoyer_preuves_sociales":
        return await sendSocialProofs(body, req);
      case "envoyer_avis":
        return await sendAvis(body, req);
      case "envoyer_avis_atelier":
        return await sendAvisAtelier(body, req);
      case "publier_passeport":
        return await publishPassport(body, req);
      case "equipe":
        return await team(body, req);
      case "etat":
        return await quotaCheck(req);
      case "diagnostic_sentry": {
        // Vérification du suivi des erreurs : réservée à l'équipe (code EQUIPE_CODE). Pour le public, l'action
        // n'existe pas (404), pour ne pas offrir un moyen de générer des incidents Sentry à volonté.
        const expected = Deno.env.get("EQUIPE_CODE") ?? "";
        if (expected.length < MIN_CODE_LENGTH || !(await sameCode(body.code, expected))) {
          return reply(404, { ok: false, error: "action", message: "Action inconnue." });
        }
        if (!(await takeQuota("diagnostic_sentry", 3))) return reply(429, { ok: false, error: "quota" });
        throw new Error("Test Sentry VeriTrace : vérification de l'installation (serveur)");
      }
      default:
        return reply(400, { ok: false, error: "action", message: "Action inconnue." });
    }
  } catch (e) {
    if (e instanceof LabelError) {
      const status = e.code === "quota" ? 429 : e.code.endsWith("indisponible") ? 503 : 422;
      // service externe indisponible (Ecobalyse, IA) : à surveiller ; les erreurs de saisie ne sont pas envoyées
      if (status === 503) await reportWarning(`Service indisponible : ${e.code}`, "outils");
      return reply(status, { ok: false, error: e.code, message: e.message });
    }
    console.error("Erreur inattendue :", e);
    await reportError(e, "outils");
    return reply(500, { ok: false, error: "erreur", message: "Erreur inattendue : réessayez dans un instant." });
  }
}
