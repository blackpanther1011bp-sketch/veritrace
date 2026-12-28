import type { ReactNode } from "react";
import type { Teinte } from "../lib/teintes";

// Vêtements dessinés pour VeriTrace : aucun n'est la photo d'un article ni le modèle d'une marque.
// Repère commun : 240 × 320, le crochet du cintre passe sur la barre du portant à y = 14.

const CROCHET = "M120 48V34c0-5 9-7 9-16a9.5 9.5 0 0 0-19-1";

/** Dégradés et trames partagés par tous les vêtements d'une page : à poser une seule fois. */
export function DefsVetements() {
  return (
    <svg className="vt-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="vt-volume" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity=".34" />
          <stop offset=".16" stopColor="#000" stopOpacity=".08" />
          <stop offset=".38" stopColor="#fff" stopOpacity=".2" />
          <stop offset=".6" stopColor="#fff" stopOpacity=".02" />
          <stop offset=".84" stopColor="#000" stopOpacity=".12" />
          <stop offset="1" stopColor="#000" stopOpacity=".4" />
        </linearGradient>
        <linearGradient id="vt-chute" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".16" />
          <stop offset=".45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".26" />
        </linearGradient>
        <radialGradient id="vt-delave" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#fff" stopOpacity=".42" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="vt-bois" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#d9ae78" />
          <stop offset="1" stopColor="#8d6236" />
        </linearGradient>
        <linearGradient id="vt-metal" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#8f8a7c" />
          <stop offset=".45" stopColor="#f3eedd" />
          <stop offset="1" stopColor="#7c7768" />
        </linearGradient>
        <pattern id="vt-serge" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
          <path d="M0 1h5" stroke="#fff" strokeOpacity=".16" strokeWidth="1" />
          <path d="M0 3.5h5" stroke="#000" strokeOpacity=".14" strokeWidth="1" />
        </pattern>
        <pattern id="vt-toile" width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M0 1h4M1 0v4" stroke="#000" strokeOpacity=".07" strokeWidth="1" />
          <path d="M0 3h4M3 0v4" stroke="#fff" strokeOpacity=".09" strokeWidth="1" />
        </pattern>
        <pattern id="vt-maille" width="10" height="9" patternUnits="userSpaceOnUse">
          <path d="M0 0l5 6 5-6" fill="none" stroke="#000" strokeOpacity=".16" strokeWidth="1.6" />
          <path d="M0 3l5 6 5-6" fill="none" stroke="#fff" strokeOpacity=".16" strokeWidth="1.6" />
        </pattern>
        <pattern id="vt-cote" width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M1.5 0v6" stroke="#000" strokeOpacity=".2" strokeWidth="2" />
          <path d="M4.5 0v6" stroke="#fff" strokeOpacity=".14" strokeWidth="2" />
        </pattern>
      </defs>
    </svg>
  );
}

/** Une pièce de tissu : couleur, trame, volume. */
function Piece({ d, trame, volume = "vt-volume", sombre }: { d: string; trame?: string; volume?: string | null; sombre?: boolean }) {
  return (
    <>
      <path d={d} fill={sombre ? "var(--tissu-ombre)" : "var(--tissu)"} />
      {trame && <path d={d} fill={`url(#${trame})`} />}
      {volume && <path d={d} fill={`url(#${volume})`} />}
      {volume && <path d={d} fill="url(#vt-chute)" />}
    </>
  );
}
const Pli = ({ d }: { d: string }) => <path d={d} fill="#000" fillOpacity=".12" />;
const Reflet = ({ d }: { d: string }) => <path d={d} fill="#fff" fillOpacity=".12" />;
const Couture = ({ d, clair }: { d: string; clair?: boolean }) => (
  <path d={d} fill="none" stroke={clair ? "var(--fil)" : "#000"} strokeOpacity={clair ? 0.85 : 0.28} strokeWidth="1.3" strokeDasharray="4 2.6" strokeLinecap="round" />
);
const Trait = ({ d, w = 1.4, o = 0.34 }: { d: string; w?: number; o?: number }) => (
  <path d={d} fill="none" stroke="#000" strokeOpacity={o} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
);
const Bouton = ({ x, y, r = 3.2 }: { x: number; y: number; r?: number }) => (
  <g>
    <circle cx={x} cy={y + 0.8} r={r} fill="#000" fillOpacity=".25" />
    <circle cx={x} cy={y} r={r} fill="var(--bouton)" />
    <path d={`M${x - 1} ${y}h2`} stroke="#000" strokeOpacity=".4" strokeWidth="1" />
  </g>
);

