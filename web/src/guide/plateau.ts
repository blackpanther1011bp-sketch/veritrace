// Le plateau : lui d'un côté, l'écran de l'autre, et un vrai espace entre les deux. Les places sont
// calculées pour l'image : « devant » lui, rien ne doit le toucher, même si l'objet est plus loin dans la pièce.

/** la moitié de sa largeur, bras le long du corps */
export const CARRURE = 0.27;
/** l'espace vide entre lui et ce qu'il montre */
export const JOUR = 0.17;
/** l'écran flotte à portée de main, un peu en arrière */
export const RECUL = 0.22;
/** il se tient en retrait : sa main va vers l'avant, jamais derrière son épaule */
export const RETRAIT = 0.1;
/** l'écran : sa hauteur au-dessus du sol, sa taille, et l'angle qui le tourne un peu vers lui */
export const ECRAN = { bas: 0.66, haut: 1.46, angle: -0.14 };

export interface Plateau {
  /** où il se tient, à gauche du milieu */
  lui: number;
  ecran: { x: number; z: number; l: number };
  /** le premier endroit libre à côté de lui, et la limite de l'image, à sa distance */
  libre: [number, number];
}

/** `demi` : la moitié de la largeur visible à sa distance, en mètres ; `carrure` : une femme est plus étroite et a le bras plus court, l'écran vient plus près. */
export function plateau(demi: number, distance: number, carrure = CARRURE): Plateau {
  const bord = Math.min(1.3, Math.max(0.84, demi)) - 0.05;
  // de trois quarts, il est moins large : on le rapproche un peu du milieu
  const lui = carrure - bord + 0.03;
  const debut = lui + carrure + JOUR;
  const k = (distance + RECUL) / distance;
  return { lui, ecran: { x: ((debut + bord) / 2) * k, z: -RECUL, l: Math.min(1.9, (bord - debut) * k * 0.95) }, libre: [debut, bord] };
}

/** La boule, à sa vraie taille : assez loin pour se voir en entier à côté de lui, mais jamais à l'autre bout de la pièce. */
export function placerBoule(rayon: number, distance: number, [debut, bord]: [number, number]): { x: number; z: number } {
  const [a, b] = [Math.atan(debut / distance), Math.atan(bord / distance)];
  const loin = Math.min(distance + 2.2, Math.max(distance + 0.5, rayon / Math.sin((b - a) / 2)));
  // son bord gauche reste à sa place ; trop grande, elle sort de l'image à droite
  const milieu = a + Math.asin(Math.min(1, rayon / loin));
  return { x: loin * Math.sin(milieu), z: distance - loin * Math.cos(milieu) };
}
