// Graphiques légers en SVG pour le tableau des études (page Équipe). Une seule couleur de données (--viz-accent,
// validée : saturation, bande de clarté, contraste 5:1 sur la carte blanche) ; les noms et les valeurs restent
// dans les couleurs du texte. Chaque valeur est lisible sans survol : étiquettes, colonnes de chiffres ou tableau.

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { echelle, etiquettesVisibles, FIABILITE_LIBELLE, fiabilite, margeErreur, nombre, SEUIL_REPRESENTATIF, SEUIL_TENDANCE } from "../lib/etudesCalc";

// --- Courbe (une série) avec réticule, bulle et navigation au clavier -------------------------------------------

export interface PointCourbe {
  /** libellé complet du point, dans la bulle et l'annonce (« sem. du 2 nov. ») */
  label: string;
  /** libellé court sous l'axe (« 2 nov. ») ; par défaut, le libellé complet */
  axe?: string;
  valeur: number;
  /** précision secondaire dans la bulle (« 0 scan ») */
  detail?: string;
}

const HAUT = 260;
const M = { haut: 14, droite: 34, bas: 30, gauche: 34 };

export function Courbe({ points, unite, description }: { points: PointCourbe[]; unite: [string, string]; description: string }) {
  const boite = useRef<HTMLDivElement>(null);
  const [largeur, setLargeur] = useState(640);
  const [actif, setActif] = useState<number | null>(null);
  const annonce = useId();

  // mesurée avant l'affichage : la courbe ne change pas de taille sous les yeux
  useLayoutEffect(() => {
    const el = boite.current;
    if (!el) return;
    const mesurer = () => setLargeur(Math.max(260, Math.round(el.clientWidth)));
    mesurer();
    const ro = new ResizeObserver(mesurer);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = points.length;
  const { max, graduations } = echelle(Math.max(0, ...points.map((p) => p.valeur)));
  const larg = largeur - M.gauche - M.droite;
  const haut = HAUT - M.haut - M.bas;
  const x = (i: number) => M.gauche + (n <= 1 ? larg / 2 : (i * larg) / (n - 1));
  const y = (v: number) => M.haut + haut - (v / max) * haut;
  const ligne = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.valeur).toFixed(1)}`).join(" ");
  const aire = n > 1 ? `${ligne} L${x(n - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z` : "";
  // largeur d'une étiquette de l'axe, surestimée (13 px : environ 6 px par caractère, on compte 7) : jamais de chevauchement
  const largEtiquette = Math.max(...points.map((pt) => (pt.axe ?? pt.label).length), 1) * 7 + 4;
  const visibles = new Set(etiquettesVisibles(n, larg, largEtiquette));
  const texteUnite = (v: number) => `${nombre(v)} ${v < 2 ? unite[0] : unite[1]}`;

  function versIndex(e: PointerEvent<SVGRectElement>) {
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * largeur;
    const i = n <= 1 ? 0 : Math.round(((px - M.gauche) / larg) * (n - 1));
    setActif(Math.min(n - 1, Math.max(0, i)));
  }

  function clavier(e: KeyboardEvent<HTMLDivElement>) {
    if (!n) return;
    const courant = actif ?? n - 1;
    const suivant =
      e.key === "ArrowLeft" ? courant - 1 : e.key === "ArrowRight" ? courant + 1 : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : null;
    if (suivant === null) return;
    e.preventDefault();
    setActif(Math.min(n - 1, Math.max(0, suivant)));
  }

  const p = actif !== null ? points[actif] : null;
  // bulle : à côté du réticule (jamais sur le point), à gauche quand le point est près du bord droit
  const bulleX = actif !== null ? x(actif) : 0;
  const bulleAGauche = bulleX > largeur - 190;
  const dernier = n ? points[n - 1] : null;

  return (
    <div
      ref={boite}
      className="viz-courbe"
      tabIndex={0}
      role="group"
      aria-label={`${description} Flèches gauche et droite pour parcourir les points.`}
      onKeyDown={clavier}
      onFocus={() => setActif((a) => a ?? (n ? n - 1 : null))}
      onBlur={() => setActif(null)}
    >
      <svg width={largeur} height={HAUT} viewBox={`0 0 ${largeur} ${HAUT}`} aria-hidden="true">
        {graduations.map((g) => (
          <g key={g}>
            <line x1={M.gauche} x2={largeur - M.droite} y1={y(g)} y2={y(g)} className={g === 0 ? "viz-axe" : "viz-grille"} />
            <text x={M.gauche - 8} y={y(g)} dy="0.32em" textAnchor="end" className="viz-tick">
              {nombre(g)}
            </text>
          </g>
        ))}
        {points.map((pt, i) =>
          visibles.has(i) ? (
            <text key={pt.label + i} x={x(i)} y={HAUT - 8} textAnchor={n > 1 && i === 0 ? "start" : n > 1 && i === n - 1 ? "end" : "middle"} className="viz-tick">
              {pt.axe ?? pt.label}
            </text>
          ) : null,
        )}
        <defs>
          <linearGradient id={`${annonce}-aire`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--viz-accent)" stopOpacity="0.38" />
            <stop offset="1" stopColor="var(--viz-accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {aire && <path d={aire} fill={`url(#${annonce}-aire)`} />}
        {n > 1 && <path key={points.map((pt) => pt.valeur).join()} d={ligne} pathLength={1} className="viz-ligne-trace" />}
        {actif !== null && <line x1={x(actif)} x2={x(actif)} y1={M.haut} y2={y(0)} className="viz-reticule" />}
        {/* point final (toujours), point actif (survol ou clavier) : anneau de 2 px couleur de la carte */}
        {dernier && <circle cx={x(n - 1)} cy={y(dernier.valeur)} r={4.5} className="viz-point" />}
        {actif !== null && actif !== n - 1 && p && <circle cx={x(actif)} cy={y(p.valeur)} r={4.5} className="viz-point" />}
        {/* étiquette directe du dernier point seulement */}
        {dernier && (
          <text x={x(n - 1) + 9} y={y(dernier.valeur)} dy="0.32em" className="viz-etiquette">
            {nombre(dernier.valeur)}
          </text>
        )}
        <rect
          x={M.gauche - 12}
          y={0}
          width={larg + 24}
          height={HAUT}
          fill="transparent"
          onPointerMove={versIndex}
          onPointerDown={versIndex}
          onPointerLeave={() => setActif(null)}
        />
      </svg>
      {p && (
        <div className={bulleAGauche ? "viz-bulle a-gauche" : "viz-bulle"} style={{ left: bulleX }}>
          <strong>
            <span className="viz-cle" aria-hidden="true" />
            {texteUnite(p.valeur)}
          </strong>
          <span>{p.label}</span>
          {p.detail && <span>{p.detail}</span>}
        </div>
      )}
      <p id={annonce} className="et-sr" aria-live="polite">
        {p ? `${p.label} : ${texteUnite(p.valeur)}${p.detail ? `, ${p.detail}` : ""}` : ""}
      </p>
    </div>
  );
}

// --- Barres horizontales et jauges ----------------------------------------------------------------------------

export interface LigneBarre {
  cle: string;
  nom: ReactNode;
  /** précision sous le nom (« 4 sur 5 ») */
  sous?: string;
  /** élément devant le nom (pastille de note) */
  avant?: ReactNode;
  valeur: number;
  /** texte de la valeur au bout de la barre (un seul nombre) ; par défaut, la valeur */
  affiche?: string;
  /** détail au survol (le même détail reste lisible ailleurs : tableau ou texte) */
  bulle?: string;
}

/**
 * Barres d'une même grandeur : longueur proportionnelle à `total` (jauges, avec piste) ou au plus grand (barres).
 * Une valeur nulle ne dessine rien ; la valeur s'affiche toujours en chiffres.
 */
export function Barres({ lignes, total, piste = false, etiquette }: { lignes: LigneBarre[]; total?: number; piste?: boolean; etiquette: string }) {
  const ref = total ?? Math.max(0, ...lignes.map((l) => l.valeur));
  return (
    <ul className="viz-lignes" aria-label={etiquette}>
      {lignes.map((l) => {
        const part = ref > 0 ? Math.min(100, (100 * l.valeur) / ref) : 0;
        return (
          <li key={l.cle} className="viz-ligne" title={l.bulle}>
            <span className="viz-ligne-nom">
              {l.avant}
              <span>
                {l.nom}
                {l.sous && <small>{l.sous}</small>}
              </span>
            </span>
            <span className={piste ? "viz-piste avec-fond" : "viz-piste"} aria-hidden="true">
              {l.valeur > 0 && <span className="viz-barre" style={{ width: `max(4px, ${part.toFixed(2)}%)` }} />}
            </span>
            <span className="viz-valeur">{l.affiche ?? nombre(l.valeur)}</span>
          </li>
        );
      })}
    </ul>
  );
}

// --- Fiabilité d'un échantillon : icône (forme) + mot, jamais la couleur seule ------------------------------------

function IconeFiabilite({ niveau }: { niveau: "indicatif" | "tendance" | "representatif" }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <circle cx="6" cy="6" r="4.75" fill={niveau === "representatif" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" />
      {niveau === "tendance" && <path d="M6 1.25 A4.75 4.75 0 0 1 6 10.75 Z" fill="currentColor" />}
    </svg>
  );
}

export function Fiabilite({ n, proportion = true }: { n: number; proportion?: boolean }) {
  const niveau = fiabilite(n);
  const marge = proportion ? margeErreur(n) : null;
  const pourquoi =
    niveau === "indicatif"
      ? `moins de ${SEUIL_TENDANCE} : chiffre indicatif`
      : niveau === "tendance"
        ? `entre ${SEUIL_TENDANCE} et ${SEUIL_REPRESENTATIF - 1} : tendance`
        : `${SEUIL_REPRESENTATIF} ou plus : représentatif`;
  return (
    <span className={`et-fiab et-fiab-${niveau}`} title={`Échantillon de ${nombre(n)} (${pourquoi})${marge !== null ? `, marge d'erreur ±${marge} points` : ""}`}>
      <IconeFiabilite niveau={niveau} />
      {FIABILITE_LIBELLE[niveau]}
    </span>
  );
}
