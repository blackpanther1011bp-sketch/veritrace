// Préparation de l'image d'une étiquette cousue avant la lecture du texte.
// Utilisée par le lecteur de secours seulement (voir labelReader.ts).
// Une étiquette est rarement droite : ce lecteur (Tesseract) ne lit plus rien au-delà d'une dizaine de degrés,
// ni sur le côté. On cherche donc l'inclinaison des lignes de texte, puis on efface les ombres et le fond (papier
// clair ou foncé) pour ne garder que l'encre.
// Calculs sur des tableaux de pixels, sans dépendance au navigateur : testé avec Node (labelImage.test.ts).

/**
 * Réglages essayés tour à tour tant que l'étiquette n'est pas lue en entier : largeur visée (hauteur des lettres pour le
 * moteur de lecture) et petit décalage d'angle. Sans cela, un téléphone bien immobile donne toujours la même image, donc
 * toujours la même lettre mal lue.
 */
export const VARIANTS: ReadonlyArray<{ width: number; tilt: number }> = [
  { width: 1300, tilt: 0 },
  { width: 1000, tilt: 1 },
  { width: 1600, tilt: -1 },
  { width: 1150, tilt: -1.5 },
  { width: 1450, tilt: 1.5 },
];

/** Niveaux de gris d'une image RGBA. */
export function grayOf(rgba: Uint8ClampedArray | Uint8Array): Uint8Array {
  const out = new Uint8Array(rgba.length >> 2);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
  return out;
}

/** Moyenne locale (carré de côté 2r + 1), en deux passes à somme glissante. */
export function boxBlur(src: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const tmp = new Uint8Array(src.length);
  const out = new Uint8Array(src.length);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let sum = src[o] * (r + 1);
    for (let i = 1; i <= r; i++) sum += src[o + Math.min(i, w - 1)];
    for (let x = 0; x < w; x++) {
      tmp[o + x] = sum / n;
      sum += src[o + Math.min(x + r + 1, w - 1)] - src[o + Math.max(x - r, 0)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = tmp[x] * (r + 1);
    for (let i = 1; i <= r; i++) sum += tmp[Math.min(i, h - 1) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / n;
      sum += tmp[Math.min(y + r + 1, h - 1) * w + x] - tmp[Math.max(y - r, 0) * w + x];
    }
  }
  return out;
}

/** Maximum (ou minimum) local sur un carré de côté 2r + 1. */
function extreme(src: Uint8Array, w: number, h: number, r: number, max: boolean): Uint8Array {
  const tmp = new Uint8Array(src.length);
  const out = new Uint8Array(src.length);
  const pick = max ? Math.max : Math.min;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = src[y * w + x];
      for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) v = pick(v, src[y * w + i]);
      tmp[y * w + x] = v;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = tmp[y * w + x];
      for (let i = Math.max(0, y - r); i <= Math.min(h - 1, y + r); i++) v = pick(v, tmp[i * w + x]);
      out[y * w + x] = v;
    }
  }
  return out;
}

/** Traits fins seulement (lettres), foncés ou clairs ; le bord de l'étiquette, une simple marche, disparaît. */
function thinStrokes(gray: Uint8Array, w: number, h: number, dark: boolean): Uint8Array {
  const r = 3;
  const filled = extreme(extreme(gray, w, h, r, dark), w, h, r, !dark);
  const out = new Uint8Array(gray.length);
  for (let i = 0; i < gray.length; i++) out[i] = dark ? filled[i] - gray[i] : gray[i] - filled[i];
  return out;
}

/** Encre rangée par rangée à un angle donné, sans les variations trop fines (côtes du tissu) ni trop larges. */
function lineContrast(px: Float32Array, py: Float32Array, size: number, deg: number): number {
  const rows = new Float64Array(size + 1);
  const s = Math.sin((deg * Math.PI) / 180);
  const c = Math.cos((deg * Math.PI) / 180);
  for (let i = 0; i < px.length; i++) rows[Math.round(py[i] * c - px[i] * s + size / 2)]++;
  const cum = new Float64Array(size + 2);
  for (let i = 0; i <= size; i++) cum[i + 1] = cum[i] + rows[i];
  const mean = (i: number, r: number) => {
    const a = Math.max(0, i - r);
    const b = Math.min(size, i + r);
    return (cum[b + 1] - cum[a]) / (b - a + 1);
  };
  let v = 0;
  for (let i = 0; i <= size; i++) v += (mean(i, 1) - mean(i, 12)) ** 2;
  return v;
}

