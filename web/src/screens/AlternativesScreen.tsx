import { useEffect, useState } from "react";
import { Occasion } from "../components/Boutique";
import { GradeBadge } from "../components/Grade";
import { Header } from "../components/Header";
import { enPhoto } from "../components/Vetement";
import { Vitrine, VitrineEnAttente } from "../components/Vitrine";
import { fetchAlternatives } from "../lib/api";
import { lienBoutique } from "../lib/boutiques";
import { t } from "../lib/i18n";
import { navigate } from "../lib/router";
import { track } from "../lib/track";
import type { Product } from "../lib/types";
import { useProduct } from "./ProductScreen";
import { ErrorState } from "./States";

// Toutes les alternatives mieux notées sont gratuites : ce qui informe n'est jamais payant.
// L'abonnement VeriTrace+ (à venir) portera sur ce qui fait économiser : bons plans, revente, entretien.

export function AlternativesScreen({ ean }: { ean: string }) {
  const { product, failed: sansFiche } = useProduct(ean);
  const [list, setList] = useState<Product[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    fetchAlternatives(ean)
      .then((l) => alive && setList(l))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [ean, attempt]);

  useEffect(() => {
    if (product) track("alternatives_view", { ean, grade: product.global_grade });
  }, [product, ean]);

  const header = <Header title={t("alt.title")} backTo={`/p/${ean}`} backLabel={t("common.backProduct")} />;

  if (failed && !list) {
    return (
      <div className="screen screen-medium">
        {header}
        <ErrorState onRetry={() => setAttempt((n) => n + 1)} />
      </div>
    );
  }

  return (
    <div className="screen screen-medium">
      {header}
      <main className="content">
        {!list || (product === undefined && !sansFiche) ? (
          <VitrineEnAttente />
        ) : list.length === 0 ? (
          <section className="card center-state">
            {product && <GradeBadge grade={product.global_grade} />}
            <p className="state-title">{t("alt.bestTitle")}</p>
            <p className="muted">{t("alt.bestText")}</p>
          </section>
        ) : (
          <>
            <Vitrine produits={list} actuel={product ?? null} />
            <Occasion category={product?.category ?? list[0].category} />
            <p className="muted-sm">
              {t(enPhoto(list[0].category) ? "rack.photos" : "rack.drawing")} {list.some((p) => lienBoutique(p)) && t("shop.note")}
            </p>
          </>
        )}
      </main>

      <footer className="actions">
        <button type="button" className="btn btn-text" onClick={() => navigate("/")}>
          {t("common.scanAnother")}
        </button>
      </footer>
    </div>
  );
}
