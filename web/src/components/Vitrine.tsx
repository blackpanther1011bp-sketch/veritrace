import { useMemo, useState } from "react";
import { lienBoutique } from "../lib/boutiques";
import { gain } from "../lib/gain";
import { GRADE_COLOR } from "../lib/grades";
import { t, tn, tv } from "../lib/i18n";
import { formatNumber } from "../lib/reliability";
import { navigate } from "../lib/router";
import { basculerGarde, getGardes } from "../lib/storage";
import { TERNE, teintes } from "../lib/teintes";
import type { Product } from "../lib/types";
import { etiquettesDe, LienBoutique } from "./Boutique";
import { IconHeart } from "./Icons";
import { Portant, type Suspendu } from "./Portant";

/** Le registre écrit beaucoup de marques en capitales : « BONNETERIE CEVENOLE » se lit « Bonneterie Cevenole », « IRO » reste tel quel. */
const enTitre = (nom: string) => {
  const propre = nom.replace(/\s+/g, " ").trim();
  return propre === propre.toUpperCase() ? propre.replace(/\p{L}{4,}/gu, (mot) => mot[0] + mot.slice(1).toLowerCase()) : propre;
};
const marqueDe = (p: Product) => lienBoutique(p)?.marque ?? enTitre(p.brand.name);

/** « Jean · Désiré Chanvre » : le type et le modèle ; hors registre, le nom de l'article et son origine. */
function modele(p: Product): string {
  if (p.data_source !== "registre") return `${p.name} · ${p.brand.kind === "seconde_main" ? t("alt.thrift") : t("alt.madeIn", { country: p.origin_country })}`;
  const reference = p.reference?.replace(/\s*\[AE\]$/, "").replace(/_/g, " ");
  return reference ? `${tv(p.name)} · ${reference}` : tv(p.name);
}

/** Longueur de couture proportionnelle au coût environnemental. */
function Couture({ nom, p, max }: { nom: string; p: Product; max: number }) {
  return (
    <div className="couture">
      <span className="couture-nom">{nom}</span>
      <span className="couture-ligne" aria-hidden="true">
        <span style={{ width: `${Math.max(4, ((p.eco_cost ?? 0) / max) * 100)}%`, "--fil-note": GRADE_COLOR[p.global_grade] } as React.CSSProperties} />
      </span>
      <span className="couture-cout">{t("common.pts", { n: formatNumber(p.eco_cost, 0) ?? "" })}</span>
    </div>
  );
}

function Fiche({ p, actuel, gardes, onGarder }: { p: Product; actuel: Product | null; gardes: string[]; onGarder: (ean: string) => void }) {
  const g = gain(actuel, p);
  const garde = gardes.includes(p.ean);
  const etiquettes = etiquettesDe(p);
  return (
    <div className="vitrine-fiche" key={p.ean}>
      <div className="vitrine-tete">
        <div className="stack-2">
          <h2 className="vitrine-marque">{marqueDe(p)}</h2>
          <p className="vitrine-modele">{modele(p)}</p>
        </div>
        <button type="button" className="garder" aria-pressed={garde} onClick={() => onGarder(p.ean)}>
          <IconHeart size={20} fill={garde ? "currentColor" : "none"} />
          {t(garde ? "rack.kept" : "rack.keep")}
        </button>
      </div>
      {g && actuel ? (
        <div className="vitrine-gain">
          <p className="vitrine-moins">{t("rack.less", { n: g.pourcent })}</p>
          <Couture nom={t("rack.yours")} p={actuel} max={actuel.eco_cost!} />
          <Couture nom={t("rack.this")} p={p} max={actuel.eco_cost!} />
          {g.kg !== null && <p className="vitrine-kg">{t("rack.kg", { n: formatNumber(g.kg, 1)! })}</p>}
        </div>
      ) : (
        p.global_grade === "A" && <p className="vitrine-rang">{t("method.A")}</p>
      )}
      {etiquettes.length > 0 && (
        <span className="tags">
          {etiquettes.map((e) => (
            <span key={e} className="tag">
              {e}
            </span>
          ))}
        </span>
      )}
      <div className="vitrine-actions">
        <LienBoutique p={p} />
        <button type="button" className={lienBoutique(p) ? "btn btn-text" : "btn btn-outline"} onClick={() => navigate(`/p/${p.ean}`)}>
          {t("rack.sheet")}
        </button>
      </div>
    </div>
  );
}

/** Le mur et la barre, avant l'arrivée des vêtements. */
export function VitrineEnAttente() {
  return (
    <>
      <div className="portant" aria-hidden="true">
        <div className="portant-mur">
          <span className="portant-spot" />
          <span className="portant-sol" />
        </div>
        <div className="portant-barre" />
      </div>
      <div className="card skeleton" style={{ height: 210 }} />
    </>
  );
}

/**
 * Vitrine : le portant, puis la fiche du vêtement placé sous le spot. `actuel` (le vêtement scanné) pend au début de la
 * barre, terne, pour que l'écart se voie.
 */
export function Vitrine({ produits, actuel = null }: { produits: Product[]; actuel?: Product | null }) {
  const debut = actuel ? 1 : 0;
  const [actif, setActif] = useState(0);
  const [gardes, setGardes] = useState(getGardes);
  const tous = useMemo(() => (actuel ? [actuel, ...produits] : produits), [actuel, produits]);
  const suspendus = useMemo<Suspendu[]>(() => {
    const couleurs = teintes(produits);
    return tous.map((p, i) => ({
      cle: p.ean,
      category: p.category,
      teinte: i < debut ? TERNE : couleurs[i - debut],
      grade: p.global_grade,
      nom: `${i < debut ? `${t("rack.yourItem")} : ` : ""}${marqueDe(p)}, ${modele(p)}, ${t("common.noteGrade", { grade: p.global_grade })}`,
      terne: i < debut,
    }));
  }, [tous, produits, debut]);
  const p = tous[Math.min(actif, tous.length - 1)];

  return (
    <>
      <Portant articles={suspendus} actif={actif} onActif={setActif} onOuvrir={(i) => navigate(`/p/${tous[i].ean}`)} depart={debut} />
      <section className="card vitrine-carte" aria-live="polite">
        {actuel && actif === 0 ? (
          <div className="vitrine-fiche" key="actuel">
            <p className="vitrine-vous">{t("rack.yourItem")}</p>
            <h2 className="vitrine-marque">{marqueDe(actuel)}</h2>
            <p className="vitrine-modele">{modele(actuel)}</p>
            <p className="vitrine-glisser">{tn("rack.swipe", produits.length)}</p>
          </div>
        ) : (
          <Fiche p={p} actuel={actuel} gardes={gardes} onGarder={(ean) => setGardes(basculerGarde(ean))} />
        )}
      </section>
    </>
  );
}
