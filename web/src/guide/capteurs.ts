// Les capteurs d'orientation du téléphone. Sur iPhone, il faut demander la permission pendant un appui.
import * as THREE from "three";
import { rotation } from "./regard";

type Evenement = { requestPermission?: () => Promise<string> };

/**
 * À appeler tout de suite pendant l'appui, avant toute attente : sinon iOS refuse sans rien demander. La réponse ne sert
 * pas : refusés, les capteurs n'envoient rien et la vue reste fixe ; certains navigateurs répondent « à demander » et
 * envoient quand même.
 */
export function demanderCapteurs(): Promise<unknown> {
  const E = (globalThis as { DeviceOrientationEvent?: Evenement }).DeviceOrientationEvent;
  return E?.requestPermission?.().catch(() => undefined) ?? Promise.resolve();
}

/** Suit le téléphone ; renvoie de quoi arrêter. Un ordinateur envoie parfois un événement vide : il ne compte pas. */
export function suivre(suite: (q: THREE.Quaternion) => void): () => void {
  const q = new THREE.Quaternion();
  const ecoute = (e: DeviceOrientationEvent) => {
    if (e.alpha === null || e.beta === null || e.gamma === null) return;
    const ecran = screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0;
    suite(rotation(e.alpha, e.beta, e.gamma, ecran, q));
  };
  window.addEventListener("deviceorientation", ecoute);
  return () => window.removeEventListener("deviceorientation", ecoute);
}

/** Lit de temps en temps la lumière de la pièce dans l'image : clarté de 0 à 1, et si elle tire vers l'orange ou le bleu. Rarement : relire l'image de la caméra arrête un instant le téléphone. */
export function mesurerLumiere(video: HTMLVideoElement, suite: (clarte: number, chaleur: number) => void): () => void {
  const t = document.createElement("canvas");
  [t.width, t.height] = [16, 16];
  const c = t.getContext("2d", { willReadFrequently: true });
  const lire = () => {
    if (!c || video.readyState < 2) return;
    c.drawImage(video, 0, 0, 16, 16);
    const px = c.getImageData(0, 0, 16, 16).data;
    let [r, v, b] = [0, 0, 0];
    for (let i = 0; i < px.length; i += 4) [r, v, b] = [r + px[i], v + px[i + 1], b + px[i + 2]];
    const n = (px.length / 4) * 255;
    suite((0.3 * r + 0.59 * v + 0.11 * b) / n, ((r - b) / n) * 0.5);
  };
  const premier = window.setTimeout(lire, 500);
  const minuteur = window.setInterval(lire, 3000);
  return () => {
    window.clearTimeout(premier);
    window.clearInterval(minuteur);
  };
}
