import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { GRADE_COLOR, GRADES } from "../lib/grades";
import { t } from "../lib/i18n";
import type { Teinte } from "../lib/teintes";
import type { Grade } from "../lib/types";
import { IconChevron } from "./Icons";
import { type Accroche, accroche, DefsVetements, enPhoto, Vetement } from "./Vetement";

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

/** Où la ficelle est nouée sur la tige du cintre, et où tombe l'œillet : repère 240 × 320 du vêtement. */
const FICELLE: Record<Accroche, { noeud: number; oeillet: number }> = {
  cintre: { noeud: 42, oeillet: 88 },
  pinces: { noeud: 52, oeillet: 98 },
  capuche: { noeud: 24, oeillet: 104 },
};

/**
 * L'étiquette de l'accueil en petit : même papier, même œillet, et la pastille ronde de la fiche avec son échelle de A à E.
 * Elle est nouée à la tige du cintre et se balance autour de ce nœud.
 */
function EtiquetteNote({ grade, category }: { grade: Grade; category: string }) {
  const { noeud: n, oeillet: o } = FICELLE[accroche(category)];
  return (
    <svg className="portant-etiquette" viewBox="0 0 240 320" aria-hidden="true" style={{ transformOrigin: `50% ${(n / 320) * 100}%` }}>
      <g fill="none" strokeLinecap="round">
        <path d={`M117 ${n + 1}C113 ${n + 18} 117 ${o - 16} 120 ${o}M123 ${n + 1}C128 ${n + 16} 124 ${o - 18} 120 ${o}`} stroke="#000" strokeOpacity=".3" strokeWidth="1.4" transform="translate(1.6 2)" />
        <path d={`M123 ${n + 1}C128 ${n + 16} 124 ${o - 18} 120 ${o}`} stroke="#cdbf9f" strokeWidth="1.3" />
      </g>
      <g className="portant-papier">
        <path fillRule="evenodd" d={`M96 ${o + 3}l17-11h14l17 11v63a4 4 0 0 1-4 4h-40a4 4 0 0 1-4-4ZM120 ${o - 3.2}a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 1 0 0-6.4Z`} fill="url(#vt-papier)" />
        <path d={`M96.4 ${o + 3.2}l16.7-10.8h13.8l16.7 10.8`} fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth=".8" />
        <circle cx="120" cy={o} r="4.3" fill="none" stroke="#b9b29f" strokeWidth="1.7" />
      </g>
      <path d={`M117 ${n + 1}C113 ${n + 18} 117 ${o - 16} 120 ${o}`} fill="none" stroke="#efe5cb" strokeWidth="1.4" strokeLinecap="round" />
      <path d={`M116 ${n - 1.5}q4 3 8 0M116 ${n + 1}q4 3 8 0`} fill="none" stroke="#efe5cb" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="120" cy={o + 28} r="17.5" fill={GRADE_COLOR[grade]} />
      <text x="120" y={o + 35.8} textAnchor="middle" className="portant-lettre">
        {grade}
      </text>
      {GRADES.map((g, i) => (
        <rect key={g} x={101.6 + i * 7.6} y={o + (g === grade ? 53.5 : 55)} width="6.4" height={g === grade ? 8 : 5} rx="1.6" fill={GRADE_COLOR[g]} opacity={g === grade ? 1 : 0.42} />
      ))}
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
                <EtiquetteNote grade={a.grade} category={a.category} />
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
          {/* au-delà de 12 vêtements, les points ne tiennent plus sur un petit téléphone */}
          {articles.length > 12 ? (
            <span className="portant-numero" aria-hidden="true" dir="ltr">
              {actif + 1} / {articles.length}
            </span>
          ) : (
            articles.length > 1 && (
              <span className="portant-compte" aria-hidden="true">
                {articles.map((a, i) => (
                  <span key={a.cle} className={i === actif ? "point point-actif" : "point"} />
                ))}
              </span>
            )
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
