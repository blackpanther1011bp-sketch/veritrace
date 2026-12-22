import { prepareLabel, type PreparedLabel } from "./labelCanvas";

export interface LabelPreparer {
  prepare(source: HTMLCanvasElement, turn: number, attempt: number): Promise<PreparedLabel>;
  close(): void;
}

const onScreen = (source: HTMLCanvasElement, turn: number, attempt: number) =>
  prepareLabel(source, source.width, source.height, turn, attempt, (w, h) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  });

/** Sans réponse au bout de ce délai, on se passe du travail en arrière-plan. */
const TIMEOUT_MS = 6000;

/**
 * Prépare les images d'étiquette en arrière-plan (Worker), pour ne jamais bloquer l'écran. Téléphone trop ancien
 * (iOS avant 16.4) ou échec : même calcul, fait sur place.
 */
export function createLabelPreparer(): LabelPreparer {
  let worker: Worker | null = null;
  let count = 0;
  const pending = new Map<number, { resolve: (r: PreparedLabel) => void; reject: (e: Error) => void }>();
  const abandon = () => {
    worker?.terminate();
    worker = null;
    for (const p of pending.values()) p.reject(new Error("préparation interrompue"));
    pending.clear();
  };
  try {
    if (typeof OffscreenCanvas !== "undefined" && typeof createImageBitmap === "function" && new OffscreenCanvas(1, 1).getContext("2d")) {
      worker = new Worker(new URL("./labelPrep.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }: MessageEvent<{ id: number; ready?: PreparedLabel; error?: string }>) => {
        const p = pending.get(data.id);
        pending.delete(data.id);
        if (data.ready) p?.resolve(data.ready);
        else p?.reject(new Error(data.error));
      };
      worker.onerror = abandon;
    }
  } catch {
    worker = null;
  }
  let closed = false;
  return {
    async prepare(source, turn, attempt) {
      if (worker) {
        let timer = 0;
        try {
          const bitmap = await createImageBitmap(source);
          const id = ++count;
          return await new Promise<PreparedLabel>((resolve, reject) => {
            pending.set(id, { resolve, reject });
            timer = window.setTimeout(abandon, TIMEOUT_MS);
            if (!worker) return reject(new Error("préparation interrompue"));
            worker.postMessage({ id, bitmap, turn, attempt }, [bitmap]);
          });
        } catch {
          if (closed) throw new Error("fermé");
          abandon(); // on ne réessaie pas : la suite se fait sur place
        } finally {
          window.clearTimeout(timer);
        }
      }
      return onScreen(source, turn, attempt);
    },
    close() {
      closed = true;
      abandon();
    },
  };
}
