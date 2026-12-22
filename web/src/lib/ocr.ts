// Lecture du texte d'une photo d'étiquette, directement dans le navigateur (Tesseract, logiciel libre) :
// gratuit, aucune photo n'a besoin d'être analysée sur un serveur. Le moteur et le modèle de langue
// (~5 Mo, hébergés par le site) sont téléchargés au premier usage puis gardés en cache par le navigateur.

import { t } from "./i18n";
import { compositionInText, compositionMemory, madeIn, textForServer } from "./labelLive";
import { createLabelPreparer } from "./labelPrep";

// Un texte d'étiquette exploitable contient au moins un pourcentage et une matière
const LOOKS_LIKE_LABEL =
  /(\d\s*%|%\s*\d)[\s\S]*?(cot+on|coton|algod|polyest|poliest|elast|viscos|lin\b|linen|wool|laine|lana|nylon|polyam|acryl|modal|lyocell|baumwoll|pamuk)|(cot+on|coton|algod|polyest|poliest|elast|viscos|linen|wool|laine|nylon|polyam|acryl|baumwoll|pamuk)[\s\S]*?\d\s*%/i;

export function looksLikeLabel(text: string): boolean {
  return LOOKS_LIKE_LABEL.test(text);
}

/** Moteur de lecture prêt à l'emploi (fichiers servis par le site lui-même, voir scripts/copy-ocr.mjs). */
export async function createOcrWorker() {
  const { createWorker } = await import("tesseract.js");
  const base = `${window.location.origin}/ocr`;
  return createWorker("eng", 1, { workerPath: `${base}/worker.min.js`, corePath: `${base}/core`, langPath: `${base}/lang` });
}

/** Réglages du moteur : bloc de lignes d'une étiquette déjà redressée, ou page quelconque (découpage automatique). */
export const READ_LABEL = { tessedit_pageseg_mode: "6", user_defined_dpi: "300" } as const;
export const READ_PAGE = { tessedit_pageseg_mode: "3", user_defined_dpi: "300" } as const;

const PHOTO_SIDE = 2400;

async function photoCanvas(photo: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(photo);
  const k = Math.min(1, PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * k);
  canvas.height = Math.round(bitmap.height * k);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/**
 * Lit le texte de la photo : l'étiquette est d'abord redressée et nettoyée (à l'endroit, puis à l'envers). Sinon, on
 * lit la photo telle quelle, puis tournée, jusqu'à obtenir un texte d'étiquette. Renvoie le meilleur texte trouvé ; la
 * composition, si elle est certaine, est placée en tête.
 */
export async function readTextFromPhoto(photo: Blob, onProgress?: (step: string) => void): Promise<string> {
  onProgress?.(t("ocr.prepare"));
  const worker = await createOcrWorker();
  const preparer = createLabelPreparer();
  try {
    let best = "";
    let country: string | null = null;
    const memory = compositionMemory();
    try {
      await worker.setParameters(READ_LABEL as never);
      const source = await photoCanvas(photo);
      onProgress?.(t("ocr.reading"));
      // à l'endroit, à l'envers, puis une seconde fois avec des réglages un peu différents
      for (const [turn, attempt] of [[0, 0], [180, 0], [0, 1], [180, 1], [0, 2]]) {
        const ready = await preparer.prepare(source, turn, attempt);
        if (!ready.found) break;
        const { data } = await worker.recognize(ready.image as never);
        const text = data.text ?? "";
        country = madeIn(text) ?? country;
        const c = compositionInText(text);
        if (c.parts && (c.sure || memory.twice(c.parts))) return textForServer(c.parts, text, country);
        // composition partielle gardée au cas où : préférée à un texte plus long mais sans matière
        const better = looksLikeLabel(text) === looksLikeLabel(best) ? text.trim().length > best.trim().length : looksLikeLabel(text);
        if (better) best = text;
      }
      if (looksLikeLabel(best)) return best;
    } catch {
      // image non préparée (format inconnu…) : lecture directe ci-dessous
    }
    await worker.setParameters(READ_PAGE as never);
    const angles = [0, Math.PI / 2, -Math.PI / 2, Math.PI];
    for (let i = 0; i < angles.length; i++) {
      onProgress?.(i === 0 ? t("ocr.reading") : t("ocr.rotated", { n: i + 1 }));
      const options = i === 0 ? { rotateAuto: true } : { rotateRadians: angles[i] };
      const { data } = await worker.recognize(photo, options);
      const text = data.text ?? "";
      if (looksLikeLabel(text)) {
        const c = compositionInText(text);
        return c.parts && c.sure ? textForServer(c.parts, text) : text;
      }
      if (text.trim().length > best.trim().length) best = text;
    }
    return best;
  } finally {
    preparer.close();
    await worker.terminate();
  }
}