function Cintre() {
  return (
    <g>
      <path d="M120 47c-8 0-16 6-26 12L58 80c-5 3-3 9 3 8l59-14 59 14c6 1 8-5 3-8l-36-21c-10-6-18-12-26-12z" fill="url(#vt-bois)" />
      <path d={CROCHET} fill="none" stroke="url(#vt-metal)" strokeWidth="3.6" strokeLinecap="round" />
    </g>
  );
}
function CintrePinces() {
  return (
    <g>
      <path d="M62 66h116" stroke="url(#vt-bois)" strokeWidth="1" />
      <rect x="58" y="60" width="124" height="7" rx="3.5" fill="url(#vt-bois)" />
      <path d="M120 60V34c0-5 9-7 9-16a9.5 9.5 0 0 0-19-1" fill="none" stroke="url(#vt-metal)" strokeWidth="3.6" strokeLinecap="round" />
    </g>
  );
}
const Pinces = () => (
  <g>
    {[82, 146].map((x) => (
      <g key={x}>
        <rect x={x} y="55" width="12" height="25" rx="3" fill="#2b2a26" />
        <rect x={x + 2} y="57" width="8" height="21" rx="2" fill="url(#vt-metal)" />
      </g>
    ))}
  </g>
);

/* ---------- Les vêtements ---------- */

const TSHIRT =
  "M90 62C81 67 68 72 57 78L20 116c-3 3-3 8 0 11l25 21c3 3 7 2 9-1l13-15c3 46 1 92-3 137-1 6 3 10 8 10 32 3 64 3 96 0 5 0 9-4 8-10-4-45-6-91-3-137l13 15c2 3 6 4 9 1l25-21c3-3 3-8 0-11L183 78c-11-6-24-11-33-16-9 15-51 15-60 0z";
function TShirt() {
  return (
    <>
      <path d="M90 62c10-7 50-7 60 0-9 15-51 15-60 0z" fill="var(--tissu-ombre)" />
      <Piece d={TSHIRT} trame="vt-toile" />
      <Pli d="M68 134c12 30 16 78 8 143l-10-2c5-46 6-94 2-141z" />
      <Pli d="M172 134c-14 26-22 82-12 145l13-2c-5-48-5-96-1-143z" />
      <Reflet d="M98 96c-8 50-6 120-2 184h16c-10-60-16-130-14-184z" />
      <Trait d="M57 78c7 14 11 34 10 54M183 78c-7 14-11 34-10 54" />
      <Couture d="M25 122l24 20M215 122l-24 20" />
      <Couture d="M66 270c36 4 72 4 108 0" />
      <path d="M90 62c9 15 51 15 60 0" fill="none" stroke="var(--tissu)" strokeWidth="9" />
      <path d="M87 65c10 18 56 18 66 0" fill="none" stroke="#000" strokeOpacity=".26" strokeWidth="1.3" />
      <path d="M92 59c9 13 47 13 56 0" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="1.5" />
    </>
  );
}

const CORPS_CHEMISE = "M88 66C76 71 66 75 58 80l12 60c3 44 2 90-3 134 10 12 26 16 53 10 27 6 43 2 53-10-5-44-6-90-3-134l12-60c-8-5-18-9-30-14l-32 14z";
const MANCHE_G = "M58 80C44 88 38 104 35 126L22 246c0 4 1 6 4 6l19 3c3 0 5-1 5-4l20-111c2-22-2-44-12-60z";
const MANCHE_D = "M182 80c14 8 20 24 23 46l13 120c0 4-1 6-4 6l-19 3c-3 0-5-1-5-4l-20-111c-2-22 2-44 12-60z";
function Chemise() {
  return (
    <>
      <path d="M92 58c10-8 46-8 56 0l-8 30h-40z" fill="var(--tissu-ombre)" />
      <Piece d={MANCHE_G} trame="vt-toile" />
      <Piece d={MANCHE_D} trame="vt-toile" />
      <Trait d="M23 236l27 5M217 236l-27 5" />
      <Piece d={CORPS_CHEMISE} trame="vt-toile" />
      <Pli d="M71 146c12 26 14 80 6 134l-9-5c4-40 5-86 3-129z" />
      <Pli d="M169 146c-13 26-16 84-6 137l9-7c-4-42-5-86-3-130z" />
      <Reflet d="M96 104c-7 50-7 116-3 180h11c-7-60-11-126-8-180z" />
      <path d="M113 84h15v200c-5 1-10 1-15 0z" fill="#fff" fillOpacity=".1" />
      <Trait d="M113 86v199M128 86v199" w={1.1} o={0.22} />
      {[104, 136, 168, 200, 232].map((y) => (
        <Bouton key={y} x={120.5} y={y} />
      ))}
      <path d="M139 122h26v25c0 4-6 7-13 10-7-3-13-6-13-10z" fill="#fff" fillOpacity=".08" />
      <Couture d="M139 122h26v25c0 4-6 7-13 10-7-3-13-6-13-10zM139 129h26" />
      <Trait d="M58 80c8 16 12 36 12 58M182 80c-8 16-12 36-12 58" />
      <path d="M92 58l28 24-19 20-19-33z" fill="var(--tissu)" />
      <path d="M148 58l-28 24 19 20 19-33z" fill="var(--tissu)" />
      <path d="M92 58l28 24-19 20-19-33zM148 58l-28 24 19 20 19-33z" fill="#fff" fillOpacity=".14" stroke="#000" strokeOpacity=".28" strokeWidth="1.2" strokeLinejoin="round" />
    </>
  );
}

