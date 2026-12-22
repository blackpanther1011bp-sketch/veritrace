import { GradeBadge } from "./Grade";
import { t } from "../lib/i18n";
import { GRADE_COLOR, GRADES } from "../lib/grades";

const BARRES = [62, 66, 69, 74, 77, 81, 84, 90, 93, 97, 100, 105, 109, 112, 116, 119, 124, 127, 131, 137, 140, 144, 147, 152, 155, 159, 162, 167];

/** Fond tissé du cadre (armure toile, comme la trame du tableau des études) ; il s'éclaire quand la note apparaît. */
function Tissage() {
  return (
    <svg className="scan-tissage" aria-hidden="true">
      <defs>
        <pattern id="toile" width="28" height="28" patternUnits="userSpaceOnUse">
          <path d="M1 4h12v6H1zM18 1h6v12h-6zM4 15h6v12H4zM15 18h12v6H15z" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#toile)" />
    </svg>
  );
}

/**
 * Accueil : l'étiquette promet « Éco-responsable », un trait de lumière lit le code, et VeriTrace donne la vraie note.
 * Une seule animation de 3 secondes à l'ouverture ; image fixe si les animations sont réduites. Décoratif : le titre dit tout.
 */
export function TagIllustration() {
  return (
    <div className="scan-scene" aria-hidden="true">
      <Tissage />
      <div className="scan-etiquette">
        <svg viewBox="0 0 230 320">
          <defs>
            <linearGradient id="papier" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#f7f4ec" />
              <stop offset="1" stopColor="#ddd8ca" />
            </linearGradient>
            <linearGradient id="faisceau" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#3ddc97" stopOpacity="0" />
              <stop offset="1" stopColor="#3ddc97" stopOpacity="0.55" />
            </linearGradient>
          </defs>
          <path d="M115 48C111 26 119 10 116-16C114-40 115-200 115-400" stroke="#8fa196" strokeWidth="2" fill="none" />
          <path fillRule="evenodd" d="M40 62 95 30h40l55 32v234a10 10 0 0 1-10 10H50a10 10 0 0 1-10-10ZM115 41a7 7 0 1 0 0 14 7 7 0 1 0 0-14Z" fill="url(#papier)" />
          <circle cx="115" cy="48" r="9.5" fill="none" stroke="#b9b29f" strokeWidth="3" />
          <path d="M103 96c0-15 10-22 25-22 1 16-7 26-19 26-3 0-6-1-6-4Zm2 5c3-9 8-14 15-19" fill="none" stroke="#1f6b4a" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <text x="115" y="126" textAnchor="middle" className="scan-promesse">
            {t("scan.tagClaim")}
          </text>
          <g fill="#0f1a14">
            {BARRES.map((x, i) => (
              <rect key={x} x={x} y="212" width={[2, 1, 3, 1, 2, 1, 4][i % 7]} height="58" />
            ))}
          </g>
          <g className="scan-coins" stroke="#1fae72" strokeWidth="4" fill="none" strokeLinecap="round">
            <path d="M50 218v-16h16M164 202h16v16M180 264v16h-16M66 280H50v-16" />
          </g>
          <g className="scan-faisceau">
            <rect x="46" y="176" width="138" height="26" fill="url(#faisceau)" />
            <rect x="46" y="201" width="138" height="2.5" rx="1.2" fill="#1fae72" />
          </g>
        </svg>
        <div className="scan-verdict">
          <GradeBadge grade="D" size={40} round />
          <span className="scan-verdict-texte">
            <strong>{t("scan.previewTitle")}</strong>
            <span>{t("scan.previewSub")}</span>
          </span>
          <span className="scan-verdict-lettres">
            {GRADES.map((g) => (
              <i key={g} className={g === "D" ? "ici" : undefined} style={{ background: GRADE_COLOR[g] }} />
            ))}
          </span>
        </div>
      </div>
    </div>
  );
}
