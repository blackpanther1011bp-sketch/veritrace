import { cleanInk, findText, grayOf, VARIANTS } from "./labelImage";

/** Étiquette redressée, recadrée et nettoyée, prête à lire. */
export interface PreparedLabel {
  /** sens de lecture utilisé, en degrés */
  angle: number;
  /** des lignes de texte ont été trouvées (sinon l'image est prise entière, telle quelle) */
  found: boolean;
  /** point de l'image préparée → même point dans l'image d'origine */
  toSource(x: number, y: number): { x: number; y: number };
}

const SMALL = 500;
const MARGIN = 14; // autour du texte, dans l'image réduite

const small = () => document.createElement("canvas");
let reduced: HTMLCanvasElement | null = null;

/** Écart entre deux angles, de 0 à 180 degrés. */
const gap = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

/**
 * Prépare une image d'étiquette dans `out`. Les lignes de texte donnent l'inclinaison à un demi-tour près : `turn`
 * (le dernier sens qui a marché, ou celui à essayer) départage entre l'endroit et l'envers. `attempt` : numéro de
 * l'essai, pour varier légèrement les réglages d'une image à l'autre.
 */
export function prepareLabel(source: HTMLCanvasElement, out: HTMLCanvasElement, turn: number, attempt = 0): PreparedLabel {
  const variant = VARIANTS[attempt % VARIANTS.length];
  const { width: w, height: h } = source;
  const k = Math.min(1, SMALL / Math.max(w, h));
  reduced ??= small();
  reduced.width = Math.max(1, Math.round(w * k));
  reduced.height = Math.max(1, Math.round(h * k));
  const rc = reduced.getContext("2d", { willReadFrequently: true })!;
  rc.drawImage(source, 0, 0, reduced.width, reduced.height);
  const zone = findText(grayOf(rc.getImageData(0, 0, reduced.width, reduced.height).data), reduced.width, reduced.height);

  let angle = zone?.angle ?? 0;
  let box = zone?.box ?? { x0: -reduced.width / 2, y0: -reduced.height / 2, x1: reduced.width / 2, y1: reduced.height / 2 };
  if (gap(angle, turn) > 90) {
    angle += 180;
    box = { x0: -box.x1, y0: -box.y1, x1: -box.x0, y1: -box.y0 };
  }
  const m = zone ? MARGIN : 0;
  const x0 = (box.x0 - m) / k;
  const y0 = (box.y0 - m) / k;
  const bw = (box.x1 - box.x0 + 2 * m) / k;
  const bh = (box.y1 - box.y0 + 2 * m) / k;
  const e = Math.min(2, Math.max(0.6, variant.width / bw));
  const rad = ((angle + variant.tilt) * Math.PI) / 180;

  out.width = Math.max(16, Math.round(bw * e));
  out.height = Math.max(16, Math.round(bh * e));
  const oc = out.getContext("2d", { willReadFrequently: true })!;
  oc.fillStyle = "#808080";
  oc.fillRect(0, 0, out.width, out.height);
  oc.setTransform(e, 0, 0, e, -x0 * e, -y0 * e);
  oc.rotate(-rad);
  oc.drawImage(source, -w / 2, -h / 2);
  oc.setTransform(1, 0, 0, 1, 0, 0);
  const image = oc.getImageData(0, 0, out.width, out.height);
  const ink = cleanInk(grayOf(image.data), out.width, out.height);
  for (let i = 0, j = 0; j < ink.length; i += 4, j++) {
    image.data[i] = image.data[i + 1] = image.data[i + 2] = ink[j];
    image.data[i + 3] = 255;
  }
  oc.putImageData(image, 0, 0);

  const [c, s] = [Math.cos(rad), Math.sin(rad)];
  return {
    angle: angle > 180 ? angle - 360 : angle,
    found: zone !== null,
    toSource(x, y) {
      const u = x / e + x0;
      const v = y / e + y0;
      return { x: u * c - v * s + w / 2, y: u * s + v * c + h / 2 };
    },
  };
}
