import { useState, type FormEvent } from "react";
import { LegalLinks } from "./LegalScreen";
import { Header } from "../components/Header";
import { IconCheck, IconInfo } from "../components/Icons";
import { CATEGORIES, checkComposition, COUNTRIES } from "../lib/contribute";
import { t, tv } from "../lib/i18n";
import { createPassport, ServiceError, type PassportForm, type WorkshopEntry } from "../lib/outils";
import { navigate } from "../lib/router";
import { track } from "../lib/track";

const EMPTY: PassportForm = {
  company: "",
  city: "",
  product_name: "",
  reference: "",
  gtin: "",
  category: "",
  composition: "",
  mass_g: "",
  country_spinning: "",
  country_fabric: "",
  country_dyeing: "",
  // vide : un pays déjà rempli limitait la liste des suggestions à ce seul pays (menu qui « ne répondait plus »)
  country_making: "",
  air_transport_pct: "0",
  price_eur: "",
  references: "",
  business: "",
  contact_email: "",
  company_number: "",
  filled_by: "marque",
  client_brand: "",
};

/** Un atelier facultatif par étape, privé par défaut. */
const NO_WORKSHOPS: WorkshopEntry[] = (["filature", "tissage", "teinture", "confection"] as const).map((stage) => ({ stage, name: "", public: false }));
const STAGE_LABEL = { filature: "maker.spinning", tissage: "maker.fabric", teinture: "maker.dyeing", confection: "maker.making" } as const;

/**
 * Espace fabricants : une usine (ex. au Maroc, qui exporte vers l'Europe) décrit un produit et obtient son
 * coût environnemental officiel (Ecobalyse) et un passeport numérique public avec QR code.
 */
