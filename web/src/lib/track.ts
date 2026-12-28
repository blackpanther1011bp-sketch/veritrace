import { accord, surAccord } from "./accord";
import { supabase, SUPABASE_KEY, SUPABASE_URL } from "./supabase";
import { estExemple } from "./exemples";
import type { Grade } from "./types";

export type EventName =
  | "scan"
  | "product_view"
  | "not_found"
  | "details_view"
  | "alternatives_view"
  | "premium_view"
  | "premium_start"
  | "report_sent"
  | "exit_after_bad_grade"
  | "contribution_start"
  | "contribution_sent"
  | "label_start"
  | "label_read"
  | "label_failed"
  | "passport_created"
  | "passport_view"
  | "ar3d_view"
  | "ar3d_place"
  | "label_live_start"
  | "label_live_read"
  | "compare_view"
  | "ar_card_open"
  /** lien vers une boutique ouvert depuis un vêtement (migration 035) */
  | "shop_click";

let memorySession: string | null = null;

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  // repli pour les navigateurs anciens
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16),
  );
}

export function sessionId(): string {
  try {
    let id = sessionStorage.getItem("vt_session");
    if (!id) {
      id = newId();
      sessionStorage.setItem("vt_session", id);
    }
    return id;
  } catch {
    memorySession ??= newId();
    return memorySession;
  }
}

interface EventData {
  ean?: string;
  grade?: Grade;
}

// Seuls les visiteurs qui ont donné leur accord sont comptés : l'événement le dit (colonne accord, migration 034).
function payload(event: EventName, data: EventData) {
  return { session_id: sessionId(), event, ean: data.ean ?? null, grade: data.grade ?? null, accord: true };
}

// Avant la réponse, les événements attendent en mémoire : envoyés si le visiteur accepte, oubliés s'il refuse ou s'il
// ferme la page.
const EN_ATTENTE_MAX = 50;
let enAttente: [EventName, EventData][] = [];
surAccord(() => {
  const lignes = enAttente;
  enAttente = [];
  if (accord() === "oui") for (const [event, data] of lignes) envoyer(event, data);
});

/** Enregistre un événement d'usage sans bloquer l'interface, si le visiteur a donné son accord. */
export function track(event: EventName, data: EventData = {}): void {
  if (estExemple(data.ean)) return;
  const choix = accord();
  if (choix === "oui") envoyer(event, data);
  else if (choix === null && enAttente.length < EN_ATTENTE_MAX) enAttente.push([event, data]);
}

function envoyer(event: EventName, data: EventData): void {
  supabase
    .from("events")
    .insert(payload(event, data))
    .then(({ error }) => {
      if (error) console.warn("Événement non enregistré", error.message);
    });
}

/** Variante utilisée quand la page se ferme : la requête survit à la fermeture. */
export function trackOnExit(event: EventName, data: EventData = {}): void {
  if (estExemple(data.ean) || accord() !== "oui") return;
  try {
    fetch(`${SUPABASE_URL}/rest/v1/events`, {
      method: "POST",
      keepalive: true,
      headers: {
        apikey: SUPABASE_KEY,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(payload(event, data)),
    }).catch(() => undefined);
  } catch {
    // rien à faire : la mesure d'abandon est non critique
  }
}
