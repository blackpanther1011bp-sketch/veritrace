// Suivi de la personne et des mains : MediaPipe (Google, licence Apache 2.0), servi par notre site (scripts/copy-miroir.mjs).
// Tout se calcule dans l'appareil : aucune image ne sort du navigateur.
import type { Hands, Results as ResultatMains } from "@mediapipe/hands";
import type { Results as ResultatPersonne, SelfieSegmentation } from "@mediapipe/selfie_segmentation";

export interface Suivi {
  /** Analyse deux copies de la même image ; `personne` et `mains` sont appelés avant la fin de la promesse. */
  analyser(pourPersonne: HTMLCanvasElement, pourMains: HTMLCanvasElement): Promise<void>;
  fermer(): void;
}

const charger = (src: string) =>
  new Promise<void>((ok, non) => {
    if (document.querySelector(`script[src="${src}"]`)) return ok();
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => ok();
    s.onerror = () => non(new Error(`Fichier introuvable : ${src}`));
    document.head.append(s);
  });

export async function creerSuivi(personne: (r: ResultatPersonne) => void, mains: (r: ResultatMains) => void): Promise<Suivi> {
  await charger("/miroir/personne/selfie_segmentation.js");
  await charger("/miroir/mains/hands.js");
  const { SelfieSegmentation: Detoureur, Hands: Mains } = window as unknown as { SelfieSegmentation: typeof SelfieSegmentation; Hands: typeof Hands };

  const detoureur = new Detoureur({ locateFile: (f) => `/miroir/personne/${f}` });
  detoureur.setOptions({ modelSelection: 1 });
  detoureur.onResults(personne);
  // l'un après l'autre : lancés ensemble, les deux moteurs se gênent
  await detoureur.initialize();

  const suiveur = new Mains({ locateFile: (f) => `/miroir/mains/${f}` });
  suiveur.setOptions({ maxNumHands: 2, modelComplexity: 1, minDetectionConfidence: 0.55, minTrackingConfidence: 0.55 });
  suiveur.onResults(mains);
  await suiveur.initialize();

  // ordinateur lent : modèle de main léger, puis mains suivies une image sur deux ; le contour, lui, reste à jour
  let [duree, tour, leger] = [0, 0, false];
  return {
    async analyser(pourPersonne, pourMains) {
      const t = performance.now();
      // les mains d'abord : leur squelette aide à les découper, il doit venir de la même image
      if (duree < 75 || tour % 2 === 0) await suiveur.send({ image: pourMains });
      await detoureur.send({ image: pourPersonne });
      duree += (performance.now() - t - duree) * 0.1;
      if (++tour === 25 && duree > 55 && !leger) {
        leger = true;
        suiveur.setOptions({ modelComplexity: 0 });
      }
    },
    fermer() {
      void detoureur.close();
      void suiveur.close();
    },
  };
}