const CORPS_PULL = "M88 64C76 69 64 74 55 80l12 62c3 40 3 76 0 112 34 5 72 5 106 0-3-36-3-72 0-112l12-62c-9-6-21-11-33-16-10 15-54 15-64 0z";
const MANCHE_PULL_G = "M55 80C40 88 33 106 30 128L18 232c10 5 22 7 34 6l16-96c2-24-3-46-13-62z";
const MANCHE_PULL_D = "M185 80c15 8 22 26 25 48l12 104c-10 5-22 7-34 6l-16-96c-2-24 3-46 13-62z";
function Pull() {
  return (
    <>
      <path d="M88 62c12-9 52-9 64 0-10 16-54 16-64 0z" fill="var(--tissu-ombre)" />
      <Piece d={MANCHE_PULL_G} trame="vt-maille" />
      <Piece d={MANCHE_PULL_D} trame="vt-maille" />
      <Piece d="M17 231c11 5 23 7 35 6l-3 22c-11 1-22-1-33-5z" trame="vt-cote" />
      <Piece d="M223 231c-11 5-23 7-35 6l3 22c11 1 22-1 33-5z" trame="vt-cote" />
      <Piece d={CORPS_PULL} trame="vt-maille" />
      <Pli d="M69 146c12 24 14 66 7 111l-9-2c3-36 4-74 2-109z" />
      <Pli d="M171 146c-13 24-15 68-7 111l9-2c-3-36-4-74-2-109z" />
      <Piece d="M67 253c34 5 72 5 106 0l-3 24c-32 5-68 5-100 0z" trame="vt-cote" />
      <Trait d="M55 80c10 18 13 38 12 62M185 80c-10 18-13 38-12 62" w={1.8} />
      <Trait d="M67 253c34 5 72 5 106 0" />
      <path d="M86 63c12 21 56 21 68 0" fill="none" stroke="var(--tissu)" strokeWidth="13" />
      <path d="M86 63c12 21 56 21 68 0" fill="none" stroke="url(#vt-cote)" strokeWidth="13" />
      <path d="M81 68c14 25 64 25 78 0" fill="none" stroke="#000" strokeOpacity=".26" strokeWidth="1.3" />
    </>
  );
}

const JAMBES_JEAN =
  "M74 74c30 4 62 4 92 0l6 34c6 60 8 126 9 184 0 3-1 4-4 4l-43 2c-3 0-4-1-4-4l-8-140c0-5-4-5-4 0l-8 140c0 3-1 4-4 4l-43-2c-3 0-4-1-4-4 1-58 3-124 9-184z";
