// Mode présentation des tableaux de l'équipe : sans filtres ni barre du haut (Échap pour sortir). Il ne dépend pas du
// navigateur : le vrai plein écran est demandé en plus, et peut être refusé (navigateur intégré, iPhone) sans rien
// bloquer.

import { useEffect, useRef, useState } from "react";

export function usePresentation() {
  const ecran = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState(false);
  const [astuce, setAstuce] = useState(false);
  useEffect(() => {
    if (!scene) return;
    window.scrollTo(0, 0);
    const suivre = () => {
      if (document.fullscreenElement) setAstuce(false);
      else setScene(false);
    };
    // en vrai plein écran, Échap est géré par le navigateur (fullscreenchange)
    const clavier = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.fullscreenElement) setScene(false);
    };
    const montrer = setTimeout(() => setAstuce(!document.fullscreenElement), 800);
    const cacher = setTimeout(() => setAstuce(false), 8000);
    document.addEventListener("fullscreenchange", suivre);
    document.addEventListener("keydown", clavier);
    return () => {
      clearTimeout(montrer);
      clearTimeout(cacher);
      setAstuce(false);
      document.removeEventListener("fullscreenchange", suivre);
      document.removeEventListener("keydown", clavier);
    };
  }, [scene]);

  function basculer() {
    if (scene) {
      setScene(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      return;
    }
    setScene(true);
    try {
      // refus ou fonction absente : la présentation reste ouverte dans la fenêtre
      void ecran.current?.requestFullscreen?.()?.catch(() => {});
    } catch {
      // même cas, sur un navigateur qui lève l'erreur tout de suite
    }
  }

  return { ecran, scene, astuce, basculer };
}
