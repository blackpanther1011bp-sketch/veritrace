// Lecteur de secours (Tesseract, logiciel libre, alphabet latin), pour les téléphones où le lecteur principal ne marche
// pas : voir labelReader.ts. Le moteur et le modèle (~5 Mo) ne sont téléchargés que dans ce cas.

/** Moteur prêt à l'emploi (fichiers servis par le site lui-même, voir scripts/copy-ocr.mjs). */
export async function createOcrWorker() {
  const { createWorker } = await import("tesseract.js");
  const base = `${window.location.origin}/ocr`;
  return createWorker("eng", 1, { workerPath: `${base}/worker.min.js`, corePath: `${base}/core`, langPath: `${base}/lang` });
}

/** Réglages : bloc de lignes d'une étiquette déjà redressée. */
export const READ_LABEL = { tessedit_pageseg_mode: "6", user_defined_dpi: "300" } as const;
