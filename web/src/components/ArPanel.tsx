import { useEffect, useRef, useState } from "react";
import { buildPanelModels, type PanelModels } from "../lib/ar3d";
import { GRADE_COLOR } from "../lib/grades";
import { t, tv } from "../lib/i18n";
import { track } from "../lib/track";
import type { Product } from "../lib/types";

type ModelViewer = HTMLElement & { canActivateAR: boolean; activateAR(): Promise<void> };
type Status = "loading" | "ready" | "error";

/**
 * Réalité augmentée ancrée : le panneau 3D de la note est posé sur une surface (table, étagère, sol)
 * et reste fixé dans l'espace quand on se déplace. iPhone : AR Quick Look (Safari) ; Android : WebXR (Chrome).
 * Chargé à la demande (moteur 3D d'environ 1 Mo).
 */
export default function ArPanel({ product, onClose }: { product: Product; onClose: () => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const viewer = useRef<ModelViewer | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [canAR, setCanAR] = useState(false);
  const [placing, setPlacing] = useState(false);

  useEffect(() => {
    let alive = true;
    let models: PanelModels | null = null;
    let mv: ModelViewer | null = null;
    let swing = 0;
    /** Léger balancement de gauche à droite : on voit le relief sans jamais perdre la note de vue. */
    const sway = (viewer: ModelViewer) => {
      const start = performance.now();
      const step = (now: number) => {
        viewer.setAttribute("camera-orbit", `${(-14 * Math.cos((now - start) / 1900)).toFixed(2)}deg 82deg 92%`);
        swing = requestAnimationFrame(step);
      };
      swing = requestAnimationFrame(step);
    };
    track("ar3d_view", { ean: product.ean, grade: product.global_grade });
    (async () => {
      try {
        await import("@google/model-viewer");
        models = await buildPanelModels(product);
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (!alive || !stage.current) return;
        mv = document.createElement("model-viewer") as ModelViewer;
        const attrs: Record<string, string> = {
          src: models.glb,
          // iPhone : notre fichier animé remplace la conversion automatique (qui donne un panneau fixe)
          ...(models.usdz ? { "ios-src": models.usdz } : {}),
          alt: t("ar3d.alt", { grade: product.global_grade, name: tv(product.name) }),
          // consigne lue par les lecteurs d'écran (sinon en anglais : « Use mouse, touch or arrow keys to move »)
          a11y: JSON.stringify({ "interaction-prompt": t("ar3d.controls") }),
          ar: "",
          // l'afficheur 3D place son image depuis la gauche : en arabe (droite à gauche), le panneau sortait du cadre
          dir: "ltr",
          "ar-modes": "webxr quick-look",
          "ar-placement": "floor",
          "camera-controls": "",
          "touch-action": "pan-y",
          "camera-orbit": "-14deg 82deg 92%",
          "shadow-intensity": "1",
          "interaction-prompt": "none",
          exposure: "1",
          ...(still ? {} : { autoplay: "" }),
        };
        for (const [k, v] of Object.entries(attrs)) mv.setAttribute(k, v);
        mv.className = "ar3d-viewer";
        // bouton RA par défaut de model-viewer masqué : on affiche le nôtre, plus visible
        const hidden = document.createElement("span");
        hidden.slot = "ar-button";
        hidden.style.display = "none";
        mv.appendChild(hidden);
        mv.addEventListener("load", () => {
          if (!alive || !mv) return;
          setCanAR(mv.canActivateAR);
          setStatus("ready");
          if (!still) sway(mv);
        });
        // une main sur le panneau : il s'arrête de se balancer
        mv.addEventListener("camera-change", (e) => {
          if ((e as CustomEvent<{ source: string }>).detail?.source === "user-interaction") cancelAnimationFrame(swing);
        });
        mv.addEventListener("error", () => alive && setStatus("error"));
        mv.addEventListener("ar-status", (e) => {
          const s = (e as CustomEvent<{ status: string }>).detail?.status;
          if (s === "session-started" || s === "object-placed") setPlacing(false);
          if (s === "failed" && alive) setPlacing(false);
        });
        stage.current.appendChild(mv);
        viewer.current = mv;
      } catch (err) {
        console.warn("Panneau 3D indisponible", err);
        if (alive) setStatus("error");
      }
    })();
    return () => {
      alive = false;
      cancelAnimationFrame(swing);
      mv?.remove();
      if (models) {
        URL.revokeObjectURL(models.glb);
        if (models.usdz) URL.revokeObjectURL(models.usdz);
      }
    };
  }, [product]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function place() {
    const mv = viewer.current;
    if (!mv) return;
    setPlacing(true);
    track("ar3d_place", { ean: product.ean, grade: product.global_grade });
    try {
      await mv.activateAR();
    } finally {
      // AR Quick Look s'ouvre par-dessus la page : rien à attendre de plus
      window.setTimeout(() => setPlacing(false), 1500);
    }
  }

  return (
    <div className="scrim" onClick={onClose}>
      <section className="sheet-dialog ar3d-sheet" role="dialog" aria-modal="true" aria-labelledby="ar3d-title" onClick={(e) => e.stopPropagation()}>
        <span className="handle" aria-hidden="true" />
        <h2 id="ar3d-title" className="dialog-title">
          {t("ar3d.title")}
        </h2>
        <div ref={stage} className="ar3d-stage" style={{ "--hue": GRADE_COLOR[product.global_grade] } as React.CSSProperties}>
          {status === "loading" && <p className="ar3d-msg">{t("ar3d.preparing")}</p>}
          {status === "error" && <p className="ar3d-msg">{t("ar3d.failed")}</p>}
        </div>
        {status === "ready" && canAR && (
          <p className="muted-sm">{t("ar3d.howto")}</p>
        )}
        {status === "ready" && !canAR && (
          <p className="muted-sm">{t("ar3d.unavailable")}</p>
        )}
        <button type="button" className="btn btn-primary" disabled={status !== "ready" || !canAR || placing} onClick={place}>
          {placing ? t("common.openingCamera") : t("ar3d.place")}
        </button>
        <button type="button" className="btn btn-text" onClick={onClose}>
          {t("common.close")}
        </button>
      </section>
    </div>
  );
}
