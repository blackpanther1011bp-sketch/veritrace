// Images dessinées une fois au chargement : étiquettes des vêtements, écran du magasin.
import * as THREE from "three";
import { GRADE_COLOR, GRADES } from "../lib/grades";
import type { Grade } from "../lib/types";
import { plusGrandEcart } from "./articles";

const feuille = (l: number, h: number) => {
  const t = document.createElement("canvas");
  [t.width, t.height] = [l, h];
  return t.getContext("2d")!;
};
export function enTexture(t: HTMLCanvasElement): THREE.CanvasTexture {
  const x = new THREE.CanvasTexture(t);
  x.colorSpace = THREE.SRGBColorSpace;
  x.anisotropy = 8;
  return x;
}

/** L'étiquette de l'accueil, en carton, avec la note. */
export function etiquette(grade: Grade): THREE.CanvasTexture {
  const c = feuille(256, 384);
  const papier = c.createLinearGradient(0, 0, 256, 384);
  papier.addColorStop(0, "#fbf8f0");
  papier.addColorStop(1, "#e2ddcf");
  c.fillStyle = papier;
  c.fill(new Path2D("M10 74 92 8h72l82 66v288a14 14 0 0 1-14 14H24a14 14 0 0 1-14-14Z"));
  c.fillStyle = "#4b4538";
  c.strokeStyle = "#b9b29f";
  c.lineWidth = 9;
  c.beginPath();
  c.arc(128, 52, 17, 0, 7);
  c.fill();
  c.stroke();
  c.fillStyle = GRADE_COLOR[grade];
  c.beginPath();
  c.arc(128, 194, 88, 0, 7);
  c.fill();
  c.fillStyle = "#0f1a14";
  c.font = '700 116px "IBM Plex Sans", sans-serif';
  c.textAlign = "center";
  c.fillText(grade, 128, 236);
  GRADES.forEach((g, i) => {
    c.globalAlpha = g === grade ? 1 : 0.42;
    c.fillStyle = GRADE_COLOR[g];
    c.fillRect(31 + i * 40, g === grade ? 306 : 314, 34, g === grade ? 42 : 26);
  });
  return enTexture(c.canvas);
}

const ECART = plusGrandEcart();
const PAGES: { petit: string; grand: string; suite: string[]; couleur: string }[] = [
  { petit: `Au rayon ${ECART.type.toLowerCase()}s,`, grand: `× ${Math.floor(ECART.fois * 10) / 10}`.replace(".", ","), suite: ["d'écart d'impact entre", "le premier et le dernier", "de la rangée"], couleur: "#4fe39a" },
  { petit: "Bienvenue", grand: "A à E", suite: ["Chaque étiquette porte", "la vraie note", "du vêtement"], couleur: "#f2c94c" },
  { petit: "Compare", grand: "1 + 1", suite: ["Prends deux vêtements,", "un dans chaque main,", "et vois l'écart"], couleur: "#4fe39a" },
];

/** L'écran du centre : trois pages qui se suivent. */
export class Ecran {
  private c = feuille(652, 1000);
  readonly texture = enTexture(this.c.canvas);
  constructor() {
    // les surfaces venues de Blender lisent les images de haut en bas
    this.texture.flipY = false;
  }
  private page = -1;
  image(temps: number) {
    const n = Math.floor(temps / 6) % PAGES.length;
    if (n === this.page) return;
    this.page = n;
    const { c } = this;
    const p = PAGES[n];
    const fond = c.createLinearGradient(0, 0, 0, 1000);
    fond.addColorStop(0, "#123226");
    fond.addColorStop(1, "#07130d");
    c.fillStyle = fond;
    c.fillRect(0, 0, 652, 1000);
    c.textAlign = "center";
    c.fillStyle = "#d9efe3";
    c.font = '600 56px "IBM Plex Sans", sans-serif';
    c.fillText(p.petit, 326, 220);
    c.fillStyle = p.couleur;
    c.font = '700 200px "IBM Plex Sans", sans-serif';
    c.fillText(p.grand, 326, 440);
    c.fillStyle = "#ffffff";
    c.font = '600 50px "IBM Plex Sans", sans-serif';
    p.suite.forEach((l, i) => c.fillText(l, 326, 570 + i * 66));
    GRADES.forEach((g, i) => {
      c.fillStyle = GRADE_COLOR[g];
      c.fillRect(96 + i * 94, 830, 82, 18);
    });
    this.texture.needsUpdate = true;
  }
}

/** La rue derrière la vitrine : façades claires, fenêtres, arbres. 176 points de large : l'agrandissement la rend floue, comme au loin. */
export function dessinerRue(): THREE.CanvasTexture {
  const c = feuille(176, 44);
  const ciel = c.createLinearGradient(0, 0, 0, 44);
  ciel.addColorStop(0, "#cfe4f2");
  ciel.addColorStop(1, "#f4f1ea");
  c.fillStyle = ciel;
  c.fillRect(0, 0, 176, 44);
  const facades = ["#e9e0cf", "#d9cbb4", "#efe9dd", "#cfb99a", "#e4d8c5", "#d6d2c8", "#ead9c0"];
  for (let i = 0, x = 0; x < 176; i++) {
    const l = 17 + ((i * 7) % 11);
    const h = 27 + ((i * 5) % 9);
    c.fillStyle = facades[i % facades.length];
    c.fillRect(x, 44 - h, l, h);
    c.fillStyle = "#8fa3ab";
    for (let u = x + 2; u < x + l - 2; u += 4) for (let v = 44 - h + 3; v < 32; v += 6) c.fillRect(u, v, 2, 3.4);
    c.fillStyle = ["#5a6b62", "#7a4a35", "#3f5561"][i % 3];
    c.fillRect(x + 1, 36, l - 2, 7);
    x += l;
  }
  for (const x of [14, 47, 83, 118, 152]) {
    c.fillStyle = "#5d4a38";
    c.fillRect(x, 32, 1.2, 12);
    c.fillStyle = "#5f8a55";
    c.beginPath();
    c.arc(x, 27, 6.5, 0, 7);
    c.arc(x + 4, 30, 4.5, 0, 7);
    c.fill();
  }
  c.fillStyle = "#b9b3a8";
  c.fillRect(0, 42.6, 176, 2);
  return enTexture(c.canvas);
}
