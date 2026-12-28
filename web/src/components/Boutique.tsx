import { lienBoutique, lienOccasion } from "../lib/boutiques";
import { t } from "../lib/i18n";
import { track } from "../lib/track";
import type { Product } from "../lib/types";
import { IconBag, IconExternal } from "./Icons";

/** Matière, origine ou seconde main, quand la fiche les publie. */
export function etiquettesDe(p: Product): string[] {
  const out: string[] = [];
  const comp = p.composition.toLowerCase();
  if (p.brand.kind === "seconde_main") out.push(t("alt.tagSecondHand"));
  if (comp.includes("bio")) out.push(t("alt.tagOrganic"));
  if (comp.includes("recyclé")) out.push(t("alt.tagRecycled"));
  if (comp.includes("lin")) out.push(t("alt.tagLinen"));
  if (p.origin_country === "Maroc" && p.brand.kind !== "seconde_main") out.push(t("alt.tagMorocco"));
  return out.slice(0, 3);
}

/** « Voir en boutique » : ouvre le site du marchand dans un nouvel onglet ; rien si la marque n'a pas de boutique vérifiée. */
export function LienBoutique({ p }: { p: Product }) {
  const b = lienBoutique(p);
  if (!b) return null;
  return (
    <a
      className="lien-boutique"
      href={b.url}
      target="_blank"
      rel="noopener"
      onClick={() => track("shop_click", { ean: p.ean, grade: p.global_grade })}
    >
      <IconBag size={20} />
      <span className="lien-boutique-texte">
        <span className="lien-boutique-titre">{b.precis ? t("shop.see") : t("shop.visit", { brand: b.marque })}</span>
        <span className="row-sub" dir="ltr">
          {b.site}
        </span>
        <span className="sr-only">, {t("shop.newTab")}</span>
      </span>
      <IconExternal size={18} />
    </a>
  );
}

/** Le même type de vêtement d'occasion : souvent le choix le moins polluant, mais sans note VeriTrace. */
export function Occasion({ category }: { category: string }) {
  const url = lienOccasion(category);
  if (!url) return null;
  return (
    <a className="row-card occasion" href={url} target="_blank" rel="noopener">
      <span className="row-text">
        <span className="row-title">{t("shop.secondHand")}</span>
        <span className="row-sub">{t("shop.secondHandSub")}</span>
        <span className="sr-only">, {t("shop.newTab")}</span>
      </span>
      <IconExternal size={18} className="row-chevron" />
    </a>
  );
}
