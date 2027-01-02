// Les noms de marques et de labels, pour la voix du téléphone : elle lit en français, lettre à lettre, et « Sessùn » ou « Fairly
// Made » sortent déformés. On lui écrit donc le nom comme il se dit ; la bulle, elle, garde la vraie écriture.
// Les phrases enregistrées ont leurs propres sons : scripts/voix-noms.json.
const COMME_ON_LE_DIT: Record<string, string> = {
  "American Vintage": "Américane Vinetèdge", "Atelier Tuffery": "Atelier Tufferi", Billabong: "Bilabongue", Caroll: "Carole", "Karl Lagerfeld": "Karl Laguerfelde", Lagoped: "Lagopède", "Levi's": "Livaïsse", Loom: "Loume", Morgan: "Morgane", "MR MARVIS": "Misteur Marvisse", "Nobody's Child": "Nobodiz Tchaïlde", Pimkie: "Pime-ki", Promod: "Promode", "Sessùn": "Séssoune", Superdry: "Superdraille", Tex: "Texe",
  ASOS: "Èïssosse", Asda: "Azda", Avelero: "Avéléro", "B Corp": "Bi Corpe", Boohoo: "Bou-ou", Carbonfact: "Carbone facte", "Clear Fashion": "Clire Facheune", "Fairly Made": "Fèrli Mèïde", "Good On You": "Goude onne iou", GOTS: "Gotse", "Oeko-Tex": "Écotexe", Renoon: "Renoune", Shein: "Chi-ine", TrusTrace: "Treuste Trèïsse", Yuka: "Iouka",
};
const NOMS = new RegExp(`(?<![\\p{L}\\d-])(${Object.keys(COMME_ON_LE_DIT).sort((a, b) => b.length - a.length).join("|")})(?![\\p{L}\\d]|-\\p{L})`, "gu");
export const direLesNoms = (t: string): string => t.replace(NOMS, (n: string) => COMME_ON_LE_DIT[n]);