function Jean() {
  return (
    <>
      <path d="M78 74c26-5 58-5 84 0-26 6-58 6-84 0z" fill="var(--tissu-ombre)" />
      <Piece d={JAMBES_JEAN} trame="vt-serge" />
      <ellipse cx="92" cy="176" rx="17" ry="56" fill="url(#vt-delave)" />
      <ellipse cx="149" cy="176" rx="17" ry="56" fill="url(#vt-delave)" />
      <Pli d="M112 138c-10 10-22 14-34 15 12 5 26 3 36-5zM128 138c10 10 22 14 34 15-12 5-26 3-36-5z" />
      <Trait d="M118 146c-4 8-10 13-18 16M122 146c4 8 10 13 18 16" o={0.2} />
      <path d="M74 74c30 4 62 4 92 0l3 17c-32 4-66 4-98 0z" fill="#000" fillOpacity=".12" />
      <Couture clair d="M73 78c31 4 63 4 94 0M71 90c33 4 65 4 98 0" />
      {[84, 156].map((x) => (
        <path key={x} d={`M${x - 3} 73h6v20h-6z`} fill="var(--tissu)" stroke="#000" strokeOpacity=".3" strokeWidth="1" />
      ))}
      <Couture clair d="M94 92c0 14-8 24-26 27M97 92c0 17-9 28-29 31" />
      <Couture clair d="M146 92c0 14 8 24 26 27M143 92c0 17 9 28 29 31" />
      <Trait d="M120 92v52" o={0.3} />
      <Couture clair d="M130 92v28c0 10-4 16-10 20" />
      <circle cx="120" cy="83" r="4.6" fill="#8a5a2e" />
      <circle cx="119" cy="82" r="2.6" fill="#d9a066" />
      {[[95, 96], [70, 118], [145, 96], [170, 118]].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="1.9" fill="#c98d52" />
      ))}
      <path d="M59 275l48 2-1 19c0 2-1 3-4 3l-41-2c-3 0-4-1-4-4zM181 275l-48 2 1 19c0 2 1 3 4 3l41-2c3 0 4-1 4-4z" fill="#fff" fillOpacity=".3" />
      <Trait d="M59 275l48 2M181 275l-48 2" />
    </>
  );
}

const JAMBES_PANTALON =
  "M76 74c30 4 58 4 88 0l10 36c8 58 13 120 15 180 0 3-1 4-4 4l-46 3c-3 0-4-1-5-4l-12-134c0-4-4-4-4 0l-12 134c-1 3-2 4-5 4l-46-3c-3 0-4-1-4-4 2-60 7-122 15-180z";
function Pantalon() {
  return (
    <>
      <path d="M80 74c26-5 54-5 80 0-26 6-54 6-80 0z" fill="var(--tissu-ombre)" />
      <Piece d={JAMBES_PANTALON} trame="vt-toile" />
      <Reflet d="M96 96c-10 60-16 128-20 200h12c4-72 8-140 12-200zM144 96c10 60 16 128 20 200h-10c-4-72-8-140-14-200z" />
      <Trait d="M94 92C84 160 78 226 76 295M146 92c10 68 16 134 18 203" w={1.6} o={0.3} />
      <path d="M76 74c30 4 58 4 88 0l5 17c-32 4-66 4-98 0z" fill="#000" fillOpacity=".1" />
      <Trait d="M71 91c33 4 65 4 98 0" />
      <Trait d="M104 92l-3 26M136 92l3 26" o={0.24} />
      <Trait d="M76 94l-9 32M164 94l9 32" w={1.8} />
      <Trait d="M120 92v58" o={0.3} />
      <Couture d="M128 92v30c0 9-3 14-8 18" />
      <Bouton x={120} y={83} r={3.8} />
      <Couture d="M53 284l50 3M187 284l-50 3" />
    </>
  );
}

const JUPE_ROBE = "M83 156c25 5 49 5 74 0 12 36 25 78 34 122 1 5-1 8-6 10-42 11-88 11-130 0-5-2-7-5-6-10 9-44 22-86 34-122z";
const HAUT_ROBE = "M86 66C76 70 66 74 59 80L40 108c-2 3-2 5 1 7l22 15c3 1 5 1 7-2l5-7c4 12 7 24 8 36 25 5 49 5 74 0 1-12 4-24 8-36l5 7c2 3 4 3 7 2l22-15c3-2 3-4 1-7l-19-28c-7-6-17-10-27-14-4 26-60 26-68 0z";
function Robe() {
  return (
    <>
      <path d="M86 64c12-8 56-8 68 0-6 28-62 28-68 0z" fill="var(--tissu-ombre)" />
      <Piece d={JUPE_ROBE} trame="vt-toile" />
      <Pli d="M94 160c-8 40-20 84-30 130l14 3c8-46 14-90 18-132zM146 160c8 40 20 84 30 130l-14 3c-8-46-14-90-18-132z" />
      <Pli d="M112 162c-2 44-6 88-10 134h12c1-46 2-90 2-134z" />
      <Reflet d="M126 162c4 44 10 88 18 133l12-1c-10-44-18-88-24-132z" />
      <Piece d={HAUT_ROBE} trame="vt-toile" />
      <path d="M83 150c25 6 49 6 74 0v13c-25 6-49 6-74 0z" fill="var(--tissu-ombre)" />
      <path d="M112 153h15v13h-15z" fill="none" stroke="var(--bouton)" strokeWidth="2.6" />
      <Couture d="M43 109l22 15M197 109l-22 15" />
      <Trait d="M59 80c8 12 14 26 16 40M181 80c-8 12-14 26-16 40" />
      <path d="M86 66c8 26 60 26 68 0" fill="none" stroke="#000" strokeOpacity=".28" strokeWidth="1.4" />
      <Couture d="M52 281c44 11 92 11 136 0" />
    </>
  );
}

