import { t } from "./i18n";
import type { Grade } from "./types";

export interface HistoryEntry {
  ean: string;
  name: string | null;
  brand: string | null;
  grade: Grade | null;
  at: number;
}

const HISTORY_KEY = "vt_history";
const PREMIUM_KEY = "vt_premium_demo";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // stockage indisponible (navigation privée) : l'app fonctionne sans
  }
}

export function getHistory(): HistoryEntry[] {
  const list = read<HistoryEntry[]>(HISTORY_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function addToHistory(entry: Omit<HistoryEntry, "at">): void {
  const list = getHistory().filter((e) => e.ean !== entry.ean);
  list.unshift({ ...entry, at: Date.now() });
  write(HISTORY_KEY, list.slice(0, 8));
}

export function isPremium(): boolean {
  return read<boolean>(PREMIUM_KEY, false) === true;
}

export function setPremium(value: boolean): void {
  write(PREMIUM_KEY, value);
}

export function resetDemo(): void {
  try {
    localStorage.removeItem(HISTORY_KEY);
    localStorage.removeItem(PREMIUM_KEY);
  } catch {
    // ignoré
  }
}

export function timeAgo(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60000);
  if (minutes < 1) return t("time.now");
  if (minutes < 60) return t("time.minutes", { n: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t("time.hours", { n: hours });
  const days = Math.round(hours / 24);
  return days === 1 ? t("time.yesterday") : t("time.days", { n: days });
}

/** Vêtement gardé par le visiteur, sur son appareil seulement : la fiche est relue dans la base à chaque ouverture. */
const GARDES_KEY = "vt_gardes";
const GARDES_MAX = 30;

export function getGardes(): string[] {
  const liste = read<unknown>(GARDES_KEY, []);
  return Array.isArray(liste) ? liste.filter((e): e is string => typeof e === "string") : [];
}

/** Garde ou retire un vêtement ; renvoie la nouvelle liste, le plus récent d'abord. */
export function basculerGarde(ean: string): string[] {
  const avant = getGardes();
  const apres = avant.includes(ean) ? avant.filter((e) => e !== ean) : [ean, ...avant].slice(0, GARDES_MAX);
  write(GARDES_KEY, apres);
  return apres;
}
