import { cleanInk, findText, grayOf, pgmOf, VARIANTS } from "./labelImage";

/** Étiquette redressée, recadrée et nettoyée, prête à lire. */
export interface PreparedLabel {
  /** sens de lecture utilisé, en degrés */
  angle: number;
  /** des lignes de texte ont été trouvées (sinon l'image est prise entière, telle quelle) */
  found: boolean;
  /** image pour le moteur de lecture (niveaux de gris, format PGM) : pas de compression à faire puis à défaire */
  image: Uint8Array;
  /** passage de l'image préparée à l'image d'origine : [échelle, x0, y0, cos, sin, centre x, centre y] */
  geometry: [number, number, number, number, number, number, number];
}

type Canvas = HTMLCanvasElement | OffscreenCanvas;
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type MakeCanvas = (width: number, height: number) => Canvas;

const SMALL = 500;
const MARGIN = 14; // autour du texte, dans l'image réduite
/** Hauteur maximale de l'image à lire : au-delà, une étiquette longue est plus lente à lire sans être mieux lue. */
const MAX_HEIGHT = 1700;

/** Écart entre deux angles, de 0 à 180 degrés. */
const gap = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

/**
 * Prépare une image d'étiquette. Les lignes de texte donnent l'inclinaison à un demi-tour près : `turn` (le dernier sens
 * qui a marché, ou celui à essayer) départage entre l'endroit et l'envers. `attempt` : numéro de l'essai, pour varier
 * légèrement les réglages d'une image à l'autre.
 * Calcul lourd (200 à 400 ms sur un téléphone) : à lancer hors de l'écran, voir labelPrep.ts.
 */
export function prepareLabel(source: CanvasImageSource, w: number, h: number, turn: number, attempt: number, make: MakeCanvas): PreparedLabel {
  const variant = VARIANTS[attempt % VARIANTS.length];
  const k = Math.min(1, SMALL / Math.max(w, h));
  const reduced = make(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
  const rc = reduced.getContext("2d", { willReadFrequently: true }) as Context;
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
  const e = Math.min(2, Math.max(0.6, Math.min(variant.width / bw, (MAX_HEIGHT * variant.width) / VARIANTS[0].width / bh)));
  const rad = ((angle + variant.tilt) * Math.PI) / 180;

  const out = make(Math.max(16, Math.round(bw * e)), Math.max(16, Math.round(bh * e)));
  const oc = out.getContext("2d", { willReadFrequently: true }) as Context;
  oc.fillStyle = "#808080";
  oc.fillRect(0, 0, out.width, out.height);
  oc.setTransform(e, 0, 0, e, -x0 * e, -y0 * e);
  oc.rotate(-rad);
  oc.drawImage(source, -w / 2, -h / 2);
  const ink = cleanInk(grayOf(oc.getImageData(0, 0, out.width, out.height).data), out.width, out.height);
  return {
    angle: angle > 180 ? angle - 360 : angle,
    found: zone !== null,
    image: pgmOf(ink, out.width, out.height),
    geometry: [e, x0, y0, Math.cos(rad), Math.sin(rad), w / 2, h / 2],
  };
}

/** Point de l'image préparée → même point dans l'image d'origine. */
export function toSource([e, x0, y0, c, s, cx, cy]: PreparedLabel["geometry"], x: number, y: number): { x: number; y: number } {
  const u = x / e + x0;
  const v = y / e + y0;
  return { x: u * c - v * s + cx, y: u * s + v * c + cy };
}