const CORPS_VESTE = "M86 64C74 69 62 74 52 81l14 62c3 46 2 92-2 138 0 4 2 6 6 6 34 4 66 4 100 0 4 0 6-2 6-6-4-46-5-92-2-138l14-62c-10-7-22-12-34-17l-34 24z";
const MANCHE_VESTE_G = "M52 81C36 90 29 108 26 130L16 252c0 4 1 6 5 6l24 2c4 0 5-2 6-5l16-112c2-24-4-46-15-62z";
const MANCHE_VESTE_D = "M188 81c16 9 23 27 26 49l10 122c0 4-1 6-5 6l-24 2c-4 0-5-2-6-5l-16-112c-2-24 4-46 15-62z";
function Veste() {
  return (
    <>
      <path d="M88 58c12-8 52-8 64 0l-10 34h-44z" fill="var(--tissu-ombre)" />
      <Piece d={MANCHE_VESTE_G} trame="vt-serge" />
      <Piece d={MANCHE_VESTE_D} trame="vt-serge" />
      <Couture clair d="M18 240l32 3M222 240l-32 3" />
      <Piece d={CORPS_VESTE} trame="vt-serge" />
      <Pli d="M68 148c10 26 12 84 5 138l-9-1c4-44 5-90 4-137z" />
      <Pli d="M172 148c-10 26-12 84-5 138l9-1c-4-44-5-90-4-137z" />
      <Trait d="M126 90v198" w={1.8} o={0.4} />
      <Couture clair d="M120 92v194" />
      {[112, 150, 188, 226].map((y) => (
        <Bouton key={y} x={132} y={y} r={4} />
      ))}
      {[
        "M141 116h30v30c0 3-2 5-5 5h-20c-3 0-5-2-5-5z",
        "M73 204h38v44c0 3-2 5-5 5H78c-3 0-5-2-5-5z",
        "M140 204h34v44c0 3-2 5-5 5h-24c-3 0-5-2-5-5z",
      ].map((d) => (
        <g key={d}>
          <path d={d} fill="#fff" fillOpacity=".08" stroke="#000" strokeOpacity=".26" strokeWidth="1.2" />
        </g>
      ))}
      <Couture clair d="M141 123h30M73 212h38M140 212h34" />
      <Trait d="M52 81c11 18 15 40 14 62M188 81c-11 18-15 40-14 62" w={1.8} />
      <path d="M88 58l34 30-24 22-24-38zM152 58l-30 30 21 22 23-38z" fill="var(--tissu)" stroke="#000" strokeOpacity=".32" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M88 58l34 30-24 22-24-38zM152 58l-30 30 21 22 23-38z" fill="#fff" fillOpacity=".12" />
    </>
  );
}

const SHORT = "M72 74c32 4 64 4 96 0l8 30 14 82c0 4-1 6-5 7l-52 6c-4 0-6-1-7-5l-6-42-6 42c-1 4-3 5-7 5l-52-6c-4-1-5-3-5-7l14-82z";
function Maillot() {
  return (
    <>
      <path d="M76 74c28-5 60-5 88 0-28 6-60 6-88 0z" fill="var(--tissu-ombre)" />
      <Piece d={SHORT} />
      <path d="M60 130c14-8 24 8 38 0s20-8 22 0c8-8 22 8 34 0s18-6 25 0l3 16c-8-6-16-4-27 1s-26-8-35 0c-4-8-10-8-22 0s-26-8-41 1zM52 168c14-8 28 8 42 0s16-6 19-3l-2 16c-6-4-10-3-18 1-14 8-28-8-43 1zM188 168c-14-8-26 8-40 0s-18-6-21-3l3 16c6-4 10-3 18 1 12 8 28-8 42 1z" fill="#fff" fillOpacity=".34" />
      <path d="M72 74c32 4 64 4 96 0l4 18c-34 4-70 4-104 0z" fill="#000" fillOpacity=".12" />
      <Trait d="M68 92c34 4 70 4 104 0" />
      <Couture d="M52 186l55 7M188 186l-55 7" />
      <path d="M117 84c-6 10-10 18-9 30M123 84c6 10 9 17 10 27" fill="none" stroke="#f6f3ea" strokeWidth="2.6" strokeLinecap="round" />
      <Trait d="M120 92v58" o={0.24} />
    </>
  );
}

