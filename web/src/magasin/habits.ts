// Un vêtement en volume à partir de sa photo : la découpe de la photo est gonflée comme un tissu suspendu, devant et derrière.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** point d'appui du crochet dans le dessin de 240 × 320, comme dans la vitrine de l'application */
const APPUI = { x: 120, y: 13 };
const [NX, NY] = [30, 40];
const EPAISSEUR: Record<string, number> = { "T-shirt": 0.042, Chemise: 0.045, Pull: 0.062, Robe: 0.06, Veste: 0.07, Jean: 0.055, Pantalon: 0.055 };

/** Distance au bord de la découpe (0 au bord), sur une petite grille. */
function relief(photo: HTMLImageElement): Float32Array {
  const [l, h] = [NX * 2 + 1, NY * 2 + 1];
  const t = document.createElement("canvas");
  [t.width, t.height] = [l, h];
  const c = t.getContext("2d", { willReadFrequently: true })!;
  c.drawImage(photo, 0, 0, l, h);
  const px = c.getImageData(0, 0, l, h).data;
  const d = new Float32Array(l * h);
  for (let i = 0; i < d.length; i++) d[i] = px[i * 4 + 3] > 100 ? 1e3 : 0;
  const voir = (i: number, j: number, k: number) => (d[i] = Math.min(d[i], d[j] + k));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < l; x++) {
      const i = y * l + x;
      if (x === 0 || y === 0 || x === l - 1 || y === h - 1) d[i] = 0;
      if (x) voir(i, i - 1, 1);
      if (y) voir(i, i - l, 1);
      if (x && y) voir(i, i - l - 1, 1.41);
      if (y && x < l - 1) voir(i, i - l + 1, 1.41);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = l - 1; x >= 0; x--) {
      const i = y * l + x;
      if (x < l - 1) voir(i, i + 1, 1);
      if (y < h - 1) voir(i, i + l, 1);
      if (x < l - 1 && y < h - 1) voir(i, i + l + 1, 1.41);
      if (y < h - 1 && x) voir(i, i + l - 1, 1.41);
    }
  return d;
}

/** Géométrie du vêtement : origine au crochet, `haut` = hauteur de la photo entière en mètres. */
export function gonfler(photo: HTMLImageElement, type: string, haut: number): THREE.BufferGeometry {
  const k = haut / 320;
  const d = relief(photo);
  const l = NX * 2 + 1;
  const faces = [1, -1].map((s) => {
    const g = new THREE.PlaneGeometry(240 * k, 320 * k, NX, NY);
    g.translate((120 - APPUI.x) * k, (APPUI.y - 160) * k, 0);
    const p = g.attributes.position;
    for (let y = 0; y <= NY; y++)
      for (let x = 0; x <= NX; x++) {
        const i = y * (NX + 1) + x;
        const pli = 0.004 * Math.sin(x * 1.9 + y * 0.25);
        const v = d[y * 2 * l + x * 2];
        p.setZ(i, s * ((EPAISSEUR[type] ?? 0.05) * (1 - Math.exp(-v / 5)) + (v > 2 ? pli : 0)));
      }
    if (s < 0) {
      const index = g.index!;
      for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i);
        index.setX(i, index.getX(i + 1));
        index.setX(i + 1, a);
      }
    }
    g.computeVertexNormals();
    return g;
  });
  return mergeGeometries(faces);
}

const tube = (points: [number, number, number][], r: number, k: number) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3((x - APPUI.x) * k, (APPUI.y - y) * k, z * k))), points.length * 6, r * k, 8);

/** Le cintre : crochet en acier, bras en bois (ou barre et pinces pour les pantalons). */
export function cintre(pinces: boolean, haut: number): { acier: THREE.BufferGeometry; bois: THREE.BufferGeometry } {
  const k = haut / 320;
  const crochet = tube([[106, 22, 0], [107, 13, 0], [113, 8.5, 0], [120, 8, 0], [128, 10, 0], [134, 18, 0], [131, 27, 0], [122, 35, 0], [120, 42, 0], [120, 50, 0]], 1.7, k);
  if (!pinces) return { acier: crochet, bois: tube([[52, 74, 0], [70, 66, 0], [96, 54, 0], [120, 48, 0], [144, 54, 0], [170, 66, 0], [188, 74, 0]], 4.2, k) };
  const barre = tube([[44, 52, 0], [120, 52, 0], [196, 52, 0]], 3.2, k);
  const pince = (x: number) => {
    const g = new THREE.BoxGeometry(11 * k, 26 * k, 20 * k);
    g.translate((x - APPUI.x) * k, (APPUI.y - 60) * k, 0);
    return g;
  };
  return { acier: mergeGeometries([crochet, pince(78).toNonIndexed(), pince(162).toNonIndexed()].map((g) => (g.index ? g.toNonIndexed() : g))), bois: barre };
}
/** hauteur de l'étiquette sous le crochet, en part de la photo : sur la poitrine, ou à la ceinture */
export const NOEUD = { cintre: 0.155, pinces: 0.17 };
/** où la main serre le crochet, sous la barre, en part de la photo */
export const TIGE = 0.092;
