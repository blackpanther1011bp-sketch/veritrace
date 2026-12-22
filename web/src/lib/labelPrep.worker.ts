import { prepareLabel } from "./labelCanvas";

// Préparation des images d'étiquette hors de l'écran : pendant ce temps, l'application répond aux doigts.
interface Order {
  id: number;
  bitmap: ImageBitmap;
  turn: number;
  attempt: number;
}

const scope = self as unknown as { onmessage: ((e: MessageEvent<Order>) => void) | null; postMessage(m: unknown, transfer?: Transferable[]): void };

scope.onmessage = ({ data: { id, bitmap, turn, attempt } }) => {
  try {
    const ready = prepareLabel(bitmap, bitmap.width, bitmap.height, turn, attempt, (w, h) => new OffscreenCanvas(w, h));
    scope.postMessage({ id, ready }, [ready.image.buffer]);
  } catch (e) {
    scope.postMessage({ id, error: String(e) });
  } finally {
    bitmap.close();
  }
};
