// Le grand écran posé dans la pièce, comme sur un plateau météo : un cadre, un pied, une page claire où sortent les graphiques.
// La page reste claire : le bras qui montre se voit devant, même dans une pièce sombre.
import * as THREE from "three";
import { ECRAN } from "./plateau";

export const ENCRE = "#14281e";
const PAGE = "#f8f3e8";
const POLICE = '"IBM Plex Sans", sans-serif';
/** points de dessin par mètre */
const FIN = 600;

export function toile(l: number, h: number, dessiner: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const e = document.createElement("canvas");
  [e.width, e.height] = [Math.round(l), Math.round(h)];
  dessiner(e.getContext("2d")!);
  const x = new THREE.CanvasTexture(e);
  x.colorSpace = THREE.SRGBColorSpace;
  x.anisotropy = 4;
  return x;
}
export const plaque = (x: THREE.Texture, l: number, h: number) => new THREE.Mesh(new THREE.PlaneGeometry(l, h), new THREE.MeshBasicMaterial({ map: x, transparent: true, toneMapped: false, depthWrite: false }));

/** Écrit en mètres, origine en bas à gauche ; le texte rétrécit s'il dépasse `large`. */
export interface Crayon {
  c: CanvasRenderingContext2D;
  texte: (t: string, x: number, y: number, taille: number, o?: { gras?: number; couleur?: string; cale?: CanvasTextAlign; large?: number }) => void;
  bloc: (x: number, y: number, l: number, h: number, rayon: number, couleur: string) => void;
}
/** Une feuille transparente de `l` sur `h` mètres. */
export function feuille(l: number, h: number, dessiner: (k: Crayon) => void): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const m = plaque(
    toile(l * FIN, h * FIN, (c) =>
      dessiner({
        c,
        texte: (t, x, y, taille, { gras = 600, couleur = ENCRE, cale = "left", large = l - 0.04 } = {}) => {
          c.textAlign = cale;
          c.fillStyle = couleur;
          c.font = `${gras} ${taille * FIN}px ${POLICE}`;
          const trop = (large * FIN) / c.measureText(t).width;
          if (trop < 1) c.font = `${gras} ${Math.floor(taille * FIN * trop)}px ${POLICE}`;
          c.fillText(t, x * FIN, (h - y) * FIN);
        },
        bloc: (x, y, large, haut, rayon, couleur) => {
          c.fillStyle = couleur;
          c.beginPath();
          c.roundRect(x * FIN, (h - y - haut) * FIN, large * FIN, haut * FIN, rayon * FIN);
          c.fill();
        },
      }),
    ),
    l,
    h,
  );
  m.renderOrder = 3;
  return m;
}

const arrondi = (l: number, h: number, r: number, F: new () => THREE.Path = THREE.Shape) => {
  const s = new F();
  const [x, y] = [-l / 2, -h / 2];
  s.moveTo(x + r, y).lineTo(x + l - r, y).quadraticCurveTo(x + l, y, x + l, y + r).lineTo(x + l, y + h - r).quadraticCurveTo(x + l, y + h, x + l - r, y + h).lineTo(x + r, y + h).quadraticCurveTo(x, y + h, x, y + h - r).lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y);
  return s;
};
/** Un cadre fin, pour entourer la note sur son échelle. */
export function cadre(l: number, h: number, trait: number): THREE.Mesh {
  const s = arrondi(l, h, 0.03) as THREE.Shape;
  s.holes.push(arrondi(l - 2 * trait, h - 2 * trait, 0.018, THREE.Path));
  return new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: ENCRE, roughness: 0.5 }));
}

/** L'écran, origine au sol, au milieu. La page est à `FACE` devant. */
export const FACE = 0.026;
export function ecran(l: number): THREE.Group {
  const g = new THREE.Group();
  const { bas, haut } = ECRAN;
  const vert = new THREE.MeshStandardMaterial({ color: 0x1d4d38, roughness: 0.45, metalness: 0.15 });
  const caisse = new THREE.Mesh(new THREE.ExtrudeGeometry(arrondi(l + 0.05, haut + 0.05, 0.07) as THREE.Shape, { depth: 0.04, bevelEnabled: false }), vert);
  caisse.position.set(0, bas + haut / 2, -0.02);
  const page = new THREE.Mesh(new THREE.ShapeGeometry(arrondi(l, haut, 0.05) as THREE.Shape), new THREE.MeshBasicMaterial({ color: PAGE, toneMapped: false }));
  page.position.set(0, bas + haut / 2, FACE - 0.003);
  // l'ombre du vêtement et de la main tombe sur la page
  const ombre = new THREE.Mesh(page.geometry, new THREE.ShadowMaterial({ opacity: 0.2, depthWrite: false }));
  ombre.position.copy(page.position).setZ(FACE - 0.001);
  ombre.receiveShadow = true;
  ombre.renderOrder = 1;
  const pied = new THREE.Mesh(new THREE.BoxGeometry(Math.min(0.9, l * 0.6), 0.025, 0.34), vert);
  pied.position.y = 0.0125;
  const mats = [-1, 1].map((s) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.045, bas, 0.03), vert);
    m.position.set(s * Math.min(0.28, l * 0.2), bas / 2, 0);
    return m;
  });
  g.add(caisse, page, ombre, pied, ...mats);
  for (const o of [caisse, pied, ...mats]) o.castShadow = true;
  return g;
}
