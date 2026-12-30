import { useEffect, useState } from "react";
import { Occasion } from "../components/Boutique";
import { Header } from "../components/Header";
import { IconHeart } from "../components/Icons";
import { Vetement } from "../components/Vetement";
import { marqueDe, Vitrine, VitrineEnAttente } from "../components/Vitrine";
import { fetchProduct } from "../lib/api";
import { t, tv } from "../lib/i18n";
import { adresseRayon, parImpact } from "../lib/rayonsBoutique";
import { navigate } from "../lib/router";
import { chargerSelection, dansLaSelection, SELECTION } from "../lib/selection";
import { getGardes } from "../lib/storage";
import { COULEURS_TYPES } from "../lib/teintes";
import type { Product } from "../lib/types";
import { SelectionScreen } from "./SelectionScreen";
import { ErrorState } from "./States";

const GARDES = "gardes";
const TOUT = "tout";

// Un rayon de « La sélection VeriTrace », sur le portant : un type (#/selection/jean), une marque
// (#/selection/marque/loom), tout (#/selection/tout) ou les vêtements gardés sur cet appareil (#/selection/gardes).
export function RayonScreen({ rayon }: { rayon: string }) {
  const type = SELECTION.find((s) => adresseRayon(s.category) === rayon);
  const [gardes] = useState(getGardes);
  const [liste, setListe] = useState<Product[] | null>(null);
  const [panne, setPanne] = useState(false);
  const [essai, setEssai] = useState(0);

  useEffect(() => {
    let actif = true;
    setListe(null);
    setPanne(false);
    const demande =
      rayon === GARDES
        ? Promise.all(getGardes().map(fetchProduct)).then((l) => l.filter((p) => p !== null))
        : type
          ? Promise.all(type.eans.map(fetchProduct)).then((l) => l.filter(dansLaSelection))
          : chargerSelection(fetchProduct).then((l) => (rayon === TOUT ? parImpact(l) : l.filter((p) => rayon === `marque/${adresseRayon(marqueDe(p))}`)));
    demande.then((l) => actif && setListe(l)).catch(() => actif && setPanne(true));
    return () => {
      actif = false;
    };
  }, [rayon, type, essai]);

  // plus rien de gardé (adresse rouverte après avoir tout retiré) : la page des rayons
  if (rayon === GARDES && gardes.length === 0) return <SelectionScreen />;

  const parType = type !== undefined || rayon === GARDES;
  const titre = type ? tv(type.category) : rayon === GARDES ? t("rack.keptTab") : rayon === TOUT ? t("aisle.all") : liste?.[0] ? marqueDe(liste[0]) : t("title.selection");
  // d'un type à l'autre, on remplace l'adresse : « retour » ramène aux rayons, pas à chaque type essayé
  const ouvrir = (r: string) => navigate(`/selection/${r}`, { replace: true });

  return (
    <div className="screen screen-medium">
      <Header title={titre} backTo="/selection" backLabel={t("aisle.back")} />
      <main className="content">
        {parType && (
          <div className="types" role="group" aria-label={t("selection.types")}>
            {gardes.length > 0 && (
              <button type="button" className="type" aria-pressed={rayon === GARDES} onClick={() => ouvrir(GARDES)}>
                <span className="type-dessin type-coeur">
                  <IconHeart size={24} fill="currentColor" />
                </span>
                {t("rack.keptTab")}
              </button>
            )}
            {SELECTION.map((s) => (
              <button key={s.category} type="button" className="type" aria-pressed={s === type} onClick={() => ouvrir(adresseRayon(s.category))}>
                <span className="type-dessin">
                  <Vetement category={s.category} teinte={COULEURS_TYPES[s.category]} sansCintre />
                </span>
                {tv(s.category)}
              </button>
            ))}
          </div>
        )}
        <div className="vitrine" aria-busy={liste === null && !panne}>
          {panne ? (
            <ErrorState onRetry={() => setEssai((n) => n + 1)} />
          ) : liste === null ? (
            <VitrineEnAttente />
          ) : liste.length === 0 ? (
            <p className="muted">{t("selection.empty")}</p>
          ) : (
            <Vitrine produits={liste} />
          )}
        </div>
        {type && <Occasion category={type.category} />}
        <p className="muted-sm">
          {rayon !== GARDES && t("selection.lead")} {t("rack.photos")} {t("aisle.note")}
        </p>
      </main>
    </div>
  );
}
