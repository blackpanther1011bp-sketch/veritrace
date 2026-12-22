import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { LegalLinks } from "./LegalScreen";
import { Header } from "../components/Header";
import { GradeBadge } from "../components/Grade";
import { IconCheck, IconInfo } from "../components/Icons";
import { isValidGtin } from "../lib/barcode";
import { chargerBrouillon, effacerBrouillon, estVide, garderBrouillon, type Brouillon, type Etape } from "../lib/brouillon";
import { CATEGORIES, checkComposition, COUNTRIES } from "../lib/contribute";
import { t, tv } from "../lib/i18n";
import { createPassport, ServiceError, type PassportForm, type WorkshopEntry } from "../lib/outils";
import { PASSEPORT_EXEMPLE } from "../lib/passeportExemple";
import { formatNumber } from "../lib/reliability";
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
  // rien de coché d'office : le pilote vise autant les ateliers que les marques
  filled_by: "",
  client_brand: "",
};

/** Un atelier facultatif par étape, privé par défaut. */
const NO_WORKSHOPS: WorkshopEntry[] = (["filature", "tissage", "teinture", "confection"] as const).map((stage) => ({ stage, name: "", public: false }));
const STAGE_LABEL = { filature: "maker.spinning", tissage: "maker.fabric", teinture: "maker.dyeing", confection: "maker.making" } as const;
const VIDE: Brouillon = { etape: 1, form: EMPTY, workshops: NO_WORKSHOPS, prive: false };

const ETAPES = [1, 2, 3] as const;
const TITRE = { 1: "maker.step1", 2: "maker.step2", 3: "maker.step3" } as const;

/** Refus du serveur : l'étape où se trouve le champ à corriger (sinon on reste à la dernière). */
const ETAPE_DU_REFUS: Record<string, Etape> = { produit: 1, gtin: 1, composition: 1, poids: 1, pays: 2, atelier: 2, avion: 2 };

type Groupe = "produit" | "ateliers" | "entreprise" | "durabilite";
interface Manque {
  id: string;
  /** nom du champ, repris dans « À compléter : … » */
  nom: string;
  texte: string;
  /** groupe facultatif à déplier pour voir le champ */
  groupe?: Groupe;
}

const nombre = (v: string) => Number(v.replace(",", ".").replace(/\s|€/g, ""));

/** Ce qui manque ou ne va pas à chaque étape. Les champs facultatifs ne sont vérifiés que s'ils sont remplis. */
function manques(form: PassportForm, workshops: WorkshopEntry[]): Record<Etape, Manque[]> {
  const mass = nombre(form.mass_g);
  const price = nombre(form.price_eur);
  const refs = nombre(form.references);
  const composition = form.composition ? checkComposition(form.composition) : t("maker.compositionMissing");
  const si = (cond: boolean, m: Manque): Manque[] => (cond ? [m] : []);
  return {
    1: [
      ...si(form.product_name.trim().length < 2, { id: "f-product", nom: t("maker.productName"), texte: t("maker.productMissing") }),
      ...si(!form.category, { id: "f-category", nom: t("maker.type"), texte: t("maker.typeMissing") }),
      ...si(!(mass >= 10 && mass <= 5000), { id: "f-mass", nom: t("maker.mass"), texte: t("maker.massInvalid") }),
      ...si(!!composition, { id: "f-composition", nom: t("maker.composition"), texte: composition ?? "" }),
      ...si(form.gtin !== "" && !isValidGtin(form.gtin), { id: "f-gtin", nom: t("maker.gtin"), texte: t("maker.gtinInvalid"), groupe: "produit" }),
    ],
    2: [
      ...si(!form.country_making.trim(), { id: "f-country_making", nom: t("maker.making"), texte: t("maker.makingMissing") }),
      ...workshops.flatMap((w) => si(w.name.trim().length === 1, { id: `f-atelier-${w.stage}`, nom: t(STAGE_LABEL[w.stage]), texte: t("maker.workshopPlaceholder"), groupe: "ateliers" as const })),
    ],
    3: [
      ...si(!form.filled_by, { id: "f-role-marque", nom: t("maker.filledBy"), texte: t("maker.filledByMissing") }),
      ...si(form.filled_by === "atelier" && form.client_brand.trim().length < 2, { id: "f-client-brand", nom: t("maker.clientBrand"), texte: t("maker.clientBrandMissing") }),
      ...si(form.company.trim().length < 2, { id: "f-company", nom: t("maker.companyName"), texte: t("maker.companyMissing") }),
      ...si(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.contact_email.trim()), { id: "f-email", nom: t("maker.email"), texte: t("maker.emailInvalid") }),
      ...si(form.price_eur.trim() !== "" && !(price >= 1 && price <= 1000), { id: "f-price", nom: t("maker.price"), texte: t("maker.priceInvalid"), groupe: "durabilite" }),
      ...si(form.references.trim() !== "" && !(Number.isInteger(refs) && refs >= 1 && refs <= 999999), { id: "f-references", nom: t("maker.references"), texte: t("maker.referencesInvalid"), groupe: "durabilite" }),
    ],
  };
}

