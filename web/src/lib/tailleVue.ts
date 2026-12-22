import type { Size } from "./arGeometry";

/**
 * Taille affichée de la vue caméra, toujours à jour.
 * Quand on tourne un iPhone, Safari annonce le changement avant d'avoir fini la mise en page : la mesure prise à ce
 * moment-là (812 × 812 au lieu de 375 × 812, relevé sur un vrai téléphone) restait ensuite pour de bon. La zone lue
 * n'était plus celle du cadre et l'étiquette n'était jamais lue. On suit donc l'élément lui-même, et la boucle de
 * lecture appelle `mesurer` à chaque image.
 */
export function suivreTaille(element: { current: HTMLElement | null }, vue: { current: Size }, change: () => void): { mesurer: () => void; arreter: () => void } {
  const mesurer = () => {
    const el = element.current;
    if (!el) return;
    const width = el.clientWidth;
    const height = el.clientHeight;
    if (width === vue.current.width && height === vue.current.height) return;
    vue.current = { width, height };
    change();
  };
  mesurer();
  window.addEventListener("resize", mesurer);
  const suivi = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(mesurer);
  if (element.current) suivi?.observe(element.current);
  return {
    mesurer,
    arreter: () => {
      window.removeEventListener("resize", mesurer);
      suivi?.disconnect();
    },
  };
}
