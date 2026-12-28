import { lienBoutique, lienOccasion } from "../lib/boutiques";
import { t, tv } from "../lib/i18n";
import { navigate } from "../lib/router";
import { track } from "../lib/track";
import type { Product } from "../lib/types";
import { GradeBadge } from "./Grade";
import { IconBag, IconChevron, IconExternal } from "./Icons";

function tags(p: Product): string[] {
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

/** Carte d'un vêtement mieux noté : la fiche VeriTrace, puis le lien vers sa boutique. */
export function CarteVetement({ p }: { p: Product }) {
  const marque = lienBoutique(p)?.marque ?? p.brand.name;
  // registre : tous les noms sont le type (« Jean »), la marque et le modèle distinguent mieux les cartes
  const registre = p.data_source === "registre";
  const etiquettes = tags(p);
  return (
    <div className="card alt-carte">
      <button type="button" className="alt-card" onClick={() => navigate(`/p/${p.ean}`)}>
        <GradeBadge grade={p.global_grade} />
        <span className="row-text">
          <span className="row-title">{registre ? marque : p.name}</span>
          <span className="row-sub">
            {registre ? `${tv(p.name)} · ${p.reference?.replace(/\s*\[AE\]$/, "") ?? t("alt.registry")}` : `${marque} · ${p.brand.kind === "seconde_main" ? t("alt.thrift") : t("alt.madeIn", { country: p.origin_country })}`}
          </span>
          {etiquettes.length > 0 && (
            <span className="tags">
              {etiquettes.map((tag) => (
                <span key={tag} className="tag">
                  {tag}
                </span>
              ))}
            </span>
          )}
        </span>
        <IconChevron size={20} className="row-chevron" />
      </button>
      <LienBoutique p={p} />
    </div>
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
