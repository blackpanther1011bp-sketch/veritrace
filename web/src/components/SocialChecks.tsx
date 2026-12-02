import { STATUS_LABEL, STATUS_STYLE } from "../lib/grades";
import { monthNames, t } from "../lib/i18n";
import { formatPeriod } from "../lib/social";
import type { SocialCheck } from "../lib/types";

/** Critères de la note sociale avec leur source (fiche d'un vêtement, page d'un passeport). `embedded` : dans une carte existante. */
export function SocialChecksList({ checks, embedded = false }: { checks: SocialCheck[]; embedded?: boolean }) {
  return (
    <ul className={embedded ? "social-checks social-checks-embedded" : "card social-checks"} aria-label={t("details.socialChecksAria")}>
      {checks.map((check) => {
        const period = formatPeriod(check.source_period, monthNames());
        const checked = formatPeriod(check.checked_at, monthNames());
        return (
          <li key={check.label} className="social-check">
            <div className="split">
              <span className="info-label">{check.label}</span>
              <span className="status-pill" style={STATUS_STYLE[check.status]}>
                {STATUS_LABEL[check.status]}
              </span>
            </div>
            {check.detail && <p className="muted-sm social-detail">{check.detail}</p>}
            <p className="muted-sm">
              {t("details.source")}{" "}
              <a href={check.source_url} target="_blank" rel="noopener noreferrer">
                {check.source_title ?? t("details.seeSource")}
              </a>
              {period ? ` (${period})` : ""}
              {checked ? ` · ${t("details.checkedOn", { date: checked })}` : ""}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
