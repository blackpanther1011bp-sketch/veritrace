// Lecteur de texte des étiquettes : une image entre, le texte et la place de chaque ligne sortent.
//  - lecteur principal : modèles PP-OCRv4 (alphabet latin et chinois), en arrière-plan (ocrLignes.worker.ts) ;
//  - secours : Tesseract (alphabet latin seulement), pour les téléphones trop anciens ou si le premier s'arrête.
// Tout se passe sur le téléphone ; les fichiers viennent du site lui-même et restent en cache.

import { compositionInText, type Rect } from "./labelLive";
import { toSource } from "./labelCanvas";
import { createLabelPreparer } from "./labelPrep";
import { createOcrWorker, READ_LABEL } from "./tesseract";
import type { Answer } from "./ocrLignes.worker";

export interface LabelText {
  text: string;
  /** lignes lues, avec leur cadre dans l'image donnée à lire */
  lines: { text: string; bbox: Rect }[];
}

export interface LabelReader {
  /** `attempt` : numéro de l'essai sur la même étiquette ; les réglages changent un peu à chaque fois. */
  read(source: HTMLCanvasElement, attempt: number): Promise<LabelText>;
  close(): void;
}

/** Une image lue en moins d'une seconde d'habitude : au-delà de ce délai, le lecteur est en panne. */
const READ_TIMEOUT_MS = 20_000;

class ReaderDown extends Error {}

async function modelReader(): Promise<LabelReader> {
  if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap !== "function" || !new OffscreenCanvas(1, 1).getContext("2d")) {
    throw new ReaderDown("téléphone trop ancien");
  }
  const worker = new Worker(new URL("./ocrLignes.worker.ts", import.meta.url), { type: "module" });
  const pending = new Map<number, (a: Answer) => void>();
  const stop = (error: string) => {
    worker.terminate();
    for (const answer of pending.values()) answer({ id: -1, error });
    pending.clear();
  };
  worker.onmessage = ({ data }: MessageEvent<Answer>) => {
    pending.get(data.id)?.(data);
    pending.delete(data.id);
  };
  worker.onerror = () => stop("arrêt du lecteur");
  // réponse n° 0 : modèles chargés
  const ready = await new Promise<Answer>((resolve) => pending.set(0, resolve));
  if (ready.error) {
    worker.terminate();
    throw new ReaderDown(ready.error);
  }
  let count = 0;
  return {
    async read(source, attempt) {
      const bitmap = await createImageBitmap(source);
      const id = ++count;
      let timer = 0;
      const answer = await new Promise<Answer>((resolve) => {
        pending.set(id, resolve);
        timer = window.setTimeout(() => stop("lecteur bloqué"), READ_TIMEOUT_MS);
        worker.postMessage({ id, bitmap, attempt }, [bitmap]);
      });
      window.clearTimeout(timer);
      if (answer.error) throw new ReaderDown(answer.error);
      return { text: answer.text ?? "", lines: answer.lines ?? [] };
    },
    close: () => stop("fermé"),
  };
}

async function tesseractReader(): Promise<LabelReader> {
  const worker = await createOcrWorker();
  await worker.setParameters(READ_LABEL as never);
  const preparer = createLabelPreparer();
  // sens de lecture : le dernier qui a donné du texte, sinon l'opposé de celui qui vient d'échouer
  let turn = 0;
  return {
    async read(source, attempt) {
      const ready = await preparer.prepare(source, turn, attempt);
      const { data } = await worker.recognize(ready.image as never, {}, { text: true, blocks: true });
      const text = data.text ?? "";
      turn = compositionInText(text).seen ? ready.angle : ready.angle + 180;
      const lines = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
      return {
        text,
        lines: lines.map((l) => {
          const { x0, y0, x1, y1 } = l.bbox;
          const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => toSource(ready.geometry, x, y));
          const xs = corners.map((p) => p.x);
          const ys = corners.map((p) => p.y);
          return { text: l.text, bbox: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } };
        }),
      };
    },
    close() {
      preparer.close();
      void worker.terminate();
    },
  };
}

export async function createLabelReader(): Promise<LabelReader> {
  let closed = false;
  let current = await modelReader().catch(tesseractReader);
  return {
    async read(source, attempt) {
      try {
        return await current.read(source, attempt);
      } catch (e) {
        if (closed || !(e instanceof ReaderDown)) throw e;
        current = await tesseractReader();
        if (closed) current.close();
        return current.read(source, attempt);
      }
    },
    close() {
      closed = true;
      current.close();
    },
  };
}