export function FabricantsScreen() {
  const [form, setForm] = useState<PassportForm>(EMPTY);
  const [workshops, setWorkshops] = useState<WorkshopEntry[]>(NO_WORKSHOPS);
  const setWorkshop = (i: number, change: Partial<WorkshopEntry>) => setWorkshops((ws) => ws.map((w, j) => (j === i ? { ...w, ...change } : w)));
  // passeport privé : coché d'office pour un atelier (il le montre d'abord à sa marque cliente)
  const [prive, setPrive] = useState(false);
  const setFilledBy = (v: PassportForm["filled_by"]) => {
    setForm((f) => ({ ...f, filled_by: v }));
    setPrive(v === "atelier");
  };
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (k: keyof PassportForm) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const compositionError = form.composition ? checkComposition(form.composition) : t("maker.compositionMissing");
  const mass = Number(form.mass_g.replace(",", "."));
  const price = Number(form.price_eur.replace(",", ".").replace(/\s|€/g, ""));
  const refs = Number(form.references.replace(/\s/g, ""));
  const missing = {
    company: form.company.trim().length < 2,
    client_brand: form.filled_by === "atelier" && form.client_brand.trim().length < 2,
    email: !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.contact_email.trim()),
    product_name: form.product_name.trim().length < 2,
    category: !form.category,
    mass: !(mass >= 10 && mass <= 5000),
    country_making: !form.country_making.trim(),
    // facultatifs : vérifiés seulement s'ils sont remplis (bornes d'Ecobalyse)
    price: form.price_eur.trim() !== "" && !(price >= 1 && price <= 1000),
    references: form.references.trim() !== "" && !(Number.isInteger(refs) && refs >= 1 && refs <= 999999),
  };
  const valid = !Object.values(missing).some(Boolean) && !compositionError;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (!valid) return;
    setSending(true);
    try {
      const { passport: p, key } = await createPassport(form, workshops, prive);
      track("passport_created", p.gtin ? { ean: p.gtin, grade: p.env_grade } : { grade: p.env_grade });
      // passeport privé : page de gestion (lien du passeport à envoyer, lien de gestion à garder)
      navigate(key ? `/passeport/${p.id}/gestion/${key}` : `/passeport/${p.id}`);
    } catch (err) {
      setError(err instanceof ServiceError ? err.message : t("common.unexpected"));
      setSending(false);
    }
  }

  const err = (cond: boolean, text: string) => touched && cond && <p className="field-error">{text}</p>;
  const countryInput = (id: keyof PassportForm, label: string, hint?: string) => (
    <div className="stack-6">
      <label htmlFor={`f-${id}`} className="field-label">
        {label}
      </label>
      <input id={`f-${id}`} className="input" list="f-countries" maxLength={40} autoComplete="off" placeholder={hint ?? t("maker.country")} value={form[id]} onChange={set(id)} />
    </div>
  );

  return (
    <div className="screen screen-wide">
      <Header title={t("maker.title")} backTo="/" backLabel={t("common.backHome")} />
      <main className="content two-cols">
        <div className="col col-side col-sticky">
        <section className="card maker-intro">
          <p className="maker-title">{t("maker.headline")}</p>
          <ul className="benefits">
            <li>
              <IconCheck size={20} /> {t("maker.benefitCost")}
            </li>
            <li>
              <IconCheck size={20} /> {t("maker.benefitPage")}
            </li>
            <li>
              <IconCheck size={20} /> {t("maker.benefitExport")}
            </li>
          </ul>
          <p className="muted-sm">{t("maker.eu")}</p>
          <button type="button" className="btn btn-outline" onClick={() => navigate("/fabricants/social")}>
            {t("maker.socialLink")}
          </button>
          <button type="button" className="btn btn-outline" onClick={() => navigate("/fabricants/avis")}>
            {t("maker.feedbackLink")}
          </button>
          <button type="button" className="btn btn-outline" onClick={() => navigate("/fabricants/avis-atelier")}>
            {t("maker.feedbackWorkshopLink")}
          </button>
        </section>
        </div>
        <div className="col">

        <form id="maker" className="card form" onSubmit={submit} noValidate>
          <p className="form-section">{t("maker.company")}</p>
          <fieldset className="stack-6 role-choice">
            <legend className="field-label">{t("maker.filledBy")}</legend>
            {(["marque", "atelier"] as const).map((v) => (
              <label key={v} className="check-row">
                <input type="radio" name="filled_by" value={v} checked={form.filled_by === v} onChange={() => setFilledBy(v)} />
                {t(v === "marque" ? "maker.filledByBrand" : "maker.filledByWorkshop")}
              </label>
            ))}
          </fieldset>
          {form.filled_by === "atelier" && (
            <div className="stack-6">
              <label htmlFor="f-client-brand" className="field-label">
                {t("maker.clientBrand")}
              </label>
              <input
                id="f-client-brand"
                className="input"
                maxLength={120}
                autoComplete="off"
                dir="auto"
                placeholder={t("maker.clientBrandPlaceholder")}
                value={form.client_brand}
                onChange={set("client_brand")}
                aria-invalid={touched && missing.client_brand}
                aria-describedby="f-client-brand-help"
              />
              {err(missing.client_brand, t("maker.clientBrandMissing"))}
              <p id="f-client-brand-help" className="muted-sm">
                {t("maker.clientBrandHelp")}
              </p>
            </div>
          )}
          <div className="stack-6">
            <label htmlFor="f-company" className="field-label">
              {t("maker.companyName")}
            </label>
            <input id="f-company" className="input" maxLength={120} autoComplete="organization" value={form.company} onChange={set("company")} aria-invalid={touched && missing.company} />
            {err(missing.company, t("maker.companyMissing"))}
          </div>
          <div className="stack-6">
            <label htmlFor="f-city" className="field-label">
              {t("maker.city")}
            </label>
            <input id="f-city" className="input" maxLength={80} placeholder={t("maker.cityPlaceholder")} value={form.city} onChange={set("city")} />
          </div>
          <div className="stack-6">
            <label htmlFor="f-email" className="field-label">
              {t("maker.email")}
            </label>
            <input
              id="f-email"
              className="input"
              type="email"
              inputMode="email"
              autoComplete="email"
              maxLength={254}
              placeholder={t("maker.emailPlaceholder")}
              value={form.contact_email}
              onChange={set("contact_email")}
              aria-invalid={touched && missing.email}
              aria-describedby="f-contact-help"
            />
            {err(missing.email, t("maker.emailInvalid"))}
          </div>
          <div className="stack-6">
            <label htmlFor="f-company-number" className="field-label">
              {t("maker.companyNumber")}
            </label>
            <input id="f-company-number" className="input" maxLength={40} autoComplete="off" placeholder={t("maker.companyNumberPlaceholder")} value={form.company_number} onChange={set("company_number")} aria-describedby="f-contact-help" />
          </div>
          <p id="f-contact-help" className="muted-sm">
            {t("maker.contactHelp")}
          </p>

          <p className="form-section">{t("maker.product")}</p>
          <div className="stack-6">
            <label htmlFor="f-product" className="field-label">
              {t("maker.productName")}
            </label>
            <input id="f-product" className="input" maxLength={120} placeholder={t("maker.productPlaceholder")} value={form.product_name} onChange={set("product_name")} aria-invalid={touched && missing.product_name} />
            {err(missing.product_name, t("maker.productMissing"))}
          </div>
          <div className="grid-2">
            <div className="stack-6">
              <label htmlFor="f-ref" className="field-label">
                {t("maker.reference")}
              </label>
              <input id="f-ref" className="input" maxLength={80} placeholder={t("maker.referencePlaceholder")} value={form.reference} onChange={set("reference")} />
            </div>
            <div className="stack-6">
              <label htmlFor="f-gtin" className="field-label">
                {t("maker.gtin")}
              </label>
              <input id="f-gtin" className="input" inputMode="numeric" maxLength={14} dir="ltr" placeholder={t("maker.gtinPlaceholder")} value={form.gtin} onChange={(e) => setForm((f) => ({ ...f, gtin: e.target.value.replace(/\D/g, "") }))} />
            </div>
          </div>
          <div className="grid-2">
            <div className="stack-6">
              <label htmlFor="f-category" className="field-label">
                {t("maker.type")}
              </label>
              <select id="f-category" className="input" value={form.category} onChange={set("category")} aria-invalid={touched && missing.category}>
                <option value="">{t("common.choose")}</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {tv(c)}
                  </option>
                ))}
              </select>
              {err(missing.category, t("maker.typeMissing"))}
            </div>
            <div className="stack-6">
              <label htmlFor="f-mass" className="field-label">
                {t("maker.mass")}
              </label>
              <input id="f-mass" className="input" inputMode="decimal" placeholder={t("maker.massPlaceholder")} value={form.mass_g} onChange={set("mass_g")} aria-invalid={touched && missing.mass} />
              {err(missing.mass, t("maker.massInvalid"))}
            </div>
          </div>
          <div className="stack-6">
            <label htmlFor="f-composition" className="field-label">
              {t("maker.composition")}
            </label>
            <input id="f-composition" className="input" maxLength={300} dir="auto" placeholder={t("maker.compositionPlaceholder")} value={form.composition} onChange={set("composition")} aria-invalid={touched && !!compositionError} />
            {err(!!compositionError, compositionError ?? "")}
          </div>

          <p className="form-section">{t("maker.chain")}</p>
          <p className="muted-sm">{t("maker.chainHelp")}</p>
          <div className="grid-2">
            {countryInput("country_spinning", t("maker.spinning"), t("maker.exTurkey"))}
            {countryInput("country_fabric", t("maker.fabric"), t("maker.exMorocco"))}
            {countryInput("country_dyeing", t("maker.dyeing"), t("maker.exMorocco"))}
            <div className="stack-6">
              {countryInput("country_making", t("maker.making"), t("maker.exMorocco"))}
              {err(missing.country_making, t("maker.makingMissing"))}
            </div>
          </div>
          <datalist id="f-countries">
            {COUNTRIES.map((c) => (
              <option key={c} value={c} label={tv(c)} />
            ))}
          </datalist>

          <p className="form-section">{t("maker.workshops")}</p>
          <p className="muted-sm">{t("maker.workshopsHelp")}</p>
          {workshops.map((w, i) => (
            <div key={w.stage} className="stack-6 workshop-field">
              <label htmlFor={`f-atelier-${w.stage}`} className="field-label">
                {t(STAGE_LABEL[w.stage])}
              </label>
              <input
                id={`f-atelier-${w.stage}`}
                className="input"
                maxLength={120}
                autoComplete="off"
                dir="auto"
                placeholder={t("maker.workshopPlaceholder")}
                // même libellé visible que le pays de l'étape : on précise qu'il s'agit du nom de l'atelier
                aria-label={`${t(STAGE_LABEL[w.stage])} — ${t("maker.workshopPlaceholder")}`}
                value={w.name}
                onChange={(e) => setWorkshop(i, { name: e.target.value })}
              />
              {w.name.trim() && (
                <label className="check-row">
                  <input type="checkbox" checked={w.public} onChange={(e) => setWorkshop(i, { public: e.target.checked })} />
                  {t("maker.workshopPublic")}
                </label>
              )}
            </div>
          ))}
          <div className="stack-6">
            <label htmlFor="f-air" className="field-label">
              {t("maker.transport")}
            </label>
            <select id="f-air" className="input" value={form.air_transport_pct} onChange={set("air_transport_pct")}>
              <option value="0">{t("maker.noAir")}</option>
              <option value="100">{t("maker.air")}</option>
              <option value="">{t("maker.unknown")}</option>
            </select>
          </div>

          <p className="form-section">{t("maker.durability")}</p>
          <p className="muted-sm">{t("maker.durabilityHelp")}</p>
          <div className="grid-2">
            <div className="stack-6">
              <label htmlFor="f-price" className="field-label">
                {t("maker.price")}
              </label>
              <input id="f-price" className="input" inputMode="decimal" autoComplete="off" placeholder={t("maker.pricePlaceholder")} value={form.price_eur} onChange={set("price_eur")} aria-invalid={touched && missing.price} />
              {err(missing.price, t("maker.priceInvalid"))}
            </div>
            <div className="stack-6">
              <label htmlFor="f-references" className="field-label">
                {t("maker.references")}
              </label>
              <input id="f-references" className="input" inputMode="numeric" autoComplete="off" placeholder={t("maker.referencesPlaceholder")} value={form.references} onChange={set("references")} aria-invalid={touched && missing.references} />
              {err(missing.references, t("maker.referencesInvalid"))}
            </div>
          </div>
          <div className="stack-6">
            <label htmlFor="f-business" className="field-label">
              {t("maker.business")}
            </label>
            <select id="f-business" className="input" value={form.business} onChange={set("business")}>
              <option value="">{t("maker.unknown")}</option>
              <option value="small-business">{t("maker.businessSmall")}</option>
              <option value="large-business-with-services">{t("maker.businessLargeRepair")}</option>
              <option value="large-business-without-services">{t("maker.businessLarge")}</option>
            </select>
          </div>

          <p className="form-section">{t("maker.visibility")}</p>
          <label className="check-row">
            <input type="checkbox" checked={prive} onChange={(e) => setPrive(e.target.checked)} aria-describedby="f-private-help" />
            {t("maker.private")}
          </label>
          <p id="f-private-help" className="muted-sm">
            {t("maker.privateHelp")}
          </p>

          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
        </form>

        <aside className="note">
          <IconInfo size={20} />
          <p>{t("maker.note")}</p>
        </aside>
        <p className="muted-sm">
          {t("maker.termsBefore")}
          <a href="#/conditions">{t("maker.termsLink")}</a>
          {t("maker.termsAfter")}
        </p>
        <LegalLinks />
        </div>
      </main>
      <footer className="actions">
        <button type="submit" form="maker" className="btn btn-primary" disabled={sending}>
          {sending ? t("maker.computing") : t("maker.create")}
        </button>
      </footer>
    </div>
  );
}
