// Dessins de la page « Étude pro » : place d'un vêtement dans son rayon (un point = 1 % du registre), gestes des
// acheteurs devant la note, marques qui auraient assez de vues. SVG et CSS, sans bibliothèque ; chaque valeur utile est
// aussi écrite en toutes lettres à côté du dessin.

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { bornes, graduations, mieuxQue, noteDuCentile, piles, vuesMarque } from "../lib/etudeProCalc";
import { MARQUES, type Rayon } from "../lib/etudeProDonnees";
import { margeErreur, nombre } from "../lib/etudesCalc";
import { GRADE_COLOR, GRADES } from "../lib/grades";
import type { Grade } from "../lib/types";
import { GradeBadge } from "./Grade";

function useLargeur(depart: number) {
  const boite = useRef<HTMLDivElement>(null);
  const [largeur, setLargeur] = useState(depart);
  useLayoutEffect(() => {
    const el = boite.current;
    if (!el) return;
    const mesurer = () => setLargeur(Math.max(240, Math.round(el.clientWidth)));
    mesurer();
    const ro = new ResizeObserver(mesurer);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { boite, largeur };
}

/** Bulle placée au-dessus d'un point du dessin, gardée dans la carte. */
function Bulle({ x, y, largeur, children }: { x: number; y: number; largeur: number; children: ReactNode }) {
  return (
    <div className="viz-bulle ep-bulle" style={{ left: Math.max(90, Math.min(largeur - 90, x)), top: y }}>
      {children}
    </div>
  );
}

// --- Place dans le rayon --------------------------------------------------------------------------------------

export interface Repere {
  points: number;
  nom: string;
  court: string;
}

const HAUT = 74;
const BAS = 60;

export function Place({ rayon, reperes, mien }: { rayon: Rayon; reperes: Repere[]; mien: number | null }) {
  const { boite, largeur: L } = useLargeur(900);
  const [actif, setActif] = useState<number | null>(null);
  const etroit = L < 560;
  const colonnes = Math.max(15, Math.min(44, Math.round((L - 20) / 23)));
  const pas = (L - 20) / colonnes;
  const points = piles(rayon.points, colonnes);
  const sol = HAUT + (Math.max(...points.map((p) => p.rang)) + 1) * pas;
  const [lo, hi] = bornes(rayon.points);
  const x = (v: number) => 10 + Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * (L - 20);
  const cx = (c: number) => 10 + (c + 0.5) * pas;
  const cy = (r: number) => sol - (r + 0.5) * pas;
  const fins = [10, 30, 60, 80].map((c) => x(rayon.points[c - 1]));
  // étiquette centrée sur son trait, sans sortir du dessin (7,2 px par caractère, compté large)
  const milieu = (v: number, texte: string) => Math.max(texte.length * 3.6, Math.min(L - texte.length * 3.6, x(v)));
  const etiquetteMien = mien ? `Le vôtre : ${nombre(mien)}` : "";
  const p = actif === null ? null : points[actif];
  return (
    <div ref={boite} className="ep-dessin">
      <svg
        width={L}
        height={sol + BAS}
        viewBox={`0 0 ${L} ${sol + BAS}`}
        role="img"
        aria-label={`Répartition du coût environnemental, ${rayon.type.toLowerCase()} : de ${nombre(rayon.points[0])} à plus de ${nombre(hi)} points.${mien ? ` Un vêtement à ${nombre(mien)} points fait mieux que ${mieuxQue(rayon.points, mien)} % du rayon.` : ""}`}
        onPointerLeave={() => setActif(null)}
      >
        {points.map((d, i) => (
          <circle key={d.centile} cx={cx(d.colonne)} cy={cy(d.rang)} r={pas / 2 - 1.2} fill={GRADE_COLOR[noteDuCentile(d.centile)]} onPointerEnter={() => setActif(i)} />
        ))}
        {graduations(lo, hi, etroit ? 6 : 8)
          .filter((v) => x(v) > 16 && x(v) < L - 116)
          .map((v) => (
            <text key={v} x={x(v)} y={sol + 18} textAnchor="middle" className="viz-tick">
              {nombre(v)}
            </text>
          ))}
        <text x={L - 10} y={sol + 18} textAnchor="end" className="viz-tick">
          {nombre(hi)} et plus
        </text>
        {GRADES.map((g, i) => {
          const x0 = i === 0 ? 10 : fins[i - 1];
          const l = Math.max(2, (i === 4 ? L - 10 : fins[i]) - x0 - 2);
          return (
            <g key={g}>
              <rect x={x0} y={sol + 30} width={l} height={22} rx={4} fill={GRADE_COLOR[g]} />
              {l > 16 && (
                <text x={x0 + l / 2} y={sol + 46} textAnchor="middle" className="ep-lettre">
                  {g}
                </text>
              )}
            </g>
          );
        })}
        {reperes.map((r) => {
          const texte = etroit ? r.court : r.nom;
          return (
            <g key={r.nom}>
              <line x1={x(r.points)} x2={x(r.points)} y1={48} y2={sol} className="ep-repere" />
              <text x={milieu(r.points, texte)} y={42} textAnchor="middle" className="ep-etiquette">
                {texte}
              </text>
            </g>
          );
        })}
        {mien && (
          <g>
            <line x1={x(mien)} x2={x(mien)} y1={22} y2={sol} className="ep-mien" />
            <text x={milieu(mien, etiquetteMien)} y={16} textAnchor="middle" className="ep-etiquette">
              {etiquetteMien}
            </text>
          </g>
        )}
      </svg>
      {p && (
        <Bulle x={cx(p.colonne)} y={cy(p.rang)} largeur={L}>
          <strong>{nombre(p.points)} points</strong>
          <span>{p.centile} % du rayon fait aussi bien ou mieux</span>
        </Bulle>
      )}
    </div>
  );
}

// --- Gestes devant la note ------------------------------------------------------------------------------------

export interface LigneGestes {
  cle: string;
  note: Grade;
  nom: string;
  sous: string;
  vues: number;
  alternatives: number;
  detail: number;
}

const ECHELLE = 70;

function Barre({ part, marge, serie }: { part: number; marge: number; serie: 1 | 2 }) {
  const pc = (v: number) => `${(100 * Math.max(0, Math.min(ECHELLE, v))) / ECHELLE}%`;
  return (
    <span className="ep-barre">
      <span className="ep-piste" aria-hidden="true">
        <span className={`ep-serie-${serie}`} style={{ width: pc(part) }} />
        <i style={{ left: pc(part - marge), width: pc(2 * marge) }} />
      </span>
      <b>{part} %</b>
    </span>
  );
}

export function Gestes({ lignes, etiquette }: { lignes: LigneGestes[]; etiquette: string }) {
  const part = (n: number, l: LigneGestes) => Math.round((100 * n) / l.vues);
  return (
    <table className="ep-gestes">
      <caption className="et-sr">{etiquette}</caption>
      <thead>
        <tr>
          <th scope="col" className="ep-vide">
            <span className="et-sr">Vêtement</span>
          </th>
          <th scope="col">
            <i className="ep-serie-1" aria-hidden="true" />
            Regardent une alternative
          </th>
          <th scope="col">
            <i className="ep-serie-2" aria-hidden="true" />
            Ouvrent le détail de la note
          </th>
        </tr>
      </thead>
      <tbody>
        {lignes.map((l) => {
          const marge = margeErreur(l.vues) ?? 0;
          return (
            <tr key={l.cle}>
              <th scope="row">
                <span className="ep-vetement">
                  <GradeBadge grade={l.note} size={34} />
                  <span>
                    {l.nom}
                    <small>{l.sous}</small>
                  </span>
                </span>
              </th>
              <td>
                <Barre part={part(l.alternatives, l)} marge={marge} serie={1} />
              </td>
              <td>
                <Barre part={part(l.detail, l)} marge={marge} serie={2} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// --- Marques qui auraient assez de vues -----------------------------------------------------------------------

export function Mailles({ scansParMois, mois, repere, prets }: { scansParMois: number; mois: number; repere: number; prets: number }) {
  const { boite, largeur } = useLargeur(560);
  const [actif, setActif] = useState<{ i: number; x: number; y: number } | null>(null);
  const vues = (i: number) => vuesMarque(MARQUES[i], scansParMois * mois);
  return (
    <div ref={boite} className="ep-dessin">
      <div className="ep-mailles" role="img" aria-label={`${prets} marques sur ${MARQUES.length} auraient au moins ${repere} vues.`} onPointerLeave={() => setActif(null)}>
        {MARQUES.map((_, i) => (
          <i
            key={i}
            className={vues(i) >= repere ? "ep-ok" : undefined}
            onPointerEnter={(e) => setActif({ i, x: e.currentTarget.offsetLeft + e.currentTarget.offsetWidth / 2, y: e.currentTarget.offsetTop })}
          />
        ))}
      </div>
      {actif && (
        <Bulle x={actif.x} y={actif.y} largeur={largeur}>
          <strong>Marque n° {actif.i + 1}</strong>
          <span>
            {vues(actif.i) < 1 ? "moins d'une vue" : `${nombre(Math.round(vues(actif.i)))} vues`} en {mois} mois
          </span>
        </Bulle>
      )}
    </div>
  );
}
