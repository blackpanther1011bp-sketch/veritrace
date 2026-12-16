import { STATUS_LABEL, STATUS_STYLE } from "../lib/grades";
import { dateLocale, monthNames, t, type Key } from "../lib/i18n";
import { formatPeriod, formatPoints, isScored, socialPoints, splitChecks } from "../lib/social";
import type { SocialCheck } from "../lib/types";

/** Nom du critère dans la langue de l'interface (le serveur l'envoie en français). */
export function criterionLabel(check: SocialCheck): string {
  return check.criterion ? t(`criterion.${check.criterion}` as Key) : check.label;
}

function CheckItem({ check }: { check: SocialCheck }) {
  const period = formatPeriod(check.source_period, monthNames());
  const checked = formatPeriod(check.checked_at, monthNames());
  const points = socialPoints(check);
  return (
    <li className="social-check">
      <div className="split">
        <span className="info-label">{criterionLabel(check)}</span>
        <span className="status-pill" style={STATUS_STYLE[check.status]}>
          {STATUS_LABEL[check.status]}
        </span>
      </div>
      {check.criterion && (
        <p className="muted-sm social-points">
          {isScored(check) ? t("details.checkPoints", { points: formatPoints(points, dateLocale()) }) : t("details.checkInfo")}
        </p>
      )}
      {check.detail && <p className="muted-sm social-detail">{check.detail}</p>}
      {check.source_url && (
        <p className="muted-sm">
          {t("details.source")}{" "}
          <a href={check.source_url} target="_blank" rel="noopener noreferrer">
            {check.source_title ?? t("details.seeSource")}
          </a>
          {period ? ` (${period})` : ""}
          {checked ? ` · ${t("details.checkedOn", { date: checked })}` : ""}
        </p>
      )}
    </li>
  );
}

/** Critères de la note sociale avec leurs points et leur source (fiche d'un vêtement, page d'un passeport) : les cinq
 *  critères notés, puis ceux affichés pour information (0 point). `embedded` : dans une carte existante. */
export function SocialChecksList({ checks, embedded = false }: { checks: SocialCheck[]; embedded?: boolean }) {
  const { scored, info } = splitChecks(checks);
  const cls = embedded ? "social-checks social-checks-embedded" : "card social-checks";
  return (
    <>
      <ul className={cls} aria-label={t("details.socialChecksAria")}>
        {(scored.length > 0 ? scored : info).map((check) => (
          <CheckItem key={check.criterion ?? check.label} check={check} />
        ))}
      </ul>
      {scored.length > 0 && info.length > 0 && (
        <section className="stack-8" aria-label={t("details.socialInfoTitle")}>
          <p className="muted-sm social-info-title">{t("details.socialInfoTitle")}</p>
          <ul className={cls}>
            {info.map((check) => (
              <CheckItem key={check.criterion ?? check.label} check={check} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
