// Visuels du tableau des études (page Équipe) : trame tissée de l'échantillon, ruban du parcours, colonnes de notes,
// anneaux. Dessinés en SVG, sans bibliothèque. Toutes les valeurs restent écrites en chiffres à côté du dessin.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { nombre } from "../lib/etudesCalc";

const mouvementReduit = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Nombre qui défile de l'ancienne valeur à la nouvelle (affiché directement si les animations sont réduites). */
export function Compteur({ valeur, suffixe = "" }: { valeur: number; suffixe?: string }) {
  const [vu, setVu] = useState(() => (mouvementReduit() ? valeur : 0));
  const depart = useRef(vu);
  useEffect(() => {
    const de = depart.current;
    if (de === valeur || mouvementReduit() || document.hidden) {
      depart.current = valeur;
      setVu(valeur);
      return;
    }
    const debut = performance.now();
    let image = 0;
    const pas = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - debut) / 1100));
      const v = Math.round(de + (valeur - de) * (1 - (1 - p) ** 4));
      depart.current = v;
      setVu(v);
      if (p < 1) image = requestAnimationFrame(pas);
    };
    image = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(image);
  }, [valeur]);
  return (
    <>
      {nombre(vu)}
      {suffixe}
    </>
  );
}

// --- Trame : un point de tissage par visite, jusqu'à l'échantillon représentatif ------------------------------

const COLONNES = 35;
const PAS = 10;

/** Fil horizontal ou vertical, une maille sur deux (armure toile). Le tissage part du bas, en aller-retour. */
function maille(i: number, rangs: number) {
  const r = Math.floor(i / COLONNES);
  const c = r % 2 ? COLONNES - 1 - (i % COLONNES) : i % COLONNES;
  const x = c * PAS;
  const y = (rangs - 1 - r) * PAS;
  return (c + r) % 2 ? { x: x + 0.4, y: y + 2, width: 9.2, height: 6 } : { x: x + 2, y: y + 0.4, width: 6, height: 9.2 };
}

export function Trame({ faits, total, description }: { faits: number; total: number; description: string }) {
  const rangs = Math.ceil(total / COLONNES);
  const n = Math.min(faits, total);
  const fond: string[] = [];
  for (let i = n; i < total; i++) {
    const m = maille(i, rangs);
    fond.push(`M${m.x} ${m.y}h${m.width}v${m.height}h${-m.width}z`);
  }
  // le tissage dure 1,2 s au plus, quel que soit le nombre de visites
  const delai = Math.min(40, 1200 / Math.max(1, n));
  return (
    <svg className="et-trame" viewBox={`0 0 ${COLONNES * PAS} ${rangs * PAS}`} role="img" aria-label={description}>
      <path d={fond.join("")} className="et-trame-fond" />
      {Array.from({ length: n }, (_, i) => (
        <rect key={i} {...maille(i, rangs)} rx={1.4} className="et-maille" style={{ animationDelay: `${Math.round(i * delai)}ms` }} />
      ))}
    </svg>
  );
}

// --- Ruban du parcours : l'épaisseur suit le nombre de visites à chaque étape ----------------------------------

export interface Etape {
  cle: string;
  nom: string;
  valeur: number;
  sous: string;
}

export function Ruban({ etapes, etiquette }: { etapes: Etape[]; etiquette: string }) {
  const max = Math.max(1, ...etapes.map((e) => e.valeur));
  const demi = etapes.map((e) => (e.valeur > 0 ? Math.max(1.5, (48 * e.valeur) / max) : 0.4));
  const n = etapes.length;
  const bord = (signe: 1 | -1) => {
    const pts: string[] = [];
    demi.forEach((h, i) => {
      const y = (50 + signe * h).toFixed(1);
      pts.push(`${i * 100 + 30},${y}`, `${i * 100 + 70},${y}`);
    });
    return pts;
  };
  const courbe = (pts: string[]) =>
    pts
      .map((p, k) => {
        if (k === 0) return "";
        const [x0, y0] = pts[k - 1].split(",").map(Number);
        const [x1, y1] = p.split(",").map(Number);
        const xm = (x0 + x1) / 2;
        return `C${xm},${y0} ${xm},${y1} ${x1},${y1}`;
      })
      .join(" ");
  const haut = [`0,${50 - demi[0]}`, ...bord(-1), `${n * 100},${50 - demi[n - 1]}`];
  const bas = [`0,${50 + demi[0]}`, ...bord(1), `${n * 100},${50 + demi[n - 1]}`].reverse();
  const d = `M${haut[0]} ${courbe(haut)} L${bas[0]} ${courbe(bas)} Z`;
  return (
    <div className="et-ruban">
      <svg viewBox={`0 0 ${n * 100} 100`} preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="et-ruban-couleur">
            <stop offset="0" stopColor="var(--viz-accent)" />
            <stop offset="1" stopColor="var(--viz-accent-fort)" />
          </linearGradient>
        </defs>
        <path d={d} fill="url(#et-ruban-couleur)" />
      </svg>
      <ol aria-label={etiquette}>
        {etapes.map((e) => (
          <li key={e.cle}>
            <span className="viz-valeur">
              <Compteur valeur={e.valeur} />
            </span>
            <span className="et-ruban-nom">{e.nom}</span>
            <small>{e.sous}</small>
          </li>
        ))}
      </ol>
    </div>
  );
}

// --- Colonnes de notes A à E -----------------------------------------------------------------------------------

export function Colonnes({ lignes, etiquette }: { lignes: { cle: string; nom: string; valeur: number; sous: string; couleur: string; pied: ReactNode }[]; etiquette: string }) {
  const max = Math.max(1, ...lignes.map((l) => l.valeur));
  return (
    <ul className="et-colonnes" aria-label={etiquette}>
      {lignes.map((l) => (
        <li key={l.cle}>
          <span className="et-sr">{l.nom}</span>
          <span className="et-colonne">
            <span className="viz-valeur">{nombre(l.valeur)}</span>
            <span className="et-colonne-barre" aria-hidden="true" style={{ height: `${(100 * l.valeur) / max}%`, background: l.couleur }} />
          </span>
          {l.pied}
          <small>{l.sous}</small>
        </li>
      ))}
    </ul>
  );
}

// --- Anneaux de proportion -------------------------------------------------------------------------------------

export function Anneaux({ lignes, etiquette }: { lignes: { cle: string; nom: string; sous: string; part: number }[]; etiquette: string }) {
  return (
    <ul className="et-anneaux" aria-label={etiquette}>
      {lignes.map((l) => (
        <li key={l.cle}>
          <span className="et-anneau">
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <circle cx="50" cy="50" r="43" className="et-anneau-fond" />
              {l.part > 0 && <circle cx="50" cy="50" r="43" pathLength={100} strokeDasharray={`${l.part} 100`} transform="rotate(-90 50 50)" className="et-anneau-part" />}
            </svg>
            <span className="viz-valeur">{l.part} %</span>
          </span>
          <span className="et-anneau-nom">
            {l.nom}
            <small>{l.sous}</small>
          </span>
        </li>
      ))}
    </ul>
  );
}
