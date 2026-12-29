import type { Teinte } from "../lib/teintes";

// Vêtements du portant : photos de vrais vêtements du même type, jamais le modèle exact (les photos des marques leur
// appartiennent). Source : « Clothing dataset » d'Alexey Grigorev, licence CC0 ; détourées, sans étiquette de marque, teintes
// dans les couleurs de lib/teintes.ts. L'écran le dit toujours : « Photo d'illustration ».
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
        <linearGradient id="vt-bois" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#d9ae78" />
          <stop offset="1" stopColor="#8d6236" />
        </linearGradient>
        <linearGradient id="vt-metal" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#8f8a7c" />
          <stop offset=".45" stopColor="#f3eedd" />
          <stop offset="1" stopColor="#7c7768" />
        </linearGradient>
        <linearGradient id="vt-papier" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#fbf8f0" />
          <stop offset="1" stopColor="#ddd8ca" />
        </linearGradient>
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
/** Bras courts : ils restent derrière les épaules. `capuche` : elle cache le cintre, on ne voit que le crochet. */
function Cintre({ capuche }: { capuche?: boolean }) {
  return (
    <g>
      {!capuche && <path d="M120 47c-8 0-15 5-23 10l-12 7c-4 3-2 8 3 7l32-6 32 6c5 1 7-4 3-7l-12-7c-8-5-15-10-23-10z" fill="url(#vt-bois)" />}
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

/** Début du nom des photos de public/vetements. Aucune photo libre pour les chaussettes : elles restent dessinées. */
const PHOTOS: Record<string, { photo: string; pinces?: boolean; capuche?: boolean }> = {
  "T-shirt": { photo: "t-shirt" },
  Chemise: { photo: "chemise" },
  Pull: { photo: "pull" },
  Sweat: { photo: "sweat", capuche: true },
  Robe: { photo: "robe" },
  Veste: { photo: "veste" },
  Jean: { photo: "jean", pinces: true },
  Pantalon: { photo: "pantalon", pinces: true },
  "Maillot de bain": { photo: "maillot", pinces: true },
  "Sous-vêtement": { photo: "debardeur" },
};
const DESSINEES = "Chaussettes";

/** Vrai si ce type est montré par la photo d'un vrai vêtement (jamais le modèle exact), faux s'il est dessiné. */
export const enPhoto = (category: string) => category !== DESSINEES;

export type Accroche = "cintre" | "pinces" | "capuche";
/** Comment ce type de vêtement est pendu : l'étiquette en a besoin pour nouer sa ficelle au bon endroit. */
export const accroche = (category: string): Accroche => {
  if (category === DESSINEES || PHOTOS[category]?.pinces) return "pinces";
  return PHOTOS[category]?.capuche ? "capuche" : "cintre";
};

/** Un vêtement sur son cintre. Décoratif : le nom et la note sont écrits à côté. */
export function Vetement({ category, teinte, sansCintre }: { category: string; teinte: Teinte; sansCintre?: boolean }) {
  const { photo, pinces, capuche } = PHOTOS[category] ?? { ...PHOTOS["T-shirt"], pinces: category === DESSINEES };
  return (
    <svg
      className="vetement"
      viewBox={sansCintre ? "0 46 240 262" : "0 0 240 320"}
      aria-hidden="true"
      focusable="false"
      style={{ "--tissu": teinte.tissu, "--tissu-ombre": teinte.ombre, "--fil": teinte.fil, "--bouton": teinte.bouton } as React.CSSProperties}
    >
      {!sansCintre && (pinces ? <CintrePinces /> : <Cintre capuche={capuche} />)}
      {enPhoto(category) ? <image href={`/vetements/${photo}-${teinte.nom}.webp`} width="240" height="320" /> : <Chaussettes />}
      {!sansCintre && pinces && <Pinces />}
    </svg>
  );
}
