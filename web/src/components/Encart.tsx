import type { CSSProperties, ReactNode } from "react";
import type { Encart as Campagne } from "../lib/encarts";
import { t } from "../lib/i18n";
import { navigate } from "../lib/router";
import { GradeBadge } from "./Grade";
import { IconChevron } from "./Icons";
import { Vetement } from "./Vetement";

const EXPLICATION = "/publicite";

/** Ouvre la page de la marque dans un nouvel onglet ; pour l'exemple, la page qui explique la publicité. */
function Ouvrir({ encart, className, children }: { encart: Campagne; className: string; children: ReactNode }) {
  if (!encart.lien) {
    return (
      <button type="button" className={className} onClick={() => navigate(EXPLICATION)}>
        {children}
      </button>
    );
  }
  return (
    <a className={className} href={encart.lien} target="_blank" rel="sponsored noopener">
      {children}
      <span className="sr-only">, {t("shop.newTab")}</span>
    </a>
  );
}

/**
 * Encart « Sponsorisé ». Au milieu, l'image et les couleurs de la marque : c'est ce qu'elle achète.
 * Autour, le cadre de VeriTrace, qu'elle n'achète pas : le mot « Sponsorisé » en haut, la note en bas.
 * `apercu` : sur la page qui explique la publicité, sans les liens qui y mènent.
 */
export function Encart({ encart, apercu = false }: { encart: Campagne; apercu?: boolean }) {
  return (
    <section className="encart" aria-label={t("ad.sponsored")}>
      <div className="encart-tete">
        <span className="encart-mot">{t("ad.sponsored")}</span>
        {encart.exemple && <span className="encart-exemple">{t("common.example")}</span>}
        {!apercu && (
          <a className="encart-pourquoi" href={`#${EXPLICATION}`}>
            {t("ad.why")}
          </a>
        )}
      </div>
      <div className="encart-visuel" style={{ "--fond": encart.fond, "--forme": encart.forme, "--encre": encart.encre } as CSSProperties}>
        <span className="encart-dessin" aria-hidden="true">
          <Vetement category={encart.category} teinte={encart.teinte} sansCintre />
        </span>
        <p className="encart-marque">
          <bdi>{encart.marque}</bdi>
        </p>
        <p className="encart-titre">{t(encart.titre)}</p>
      </div>
      <div className="encart-pied">
        <GradeBadge grade={encart.grade} size={40} />
        <span className="row-text">
          <span className="row-title">{t("ad.grade")}</span>
          <span className="row-sub">{t("ad.notSold")}</span>
        </span>
        {!apercu && (
          <Ouvrir encart={encart} className="encart-bouton">
            {t("ad.discover")}
            <IconChevron size={18} />
          </Ouvrir>
        )}
      </div>
    </section>
  );
}
