import { useRef, useState, type FormEvent } from "react";
import { Header } from "../components/Header";
import { IconCheck, IconInfo } from "../components/Icons";
import {
  CERTIFICATIONS,
  CITATION_ATELIER,
  CORRESPOND,
  DEMANDES,
  DONNEES,
  EMPTY_AVIS_ATELIER,
  MODELES_AN,
  PAYER_ATELIER,
  PAYS_CLIENTS,
  PRIX_DH,
  sendAvisAtelier,
  TESTE_ATELIER,
  type AvisAtelierForm,
} from "../lib/avisAtelier";
import { t } from "../lib/i18n";
import { ServiceError } from "../lib/outils";
import { navigate } from "../lib/router";
import { Choices, Free } from "./AvisScreen";

type ListKey = "pays_clients" | "donnees_demandees" | "certifications";
type OneKey = "demandes" | "teste" | "correspond" | "modeles_an" | "payer" | "prix_mensuel" | "citation";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Questionnaire des ateliers testeurs (#/fabricants/avis-atelier) : 9 questions, environ 5 minutes. En français
 * (ateliers marocains francophones) ; réponses privées, lues par l'équipe sur la page Équipe.
 */
export function AvisAtelierScreen() {
  const [form, setForm] = useState<AvisAtelierForm>(EMPTY_AVIS_ATELIER);
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const text = (k: keyof AvisAtelierForm) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const one = (k: OneKey) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const many = (k: ListKey) => (v: string) =>
    setForm((f) => {
      const cur = f[k];
      let next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
      // « Aucune » exclut les autres réponses, et inversement
      if (k !== "pays_clients" && !cur.includes(v)) next = v === "aucune" ? ["aucune"] : next.filter((x) => x !== "aucune");
      return { ...f, [k]: next };
    });

  const missing = {
    atelier: form.atelier.trim().length < 2,
    email: !EMAIL.test(form.email.trim()),
    pays_clients: form.pays_clients.length === 0,
    demandes: !form.demandes,
    teste: !form.teste,
    correspond: form.teste !== "" && form.teste !== "pas_encore" && !form.correspond,
    modeles_an: !form.modeles_an,
    payer: !form.payer,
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
      await sendAvisAtelier(form);
      setSent(true);
      window.scrollTo(0, 0);
    } catch (err) {
      setError(err instanceof ServiceError ? err.message : t("common.unexpected"));
    } finally {
      setSending(false);
    }
  }

  const header = <Header title="Avis des ateliers sur le pilote" backTo="/fabricants" backLabel={t("social.backMakers")} />;
  if (sent) {
    return (
      <div className="screen">
        {header}
        <main className="content" lang="fr" dir="ltr">
          <section className="card center-state" role="status">
            <IconCheck size={32} />
            <p className="state-title">Merci pour votre avis</p>
            <p className="muted">Vos réponses aident à adapter VeriTrace aux ateliers. L'équipe VeriTrace vous écrira avant la fin du pilote.</p>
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
            <p className="maker-title">Votre avis d'atelier</p>
            <p className="muted-sm">9 questions, environ 5 minutes. Répondez quand vous voulez pendant le pilote : une réponse courte suffit.</p>
            <ul className="benefits">
              <li>
                <IconCheck size={20} /> Ce que vos clients européens vous demandent
              </li>
              <li>
                <IconCheck size={20} /> Ce qui manque au passeport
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
            <p className="form-section">Votre atelier</p>
            <div className="stack-6">
              <label htmlFor="w-atelier" className="field-label avis-sub">
                Nom de l'atelier
              </label>
              <input
                id="w-atelier"
                className="input"
                maxLength={120}
                autoComplete="organization"
                value={form.atelier}
                onChange={(e) => text("atelier")(e.target.value)}
                aria-invalid={touched && missing.atelier}
                aria-describedby={touched && missing.atelier ? "w-atelier-err" : undefined}
              />
              {fieldErr(missing.atelier, "Indiquez le nom de l'atelier.", "w-atelier-err")}
            </div>
            <div className="stack-6">
              <label htmlFor="w-ville" className="field-label avis-sub">
                Ville (facultatif)
              </label>
              <input id="w-ville" className="input" maxLength={80} autoComplete="address-level2" placeholder="Ex. Casablanca, Tanger, Fès" value={form.ville} onChange={(e) => text("ville")(e.target.value)} />
            </div>
            <div className="stack-6">
              <label htmlFor="w-email" className="field-label avis-sub">
                E-mail de contact
              </label>
              <input
                id="w-email"
                className="input"
                type="email"
                inputMode="email"
                autoComplete="email"
                maxLength={254}
                placeholder="Ex. contact@votreatelier.ma"
                value={form.email}
                onChange={(e) => text("email")(e.target.value)}
                aria-invalid={touched && missing.email}
                aria-describedby={touched && missing.email ? "w-email-err w-email-help" : "w-email-help"}
              />
              <p id="w-email-help" className="muted-sm">
                Pour vous écrire au sujet du pilote. Jamais publié.
              </p>
              {fieldErr(missing.email, "Indiquez un e-mail valide.", "w-email-err")}
            </div>

            <p className="form-section">Vos clients</p>
            <Choices id="w-pays" legend="1. Pour quels pays fabriquez-vous ? (plusieurs réponses possibles)" options={PAYS_CLIENTS} value={form.pays_clients} onPick={many("pays_clients")} multiple error={need("pays_clients")} compact />
            <Choices id="w-demandes" legend="2. Vos clients vous demandent-ils déjà des données sur les vêtements que vous fabriquez ?" options={DEMANDES} value={form.demandes} onPick={one("demandes")} error={need("demandes")} compact />
            {form.demandes !== "jamais" && form.demandes !== "" && (
              <Choices id="w-donnees" legend={<span className="avis-sub">3. Lesquelles ? (facultatif, plusieurs réponses possibles)</span>} options={DONNEES} value={form.donnees_demandees} onPick={many("donnees_demandees")} multiple />
            )}

            <p className="form-section">Votre test</p>
            <Choices id="w-teste" legend="4. Avez-vous essayé l'espace fabricants de VeriTrace ?" options={TESTE_ATELIER} value={form.teste} onPick={one("teste")} error={need("teste")} />
            {form.teste !== "pas_encore" && form.teste !== "" && (
              <Choices id="w-correspond" legend="5. Le passeport correspond-il à ce que vos clients vous demandent ?" options={CORRESPOND} value={form.correspond} onPick={one("correspond")} error={need("correspond")} compact />
            )}
            <Free id="w-manque" label="Ce qui manque pour vos clients (facultatif)" value={form.manque} onChange={text("manque")} max={1000} rows={3} />

            <p className="form-section">Votre atelier en chiffres</p>
            <Choices id="w-certifs" legend={<span>6. Quels audits ou certifications votre atelier a-t-il ? (facultatif, plusieurs réponses possibles)</span>} options={CERTIFICATIONS} value={form.certifications} onPick={many("certifications")} multiple compact />
            {form.certifications.includes("autre") && (
              <div className="stack-6">
                <label htmlFor="w-certif-autre" className="field-label avis-sub">
                  Lesquels ? (facultatif)
                </label>
                <input id="w-certif-autre" className="input" maxLength={300} value={form.certification_autre} onChange={(e) => text("certification_autre")(e.target.value)} />
              </div>
            )}
            <Choices id="w-modeles" legend="7. Combien de modèles différents fabriquez-vous par an (environ) ?" options={MODELES_AN} value={form.modeles_an} onPick={one("modeles_an")} error={need("modeles_an")} compact />

            <p className="form-section">La suite</p>
            <Choices id="w-payer" legend="8. Après le pilote, votre atelier serait-il prêt à payer pour ce service ?" options={PAYER_ATELIER} value={form.payer} onPick={one("payer")} error={need("payer")} compact />
            {(form.payer === "oui" || form.payer === "peut_etre") && (
              <Choices id="w-prix" legend={<span className="avis-sub">Quel prix par mois vous paraîtrait juste ? (facultatif)</span>} options={PRIX_DH} value={form.prix_mensuel} onPick={one("prix_mensuel")} compact />
            )}
            <Choices id="w-citation" legend="9. Puis-je citer votre avis dans la présentation finale du projet à HESTIM ?" options={CITATION_ATELIER} value={form.citation} onPick={one("citation")} error={need("citation")} />
            {(form.citation === "oui_nom" || form.citation === "oui_anonyme") && (
              <Free id="w-avis" label="Votre avis en une phrase, tel qu'il pourra être cité (facultatif)" value={form.avis} onChange={text("avis")} max={500} />
            )}

            <aside className="note">
              <IconInfo size={20} />
              <p>Un avis n'est cité qu'avec votre accord (question 9). Vos réponses sont supprimées sur simple demande.</p>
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
