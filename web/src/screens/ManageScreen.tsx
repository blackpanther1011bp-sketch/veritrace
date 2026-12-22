import { useEffect, useState } from "react";
import { Header } from "../components/Header";
import { IconInfo } from "../components/Icons";
import { t } from "../lib/i18n";
import { fetchPassport, passportManageLink, passportShareLink, publishPassport, ServiceError } from "../lib/outils";
import { navigate } from "../lib/router";
import type { Passport } from "../lib/types";
import { ErrorState, LoadingState } from "./States";

type Copied = "passeport" | "gestion" | "erreur" | null;

/**
 * Page de gestion d'un passeport privé (atelier) : lien du passeport à envoyer au client, lien de gestion à garder,
 * et bouton pour rendre le passeport public quand le client est d'accord. Le lien de gestion n'est jamais dans le
 * QR code ni sur la page du passeport ; la base n'en garde que l'empreinte.
 */
export function ManageScreen({ id, manageKey }: { id: string; manageKey: string }) {
  const [passport, setPassport] = useState<Passport | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState<Copied>(null);
  const [confirming, setConfirming] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    fetchPassport(id)
      .then((p) => alive && setPassport(p))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [id, attempt]);

  const header = <Header title={t("title.manage")} backTo="/fabricants" backLabel={t("common.back")} />;
  if (failed && passport === undefined) {
    return (
      <div className="screen">
        {header}
        <ErrorState onRetry={() => setAttempt((n) => n + 1)} />
      </div>
    );
  }
  if (passport === undefined) {
    return (
      <div className="screen">
        {header}
        <LoadingState />
      </div>
    );
  }
  if (passport === null) {
    return (
      <div className="screen">
        {header}
        <main className="content">
          <section className="card center-state">
            <p className="state-title">{t("passport.notFoundTitle")}</p>
            <p className="muted">{t("passport.notFoundText")}</p>
          </section>
        </main>
      </div>
    );
  }

  const p = passport;
  const isPrivate = Boolean(p.prive) && !published;
  const shareLink = passportShareLink(p);
  const manageLink = passportManageLink(p.id, manageKey);

  async function copy(text: string, which: Exclude<Copied, "erreur" | null>) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
    } catch {
      setCopied("erreur");
    }
  }

  async function publish() {
    setPublishing(true);
    setError(null);
    try {
      await publishPassport(p.id, manageKey);
      setPublished(true);
      setConfirming(false);
    } catch (e) {
      setError(e instanceof ServiceError ? e.message : t("common.unexpected"));
    } finally {
      setPublishing(false);
    }
  }

  const copyStatus = (which: Exclude<Copied, "erreur" | null>) =>
    (copied === which || copied === "erreur") && (
      <p className={copied === "erreur" ? "field-error" : "muted-sm"} role="status">
        {copied === "erreur" ? t("manage.copyFailed") : t("manage.copied")}
      </p>
    );

  return (
    <div className="screen">
      {header}
      <main className="content">
        <section className="card stack-8 manage-card">
          {isPrivate && <p className="state-title">{t("manage.createdTitle")}</p>}
          <div className="stack-4">
            <span className="overline-brand">{p.client_brand ?? p.company}</span>
            <span className="product-name">{p.product_name}</span>
          </div>
          <span className="status-pill manage-status" style={isPrivate ? { color: "#7A5B00", background: "#FCF1CF" } : { color: "#174F37", background: "#DDF2E5" }}>
            {isPrivate ? t("manage.statusPrivate") : t("manage.statusPublic")}
          </span>
          {isPrivate && <p className="muted-sm">{t("manage.intro")}</p>}
        </section>

        <section className="card stack-8 manage-card" aria-label={t("manage.passportLink")}>
          <p className="strong">{t("manage.passportLink")}</p>
          <p className="manage-link" dir="ltr">
            {shareLink}
          </p>
          <div className="manage-row">
            <button type="button" className="btn btn-primary" onClick={() => copy(shareLink, "passeport")}>
              {t("manage.copy")}
            </button>
            <button type="button" className="btn btn-outline" onClick={() => navigate(`/passeport/${p.id}`)}>
              {t("manage.view")}
            </button>
          </div>
          {copyStatus("passeport")}
        </section>

        <section className="card stack-8 manage-card" aria-label={t("manage.manageLink")}>
          <p className="strong">{t("manage.manageLink")}</p>
          <p className="manage-link" dir="ltr">
            {manageLink}
          </p>
          <div className="manage-row">
            <button type="button" className="btn btn-outline" onClick={() => copy(manageLink, "gestion")}>
              {t("manage.copy")}
            </button>
          </div>
          {copyStatus("gestion")}
          <aside className="note">
            <IconInfo size={20} />
            <div>
              <p>{t("manage.manageWarning")}</p>
              <p className="muted-sm">{t("manage.saveTip")}</p>
            </div>
          </aside>
        </section>

        {isPrivate ? (
          <section className="card stack-8 manage-card" aria-label={t("manage.publishTitle")}>
            <p className="strong">{t("manage.publishTitle")}</p>
            <p className="muted-sm">{t("manage.publishText")}</p>
            {!confirming ? (
              <button type="button" className="btn btn-primary" onClick={() => setConfirming(true)}>
                {t("manage.publish")}
              </button>
            ) : (
              <div className="stack-8">
                <p className="strong">{t("manage.publishConfirm")}</p>
                <div className="manage-row">
                  <button type="button" className="btn btn-primary" onClick={publish} disabled={publishing}>
                    {publishing ? t("manage.publishing") : t("manage.publishYes")}
                  </button>
                  <button type="button" className="btn btn-outline" onClick={() => setConfirming(false)} disabled={publishing}>
                    {t("manage.cancel")}
                  </button>
                </div>
              </div>
            )}
            {error && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
          </section>
        ) : (
          <section className="card stack-6 manage-card" role="status">
            <p className="strong">{t("manage.published")}</p>
            <p className="muted-sm">{t("manage.publishedNote")}</p>
          </section>
        )}
      </main>
    </div>
  );
}
