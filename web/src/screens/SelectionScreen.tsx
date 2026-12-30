import { type ReactNode, useEffect, useState } from "react";
import { GradeBadge } from "../components/Grade";
import { Header } from "../components/Header";
import { IconChevron, IconHeart } from "../components/Icons";
import { DefsVetements, Vetement } from "../components/Vetement";
import { marqueDe } from "../components/Vitrine";
import { fetchProduct } from "../lib/api";
import { t, tn, tv } from "../lib/i18n";
import { adresseRayon, derniersDeclares, parImpact, parMarque } from "../lib/rayonsBoutique";
import { formatDate, formatNumber } from "../lib/reliability";
import { navigate } from "../lib/router";
import { chargerSelection, SELECTION } from "../lib/selection";
import { getGardes } from "../lib/storage";
import { COULEURS_TYPES, teintes } from "../lib/teintes";
import type { Product } from "../lib/types";
import { ErrorState } from "./States";

const ouvrir = (rayon: string) => navigate(`/selection/${rayon}`);

/** Un rayon qui glisse ; les cartes grises tiennent la place tant que les fiches ne sont pas arrivées. */
function Rayon({ titre, sous, articles, note }: { titre: string; sous: string; articles: Product[] | null; note: (p: Product) => ReactNode }) {
  const couleurs = articles && teintes(articles);
  if (articles?.length === 0) return null;
  return (
    <section className="rayon">
      <div className="stack-2">
        <h2 className="rayon-titre">{titre}</h2>
        <p className="row-sub">{sous}</p>
      </div>
      <ul className="rayon-piste" aria-busy={articles === null}>
        {articles && couleurs
          ? articles.map((p, i) => (
              <li key={p.ean}>
                <button type="button" className="rayon-carte" onClick={() => navigate(`/p/${p.ean}`)}>
                  <span className="rayon-photo">
                    <Vetement category={p.category} teinte={couleurs[i]} sansCintre />
                    <GradeBadge grade={p.global_grade} size={28} round />
                  </span>
                  <span className="rayon-texte">
                    <span className="row-title">{marqueDe(p)}</span>
                    <span className="row-sub">{tv(p.category)}</span>
                    <span className="rayon-note">{note(p)}</span>
                  </span>
                </button>
              </li>
            ))
          : [0, 1, 2].map((i) => <li key={i} className="rayon-carte skeleton" aria-hidden="true" />)}
      </ul>
    </section>
  );
}

// « La sélection VeriTrace » (#/selection), rangée comme un magasin : le mur des types de vêtements, puis des rayons qui
// glissent et les marques. Les vêtements sont notés A ou B et mènent à leur boutique (lib/selection.ts) ; aucun rayon ne
// s'achète. Un rayon s'ouvre sur le portant (RayonScreen).
export function SelectionScreen() {
  const [gardes] = useState(getGardes);
  const [tous, setTous] = useState<Product[] | null>(null);
  const [panne, setPanne] = useState(false);
  const [essai, setEssai] = useState(0);

  useEffect(() => {
    let actif = true;
    setPanne(false);
    chargerSelection(fetchProduct)
      .then((l) => actif && setTous(l))
      .catch(() => actif && setPanne(true));
    return () => {
      actif = false;
    };
  }, [essai]);

  return (
    <div className="screen screen-medium">
      <Header title={t("title.selection")} backTo="/" backLabel={t("common.backHome")} />
      <main className="content rayons">
        <section className="mur" aria-label={t("selection.types")}>
          <DefsVetements />
          <div className="mur-barres">
            {SELECTION.map((s) => (
              <button key={s.category} type="button" className="mur-place" onClick={() => ouvrir(adresseRayon(s.category))}>
                <Vetement category={s.category} teinte={COULEURS_TYPES[s.category]} />
                {tv(s.category)}
              </button>
            ))}
            <button type="button" className="mur-place" onClick={() => ouvrir("tout")}>
              <span className="mur-tout">
                {["Robe", "Chemise", "Jean"].map((c) => (
                  <Vetement key={c} category={c} teinte={COULEURS_TYPES[c]} />
                ))}
              </span>
              {t("aisle.all")}
            </button>
          </div>
          <p className="portant-mention">{t("rack.photo")}</p>
        </section>

        {gardes.length > 0 && (
          <button type="button" className="row-card" onClick={() => ouvrir("gardes")}>
            <span className="type-coeur">
              <IconHeart size={24} fill="currentColor" />
            </span>
            <span className="row-text">
              <span className="row-title">{t("rack.keptTab")}</span>
              <span className="row-sub">{tn("aisle.keptCount", gardes.length)}</span>
            </span>
            <IconChevron size={20} className="row-chevron" />
          </button>
        )}

        {panne ? (
          <ErrorState onRetry={() => setEssai((n) => n + 1)} />
        ) : (
          <>
            <Rayon titre={t("aisle.smallest")} sous={t("aisle.smallestSub")} articles={tous && parImpact(tous).slice(0, 8)} note={(p) => t("common.pts", { n: formatNumber(p.eco_cost, 0) ?? "" })} />
            <Rayon titre={t("aisle.recent")} sous={t("aisle.recentSub")} articles={tous && derniersDeclares(tous, marqueDe, 5)} note={(p) => formatDate(p.source_date)} />
            {tous && tous.length > 0 && (
              <section className="rayon">
                <h2 className="rayon-titre">{t("aisle.brands")}</h2>
                <div className="marques">
                  {parMarque(tous, marqueDe).map(({ marque }) => (
                    <button key={marque} type="button" className="marque" onClick={() => ouvrir(`marque/${adresseRayon(marque)}`)}>
                      {marque}
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
        <p className="muted-sm">
          {t("selection.lead")} {t("rack.photos")} {t("aisle.note")}
        </p>
      </main>
    </div>
  );
}
