import { useEffect, useState } from "react";
import { Occasion } from "../components/Boutique";
import { Header } from "../components/Header";
import { IconHeart } from "../components/Icons";
import { Vetement } from "../components/Vetement";
import { Vitrine, VitrineEnAttente } from "../components/Vitrine";
import { fetchProduct } from "../lib/api";
import { t, tv } from "../lib/i18n";
import { dansLaSelection, SELECTION } from "../lib/selection";
import { getGardes } from "../lib/storage";
import { teintes } from "../lib/teintes";
import type { Product } from "../lib/types";
import { ErrorState } from "./States";

const GARDES = "gardes";
const COULEURS = SELECTION.map((s, i) => teintes([...Array(i % 4), s].map(() => ({ category: s.category, name: s.category, reference: null })))[i % 4]);

// « La sélection VeriTrace » (#/selection) : vêtements notés A ou B, avec le lien vers leur boutique (lib/selection.ts),
// et les vêtements que le visiteur a gardés sur cet appareil. Les fiches d'un type ne sont demandées que lorsqu'on l'ouvre.
export function SelectionScreen() {
  const [gardes] = useState(getGardes);
  const [type, setType] = useState(SELECTION[0].category);
  const [liste, setListe] = useState<Product[] | null>(null);
  const [panne, setPanne] = useState(false);
  const [essai, setEssai] = useState(0);

  useEffect(() => {
    let actif = true;
    setListe(null);
    setPanne(false);
    const eans = type === GARDES ? getGardes() : SELECTION.find((s) => s.category === type)!.eans;
    Promise.all(eans.map(fetchProduct))
      .then((l) => actif && setListe(type === GARDES ? l.filter((p) => p !== null) : l.filter(dansLaSelection)))
      .catch(() => actif && setPanne(true));
    return () => {
      actif = false;
    };
  }, [type, essai]);

  return (
    <div className="screen screen-medium">
      <Header title={t("title.selection")} backTo="/" backLabel={t("common.backHome")} />
      <main className="content">
        <div className="types" role="group" aria-label={t("selection.types")}>
          {gardes.length > 0 && (
            <button type="button" className="type" aria-pressed={type === GARDES} onClick={() => setType(GARDES)}>
              <span className="type-dessin type-coeur">
                <IconHeart size={24} fill="currentColor" />
              </span>
              {t("rack.keptTab")}
            </button>
          )}
          {SELECTION.map((s, i) => (
            <button key={s.category} type="button" className="type" aria-pressed={s.category === type} onClick={() => setType(s.category)}>
              <span className="type-dessin">
                <Vetement category={s.category} teinte={COULEURS[i]} sansCintre />
              </span>
              {tv(s.category)}
            </button>
          ))}
        </div>
        <div className="vitrine" aria-busy={liste === null && !panne}>
          {panne ? (
            <ErrorState onRetry={() => setEssai((n) => n + 1)} />
          ) : liste === null ? (
            <VitrineEnAttente />
          ) : liste.length === 0 ? (
            <p className="muted">{t("selection.empty")}</p>
          ) : (
            <Vitrine key={type} produits={liste} />
          )}
        </div>
        <Occasion category={type} />
        <p className="muted-sm">
          {type !== GARDES && t("selection.lead")} {t("rack.drawing")} {t("shop.note")}
        </p>
      </main>
    </div>
  );
}
