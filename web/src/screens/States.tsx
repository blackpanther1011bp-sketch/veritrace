import { t } from "../lib/i18n";

export function LoadingState() {
  return (
    <main className="content" aria-busy="true" aria-label={t("state.loading")}>
      <div className="card skeleton" style={{ height: 96 }} />
      <div className="card skeleton" style={{ height: 100 }} />
      <div className="grid-2">
        <div className="card skeleton" style={{ height: 130 }} />
        <div className="card skeleton" style={{ height: 130 }} />
      </div>
      <div className="card skeleton" style={{ height: 150 }} />
    </main>
  );
}

export function ErrorState({ onRetry }: { onRetry: () => void }) {
  // Hors ligne : on parle de la connexion ; en ligne, c'est le service qui n'a pas répondu (ne pas accuser le réseau)
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  return (
    <main className="content center-state" role="alert">
      <p className="state-title">{t(offline ? "state.offlineTitle" : "state.serverTitle")}</p>
      <p className="muted">{t(offline ? "state.offlineText" : "state.serverText")}</p>
      <button type="button" className="btn btn-primary" onClick={onRetry}>
        {t("common.retry")}
      </button>
    </main>
  );
}
