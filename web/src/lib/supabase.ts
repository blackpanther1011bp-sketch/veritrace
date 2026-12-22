import { PostgrestClient } from "@supabase/postgrest-js";
import { avecRelance, DELAIS, estLecture } from "./relance";

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error("Configuration Supabase manquante (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY).");
}

// Pas de comptes utilisateurs dans le MVP : seul le client de base de données (léger) est utilisé,
// ce qui garde l'app rapide à charger. La sécurité repose sur les règles RLS de la base.
/** Délai maximal d'un appel à la base : sur un réseau de magasin faible, l'écran « Réessayer » plutôt qu'une attente sans fin. */
export const REQUEST_TIMEOUT_MS = 12_000;

/** Demande et corps de la réponse reçus en entier : une réponse coupée en route compte comme perdue. */
async function fetchWhole(input: RequestInfo | URL, init: RequestInit): Promise<Response> {
  const r = await fetch(input, init);
  const body = await r.arrayBuffer();
  return new Response(body.byteLength > 0 ? body : null, { status: r.status, statusText: r.statusText, headers: r.headers });
}

export const timedFetch: typeof fetch = (input, init = {}) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (!init.signal && estLecture(url, init.method)) {
    return avecRelance((signal) => fetchWhole(input, { ...init, signal }), { ...DELAIS, limite: REQUEST_TIMEOUT_MS }, () => navigator.onLine);
  }
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = init.signal && "any" in AbortSignal ? AbortSignal.any([init.signal, timeout]) : (init.signal ?? timeout);
  return fetch(input, { ...init, signal });
};

export const supabase = new PostgrestClient(`${SUPABASE_URL}/rest/v1`, {
  headers: { apikey: SUPABASE_KEY },
  fetch: timedFetch,
});
