// Contre-jour : une fenêtre ou une lampe derrière la personne la rend sombre. On compare la lumière du fond à celle du
// visage, pas de tout le corps : un t-shirt noir ne veut pas dire qu'il fait sombre.

/** Lumière (0 à 1) du visage et du fond. `masque` : opacité de la découpe, 0 à 255, sur les mêmes points ; `l` : largeur. */
export function mesurerLumiere(image: Uint8ClampedArray, masque: Uint8ClampedArray, l: number): { visage: number; fond: number } | null {
  const h = image.length / 4 / l;
  const lum = (i: number) => (0.3 * image[i] + 0.59 * image[i + 1] + 0.11 * image[i + 2]) / 255;
  const fond: number[] = [];
  const lignes = Array.from({ length: h }, () => [] as number[]);
  for (let i = 0; i < image.length; i += 4) {
    if (masque[i + 3] > 200) lignes[Math.floor(i / 4 / l)].push(lum(i));
    else if (masque[i + 3] < 40) fond.push(lum(i));
  }
  // la tête : le premier quart de la personne, à partir du haut
  const haut = lignes.findIndex((x) => x.length > 1);
  const tete = haut < 0 ? [] : lignes.slice(haut, haut + Math.max(3, Math.round((h - haut) * 0.25))).flat();
  if (tete.length < 6 || fond.length < image.length / 80) return null;
  const rang = (x: number[], p: number) => x.sort((a, b) => a - b)[Math.floor(x.length * p)];
  // la peau plutôt que les cheveux ; le quart le plus clair du fond, car une fenêtre n'en couvre souvent qu'une partie
  return { visage: rang(tete, 0.7), fond: rang(fond, 0.8) };
}

const part = (a: number, b: number, x: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));

/** 0 : bonne lumière ; 1 : fort contre-jour. Une peau foncée devant un mur clair, bien éclairée, donne 0. */
export const contreJour = ({ visage, fond }: { visage: number; fond: number }): number => part(0.62, 0.88, fond) * part(0.21, 0.09, visage);

/** 0 : visage bien visible ; 1 : pièce trop sombre, quel que soit le fond. Une peau très foncée bien éclairée donne 0. */
export const tropSombre = (visage: number): number => part(0.15, 0.07, visage);

/** De combien éclaircir l'image avant de l'analyser. Dans le sombre, le modèle perd les bras et les mains : ils devenaient
 *  transparents et se perdaient dans le décor. Cela ne change pas ce que l'on voit. */
export const releveUtile = (visage: number): number => Math.min(7, Math.max(1, 0.5 / Math.max(visage, 0.01)));

/** Pose `source` dans `t`, éclaircie `releve` fois (les blancs restent blancs). */
export function eclaircir(t: CanvasRenderingContext2D, source: CanvasImageSource, releve: number) {
  const { width: l, height: h } = t.canvas;
  t.globalCompositeOperation = "source-over";
  t.imageSmoothingQuality = "high";
  t.drawImage(source, 0, 0, l, h);
  if (releve <= 1.02) return;
  const v = Math.round(255 * (1 - 1 / releve));
  t.globalCompositeOperation = "color-dodge";
  t.fillStyle = `rgb(${v},${v},${v})`;
  t.fillRect(0, 0, l, h);
}
