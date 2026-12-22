// Lectures de la base sur un réseau capricieux (Wi-Fi d'une école, magasin) : il arrive que le serveur réponde et que la
// réponse se perde. On redemande alors une seconde fois sans attendre l'échec de la première ; la première réponse
// arrivée gagne. Réservé aux lectures : redemander n'y change rien. Une écriture (avis, passeport…) n'est jamais relancée.
// Aucune dépendance au navigateur : testé avec Node (relance.test.ts).

export interface Delais {
  /** sans réponse au bout de ce délai, seconde demande en parallèle */
  second: number;
  /** après un échec franc (réseau coupé, erreur du serveur), courte pause avant la seconde demande */
  pause: number;
  /** délai maximal pour l'ensemble */
  limite: number;
}

export const DELAIS: Delais = { second: 4_000, pause: 500, limite: 12_000 };

/** Fonctions de la base qui ne font que lire. */
const LECTURES = /\/rest\/v1\/rpc\/(get_product|get_alternatives_json|passport_social|passeport_par_lien)(\?|$)/;

export function estLecture(url: string, method = "GET"): boolean {
  return method === "GET" || (method === "POST" && LECTURES.test(url));
}

/** Lance `demande`, une seconde fois si besoin ; renvoie la première bonne réponse, sinon le dernier échec. */
export function avecRelance(demande: (signal: AbortSignal) => Promise<Response>, delais: Delais = DELAIS, enLigne: () => boolean = () => true): Promise<Response> {
  return new Promise((resolve, reject) => {
    const annulations: AbortController[] = [];
    let enCours = 0;
    let relancee = false;
    let finie = false;

    const finir = (rendre: () => void) => {
      if (finie) return;
      finie = true;
      clearTimeout(minuterie);
      clearTimeout(fin);
      rendre();
      // l'autre demande ne sert plus à rien
      annulations.forEach((a) => a.abort());
    };
    const echec = (rendre: () => void) => {
      if (finie) return;
      if (!relancee && enLigne()) {
        clearTimeout(minuterie);
        minuterie = setTimeout(relancer, delais.pause);
        relancee = true;
        enAttente = true;
      } else if (enCours === 0 && !enAttente) finir(rendre);
    };
    const lancer = () => {
      const annulation = new AbortController();
      annulations.push(annulation);
      enCours++;
      demande(annulation.signal).then(
        (r) => {
          enCours--;
          if (r.status >= 500) echec(() => resolve(r));
          else finir(() => resolve(r));
        },
        (e) => {
          enCours--;
          echec(() => reject(e));
        },
      );
    };
    const relancer = () => {
      relancee = true;
      enAttente = false;
      if (!finie) lancer();
    };

    let enAttente = false;
    let minuterie = setTimeout(relancer, delais.second);
    const fin = setTimeout(() => finir(() => reject(new DOMException("Délai dépassé", "TimeoutError"))), delais.limite);
    lancer();
  });
}
