// Les fichiers du magasin (décor, guide, tenues). Leur adresse contient une empreinte de leur contenu : une page restée
// ouverte pendant une mise à jour ne peut pas mélanger son ancien programme avec les nouveaux fichiers.
const ADRESSES = import.meta.glob<string>("./fichiers/*.{glb,webp}", { query: "?url", import: "default", eager: true });

export function fichier(nom: string): string {
  const adresse = ADRESSES[`./fichiers/${nom}`];
  if (!adresse) throw new Error(`fichier absent : ${nom}`);
  return adresse;
}