const BOXER = "M72 74c32 4 64 4 96 0l6 28 5 66c0 4-2 6-5 6l-40 4c-4 0-6-2-7-5-1-8-3-14-7-18-4 4-6 10-7 18-1 3-3 5-7 5l-40-4c-3 0-5-2-5-6l5-66z";
function SousVetement() {
  return (
    <>
      <path d="M76 74c28-5 60-5 88 0-28 6-60 6-88 0z" fill="var(--tissu-ombre)" />
      <Piece d={BOXER} trame="vt-toile" />
      <path d="M72 74c32 4 64 4 96 0l4 20c-34 4-70 4-104 0z" fill="#fff" fillOpacity=".2" />
      <path d="M72 74c32 4 64 4 96 0l4 20c-34 4-70 4-104 0z" fill="url(#vt-cote)" />
      <Trait d="M68 94c34 4 70 4 104 0" />
      <Trait d="M106 97c-6 22-4 40 6 58M134 97c6 22 4 40-6 58" o={0.28} />
      <Couture d="M110 98c-5 21-3 38 6 53M130 98c5 21 3 38-6 53" />
      <Couture d="M62 166l45 5M178 166l-45 5" />
    </>
  );
}

const Chaussette = ({ x }: { x: number }) => (
  <g transform={`translate(${x} 0)`}>
    <Piece d="M0 74c12 3 24 3 36 0l1 112c0 12 4 20 14 28l10 9c12 11 4 28-12 28-8 0-15-3-22-9L6 223c-8-7-11-15-10-26z" trame="vt-maille" />
    <Piece d="M0 74c12 3 24 3 36 0v30c-12 3-24 3-36 0z" trame="vt-cote" sombre volume={null} />
    <path d="M-4 192c10 2 16 8 18 18l-6 15-4-3c-7-7-9-16-8-30zM51 214l10 9c12 11 4 28-12 28-6 0-10-1-15-4 2-12 8-24 17-33z" fill="var(--fil)" fillOpacity=".75" />
  </g>
);
function Chaussettes() {
  return (
    <>
      <Chaussette x={72} />
      <Chaussette x={128} />
    </>
  );
}

const DESSINS: Record<string, { corps: () => ReactNode; pinces?: boolean }> = {
  "T-shirt": { corps: TShirt },
  Chemise: { corps: Chemise },
  Pull: { corps: Pull },
  Sweat: { corps: Pull },
  Robe: { corps: Robe },
  Veste: { corps: Veste },
  Jean: { corps: Jean, pinces: true },
  Pantalon: { corps: Pantalon, pinces: true },
  "Maillot de bain": { corps: Maillot, pinces: true },
  "Sous-vêtement": { corps: SousVetement, pinces: true },
  Chaussettes: { corps: Chaussettes, pinces: true },
};

/** Un vêtement sur son cintre. Décoratif : le nom et la note sont écrits à côté. */
export function Vetement({ category, teinte, sansCintre }: { category: string; teinte: Teinte; sansCintre?: boolean }) {
  const { corps: Corps, pinces } = DESSINS[category] ?? DESSINS["T-shirt"];
  return (
    <svg
      className="vetement"
      viewBox={sansCintre ? "0 46 240 262" : "0 0 240 320"}
      aria-hidden="true"
      focusable="false"
      style={{ "--tissu": teinte.tissu, "--tissu-ombre": teinte.ombre, "--fil": teinte.fil, "--bouton": teinte.bouton } as React.CSSProperties}
    >
      {!sansCintre && (pinces ? <CintrePinces /> : <Cintre />)}
      <Corps />
      {!sansCintre && pinces && <Pinces />}
    </svg>
  );
}
