import type { Key } from "./i18n";
import type { Grade } from "./types";

// Encarts « Sponsorisé » de l'accueil. Une marque achète la place, jamais la note :
//  - seul un vêtement noté A ou B peut être montré (vérifié ici, pas seulement écrit dans une règle) ;
//  - le même encart pour tout le monde : ni profil, ni donnée sur le visiteur ;
//  - quand plusieurs marques paient, chacune a la même part du temps (une heure à tour de rôle).

export interface Encart {
  id: string;
  marque: string;
  titre: Key;
  /** Photo du vêtement, détourée (fond transparent), fournie par la marque avec le droit de l'utiliser. */
  photo: { src: string; largeur: number; hauteur: number };
  /** Couleurs choisies par la marque : fond, forme derrière le vêtement, texte. */
  fond: string;
  forme: string;
  encre: string;
  /** Note VeriTrace du vêtement montré. */
  grade: Grade;
  /** Premier et dernier jour, compris (AAAA-MM-JJ) ; null : sans limite. */
  debut: string | null;
  fin: string | null;
  /** Page de la marque ; null : l'encart ouvre la page qui explique la publicité. */
  lien: string | null;
  /** Marque inventée, pour montrer à quoi ressemble un encart. Disparaît dès qu'une vraie marque paie. */
  exemple: boolean;
}

export const ENCARTS: readonly Encart[] = [
  {
    id: "exemple",
    marque: "Atelier Exemple",
    titre: "ad.demo",
    // Photo d'un vrai t-shirt, sans marque visible : « Clothing dataset » d'Alexey Grigorev, licence CC0 (tout usage permis).
    // Teint en vert, sur fond sable : les couleurs du bouton et de l'étiquette de l'accueil. Pas de jaune, d'orange ni de rouge :
    // ce sont les couleurs des notes C, D et E.
    photo: { src: "/encarts/atelier-exemple.webp", largeur: 640, hauteur: 646 },
    fond: "#e9dfcf",
    forme: "#f6f0e5",
    encre: "#17301f",
    grade: "B",
    debut: null,
    fin: null,
    lien: null,
    exemple: true,
  },
];

const PERMISES: readonly Grade[] = ["A", "B"];

/** L'encart à montrer maintenant, ou null s'il n'y en a aucun. */
export function encartDuMoment(encarts: readonly Encart[] = ENCARTS, maintenant = new Date()): Encart | null {
  const jour = maintenant.toISOString().slice(0, 10);
  const valables = encarts.filter((e) => PERMISES.includes(e.grade) && (!e.debut || e.debut <= jour) && (!e.fin || jour <= e.fin));
  const payes = valables.filter((e) => !e.exemple);
  const liste = payes.length > 0 ? payes : valables;
  if (liste.length === 0) return null;
  return liste[Math.floor(maintenant.getTime() / 3_600_000) % liste.length];
}