export interface TextZone {
  /** inclinaison des lignes, en degrés entre -90 et 90 (0 : lignes horizontales) */
  angle: number;
  /** zone du texte une fois l'image redressée, en pixels depuis le centre de l'image */
  box: { x0: number; y0: number; x1: number; y1: number };
}

/**
 * Lignes de texte de l'étiquette : inclinaison et zone. null si aucune ligne nette.
 * Image réduite (environ 500 px de côté) : une centaine de millisecondes.
 */
export function findText(gray: Uint8Array, w: number, h: number): TextZone | null {
  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.min(w, h) / 2;
  const size = Math.ceil(radius) * 2 + 4;
  let answer: (TextZone & { sharp: number }) | null = null;
  for (const dark of [true, false]) {
    const ink = thinStrokes(gray, w, h, dark);
    // les lettres sont les traits les plus marqués : on écarte le grain du tissu
    const histo = new Uint32Array(256);
    for (let i = 0; i < ink.length; i++) histo[ink[i]]++;
    let strong = 255;
    for (let n = 0; strong > 0 && n < ink.length * 0.01; strong--) n += histo[strong];
    const limit = Math.max(14, strong * 0.5);
    // disque central : même poids à tous les angles
    const xs: number[] = [];
    const ys: number[] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (ink[y * w + x] > limit && dx * dx + dy * dy < radius * radius) {
          xs.push(dx);
          ys.push(dy);
        }
      }
    }
    if (xs.length < 120) continue;
    const px = Float32Array.from(xs);
    const py = Float32Array.from(ys);
    let best = 0;
    let top = -1;
    const all: number[] = [];
    for (let a = -90; a < 90; a += 2) {
      const v = lineContrast(px, py, size, a);
      all.push(v);
      if (v > top) {
        top = v;
        best = a;
      }
    }
    const typical = all.sort((a, b) => a - b)[all.length >> 1];
    const coarse = best;
    for (let a = coarse - 2; a <= coarse + 2; a += 0.5) {
      const v = lineContrast(px, py, size, a);
      if (v > top) {
        top = v;
        best = a;
      }
    }
    const sharp = top / Math.max(1, typical);
    if (sharp < 1.6 || (answer && sharp < answer.sharp)) continue;
    const angle = best >= 90 ? best - 180 : best < -90 ? best + 180 : best;
    const s = Math.sin((angle * Math.PI) / 180);
    const c = Math.cos((angle * Math.PI) / 180);
    const u = px.map((x, i) => x * c + py[i] * s).sort();
    const v = py.map((y, i) => y * c - px[i] * s).sort();
    const at = (t: Float32Array, q: number) => t[Math.min(t.length - 1, Math.floor(t.length * q))];
    answer = { angle, sharp, box: { x0: at(u, 0.01), y0: at(v, 0.01), x1: at(u, 0.99), y1: at(v, 0.99) } };
  }
  return answer && { angle: answer.angle, box: answer.box };
}

/** Efface les ombres et le fond : encre foncée sur blanc, que l'étiquette soit claire ou foncée. */
export function cleanInk(gray: Uint8Array, w: number, h: number): Uint8Array {
  const r = Math.max(12, Math.round(Math.min(w, h) / 28));
  const back = boxBlur(gray, w, h, r);
  // fond foncé au centre de l'image : étiquette noire à lettres claires
  let centre = 0;
  let n = 0;
  for (let y = h >> 2; y < h - (h >> 2); y += 4) {
    for (let x = w >> 2; x < w - (w >> 2); x += 4) {
      centre += back[y * w + x];
      n++;
    }
  }
  const dark = centre / Math.max(1, n) < 78;
  const out = new Uint8Array(gray.length);
  for (let i = 0; i < gray.length; i++) {
    const gap = dark ? gray[i] - back[i] : back[i] - gray[i];
    const scale = dark ? 255 - back[i] : back[i];
    const v = 235 - (gap * 420) / Math.max(40, scale);
    out[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  return out;
}

/** Image en niveaux de gris au format PGM : lue telle quelle par le moteur de lecture. */
export function pgmOf(gray: Uint8Array, w: number, h: number): Uint8Array {
  const head = new TextEncoder().encode(`P5\n${w} ${h}\n255\n`);
  const out = new Uint8Array(head.length + gray.length);
  out.set(head);
  out.set(gray, head.length);
  return out;
}
