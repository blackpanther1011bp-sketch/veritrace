import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Header } from "../components/Header";
import { IconCheck, IconInfo } from "../components/Icons";
import {
  AFFICHAGE,
  ATELIERS,
  CITATION,
  EMPTY_AVIS,
  FONCTIONS,
  INFOS,
  OUI_PARTIEL_NON,
  OUI_PEUT_ETRE_NON,
  PRIX,
  REFERENCES,
  sendAvis,
  TEMPS,
  TESTE,
  type AvisForm,
} from "../lib/avis";
import { t } from "../lib/i18n";
import { ServiceError } from "../lib/outils";
import { navigate } from "../lib/router";

type Options = readonly (readonly [string, string])[];
type ListKey = "teste" | "infos_manquantes" | "fonctions";
type OneKey = "references_saison" | "affichage" | "note_juste" | "temps_formulaire" | "ateliers_prives" | "payer" | "prix_mensuel" | "recommander" | "citation";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Une question à choix : boutons radio (une réponse) ou cases à cocher (plusieurs). */
export function Choices(props: {
  id: string;
  legend: ReactNode;
  options: Options;
  value: string | string[];
  onPick: (v: string) => void;
  multiple?: boolean;
  error?: string | false;
  compact?: boolean;
}) {
  const { id, legend, options, value, onPick, multiple = false, error, compact = false } = props;
  const checked = (v: string) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <fieldset id={id} className="avis-q" aria-describedby={error ? `${id}-err` : undefined}>
      <legend className="field-label">{legend}</legend>
      <div className={compact ? "avis-choices avis-choices-compact" : "avis-choices"}>
        {options.map(([v, text]) => (
          <label key={v} className="avis-choice">
            <input type={multiple ? "checkbox" : "radio"} name={id} value={v} checked={checked(v)} onChange={() => onPick(v)} aria-invalid={error ? true : undefined} />
            <span>{text}</span>
          </label>
        ))}
      </div>
      {error && (
        <p id={`${id}-err`} className="field-error">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function Free(props: { id: string; label: string; value: string; onChange: (v: string) => void; max: number; rows?: number; main?: boolean }) {
  const { id, label, value, onChange, max, rows = 2, main = false } = props;
  return (
    <div className="stack-6">
      <label htmlFor={id} className={main ? "field-label avis-main" : "field-label avis-sub"}>
        {label}
      </label>
      <textarea id={id} className="input avis-text" rows={rows} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/**
 * Questionnaire des marques testeuses (#/fabricants/avis) : 10 questions, environ 5 minutes. En français (pilote avec
 * des marques francophones) ; réponses privées, lues par l'équipe sur la page Équipe.
 */
export function AvisScreen() {
  const [form, setForm] = useState<AvisForm>(EMPTY_AVIS);
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const text = (k: keyof AvisForm) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const one = (k: OneKey) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const many = (k: ListKey) => (v: string) =>
    setForm((f) => {
      const cur = f[k];
      let next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
      // « Aucune, j'avais tout » exclut les autres réponses, et inversement
      if (k === "infos_manquantes" && !cur.includes(v)) next = v === "aucune" ? ["aucune"] : next.filter((x) => x !== "aucune");
      return { ...f, [k]: next };
    });

  const missing = {
    company: form.company.trim().length < 2,
    email: !EMAIL.test(form.email.trim()),
    references_saison: !form.references_saison,
    affichage: !form.affichage,
    teste: form.teste.length === 0,
    note_juste: !form.note_juste,
    temps_formulaire: !form.temps_formulaire,
    ateliers_prives: !form.ateliers_prives,
    payer: !form.payer,
    recommander: !form.recommander,
    citation: !form.citation,
  };
  const valid = !Object.values(missing).some(Boolean);
  const need = (k: keyof typeof missing) => touched && missing[k] && "Répondez à cette question.";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (!valid) {
      // première réponse manquante : on y descend
      requestAnimationFrame(() => {
        const first = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
        first?.scrollIntoView({ block: "center" });
        first?.focus({ preventScroll: true });
      });
      return;
    }
    setSending(true);
    try {
      await sendAvis(form);
      setSent(true);
      window.scrollTo(0, 0);
    } catch (err) {
      setError(err instanceof ServiceError ? err.message : t("common.unexpected"));
    } finally {
      setSending(false);
    }
  }

  const header = <Header title="Votre avis sur le pilote" backTo="/fabricants" backLabel={t("social.backMakers")} />;
  if (sent) {
    return (
      <div className="screen">
        {header}
        <main className="content" lang="fr" dir="ltr">
          <section className="card center-state" role="status">
            <IconCheck size={32} />
            <p className="state-title">Merci pour votre avis</p>
            <p className="muted">Vos réponses aident à construire l'espace fabricants. L'équipe VeriTrace vous écrira avant la fin du pilote.</p>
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

  const fieldErr = (cond: boolean, msg: string, id: string) =>
    touched && cond && (
      <p id={id} className="field-error">
        {msg}
      </p>
    );

  return (
    <div className="screen screen-wide">
      {header}
      <main className="content two-cols" lang="fr" dir="ltr">
        <div className="col col-side col-sticky">
          <section className="card maker-intro">
            <p className="maker-title">Votre avis sur l'espace fabricants</p>
            <p className="muted-sm">10 questions, environ 5 minutes. Répondez quand vous voulez pendant le pilote : une réponse courte suffit.</p>
            <ul className="benefits">
              <li>
                <IconCheck size={20} /> Ce qui marche, ce qui manque
              </li>
              <li>
                <IconCheck size={20} /> Ce qui vous ferait passer à toute la collection
              </li>
              <li>
                <IconCheck size={20} /> Le prix qui vous paraîtrait juste
              </li>
            </ul>
            <p className="muted-sm">Vos réponses restent privées : seule l'équipe VeriTrace les lit. Votre e-mail n'est jamais publié.</p>
          </section>
        </div>
        <div className="col">
          <form ref={formRef} className="card form avis-form" onSubmit={submit} noValidate>
            <p className="form-section">Votre marque</p>
            <fieldset className="avis-q">
              <legend className="field-label">1. Qui répond ?</legend>
              <div className="stack-6">
                <label htmlFor="a-company" className="field-label avis-sub">
                  Nom de la marque
                </label>
                <input
                  id="a-company"
                  className="input"
                  maxLength={120}
                  autoComplete="organization"
                  value={form.company}
                  onChange={(e) => text("company")(e.target.value)}
                  aria-invalid={touched && missing.company}
                  aria-describedby={touched && missing.company ? "a-company-err" : undefined}
                />
                {fieldErr(missing.company, "Indiquez le nom de la marque.", "a-company-err")}
              </div>
              <div className="stack-6">
                <label htmlFor="a-role" className="field-label avis-sub">
                  Votre fonction (facultatif)
                </label>
                <input id="a-role" className="input" maxLength={120} autoComplete="organization-title" placeholder="Ex. fondatrice, responsable RSE" value={form.role} onChange={(e) => text("role")(e.target.value)} />
              </div>
              <div className="stack-6">
                <label htmlFor="a-email" className="field-label avis-sub">
                  E-mail de contact
                </label>
                <input
                  id="a-email"
                  className="input"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  maxLength={254}
                  placeholder="Ex. contact@votremarque.com"
                  value={form.email}
                  onChange={(e) => text("email")(e.target.value)}
                  aria-invalid={touched && missing.email}
                  aria-describedby={touched && missing.email ? "a-email-err a-email-help" : "a-email-help"}
                />
                <p id="a-email-help" className="muted-sm">
                  Pour vous écrire au sujet du pilote. Jamais publié.
                </p>
                {fieldErr(missing.email, "Indiquez un e-mail valide.", "a-email-err")}
              </div>
            </fieldset>
            <Choices id="a-refs" legend={<span className="avis-sub">Nombre de modèles par saison (environ)</span>} options={REFERENCES} value={form.references_saison} onPick={one("references_saison")} error={need("references_saison")} compact />
            <Choices id="a-affichage" legend="2. Où en est votre marque sur l'affichage environnemental et le passeport numérique ?" options={AFFICHAGE} value={form.affichage} onPick={one("affichage")} error={need("affichage")} />

            <p className="form-section">Votre test</p>
            <Choices id="a-teste" legend="3. Qu'avez-vous testé ? (plusieurs réponses possibles)" options={TESTE} value={form.teste} onPick={many("teste")} multiple error={need("teste")} />
            <Choices id="a-note" legend="4. La note affichée vous a-t-elle paru juste et compréhensible ?" options={OUI_PARTIEL_NON} value={form.note_juste} onPick={one("note_juste")} error={need("note_juste")} compact />
            <Free id="a-note-remarque" label="Ce qui vous a surpris ou semblé faux (facultatif)" value={form.note_remarque} onChange={text("note_remarque")} max={1000} />
            <Choices id="a-temps" legend="5. Combien de temps vous a pris le formulaire du passeport ?" options={TEMPS} value={form.temps_formulaire} onPick={one("temps_formulaire")} error={need("temps_formulaire")} compact />
            {form.temps_formulaire !== "pas_rempli" && (
              <Choices id="a-infos" legend={<span className="avis-sub">Quelles informations n'aviez-vous pas sous la main ? (facultatif)</span>} options={INFOS} value={form.infos_manquantes} onPick={many("infos_manquantes")} multiple />
            )}
            <Choices id="a-ateliers" legend="6. Pouvoir garder le nom de vos ateliers privé est-il important pour vous ?" options={ATELIERS} value={form.ateliers_prives} onPick={one("ateliers_prives")} error={need("ateliers_prives")} compact />
            <Free id="a-ateliers-condition" label="Publieriez-vous le nom de certains ateliers, et à quelle condition ? (facultatif)" value={form.ateliers_condition} onChange={text("ateliers_condition")} max={500} />

            <p className="form-section">La suite</p>
            <Free id="a-blocages" label="7. Qu'est-ce qui manque, ou qu'est-ce qui vous bloquerait, pour utiliser VeriTrace sur toute votre collection ? (facultatif)" value={form.blocages} onChange={text("blocages")} max={1000} rows={3} main />
            <Choices id="a-payer" legend="8. Après le pilote, votre marque serait-elle prête à payer pour ce service ?" options={OUI_PEUT_ETRE_NON} value={form.payer} onPick={one("payer")} error={need("payer")} compact />
            {(form.payer === "oui" || form.payer === "peut_etre") && (
              <Choices id="a-prix" legend={<span className="avis-sub">Quel prix par mois vous paraîtrait juste ? (facultatif)</span>} options={PRIX} value={form.prix_mensuel} onPick={one("prix_mensuel")} compact />
            )}
            <Choices id="a-fonctions" legend={<span className="avis-sub">Les fonctions qui en vaudraient la peine (facultatif)</span>} options={FONCTIONS} value={form.fonctions} onPick={many("fonctions")} multiple />
            <div className="stack-6">
              <label htmlFor="a-fonction-autre" className="field-label avis-sub">
                Autre fonction (facultatif)
              </label>
              <input id="a-fonction-autre" className="input" maxLength={300} value={form.fonction_autre} onChange={(e) => text("fonction_autre")(e.target.value)} />
            </div>
            <Choices id="a-recommander" legend="9. Recommanderiez-vous VeriTrace à une autre marque ?" options={OUI_PEUT_ETRE_NON} value={form.recommander} onPick={one("recommander")} error={need("recommander")} compact />
            <Free id="a-pourquoi" label="Pourquoi ? (facultatif)" value={form.recommander_pourquoi} onChange={text("recommander_pourquoi")} max={500} />
            <Choices id="a-citation" legend="10. Puis-je citer votre avis dans la présentation finale du projet à HESTIM ?" options={CITATION} value={form.citation} onPick={one("citation")} error={need("citation")} />
            {(form.citation === "oui_nom" || form.citation === "oui_anonyme") && (
              <Free id="a-avis" label="Votre avis en une phrase, tel qu'il pourra être cité (facultatif)" value={form.avis} onChange={text("avis")} max={500} />
            )}

            <aside className="note">
              <IconInfo size={20} />
              <p>Un avis n'est cité qu'avec votre accord (question 10). Vos réponses sont supprimées sur simple demande.</p>
            </aside>
            {touched && !valid && (
              <p className="field-error" role="alert">
                Il manque des réponses : elles sont signalées en rouge.
              </p>
            )}
            {error && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="btn btn-primary" disabled={sending}>
              {sending ? t("common.sending") : "Envoyer mon avis"}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
