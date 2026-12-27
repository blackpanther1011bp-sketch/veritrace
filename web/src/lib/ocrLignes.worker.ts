// Lecture d'étiquette hors de l'écran : les deux modèles (où est le texte ? que dit-il ?) tournent sur le téléphone,
// avec ONNX Runtime (Microsoft, licence MIT). Aucune image n'est envoyée.
import * as ort from "onnxruntime-web/wasm";
// Version 1.18.0 exprès : c'est la dernière à fournir ce moteur à mémoire « normale ». Les suivantes réservent une
// mémoire partagée de 4 Go, que Safari refuse sur iPhone (« Out of memory », bugs.webkit.org 255103).
import moteur from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd.wasm?url";
import detection from "../ocr-modeles/detection.onnx?url";
import lecture from "../ocr-modeles/lecture.onnx?url";
import signes from "../ocr-modeles/signes.txt?url";
import { alignBoxes, boundsOf, boxesOf, crop, decode, LINE_HEIGHT, textOf, type ReadLine, type TextBox } from "./ocrLignes";

export interface Order {
  id: number;
  bitmap: ImageBitmap;
  attempt: number;
}
export interface Answer {
  id: number;
  text?: string;
  lines?: { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }[];
  error?: string;
}

const scope = self as unknown as { onmessage: ((e: MessageEvent<Order>) => void) | null; postMessage(m: unknown): void };

/**
 * Côté de l'image confiée au premier modèle, essayé tour à tour : un téléphone bien immobile donne toujours la même
 * image, donc la même lettre mal lue ; à une autre taille, les lignes sont découpées un peu autrement.
 */
const SIDES = [544, 736, 864];
/** En dessous, la ligne n'est pas du texte (symbole de lavage, couture). */
const MIN_SURE = 0.5;
/** Lignes lues dans un sens puis dans l'autre pour savoir si l'étiquette est à l'envers. */
const PROBES = 2;
const CLEARLY_READ = 0.88;

ort.env.wasm.numThreads = 1; // plusieurs fils demanderaient des en-têtes que le site n'a pas
ort.env.wasm.wasmPaths = { "ort-wasm-simd.wasm": moteur };
ort.env.logLevel = "error";

async function load() {
  const get = async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url} : ${r.status}`);
    return r;
  };
  const [d, l, s] = await Promise.all([get(detection).then((r) => r.arrayBuffer()), get(lecture).then((r) => r.arrayBuffer()), get(signes).then((r) => r.text())]);
  const options: ort.InferenceSession.SessionOptions = { executionProviders: ["wasm"], graphOptimizationLevel: "all", enableCpuMemArena: false, enableMemPattern: false };
  const detector = await ort.InferenceSession.create(d, options);
  const reader = await ort.InferenceSession.create(l, options);
  return { detector, reader, signs: [...s.split("\n"), " "] };
}

const engine = load();
engine.then(
  () => scope.postMessage({ id: 0 }),
  (e) => scope.postMessage({ id: 0, error: String(e) }),
);

let flipped = false;

async function read(bitmap: ImageBitmap, attempt: number) {
  const { detector, reader, signs } = await engine;
  const { width: w, height: h } = bitmap;
  const full = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true })!;
  full.drawImage(bitmap, 0, 0);
  const pixels = full.getImageData(0, 0, w, h).data;

  // 1. où est le texte ?
  const k = Math.min(1, SIDES[attempt % SIDES.length] / Math.max(w, h));
  const dw = Math.max(32, Math.round((w * k) / 32) * 32);
  const dh = Math.max(32, Math.round((h * k) / 32) * 32);
  const small = new OffscreenCanvas(dw, dh).getContext("2d", { willReadFrequently: true })!;
  small.imageSmoothingQuality = "high";
  small.drawImage(bitmap, 0, 0, dw, dh);
  const rgba = small.getImageData(0, 0, dw, dh).data;
  const n = dw * dh;
  const input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    input[i] = (rgba[4 * i + 2] / 255 - 0.485) / 0.229;
    input[i + n] = (rgba[4 * i + 1] / 255 - 0.456) / 0.224;
    input[i + 2 * n] = (rgba[4 * i] / 255 - 0.406) / 0.225;
  }
  const found = await detector.run({ [detector.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, dh, dw]) });
  const map = found[detector.outputNames[0]].data as Float32Array;
  const { angle, boxes } = alignBoxes(boxesOf(map, dw, dh, w / dw, h / dh));

  // 2. que dit chaque ligne ?
  const readLine = async (box: TextBox, flip: boolean) => {
    const { data, width } = crop(pixels, w, h, box, flip);
    const out = await reader.run({ [reader.inputNames[0]]: new ort.Tensor("float32", data, [1, 3, LINE_HEIGHT, width]) });
    const probs = out[reader.outputNames[0]];
    return decode(probs.data as Float32Array, probs.dims[1], probs.dims[2], signs);
  };
  const known = new Map<TextBox, { text: string; sure: number }>();
  const probes = [...boxes].sort((a, b) => b.w / b.h - a.w / a.h).slice(0, PROBES);
  if (probes.length > 0) {
    const trial = async (flip: boolean) => {
      const all = [];
      for (const b of probes) all.push(await readLine(b, flip));
      return { all, sure: all.reduce((t, r) => t + r.sure, 0) / all.length };
    };
    let kept = await trial(flipped);
    if (kept.sure < CLEARLY_READ) {
      const other = await trial(!flipped);
      if (other.sure > kept.sure) {
        kept = other;
        flipped = !flipped;
      }
    }
    probes.forEach((b, i) => known.set(b, kept.all[i]));
  }
  const lines: ReadLine[] = [];
  for (const box of boxes) {
    const r = known.get(box) ?? (await readLine(box, flipped));
    if (r.text && r.sure >= MIN_SURE) lines.push({ text: r.text, box });
  }
  return { text: textOf(lines, angle + (flipped ? Math.PI : 0)), lines: lines.map((l) => ({ text: l.text, bbox: boundsOf(l.box) })) };
}

scope.onmessage = async ({ data: { id, bitmap, attempt } }) => {
  try {
    scope.postMessage({ id, ...(await read(bitmap, attempt)) });
  } catch (e) {
    scope.postMessage({ id, error: String(e) });
  } finally {
    bitmap.close();
  }
};
