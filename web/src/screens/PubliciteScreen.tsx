import { Encart } from "../components/Encart";
import { Header } from "../components/Header";
import { DefsVetements } from "../components/Vetement";
import { encartDuMoment } from "../lib/encarts";
import { t, type Key } from "../lib/i18n";
import { navigate } from "../lib/router";

const REGLES: readonly [titre: Key, texte: Key][] = [
  ["ads.label", "ads.labelText"],
  ["ads.grades", "ads.gradesText"],
  ["ads.effect", "ads.effectText"],
  ["ads.rival", "ads.rivalText"],
  ["ads.data", "ads.dataText"],
];

// « La publicité sur VeriTrace » (#/publicite) : ce qu'une marque peut acheter, ce qu'elle ne peut pas, et comment nous écrire.
export function PubliciteScreen() {
  const encart = encartDuMoment();
  return (
    <div className="screen screen-medium">
      <Header title={t("title.ads")} backTo="/" backLabel={t("common.backHome")} />
      <main className="content publicite">
        <p className="lead">{t("ads.lead")}</p>
        {encart?.exemple && (
          <>
            <DefsVetements />
            <Encart encart={encart} apercu />
            <p className="muted">{t("ads.today", { brand: encart.marque })}</p>
          </>
        )}
        <dl className="card regles">
          {REGLES.map(([titre, texte]) => (
            <div key={titre}>
              <dt>{t(titre)}</dt>
              <dd>{t(texte)}</dd>
            </div>
          ))}
        </dl>
        <section className="card annoncer">
          <h2>{t("ads.brand")}</h2>
          <p className="muted">{t("ads.brandText")}</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate("/confidentialite?contact=1&sujet=publicite")}>
            {t("ads.contact")}
          </button>
        </section>
      </main>
    </div>
  );
}
