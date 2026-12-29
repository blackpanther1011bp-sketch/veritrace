import { LegalLinks } from "./LegalScreen";
import { useEffect, useState, type FormEvent } from "react";
import { GradeBadge } from "../components/Grade";
import { IconCamera, IconChevron, IconKeyboard, IconScan, Logo } from "../components/Icons";
import { Encart } from "../components/Encart";
import { TagIllustration } from "../components/TagIllustration";
import { DefsVetements, Vetement } from "../components/Vetement";
import { digitsOnly, formatEan, isValidGtin, normalizeGtin } from "../lib/barcode";
import { getLang, LANGS, setLang, t, tv, type Lang } from "../lib/i18n";
import { savedCode } from "../lib/equipe";
import { encartDuMoment } from "../lib/encarts";
import { EXEMPLES } from "../lib/exemples";
import { formatNumber } from "../lib/reliability";
import { navigate } from "../lib/router";
import { getHistory, resetDemo, timeAgo, type HistoryEntry } from "../lib/storage";
import { teintes } from "../lib/teintes";
import { track } from "../lib/track";

/** Choix de la langue (mémorisé) : menu avec le nom de chaque langue dans la langue elle-même. */
function LangSwitch() {
  const current = getLang();
  const [busy, setBusy] = useState(false);
  const choose = (lang: Lang) => {
    if (lang === current || busy) return;
    setBusy(true);
    setLang(lang).catch(() => setBusy(false));
  };
  return (
    <label className="lang-select">
      <IconGlobe />
      <select aria-label={t("lang.label")} value={current} disabled={busy} onChange={(e) => choose(e.target.value as Lang)}>
        {LANGS.map((l) => (
          <option key={l.code} value={l.code} lang={l.code}>
            {l.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function IconGlobe() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </svg>
  );
}

/** Entrée de la sélection : trois vêtements sur la barre. */
const AFFICHE = ["Pull", "Jean", "Chemise"];
const AFFICHE_TEINTES = teintes(AFFICHE.map((category) => ({ category, name: category, reference: null })));

export function ScanScreen() {
  // « ?saisie=1 » : retour depuis la caméra indisponible, on ouvre directement la saisie
  const [manualOpen, setManualOpen] = useState(() => window.location.hash.includes("saisie=1"));
  const [manualCode, setManualCode] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>(getHistory);
  const [encart] = useState(() => encartDuMoment());

  useEffect(() => {
    // préchargement en arrière-plan de l'écran caméra et du décodeur, pour un premier scan rapide
    const id = window.setTimeout(() => {
      import("./ArScanScreen").catch(() => undefined);
      import("../lib/camera")
        .then((m) => m.warmUpDecoder())
        .catch(() => undefined);
    }, 300);
    return () => window.clearTimeout(id);
  }, []);

  function openProduct(ean: string) {
    track("scan", { ean });
    navigate(`/p/${ean}`);
  }

  function startScan() {
    navigate("/ar");
  }

  function submitManual(e: FormEvent) {
    e.preventDefault();
    const code = normalizeGtin(manualCode);
    if (!isValidGtin(code)) {
      setManualError(t("scan.codeInvalid"));
      return;
    }
    openProduct(code);
  }

  function reset() {
    resetDemo();
    setHistory([]);
  }

  return (
    <div className="screen screen-dark scan-screen">
      <header className="brandbar">
        <div className="brand">
          <Logo />
          <h1 className="brand-name">VeriTrace</h1>
        </div>
        <div className="brandbar-end">
          <LangSwitch />
        </div>
      </header>

      <main>
      <div className="col scan-hero">
      <div className="scan-titre">
        <h2>{t("scan.title")}</h2>
        <p>{t("scan.facts")}</p>
      </div>
      <div className="viewfinder">
        <TagIllustration />
      </div>

      <p className="hint">{t("scan.hint")}</p>
      </div>

      <section className="sheet">
        <button type="button" className="btn btn-primary" onClick={startScan}>
          <IconScan />
          {t("scan.start")}
        </button>

        <button type="button" className="btn btn-outline btn-long" onClick={() => navigate("/etiquette-direct")}>
          <IconCamera size={20} />
          {t("scan.noBarcode")}
        </button>

        {manualOpen ? (
          <form className="manual" onSubmit={submitManual} noValidate>
            <label htmlFor="code" className="field-label">
              {t("scan.codeLabel")}
            </label>
            <div className="manual-row">
              <input
                id="code"
                className="input"
                inputMode="numeric"
                autoComplete="off"
                dir="ltr"
                placeholder={t("scan.codePlaceholder")}
                value={manualCode}
                onChange={(e) => {
                  setManualCode(digitsOnly(e.target.value).slice(0, 14));
                  setManualError(null);
                }}
                aria-invalid={manualError ? true : undefined}
                aria-describedby={manualError ? "code-error" : undefined}
              />
              <button type="submit" className="btn btn-primary btn-compact">
                {t("scan.validate")}
              </button>
            </div>
            {manualError && (
              <p id="code-error" className="field-error">
                {manualError}
              </p>
            )}
          </form>
        ) : (
          <button type="button" className="btn btn-text" onClick={() => setManualOpen(true)}>
            <IconKeyboard size={20} />
            {t("scan.enterByHand")}
          </button>
        )}

        {encart && <Encart encart={encart} />}

        <div className="list">
          <h2 className="scan-liste-titre">{history.length > 0 ? t("scan.recent") : t("scan.examples")}</h2>
          {history.length > 0
            ? history.slice(0, 4).map((h) => (
                <button key={h.ean} type="button" className="row-card" onClick={() => navigate(h.grade ? `/p/${h.ean}` : `/inconnu/${h.ean}`)}>
                  <GradeBadge grade={h.grade} />
                  <span className="row-text">
                    <span className="row-title">{h.name ? tv(h.name) : (h.ean.startsWith("L") ? t("scan.labelRead") : t("common.ean", { code: formatEan(h.ean) }))}</span>
                    <span className="row-sub">
                      {h.brand ?? t("scan.notListed")} · {timeAgo(h.at)}
                    </span>
                  </span>
                  <IconChevron size={20} className="row-chevron" />
                </button>
              ))
            : EXEMPLES.map((ex) => (
                <button key={ex.ean} type="button" className="row-card" onClick={() => navigate(`/p/${ex.ean}`)}>
                  <GradeBadge grade={ex.grade} />
                  <span className="row-text">
                    <span className="row-title">{ex.brand}</span>
                    <span className="row-sub">
                      {formatNumber(ex.cost, 0)} {t("product.costUnit")}
                    </span>
                  </span>
                  <IconChevron size={20} className="row-chevron" />
                </button>
              ))}
        </div>

        {history.length > 0 && (
          <button type="button" className="btn btn-text btn-small" onClick={reset}>
            {t("scan.resetDemo")}
          </button>
        )}

        <button type="button" className="affiche" onClick={() => navigate("/selection")}>
          <span className="affiche-portant" aria-hidden="true">
            <DefsVetements />
            {AFFICHE.map((category, i) => (
              <Vetement key={category} category={category} teinte={AFFICHE_TEINTES[i]} />
            ))}
          </span>
          <span className="row-text">
            <span className="row-title">{t("title.selection")}</span>
            <span className="row-sub">{t("selection.sub")}</span>
          </span>
          <IconChevron size={20} className="row-chevron" />
        </button>

        <button type="button" className="row-card maker-link" onClick={() => navigate("/fabricants")}>
          <span className="row-text">
            <span className="row-title">{t("scan.makerTitle")}</span>
            <span className="row-sub">{t("scan.makerSub")}</span>
          </span>
          <IconChevron size={20} className="row-chevron" />
        </button>
        {/* Accès à l'espace équipe (vérifications et études), visible seulement sur un appareil où le code de l'équipe
            est gardé (« Rester connecté sur cet appareil ») : les visiteurs ne le voient pas. */}
        {savedCode() && (
          <button type="button" className="btn btn-text btn-small team-link" onClick={() => navigate("/equipe")}>
            {t("scan.teamLink")}
          </button>
        )}
        <LegalLinks />
      </section>
      </main>
    </div>
  );
}
