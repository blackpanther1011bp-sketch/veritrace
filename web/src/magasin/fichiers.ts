// Les fichiers du magasin (décor, guide, tenues). Leur adresse contient une empreinte de leur contenu : une page restée
// ouverte pendant une mise à jour ne peut pas mélanger son ancien programme avec les nouveaux fichiers.
const ADRESSES = import.meta.glob<string>("./fichiers/*.{glb,webp}", { query: "?url", import: "default", eager: true });

export function fichier(nom: string): string {
  const adresse = ADRESSES[`./fichiers/${nom}`];
  if (!adresse) throw new Error(`fichier absent : ${nom}`);
  return adresse;
}

const VIGNETTES = import.meta.glob<string>("./vignettes/*.webp", { query: "?url", import: "default", eager: true });
/** La petite image d'une tenue, pour la choisir. */
export const vignette = (nom: string): string | undefined => VIGNETTES[`./vignettes/${nom}.webp`];

/** Télécharge une image, prête à être dessinée. */
export const lireImage = (src: string) =>
  new Promise<HTMLImageElement>((ok, non) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => non(new Error(src));
    i.src = src;
  });
