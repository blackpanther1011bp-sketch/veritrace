import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { GRADE_COLOR } from "../lib/grades";
import { t } from "../lib/i18n";
import type { Teinte } from "../lib/teintes";
import type { Grade } from "../lib/types";
import { IconChevron } from "./Icons";
import { DefsVetements, enPhoto, Vetement } from "./Vetement";

export interface Suspendu {
  cle: string;
  category: string;
  teinte: Teinte;
  grade: Grade;
  /** lu par les lecteurs d'écran : marque, modèle, note */
  nom: string;
  terne?: boolean;
}

const calme = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Étiquette en carton, au bout de sa ficelle : la note du vêtement. */
function EtiquetteNote({ grade }: { grade: Grade }) {
  return (
    <svg className="portant-etiquette" viewBox="0 0 60 104" aria-hidden="true">
      <path d="M8 2c14 6 22 16 24 32" fill="none" stroke="#efe6d0" strokeWidth="1.6" />
      <path d="M22 30h20l10 12v52c0 3-2 5-5 5H17c-3 0-5-2-5-5V42z" fill="#f7f1e3" />
      <circle cx="32" cy="39" r="3.4" fill="#3a3327" />
      <rect x="17" y="50" width="30" height="42" rx="3" fill={GRADE_COLOR[grade]} />
      <text x="32" y="80" textAnchor="middle" fontSize="27" fontWeight="700" fill="#0f1a14">
        {grade}
      </text>
    </svg>
  );
}

/**
 * Portant de boutique : les vêtements pendent à une barre que l'on fait glisser ; celui du milieu est sous le spot.
 * Le défilement est celui du navigateur (doigt, molette, clavier) ; le balancement suit sa vitesse.
 */
