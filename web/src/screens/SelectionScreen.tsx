import { useEffect, useState } from "react";
import { CarteVetement, Occasion } from "../components/Boutique";
import { Header } from "../components/Header";
import { fetchProduct } from "../lib/api";
import { t, tv } from "../lib/i18n";
import { dansLaSelection, SELECTION } from "../lib/selection";
import type { Product } from "../lib/types";
import { ErrorState } from "./States";

// « La sélection VeriTrace » (#/selection) : vêtements notés A ou B, avec le lien vers leur boutique (lib/selection.ts).
// Les fiches d'un type ne sont demandées que lorsqu'on l'ouvre.
export function SelectionScreen() {
  const [type, setType] = useState(SELECTION[0].category);
  const [liste, setListe] = useState<Product[] | null>(null);
  const [panne, setPanne] = useState(false);
  const [essai, setEssai] = useState(0);

  useEffect(() => {
    let actif = true;
    setListe(null);
    setPanne(false);
    Promise.all(SELECTION.find((s) => s.category === type)!.eans.map(fetchProduct))
      .then((l) => actif && setListe(l.filter(dansLaSelection)))
      .catch(() => actif && setPanne(true));
    return () => {
      actif = false;
    };
  }, [type, essai]);

  return (
    <div className="screen screen-medium">
      <Header title={t("title.selection")} backTo="/" backLabel={t("common.backHome")} />
      <main className="content">
        <p className="lead">{t("selection.lead")}</p>
        <div className="types" role="group" aria-label={t("selection.types")}>
          {SELECTION.map((s) => (
            <button key={s.category} type="button" className="type" aria-pressed={s.category === type} onClick={() => setType(s.category)}>
              {tv(s.category)}
            </button>
          ))}
        </div>
        <div className="vitrine" aria-live="polite" aria-busy={liste === null && !panne}>
          {panne ? (
            <ErrorState onRetry={() => setEssai((n) => n + 1)} />
          ) : liste === null ? (
            <>
              <div className="card skeleton" style={{ height: 132 }} />
              <div className="card skeleton" style={{ height: 132 }} />
            </>
          ) : liste.length === 0 ? (
            <p className="muted">{t("selection.empty")}</p>
          ) : (
            liste.map((p) => <CarteVetement key={p.ean} p={p} />)
          )}
        </div>
        <Occasion category={type} />
        <p className="muted-sm">{t("shop.note")}</p>
      </main>
    </div>
  );
}
