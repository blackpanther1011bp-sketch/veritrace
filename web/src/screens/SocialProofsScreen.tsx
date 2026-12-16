import { useState, type FormEvent } from "react";
import { Header } from "../components/Header";
import { IconCheck, IconInfo } from "../components/Icons";
import { t, type Key } from "../lib/i18n";
import { sendSocialProofs, ServiceError, type SocialProofsForm } from "../lib/outils";
import { navigate } from "../lib/router";

const EMPTY: SocialProofsForm = {
  company: "",
  email: "",
  company_number: "",
  website: "",
  usines_url: "",
  usines_note: "",
  sous_traitance_url: "",
  sous_traitance_note: "",
  salaire_vital_url: "",
  salaire_vital_note: "",
  syndicats_url: "",
  syndicats_note: "",
  accord_url: "",
  accord_note: "",
  controle_url: "",
  controle_note: "",
  entreprise_url: "",
  entreprise_note: "",
};

type ProofId = "usines" | "sous_traitance" | "salaire_vital" | "syndicats" | "accord" | "controle" | "entreprise";
type Proof = { id: ProofId; label: Key; help: Key };

/** Les cinq critères de la note sociale (méthode v2). */
const CRITERIA: Proof[] = [
  { id: "usines", label: "social.usines", help: "social.usinesHelp" },
  { id: "sous_traitance", label: "social.sous_traitance", help: "social.sous_traitanceHelp" },
  { id: "salaire_vital", label: "social.salaire_vital", help: "social.salaire_vitalHelp" },
  { id: "syndicats", label: "social.syndicats", help: "social.syndicatsHelp" },
  { id: "accord", label: "social.accord", help: "social.accordHelp" },
];
/** Affichés pour information, sans point : contrôles par des organismes volontaires et B Corp. */
const INFO: Proof[] = [
  { id: "controle", label: "social.controle", help: "social.controleHelp" },
  { id: "entreprise", label: "social.entreprise", help: "social.entrepriseHelp" },
];
const ALL = [...CRITERIA, ...INFO];