/**
 * Espace fabricants : une usine (ex. au Maroc, qui exporte vers l'Europe) décrit un produit et obtient son
 * coût environnemental officiel (Ecobalyse) et un passeport numérique public avec QR code.
 * Trois étapes courtes ; seul l'essentiel est visible, le facultatif se déplie.
 */
export function FabricantsScreen() {
  const [repris, setRepris] = useState(() => chargerBrouillon(VIDE));
  const [form, setForm] = useState<PassportForm>(repris?.form ?? EMPTY);
  const [workshops, setWorkshops] = useState<WorkshopEntry[]>(repris?.workshops ?? NO_WORKSHOPS);
  // passeport privé : coché d'office pour un atelier (il le montre d'abord à sa marque cliente)
  const [prive, setPrive] = useState(repris?.prive ?? false);
  // un brouillon ne rouvre jamais une étape dont la précédente est incomplète
  const [etape, setEtape] = useState<Etape>(() => {
    if (!repris) return 1;
    const m = manques(repris.form, repris.workshops);
    return ETAPES.find((n) => n === repris.etape || m[n].length > 0) ?? 1;
  });
  const [verifiees, setVerifiees] = useState<Etape[]>([]);
  const [ouverts, setOuverts] = useState<Record<Groupe, boolean>>(() => ({
    produit: Boolean(form.reference || form.gtin),
    ateliers: workshops.some((w) => w.name),
    entreprise: Boolean(form.city || form.company_number),
    durabilite: Boolean(form.price_eur || form.references || form.business),
  }));
  const [garde, setGarde] = useState(false);
  const [confirmeEffacer, setConfirmeEffacer] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // élément à montrer et à activer après l'affichage (champ à corriger, titre de la nouvelle étape)
  const [cible, setCible] = useState<{ id: string } | null>(null);
  const cree = useRef(false);

  useEffect(() => {
    if (cree.current) return;
    const b: Brouillon = { etape, form, workshops, prive };
    if (estVide(b, VIDE)) {
      effacerBrouillon();
      setGarde(false);
    } else setGarde(garderBrouillon(b));
  }, [etape, form, workshops, prive]);

  useEffect(() => {
    if (!cible) return;
    const el = document.getElementById(cible.id);
    if (!el) return;
    // titre de l'étape : on remonte en haut du formulaire ; champ : au milieu de l'écran, pas sous le bouton du bas
    const titre = cible.id === "maker-etape";
    (titre ? document.getElementById("maker") : el)?.scrollIntoView({ block: titre ? "start" : "center" });
    el.focus({ preventScroll: true });
  }, [cible]);

  const set = (k: keyof PassportForm) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setWorkshop = (i: number, change: Partial<WorkshopEntry>) => setWorkshops((ws) => ws.map((w, j) => (j === i ? { ...w, ...change } : w)));
  const setFilledBy = (v: PassportForm["filled_by"]) => {
    setForm((f) => ({ ...f, filled_by: v }));
    setPrive(v === "atelier");
  };

  const m = manques(form, workshops);
  const aCorriger = verifiees.includes(etape) ? m[etape] : [];

  /** Montre ce qui manque à une étape : champs en rouge, groupe déplié, premier champ activé. */
  function montrer(n: Etape) {
    setEtape(n);
    setVerifiees((v) => (v.includes(n) ? v : [...v, n]));
    setOuverts((o) => m[n].reduce((acc, x) => (x.groupe ? { ...acc, [x.groupe]: true } : acc), o));
    setCible({ id: m[n][0].id });
  }

  /** Va à une étape : toujours possible en arrière ; en avant, seulement si les précédentes sont complètes. */
  function aller(n: Etape) {
    setError(null);
    const bloquee = ETAPES.find((x) => x < n && m[x].length > 0);
    if (bloquee) return montrer(bloquee);
    setEtape(n);
    setCible({ id: "maker-etape" });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (etape < 3) return aller((etape + 1) as Etape);
    setError(null);
    const bloquee = ETAPES.find((x) => m[x].length > 0);
    if (bloquee) return montrer(bloquee);
    setSending(true);
    try {
      const { passport: p, key } = await createPassport(form, workshops, prive);
      cree.current = true;
      effacerBrouillon();
      track("passport_created", p.gtin ? { ean: p.gtin, grade: p.env_grade } : { grade: p.env_grade });
      // passeport privé : page de gestion (lien du passeport à envoyer, lien de gestion à garder)
      navigate(key ? `/passeport/${p.id}/gestion/${key}` : `/passeport/${p.id}`);
    } catch (err) {
      setError(err instanceof ServiceError ? err.message : t("common.unexpected"));
      if (err instanceof ServiceError && ETAPE_DU_REFUS[err.code]) setEtape(ETAPE_DU_REFUS[err.code]);
      setSending(false);
    }
  }

  function toutEffacer() {
    effacerBrouillon();
    setForm(EMPTY);
    setWorkshops(NO_WORKSHOPS);
    setPrive(false);
    setVerifiees([]);
    setOuverts({ produit: false, ateliers: false, entreprise: false, durabilite: false });
    setRepris(null);
    setConfirmeEffacer(false);
    setError(null);
    setEtape(1);
    setCible({ id: "maker-etape" });
  }

  const manque = (id: string) => aCorriger.find((x) => x.id === id);
  const erreur = (id: string) => {
    const x = manque(id);
    return (
      x && (
        <p id={`${id}-erreur`} className="field-error">
          {x.texte}
        </p>
      )
    );
  };
  const etat = (id: string, aide?: string) => ({
    "aria-invalid": Boolean(manque(id)),
    "aria-describedby": [manque(id) && `${id}-erreur`, aide].filter(Boolean).join(" ") || undefined,
  });
  const champ = (id: string, k: keyof PassportForm, label: string, props: InputHTMLAttributes<HTMLInputElement> = {}, aide?: string) => (
    <div className="stack-6">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <input id={id} className="input" autoComplete="off" value={form[k]} onChange={set(k)} {...etat(id, aide)} {...props} />
      {erreur(id)}
    </div>
  );
  const pays = (k: "country_spinning" | "country_fabric" | "country_dyeing" | "country_making", label: string, exemple: string) =>
    champ(`f-${k}`, k, label, { list: "f-countries", maxLength: 40, placeholder: exemple });
  const groupe = (g: Groupe, titre: string, contenu: ReactNode, indice?: string) => (
    <details className="maker-groupe" open={ouverts[g]} onToggle={(e) => { const open = e.currentTarget.open; setOuverts((o) => (o[g] === open ? o : { ...o, [g]: open })); }}>
      <summary>
        <span className="maker-groupe-titre">{titre}</span>
        {indice && <span className="maker-groupe-indice">{indice}</span>}
      </summary>
      <div className="maker-groupe-corps">{contenu}</div>
    </details>
  );
  const ex = PASSEPORT_EXEMPLE;

  return (
    <div className="screen screen-wide">
      <Header title={t("maker.title")} backTo="/" backLabel={t("common.backHome")} />
      <main className="content two-cols maker-layout" data-etape={etape}>
        <section className="card maker-intro">
          <p className="maker-title">{t("maker.headline")}</p>
          <a className="maker-exemple" href="#/fabricants/exemple">
            <span className="maker-exemple-tete">
              <span>{t("maker.exampleTitle")}</span>
              <span className="maker-exemple-tag">{t("common.example")}</span>
            </span>
            <span className="maker-exemple-corps">
              <GradeBadge grade={ex.env_grade} size={56} round />
              <span className="stack-2">
                <span className="maker-exemple-nom">{tv(ex.product_name)}</span>
                <span className="maker-exemple-cout">
                  {t("common.points", { n: formatNumber(ex.eco_cost, 0) ?? "" })} · <bdi dir="ltr">{formatNumber(ex.climate_kg, 1)} kg CO₂e</bdi>
                </span>
              </span>
            </span>
            <span className="maker-exemple-chaine" aria-hidden="true">
              {([["maker.spinning", ex.country_spinning], ["maker.fabric", ex.country_fabric], ["maker.dyeing", ex.country_dyeing], ["maker.making", ex.country_making]] as const).map(([k, p]) => (
                <span key={k}>
                  <b>{tv(p ?? "")}</b>
                  {t(k)}
                </span>
              ))}
            </span>
            <span className="maker-exemple-lien">{t("maker.exampleOpen")}</span>
          </a>
        </section>

        <div className="col maker-col">
          <form id="maker" className="card form" onSubmit={submit} noValidate>
            <ol className="maker-etapes">
              {ETAPES.map((n) => (
                <li key={n} className={n < etape ? "faite" : undefined}>
                  <button type="button" onClick={() => n !== etape && aller(n)} aria-current={n === etape ? "step" : undefined} disabled={sending}>
                    <span className="maker-etape-num" aria-hidden="true">
                      {n < etape ? <IconCheck size={16} /> : n}
                    </span>
                    <span className="maker-etape-nom">{t(TITRE[n])}</span>
                  </button>
                </li>
              ))}
            </ol>

            {repris && (
              <p className="maker-repris" role="status">
                {t("maker.draftBack")}
              </p>
            )}

            <div className="stack-4">
              <h2 id="maker-etape" className="maker-etape-titre" tabIndex={-1}>
                <span className="muted-sm">{t("maker.step", { n: etape })}</span>
                {t(TITRE[etape])}
              </h2>
              {etape === 1 && <p className="muted-sm">{t("maker.stepsHelp")}</p>}
            </div>

            {etape === 1 && (
              <>
                {champ("f-product", "product_name", t("maker.productName"), { maxLength: 120, placeholder: t("maker.productPlaceholder") })}
                <div className="grid-2">
                  <div className="stack-6">
                    <label htmlFor="f-category" className="field-label">
                      {t("maker.type")}
                    </label>
                    <select id="f-category" className="input" value={form.category} onChange={set("category")} {...etat("f-category")}>
                      <option value="">{t("common.choose")}</option>
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {tv(c)}
                        </option>
                      ))}
                    </select>
                    {erreur("f-category")}
                  </div>
                  {champ("f-mass", "mass_g", t("maker.mass"), { inputMode: "decimal", placeholder: t("maker.massPlaceholder") })}
                </div>
                {champ("f-composition", "composition", t("maker.composition"), { maxLength: 300, dir: "auto", placeholder: t("maker.compositionPlaceholder") })}
                {groupe(
                  "produit",
                  t("maker.moreProduct"),
                  <div className="grid-2">
                    {champ("f-ref", "reference", t("maker.reference"), { maxLength: 80, placeholder: t("maker.referencePlaceholder") })}
                    {champ("f-gtin", "gtin", t("maker.gtin"), {
                      inputMode: "numeric",
                      maxLength: 14,
                      dir: "ltr",
                      placeholder: t("maker.gtinPlaceholder"),
                      onChange: (e) => setForm((f) => ({ ...f, gtin: e.target.value.replace(/\D/g, "") })),
                    })}
                  </div>,
                )}
              </>
            )}

            {etape === 2 && (
              <>
                <p className="muted-sm">{t("maker.chainHelp")}</p>
                <div className="grid-2">
                  {pays("country_spinning", t("maker.spinning"), t("maker.exTurkey"))}
                  {pays("country_fabric", t("maker.fabric"), t("maker.exMorocco"))}
                  {pays("country_dyeing", t("maker.dyeing"), t("maker.exMorocco"))}
                  {pays("country_making", t("maker.making"), t("maker.exMorocco"))}
                </div>
                <datalist id="f-countries">
                  {COUNTRIES.map((c) => (
                    <option key={c} value={c} label={tv(c)} />
                  ))}
                </datalist>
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
                {groupe(
                  "ateliers",
                  t("maker.workshops"),
                  <>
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
                          {...etat(`f-atelier-${w.stage}`)}
                        />
                        {erreur(`f-atelier-${w.stage}`)}
                        {w.name.trim() && (
                          <label className="check-row">
                            <input type="checkbox" checked={w.public} onChange={(e) => setWorkshop(i, { public: e.target.checked })} />
                            {t("maker.workshopPublic")}
                          </label>
                        )}
                      </div>
                    ))}
                  </>,
                )}
              </>
            )}

            {etape === 3 && (
              <>
                <fieldset className="stack-6 role-choice" aria-describedby={manque("f-role-marque") && "f-role-marque-erreur"}>
                  <legend className="field-label">{t("maker.filledBy")}</legend>
                  <div className="role-cartes">
                    {(["marque", "atelier"] as const).map((v) => (
                      <label key={v} className={`role-carte${manque("f-role-marque") ? " role-erreur" : ""}`}>
                        <input id={`f-role-${v}`} type="radio" name="filled_by" value={v} checked={form.filled_by === v} onChange={() => setFilledBy(v)} />
                        {t(v === "marque" ? "maker.filledByBrand" : "maker.filledByWorkshop")}
                      </label>
                    ))}
                  </div>
                  {erreur("f-role-marque")}
                </fieldset>
                {form.filled_by === "atelier" && (
                  <div className="stack-6">
                    {champ("f-client-brand", "client_brand", t("maker.clientBrand"), { maxLength: 120, dir: "auto", placeholder: t("maker.clientBrandPlaceholder") }, "f-client-brand-help")}
                    <p id="f-client-brand-help" className="muted-sm">
                      {t("maker.clientBrandHelp")}
                    </p>
                  </div>
                )}
                {champ("f-company", "company", t("maker.companyName"), { maxLength: 120, autoComplete: "organization" })}
                <div className="stack-6">
                  {champ("f-email", "contact_email", t("maker.email"), { type: "email", inputMode: "email", autoComplete: "email", maxLength: 254, placeholder: t("maker.emailPlaceholder") }, "f-contact-help")}
                  <p id="f-contact-help" className="muted-sm">
                    {t("maker.contactHelp")}
                  </p>
                </div>
                {groupe(
                  "entreprise",
                  t("maker.moreCompany"),
                  <div className="grid-2">
                    {champ("f-city", "city", t("maker.city"), { maxLength: 80, placeholder: t("maker.cityPlaceholder") })}
                    {champ("f-company-number", "company_number", t("maker.companyNumber"), { maxLength: 40, placeholder: t("maker.companyNumberPlaceholder") }, "f-contact-help")}
                  </div>,
                )}
                {groupe(
                  "durabilite",
                  t("maker.durability"),
                  <>
                    <p className="muted-sm">{t("maker.durabilityHelp")}</p>
                    <div className="grid-2">
                      {champ("f-price", "price_eur", t("maker.price"), { inputMode: "decimal", placeholder: t("maker.pricePlaceholder") })}
                      {champ("f-references", "references", t("maker.references"), { inputMode: "numeric", placeholder: t("maker.referencesPlaceholder") })}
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
                  </>,
                  t("maker.durabilityHint"),
                )}
                <div className="stack-6">
                  <label className="check-row">
                    <input type="checkbox" checked={prive} onChange={(e) => setPrive(e.target.checked)} aria-describedby="f-private-help" />
                    {t("maker.private")}
                  </label>
                  <p id="f-private-help" className="muted-sm">
                    {t("maker.privateHelp")}
                  </p>
                </div>
                <aside className="note">
                  <IconInfo size={20} />
                  <div className="stack-6">
                    <p>{t("maker.note")}</p>
                    <p>
                      {t("maker.termsBefore")}
                      <a href="#/conditions">{t("maker.termsLink")}</a>
                      {t("maker.termsAfter")}
                    </p>
                  </div>
                </aside>
              </>
            )}
          </form>

          <div className="actions maker-actions">
            {(error || aCorriger.length > 0) && (
              <p className="field-error maker-resume" role="alert">
                {error ?? t("maker.toComplete", { fields: aCorriger.map((x) => x.nom).join(", ") })}
              </p>
            )}
            {etape > 1 && (
              <button type="button" className="btn btn-outline" onClick={() => aller((etape - 1) as Etape)} disabled={sending}>
                {t("common.back")}
              </button>
            )}
            <button type="submit" form="maker" className="btn btn-primary" disabled={sending}>
              {sending ? t("maker.computing") : etape < 3 ? t("maker.next") : t("maker.create")}
            </button>
          </div>

          {garde && (
            <div className="maker-brouillon">
              <span className="muted-sm">{confirmeEffacer ? t("maker.draftConfirm") : t("maker.draftKept")}</span>
              {confirmeEffacer ? (
                <>
                  <button type="button" className="lien-bouton" onClick={toutEffacer}>
                    {t("maker.draftClearYes")}
                  </button>
                  <button type="button" className="lien-bouton" onClick={() => setConfirmeEffacer(false)}>
                    {t("manage.cancel")}
                  </button>
                </>
              ) : (
                <button type="button" className="lien-bouton" onClick={() => setConfirmeEffacer(true)} disabled={sending}>
                  {t("maker.draftClear")}
                </button>
              )}
            </div>
          )}
        </div>

        <section className="card maker-plus" aria-label={t("maker.more")}>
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
          <p className="strong">{t("maker.more")}</p>
          <div className="maker-liens">
            <button type="button" className="lien-bouton" onClick={() => navigate("/fabricants/social")}>
              {t("maker.socialLink")}
            </button>
            <button type="button" className="lien-bouton" onClick={() => navigate("/fabricants/avis")}>
              {t("maker.feedbackLink")}
            </button>
            <button type="button" className="lien-bouton" onClick={() => navigate("/fabricants/avis-atelier")}>
              {t("maker.feedbackWorkshopLink")}
            </button>
          </div>
        </section>
        <LegalLinks />
      </main>
    </div>
  );
}
