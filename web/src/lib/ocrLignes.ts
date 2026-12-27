// Lecture d'une étiquette avec les modèles PP-OCRv4 (PaddleOCR, licence Apache 2.0) : calculs autour des deux modèles.
//  1. boxesOf : carte « y a-t-il du texte ici ? » du premier modèle → un cadre incliné par ligne de texte ;
//  2. direction, crop : chaque ligne est redressée et ramenée à 48 pixels de haut ;
//  3. decode : réponse du second modèle → caractères (latins ou chinois), avec leur certitude ;
//  4. textOf : lignes remises dans l'ordre de lecture.
// Aucune dépendance au navigateur : testé avec Node (ocrLignes.test.ts).

/** Cadre incliné : centre, largeur dans le sens du texte, hauteur, angle du texte en radians. */
export interface TextBox {
  cx: number;
  cy: number;
  w: number;
  h: number;
  angle: number;
}

/** Au-dessus de ce seuil, un point de la carte appartient à du texte ; en dessous de MIN_SCORE, le cadre est écarté. */
const INK = 0.3;
const MIN_SCORE = 0.55;
/** Le premier modèle donne le cœur des lignes : on agrandit chaque cadre pour retrouver les lettres entières. */
const GROW = 1.6;
const MAX_BOXES = 40;

type Point = [number, number];

/** Enveloppe convexe (chaîne monotone). */
function hull(points: Point[]): Point[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const q of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2], out[out.length - 1]];
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half([...p].reverse())];
}

/** Plus petit rectangle incliné qui contient les points ; le côté long donne l'angle. */
export function smallestBox(points: Point[]): TextBox {
  const h = hull(points);
  let best: TextBox | null = null;
  for (let i = 0; i < h.length; i++) {
    const [a, b] = [h[i], h[(i + 1) % h.length]];
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, y] of h) {
      const u = x * c + y * s;
      const v = y * c - x * s;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const [w, hh] = [u1 - u0, v1 - v0];
    if (best && w * hh >= best.w * best.h) continue;
    const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
    best = { cx: u * c - v * s, cy: u * s + v * c, w, h: hh, angle };
  }
  if (!best) return { cx: points[0][0], cy: points[0][1], w: 0, h: 0, angle: 0 };
  return best.w >= best.h ? best : { ...best, w: best.h, h: best.w, angle: best.angle + Math.PI / 2 };
}

/**
 * Lignes de texte trouvées dans la carte de probabilité (`w` × `h`). `kx`, `ky` : taille d'un point de la carte dans
 * l'image d'origine. Les plus grandes d'abord.
 */
export function boxesOf(map: Float32Array, w: number, h: number, kx: number, ky: number): TextBox[] {
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  const out: TextBox[] = [];
  for (let start = 0; start < map.length; start++) {
    if (seen[start] || map[start] <= INK) continue;
    let top = 0;
    let count = 0;
    let sum = 0;
    const left = new Map<number, number>();
    const right = new Map<number, number>();
    stack[top++] = start;
    seen[start] = 1;
    while (top > 0) {
      const i = stack[--top];
      const x = i % w;
      const y = (i - x) / w;
      count++;
      sum += map[i];
      if (x < (left.get(y) ?? Infinity)) left.set(y, x);
      if (x > (right.get(y) ?? -1)) right.set(y, x);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (seen[j] || map[j] <= INK) continue;
          seen[j] = 1;
          stack[top++] = j;
        }
      }
    }
    if (count < 12 || sum / count < MIN_SCORE) continue;
    const points: Point[] = [];
    for (const [y, x] of left) points.push([x * kx, y * ky], [x * kx, (y + 1) * ky]);
    for (const [y, x] of right) points.push([(x + 1) * kx, y * ky], [(x + 1) * kx, (y + 1) * ky]);
    const box = smallestBox(points);
    if (box.h < 2 * Math.min(kx, ky)) continue;
    const grow = (box.w * box.h * GROW) / (box.w + box.h); // 2 × surface × GROW ÷ périmètre
    out.push({ ...box, w: box.w + grow, h: box.h + grow });
  }
  return out.sort((a, b) => b.w * b.h - a.w * a.h).slice(0, MAX_BOXES);
}

/** Angle ramené entre -90° et 90° autour de `around`. */
const near = (angle: number, around: number) => angle - Math.PI * Math.round((angle - around) / Math.PI);

/**
 * Sens commun des lignes : les plus longues décident. Un mot court (« 棉 ») a un cadre presque carré : son propre angle
 * ne veut rien dire, il prend le sens des autres.
 */
export function alignBoxes(boxes: TextBox[]): { angle: number; boxes: TextBox[] } {
  let [c, s] = [0, 0];
  for (const b of boxes) {
    if (b.w < b.h * 1.8) continue;
    c += b.w * Math.cos(2 * b.angle);
    s += b.w * Math.sin(2 * b.angle);
  }
  const angle = c === 0 && s === 0 ? 0 : Math.atan2(s, c) / 2;
  return {
    angle,
    boxes: boxes.map((b) => {
      const a = near(b.angle, angle);
      if (Math.abs(a - angle) <= Math.PI / 4) return { ...b, angle: a };
      return { ...b, w: b.h, h: b.w, angle: near(b.angle + Math.PI / 2, angle) };
    }),
  };
}

