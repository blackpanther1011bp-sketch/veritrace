// Lecture stable d'un code-barres par la caméra.
//
// Sur une image floue ou de biais, le décodeur se trompe parfois de chiffres ; la clé de contrôle d'un EAN-13 rattrape
// toute erreur sur un seul chiffre, mais une lecture brouillée tombe sur une clé juste une fois sur dix. En production,
// une visite de 18 minutes devant une planche de codes a ainsi compté 165 codes « sans fiche » qui n'existaient pas.
// Un vrai code tenu devant la caméra est lu sur des dizaines d'images d'affilée ; une fausse lecture ne se répète
// presque jamais. On ne compte donc un code qu'après l'avoir lu sur plusieurs images différentes en peu de temps.
// Aucune dépendance au navigateur : testé avec Node (lectureStable.test.ts).

/** Nombre d'images différentes sur lesquelles le même code doit être lu (environ 0,3 à 0,5 s de caméra). */
export const LECTURES_REQUISES = 3;
/** Délai dans lequel ces lectures doivent tomber, en millisecondes. */
export const FENETRE_MS = 2000;

export interface LectureStable {
  /** Code lu sur l'image prise à `now` (ms) : vrai dès qu'il a été lu sur assez d'images récentes. */
  vu(code: string, now: number): boolean;
  /** Nombre de codes encore en attente de confirmation (pour les tests). */
  enAttente(): number;
}

export function lectureStable(requises = LECTURES_REQUISES, fenetreMs = FENETRE_MS): LectureStable {
  // instants des images où chaque code a été lu, limités à la fenêtre
  const lectures = new Map<string, number[]>();
  let menage = 0;

  return {
    vu(code, now) {
      // ménage des codes lus une fois puis disparus (presque toutes les fausses lectures), au plus une fois par fenêtre
      if (now - menage >= fenetreMs) {
        for (const [c, t] of lectures) if (now - t[t.length - 1] >= fenetreMs) lectures.delete(c);
        menage = now;
      }
      const recentes = (lectures.get(code) ?? []).filter((t) => now - t < fenetreMs);
      // deux lectures du même code sur la même image (deux étiquettes identiques) ne comptent qu'une fois
      if (recentes[recentes.length - 1] !== now) recentes.push(now);
      lectures.set(code, recentes);
      return recentes.length >= requises;
    },
    enAttente: () => lectures.size,
  };
}