/** Adresse complète en https (« www.marque.com » est complété) ; null si elle n'en est pas une. */
export function toHttps(value: string): string | null {
  const raw = value.trim();
  if (!raw) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    return url.protocol === "https:" && url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Preuves sociales d'une marque (cinq critères, plus deux preuves pour information) : envoyées à l'équipe
 * VeriTrace, qui les vérifie avant qu'elles comptent dans la note sociale affichée sur les passeports de la marque.
 */
export function SocialProofsScreen() {
  const [form, setForm] = useState<SocialProofsForm>(EMPTY);
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof SocialProofsForm) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const badUrl = (k: "website" | `${ProofId}_url`) => form[k].trim() !== "" && toHttps(form[k]) === null;
  const missing = {
    company: form.company.trim().length < 2,
    email: !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim()),
    website: toHttps(form.website) === null,
    proof: !CRITERIA.some((c) => toHttps(form[`${c.id}_url`]) !== null),
    url: ALL.some((c) => badUrl(`${c.id}_url`)),
  };
  const valid = !Object.values(missing).some(Boolean);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (!valid) return;
    setSending(true);
    try {
      await sendSocialProofs(form);
      setSent(true);
    } catch (err) {
      setError(err instanceof ServiceError ? err.message : t("common.unexpected"));
    } finally {
      setSending(false);
    }
  }

  const header = <Header title={t("social.title")} backTo="/fabricants" backLabel={t("social.backMakers")} />;
  if (sent) {
    return (
      <div className="screen">
        {header}
        <main className="content">
          <section className="card center-state" role="status">
            <IconCheck size={32} />
            <p className="state-title">{t("social.sentTitle")}</p>
            <p className="muted">{t("social.sentText")}</p>
          </section>
        </main>
        <footer className="actions">
          <button type="button" className="btn btn-primary" onClick={() => navigate("/fabricants")}>
            {t("social.backMakers")}
          </button>
        </footer>
      </div>
    );
  }

  const err = (cond: boolean, text: string) => touched && cond && <p className="field-error">{text}</p>;
  const proofField = (c: Proof) => {
    const urlKey = `${c.id}_url` as const;
    const noteKey = `${c.id}_note` as const;
    return (
      <fieldset key={c.id} className="stack-6 social-proof">
        <legend className="field-label">{t(c.label)}</legend>
        <p className="muted-sm" id={`s-${c.id}-help`}>
          {t(c.help)}
        </p>
        <input
          id={`s-${c.id}`}
          className="input"
          type="url"
          inputMode="url"
          maxLength={500}
          placeholder="https://…"
          aria-label={t(c.label)}
          aria-describedby={`s-${c.id}-help`}
          aria-invalid={touched && badUrl(urlKey)}
          value={form[urlKey]}
          onChange={set(urlKey)}
        />
        {err(badUrl(urlKey), t("social.badUrl"))}
        {form[urlKey].trim() !== "" && (
          <input className="input" maxLength={300} placeholder={t("social.note")} aria-label={`${t(c.label)} · ${t("social.note")}`} value={form[noteKey]} onChange={set(noteKey)} />
        )}
      </fieldset>
    );
  };
  return (
    <div className="screen screen-wide">
      {header}
      <main className="content two-cols">
        <div className="col col-side col-sticky">
          <section className="card maker-intro">
            <p className="maker-title">{t("social.headline")}</p>
            <p className="muted-sm">{t("social.intro")}</p>
            <ul className="benefits">
              {CRITERIA.map((c) => (
                <li key={c.id}>
                  <IconCheck size={20} /> {t(c.label)}
                </li>
              ))}
            </ul>
            <p className="muted-sm">{t("social.scale")}</p>
          </section>
        </div>
        <div className="col">
          <form className="card form" onSubmit={submit} noValidate>
            <p className="form-section">{t("social.brand")}</p>
            <div className="stack-6">
              <label htmlFor="s-company" className="field-label">
                {t("social.brandName")}
              </label>
              <input id="s-company" className="input" maxLength={120} autoComplete="organization" value={form.company} onChange={set("company")} aria-invalid={touched && missing.company} />
              {err(missing.company, t("social.brandMissing"))}
            </div>
            <div className="stack-6">
              <label htmlFor="s-website" className="field-label">
                {t("social.website")}
              </label>
              <input id="s-website" className="input" type="url" inputMode="url" maxLength={300} placeholder={t("social.websitePlaceholder")} value={form.website} onChange={set("website")} aria-invalid={touched && missing.website} />
              {err(missing.website, t("social.websiteMissing"))}
            </div>
            <div className="stack-6">
              <label htmlFor="s-email" className="field-label">
                {t("maker.email")}
              </label>
              <input id="s-email" className="input" type="email" inputMode="email" autoComplete="email" maxLength={254} placeholder={t("maker.emailPlaceholder")} value={form.email} onChange={set("email")} aria-invalid={touched && missing.email} aria-describedby="s-private" />
              {err(missing.email, t("social.emailInvalid"))}
            </div>
            <div className="stack-6">
              <label htmlFor="s-number" className="field-label">
                {t("maker.companyNumber")}
              </label>
              <input id="s-number" className="input" maxLength={40} autoComplete="off" placeholder={t("maker.companyNumberPlaceholder")} value={form.company_number} onChange={set("company_number")} aria-describedby="s-private" />
            </div>
            <p id="s-private" className="muted-sm">
              {t("social.private")}
            </p>

            <p className="form-section">{t("social.proofs")}</p>
            {CRITERIA.map(proofField)}
            {err(missing.proof, t("social.proofMissing"))}
            <p className="form-section">{t("social.infoTitle")}</p>
            {INFO.map(proofField)}

            <aside className="note">
              <IconInfo size={20} />
              <p>{t("social.publication")}</p>
            </aside>
            {error && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="btn btn-primary" disabled={sending}>
              {sending ? t("common.sending") : t("social.submit")}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