export const LINE_HEIGHT = 48;
const MAX_WIDTH = 1280;

/** Ligne redressée, à la taille et au format attendus par le second modèle (3 couleurs × 48 × largeur, de -1 à 1). */
export function crop(rgba: Uint8ClampedArray, w: number, h: number, box: TextBox, flip: boolean): { data: Float32Array; width: number } {
  const width = Math.min(MAX_WIDTH, Math.max(LINE_HEIGHT, Math.ceil((LINE_HEIGHT * box.w) / box.h)));
  const n = width * LINE_HEIGHT;
  const data = new Float32Array(3 * n);
  const angle = box.angle + (flip ? Math.PI : 0);
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const [ex, ey] = [box.w / width, box.h / LINE_HEIGHT];
  // texte plus grand que nécessaire : moyenne de plusieurs points, pour ne pas sauter de traits
  const k = Math.min(4, Math.max(1, Math.round(ey)));
  const scale = 1 / (127.5 * k * k);
  for (let y = 0; y < LINE_HEIGHT; y++) {
    for (let x = 0; x < width; x++) {
      let [r, g, b] = [0, 0, 0];
      for (let j = 0; j < k; j++) {
        for (let i = 0; i < k; i++) {
          const u = (x + (i + 0.5) / k) * ex - box.w / 2;
          const v = (y + (j + 0.5) / k) * ey - box.h / 2;
          const px = Math.min(w - 1.001, Math.max(0, box.cx + u * c - v * s - 0.5));
          const py = Math.min(h - 1.001, Math.max(0, box.cy + u * s + v * c - 0.5));
          const [x0, y0] = [px | 0, py | 0];
          const [fx, fy] = [px - x0, py - y0];
          const o = (y0 * w + x0) * 4;
          const [w00, w10, w01, w11] = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
          const o2 = o + w * 4;
          r += rgba[o] * w00 + rgba[o + 4] * w10 + rgba[o2] * w01 + rgba[o2 + 4] * w11;
          g += rgba[o + 1] * w00 + rgba[o + 5] * w10 + rgba[o2 + 1] * w01 + rgba[o2 + 5] * w11;
          b += rgba[o + 2] * w00 + rgba[o + 6] * w10 + rgba[o2 + 2] * w01 + rgba[o2 + 6] * w11;
        }
      }
      const o = y * width + x;
      // même ordre des couleurs qu'à l'entraînement des modèles : bleu, vert, rouge
      data[o] = b * scale - 1;
      data[o + n] = g * scale - 1;
      data[o + 2 * n] = r * scale - 1;
    }
  }
  return { data, width };
}

/** Réponse du second modèle (une ligne de probabilités par colonne d'image) → texte et certitude moyenne. */
export function decode(probs: Float32Array, steps: number, classes: number, signs: readonly string[]): { text: string; sure: number } {
  let text = "";
  let sum = 0;
  let n = 0;
  let last = 0;
  for (let i = 0; i < steps; i++) {
    let best = 0;
    let top = -1;
    for (let j = 0; j < classes; j++) {
      const v = probs[i * classes + j];
      if (v > top) {
        top = v;
        best = j;
      }
    }
    // 0 : rien ; même signe que la colonne d'avant : la même lettre continue
    if (best !== 0 && best !== last) {
      text += signs[best - 1] ?? "";
      sum += top;
      n++;
    }
    last = best;
  }
  return { text: text.trim(), sure: n ? sum / n : 0 };
}

export interface ReadLine {
  text: string;
  box: TextBox;
}

/** Texte complet, ligne par ligne : deux morceaux à la même hauteur (« 棉      95 % ») forment une seule ligne. */
export function textOf(lines: readonly ReadLine[], angle: number): string {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const placed = lines
    .map((l) => ({ text: l.text, h: l.box.h, u: l.box.cx * c + l.box.cy * s, v: l.box.cy * c - l.box.cx * s }))
    .sort((a, b) => a.v - b.v);
  const rows: (typeof placed)[] = [];
  for (const l of placed) {
    const row = rows.at(-1);
    const ref = row?.[0];
    if (row && ref && Math.abs(l.v - ref.v) < 0.45 * Math.min(l.h, ref.h)) row.push(l);
    else rows.push([l]);
  }
  return rows.map((r) => r.sort((a, b) => a.u - b.u).map((l) => l.text).join(" ")).join("\n");
}

/** Cadre droit autour d'un cadre incliné. */
export function boundsOf({ cx, cy, w, h, angle }: TextBox): { x0: number; y0: number; x1: number; y1: number } {
  const dx = (Math.abs(w * Math.cos(angle)) + Math.abs(h * Math.sin(angle))) / 2;
  const dy = (Math.abs(w * Math.sin(angle)) + Math.abs(h * Math.cos(angle))) / 2;
  return { x0: cx - dx, y0: cy - dy, x1: cx + dx, y1: cy + dy };
}
