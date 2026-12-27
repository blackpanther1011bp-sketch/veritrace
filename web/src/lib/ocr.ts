// Lecture du texte d'une photo d'étiquette, directement dans le navigateur : gratuit, aucune photo n'a besoin d'être
// analysée sur un serveur.

import { t } from "./i18n";
import { compositionInText, compositionMemory, madeIn, textForServer } from "./labelLive";
import { createLabelReader } from "./labelReader";

const PHOTO_SIDE = 2400;
/** Une étiquette nette est lue du premier coup ; les essais suivants changent un peu les réglages. */
const ATTEMPTS = 5;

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
 * Lit le texte de la photo. La composition, si elle est certaine, est placée en tête ; sinon, renvoie le texte où
 * figurent le plus de matières avec leur pourcentage, pour que le serveur explique ce qui manque.
 */
export async function readTextFromPhoto(photo: Blob, onProgress?: (step: string) => void): Promise<string> {
  onProgress?.(t("ocr.prepare"));
  const reader = await createLabelReader();
  try {
    const source = await photoCanvas(photo);
    onProgress?.(t("ocr.reading"));
    const memory = compositionMemory();
    let country: string | null = null;
    let best = { text: "", parts: -1 };
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const { text } = await reader.read(source, attempt);
      country = madeIn(text) ?? country;
      const c = compositionInText(text);
      const parts = c.parts && (c.sure || memory.twice(c.parts)) ? c.parts : memory.add(c.partial);
      if (parts) return textForServer(parts, text, country);
      if (c.partial.length > best.parts || (c.partial.length === best.parts && text.length > best.text.length)) best = { text, parts: c.partial.length };
    }
    return best.text;
  } finally {
    reader.close();
  }
}
