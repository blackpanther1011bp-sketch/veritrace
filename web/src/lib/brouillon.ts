import type { PassportForm, WorkshopEntry } from "./outils";

// Brouillon du formulaire fabricant : gardé sur l'appareil seulement (jamais envoyé), pour ne pas tout
// recommencer si la page se ferme. Effacé à la création du passeport, sur demande, ou après 30 jours.

const CLE = "vt_brouillon_passeport";
export const DUREE_MS = 30 * 24 * 3600 * 1000;

export type Etape = 1 | 2 | 3;
export interface Brouillon {
  etape: Etape;
  form: PassportForm;
  workshops: WorkshopEntry[];
  prive: boolean;
}

/** Relit un brouillon : seuls les champs connus, du bon type, sont repris ; null s'il est vide, abîmé ou trop vieux. */
export function lireBrouillon(brut: string | null, vide: Brouillon, maintenant: number): Brouillon | null {
  if (!brut) return null;
  try {
    const d = JSON.parse(brut) as { le?: unknown; etape?: unknown; form?: Record<string, unknown>; workshops?: unknown; prive?: unknown };
    if (typeof d.le !== "number" || maintenant - d.le > DUREE_MS || !d.form || typeof d.form !== "object") return null;
    const form = { ...vide.form } as Record<string, string>;
    for (const k of Object.keys(form)) {
      const v = d.form[k];
      if (typeof v === "string") form[k] = v.slice(0, 300);
    }
    if (!["marque", "atelier", ""].includes(form.filled_by)) form.filled_by = "";
    const lus = Array.isArray(d.workshops) ? (d.workshops as Partial<WorkshopEntry>[]) : [];
    const workshops = vide.workshops.map((w) => {
      const lu = lus.find((x) => x?.stage === w.stage);
      return lu && typeof lu.name === "string" ? { ...w, name: lu.name.slice(0, 120), public: lu.public === true } : w;
    });
    const b: Brouillon = { etape: d.etape === 2 || d.etape === 3 ? d.etape : 1, form: form as unknown as PassportForm, workshops, prive: d.prive === true };
    return estVide(b, vide) ? null : b;
  } catch {
    return null;
  }
}

/** Rien n'a été saisi : rien à garder. */
export function estVide(b: Brouillon, vide: Brouillon): boolean {
  return JSON.stringify([b.form, b.workshops, b.prive]) === JSON.stringify([vide.form, vide.workshops, vide.prive]);
}

export function chargerBrouillon(vide: Brouillon): Brouillon | null {
  try {
    return lireBrouillon(localStorage.getItem(CLE), vide, Date.now());
  } catch {
    return null;
  }
}

/** Garde le brouillon ; faux si l'appareil ne le permet pas (navigation privée) : on n'annonce alors rien. */
export function garderBrouillon(b: Brouillon): boolean {
  try {
    localStorage.setItem(CLE, JSON.stringify({ le: Date.now(), ...b }));
    return true;
  } catch {
    return false;
  }
}

export function effacerBrouillon(): void {
  try {
    localStorage.removeItem(CLE);
  } catch {
    // stockage indisponible : il n'y a rien à effacer
  }
}