export function Portant({
  articles,
  actif,
  onActif,
  onOuvrir,
  depart = 0,
}: {
  articles: readonly Suspendu[];
  actif: number;
  onActif: (i: number) => void;
  onOuvrir: (i: number) => void;
  /** à l'ouverture, la barre glisse du premier vêtement jusqu'à celui-ci */
  depart?: number;
}) {
  const barre = useRef<HTMLUListElement>(null);
  const boucle = useRef(0);
  const mouvement = useRef({ x: 0, angle: 0, elan: 0, t: 0 });
  const signale = useRef(actif);
  const [pret, setPret] = useState(false);

  const pas = () => {
    const [a, b] = Array.from(barre.current?.children ?? []) as HTMLElement[];
    return a && b ? Math.abs(b.offsetLeft - a.offsetLeft) : 1;
  };

  const placer = useCallback(() => {
    const ul = barre.current;
    if (!ul) return 0;
    const position = Math.abs(ul.scrollLeft) / pas();
    Array.from(ul.children).forEach((li, i) => {
      const loin = Math.min(1, Math.abs(i - position));
      (li as HTMLElement).style.setProperty("--loin", loin.toFixed(3));
    });
    return position;
  }, []);

  const suivre = useCallback(() => {
    if (boucle.current) return;
    mouvement.current.t = performance.now();
    // la vitesse n'est connue qu'à la deuxième image : on n'arrête qu'après plusieurs images immobiles
    let repos = 0;
    const tourner = (maintenant: number) => {
      const ul = barre.current;
      if (!ul) return;
      const m = mouvement.current;
      const dt = Math.min(0.04, Math.max(0.001, (maintenant - m.t) / 1000));
      const vitesse = (ul.scrollLeft - m.x) / dt;
      m.t = maintenant;
      m.x = ul.scrollLeft;
      placer();
      // pendule amorti, poussé par la vitesse de la barre
      const cible = Math.max(-13, Math.min(13, vitesse * 0.012));
      m.elan += ((cible - m.angle) * 70 - m.elan * 5.5) * dt;
      m.angle += m.elan * dt;
      ul.style.setProperty("--balance", calme() ? "0" : m.angle.toFixed(2));
      repos = Math.abs(vitesse) > 1 || Math.abs(m.angle) > 0.08 || Math.abs(m.elan) > 0.4 ? 0 : repos + 1;
      if (repos < 8) boucle.current = requestAnimationFrame(tourner);
      else {
        boucle.current = 0;
        ul.style.setProperty("--balance", "0");
      }
    };
    boucle.current = requestAnimationFrame(tourner);
  }, [placer]);

  const aller = useCallback(
    (i: number, doux = true) => {
      const ul = barre.current;
      if (!ul) return;
      const sens = getComputedStyle(ul).direction === "rtl" ? -1 : 1;
      ul.scrollTo({ left: sens * i * pas(), behavior: doux && !calme() ? "smooth" : "auto" });
    },
    [],
  );

  // ouverture : le vêtement scanné d'abord, puis la barre amène la première alternative
  useLayoutEffect(() => {
    aller(calme() ? depart : 0, false);
    mouvement.current.x = barre.current?.scrollLeft ?? 0;
    placer();
    setPret(true);
    const minuterie = depart > 0 && !calme() ? window.setTimeout(() => Math.abs(barre.current?.scrollLeft ?? 1) < 2 && aller(depart), 650) : 0;
    return () => {
      window.clearTimeout(minuterie);
      cancelAnimationFrame(boucle.current);
      boucle.current = 0;
    };
  }, [aller, placer, depart, articles.length]);

  useEffect(() => {
    const surTaille = () => {
      aller(signale.current, false);
      placer();
    };
    window.addEventListener("resize", surTaille);
    return () => window.removeEventListener("resize", surTaille);
  }, [aller, placer]);

  const defile = () => {
    suivre();
    const i = Math.max(0, Math.min(articles.length - 1, Math.round(placer())));
    if (i !== signale.current) {
      signale.current = i;
      onActif(i);
    }
  };

  return (
    <div className="portant" role="group" aria-label={t("rack.label")}>
      <DefsVetements />
      <div className="portant-mur" aria-hidden="true">
        <span className="portant-spot" />
        <span className="portant-sol" />
      </div>
      <div className="portant-barre" aria-hidden="true" />
      <ul ref={barre} className={pret ? "portant-piste" : "portant-piste portant-attente"} onScroll={defile}>
        {articles.map((a, i) => (
          <li key={a.cle} className={a.terne ? "cintre cintre-terne" : "cintre"}>
            <button
              type="button"
              aria-current={i === actif ? "true" : undefined}
              onClick={() => (i === actif ? onOuvrir(i) : aller(i))}
              onFocus={(e) => e.currentTarget.matches(":focus-visible") && aller(i)}
            >
              <span className="cintre-ombre" aria-hidden="true">
                <Vetement category={a.category} teinte={a.teinte} />
              </span>
              <span className="cintre-pend">
                <Vetement category={a.category} teinte={a.teinte} />
                <EtiquetteNote grade={a.grade} />
              </span>
              <span className="sr-only">{a.nom}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="portant-nav">
        {articles.length > 1 && (
          <button type="button" className="portant-fleche" aria-label={t("rack.previous")} disabled={actif === 0} onClick={() => aller(actif - 1)}>
            <IconChevron size={22} className="fleche-avant" />
          </button>
        )}
        <div className="portant-centre">
          {/* dit sous le vêtement, pas seulement en bas de page : ce n'est pas le modèle exact */}
          {articles[actif] && enPhoto(articles[actif].category) && <p className="portant-mention">{t("rack.photo")}</p>}
          {articles.length > 1 && (
            <span className="portant-compte" aria-hidden="true">
              {articles.map((a, i) => (
                <span key={a.cle} className={i === actif ? "point point-actif" : "point"} />
              ))}
            </span>
          )}
        </div>
        {articles.length > 1 && (
          <button type="button" className="portant-fleche" aria-label={t("rack.next")} disabled={actif === articles.length - 1} onClick={() => aller(actif + 1)}>
            <IconChevron size={22} />
          </button>
        )}
      </div>
    </div>
  );
}
