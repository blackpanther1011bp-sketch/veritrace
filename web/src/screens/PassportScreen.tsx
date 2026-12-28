import { useEffect, useState } from "react";
import { GradeBadge } from "../components/Grade";
import { Header } from "../components/Header";
import { IconInfo } from "../components/Icons";
import { SocialChecksList } from "../components/SocialChecks";
import { formatEan } from "../lib/barcode";
import { dateLocale, t, td } from "../lib/i18n";
import { fetchPassport, fetchPassportSocial, passportJson, passportLink, passportShareLink } from "../lib/outils";
import { CONFIDENCE_LABEL, CONFIDENCE_STYLE, formatDate, formatNumber } from "../lib/reliability";
import { navigate } from "../lib/router";
import { track } from "../lib/track";
import { formatPoints, SOCIAL_MAX_POINTS, socialScore } from "../lib/social";
import type { Grade, Passport, SocialCheck } from "../lib/types";
import { ErrorState, LoadingState } from "./States";

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Page publique du passeport numérique d'un vêtement (imprimable, avec QR code).
 * `exemple` : passeport montré aux fabricants avant de remplir le formulaire ; rien n'est lu ni compté en base,
 * et rien ne se partage ni ne se télécharge (il ne doit pas passer pour un vrai).
 */
export function PassportScreen({ id, exemple }: { id: string; exemple?: Passport }) {
  const [passport, setPassport] = useState<Passport | null | undefined>(exemple);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [shared, setShared] = useState<"copie" | "erreur" | null>(null);
  // note sociale de la marque : seulement pour un passeport vérifié relié à une marque aux preuves validées
  const [social, setSocial] = useState<{ grade: Grade | null; checks: SocialCheck[] } | null>(null);

  useEffect(() => {
    if (exemple) return;
    let alive = true;
    setSocial(null);
    fetchPassportSocial(id).then((s) => alive && setSocial(s));
    return () => {
      alive = false;
    };
  }, [id, attempt]);

  useEffect(() => {
    if (exemple) return;
    let alive = true;
    setFailed(false);
    fetchPassport(id)
      .then((p) => alive && setPassport(p))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [id, attempt]);

  const link = exemple ? `${window.location.origin}/#/fabricants/exemple` : passport ? passportLink(passport) : null;

  useEffect(() => {
    if (!passport || !link) return;
    if (!exemple) track("passport_view", passport.gtin ? { ean: passport.gtin } : {});
    let alive = true;
    import("qrcode")
      .then((QR) => QR.toString(link, { type: "svg", errorCorrectionLevel: "M", margin: 1, color: { dark: "#0F1A14", light: "#FFFFFF" } }))
      .then((svg) => alive && setQrSvg(svg))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [passport, link, exemple]);

  const header = <Header title={t("passport.title")} backTo={exemple ? "/fabricants" : "/"} backLabel={exemple ? t("common.back") : t("common.backHome")} />;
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
  if (passport === null || !link) {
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
  const shareLink = passportShareLink(p);
  // Partage : feuille de partage du téléphone si elle existe, sinon copie du lien
  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: `${p.product_name} · ${t("passport.title")}`, url: shareLink });
        return;
      }
      await navigator.clipboard.writeText(shareLink);
      setShared("copie");
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") setShared("erreur");
    }
  }
  const maxStage = Math.max(...p.stages.map((s) => s.ecs), 1);
  // nom d'atelier : seulement ceux que le fabricant a choisi de rendre publics
  const workshop = (stage: string) => p.workshops?.find((w) => w.stage === stage)?.name ?? null;
  const chain: [string, string | null, string | null][] = [
    [t("maker.spinning"), p.country_spinning, workshop("filature")],
    [t("maker.fabric"), p.country_fabric, workshop("tissage")],
    [t("maker.dyeing"), p.country_dyeing, workshop("teinture")],
    [t("maker.making"), p.country_making, workshop("confection")],
  ];

  return (
    <div className="screen passport-screen screen-wide">
      {header}
      <main className="content two-cols">
        <div className="col">
        <section className="card passport-head">
          <div className="stack-4">
            {/* passeport d'atelier : la marque du vêtement en tête, l'atelier dans « Fabricant » */}
            <span className="overline-brand">{p.client_brand ?? p.company}</span>
            <span className="product-name">{exemple ? td(p.product_name) : p.product_name}</span>
            <span className="muted-sm">
              {[p.reference && t("common.ref", { ref: p.reference }), p.gtin && t("common.ean", { code: formatEan(p.gtin) }), p.category].filter(Boolean).join(" · ")}
            </span>
          </div>
          <span className="status-pill" style={p.verified ? CONFIDENCE_STYLE.haute : { color: "#7A5B00", background: "#FCF1CF" }}>
            {p.verified ? t("passport.verified") : t("passport.unverified")}
          </span>
        </section>

        {exemple && (
          <aside className="note passport-exemple">
            <IconInfo size={20} />
            <div>
              <p className="note-title">{t("maker.exampleNoteTitle")}</p>
              <p>{t("maker.exampleNote")}</p>
            </div>
          </aside>
        )}

        {p.prive && (
          <aside className="note passport-private">
            <IconInfo size={20} />
            <div>
              <p className="note-title">{t("passport.private")}</p>
              <p>{t("passport.privateText")}</p>
            </div>
          </aside>
        )}

        <section className="verdict passport-score">
          <GradeBadge grade={p.env_grade} size={64} round />
          <div className="stack-4">
            <p className="verdict-title">{t("common.points", { n: formatNumber(p.eco_cost, 0) ?? "" })}</p>
            <p className="verdict-text">{t("passport.scoreText", { climate: formatNumber(p.climate_kg, 1) ?? "", grade: p.env_grade })}</p>
            <p className="muted-sm">{t("passport.notLabel")}</p>
          </div>
        </section>

        <section className="card info-list" aria-label={t("passport.productAria")}>
          <div className="info-row">
            <span className="muted">{t("common.composition")}</span>
            <span className="info-value">{td(p.composition)}</span>
          </div>
          <div className="info-row">
            <span className="muted">{t("passport.mass")}</span>
            <span className="info-value">{t("passport.massValue", { n: formatNumber(p.mass_kg * 1000, 0) ?? "" })}</span>
          </div>
          <div className="info-row">
            <span className="muted">{t("passport.maker")}</span>
            {/* pas de pays : le formulaire ne le demande pas (la base mettait « Maroc » par défaut pour tous) */}
            <span className="info-value">{[p.company, p.city].filter(Boolean).join(", ")}</span>
          </div>
          {p.client_brand && (
            <div className="info-row">
              <span className="muted">{t("passport.madeFor")}</span>
              <span className="info-value" dir="auto">
                {p.client_brand}
              </span>
            </div>
          )}
          <div className="info-row">
            <span className="muted">{t("common.transport")}</span>
            <span className="info-value">
              {p.air_transport_ratio === null
                ? t("common.notCommunicated")
                : p.air_transport_ratio === 0
                  ? t("passport.noAir")
                  : t("passport.air", { n: Math.round(p.air_transport_ratio * 100) })}
            </span>
          </div>
        </section>

        <p className="lead">{t("passport.chain")}</p>
        <ol className="card chain">
          {chain.map(([step, country, atelier]) => (
            <li key={step}>
              <span className="chain-step">{step}</span>
              <span className="chain-place">
                <span className={country ? "info-value" : "muted-sm"}>{country ? td(country) : t("passport.notFilled")}</span>
                {atelier && (
                  <span className="muted-sm" dir="auto">
                    {atelier}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
        <p className="muted-sm">{t("passport.workshopsNote")}</p>

        {!exemple && (
        <section className="stack-8 passport-social" aria-label={t("passport.socialTitle")}>
          <p className="lead">{t("passport.socialTitle")}</p>
          <div className="card social-card">
            <div className="social-head">
              <GradeBadge grade={social?.grade ?? null} size={48} round />
              <p className="strong">
                {social?.grade && socialScore(social.checks)
                  ? t("product.socialPoints", { points: formatPoints(socialScore(social.checks)!.points, dateLocale()), max: SOCIAL_MAX_POINTS })
                  : t("passport.socialNotRated")}
              </p>
            </div>
            {(!social || social.checks.length === 0) && <p className="muted-sm">{p.verified ? t("passport.socialNone") : t("passport.socialPending")}</p>}
            {!social?.grade && (
              <a className="social-send no-print" href="#/fabricants/social">
                {t("passport.socialSend")}
              </a>
            )}
            {social && social.checks.length > 0 && <SocialChecksList checks={social.checks} embedded />}
          </div>
        </section>
        )}
        </div>

        <div className="col">

        <p className="lead">{t("passport.stages")}</p>
        <section className="card breakdown">
          {p.stages.map((s) => (
            <div key={s.label} className="stack-8">
              <div className="split">
                <span className="strong">{td(s.label)}</span>
                <span className="muted-sm">{t("common.pts", { n: formatNumber(s.ecs, 0) ?? "" })}</span>
              </div>
              <div className="bar" aria-hidden="true">
                <div className="bar-fill" style={{ width: `${Math.max(2, Math.round((100 * s.ecs) / maxStage))}%`, background: "#1F6B4A" }} />
              </div>
            </div>
          ))}
        </section>

        <section className="card info-list" aria-label={t("passport.methodAria")}>
          <div className="info-row">
            <span className="muted">{t("common.method")}</span>
            <span className="info-value">{p.methodology}</span>
          </div>
          <div className="info-row">
            <span className="muted">{t("common.reliability")}</span>
            <span className="status-pill" style={CONFIDENCE_STYLE[p.confidence]}>
              {CONFIDENCE_LABEL[p.confidence]}
            </span>
          </div>
          <div className="info-row">
            <span className="muted">{t("passport.issued")}</span>
            <span className="info-value">{formatDate(p.created_at)}</span>
          </div>
        </section>
        {p.assumptions.length > 0 && (
          <aside className="note">
            <IconInfo size={20} />
            <div>
              <p className="note-title">{t("common.calcAssumptions")}</p>
              <ul className="note-list">
                {p.assumptions.map((a) => (
                  <li key={a}>{a.charAt(0).toUpperCase() + a.slice(1)}</li>
                ))}
              </ul>
            </div>
          </aside>
        )}

        <section className="card passport-qr">
          {qrSvg ? <div className="qr" role="img" aria-label={t("passport.qrAria")} data-lien={link} dangerouslySetInnerHTML={{ __html: qrSvg }} /> : <div className="qr skeleton" />}
          <div className="stack-6">
            <p className="strong">{t("passport.qrTitle")}</p>
            <p className="muted-sm">{p.gtin ? t("passport.qrGs1") : t("passport.qrNoGtin")}</p>
          </div>
        </section>
        {!exemple && (
        <>
        <section className="card stack-6 share-card no-print" aria-label={t("passport.shareAria")}>
          <p className="strong">{t("passport.shareTitle")}</p>
          <p className="muted-sm share-link" dir="ltr">
            {shareLink}
          </p>
          <button type="button" className="btn btn-primary" onClick={share}>
            {t("passport.share")}
          </button>
          {shared && (
            <p className={shared === "copie" ? "muted-sm" : "field-error"} role="status">
              {shared === "copie" ? t("passport.copied") : t("passport.copyFailed")}
            </p>
          )}
        </section>
        <div className="sources-links no-print">
          {qrSvg && (
            <button type="button" className="btn btn-outline" onClick={() => download(`passeport-${p.id}-qr.svg`, qrSvg, "image/svg+xml")}>
              {t("passport.downloadQr")}
            </button>
          )}
          <button type="button" className="btn btn-outline" onClick={() => download(`passeport-${p.id}.json`, JSON.stringify(passportJson(p, link), null, 2), "application/json")}>
            {t("passport.downloadJson")}
          </button>
          <button type="button" className="btn btn-outline" onClick={() => window.print()}>
            {t("passport.print")}
          </button>
          {p.eco_web_url && (
            <a className="btn btn-text" href={p.eco_web_url} target="_blank" rel="noopener noreferrer">
              {t("common.seeOnEcobalyse")}
            </a>
          )}
        </div>
        </>
        )}

        <p className="muted-xs passport-legal">{t("passport.legal")}</p>
        </div>
      </main>
      <footer className="actions no-print">
        <button type="button" className="btn btn-primary" onClick={() => navigate("/fabricants")}>
          {exemple ? t("maker.create") : t("passport.create")}
        </button>
      </footer>
    </div>
  );
}
