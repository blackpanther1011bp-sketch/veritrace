// Question posée à la première ouverture : accepter ou refuser que les scans soient comptés. Les deux boutons ont le
// même poids, et l'appli marche pareil dans les deux cas. Fermer sans répondre (Échap) : rien n'est compté, et la
// question revient à la prochaine visite.

import { useEffect, useRef, useState } from "react";
import { choisir, useAccord, type Choix } from "../lib/accord";
import { t } from "../lib/i18n";

function Boutons({ actuel }: { actuel?: Choix | null }) {
  return (
    <div className="accord-boutons">
      <button type="button" className="btn btn-outline" aria-pressed={actuel === undefined ? undefined : actuel === "non"} onClick={() => choisir("non")}>
        {t("consent.refuse")}
      </button>
      <button type="button" className="btn btn-outline" aria-pressed={actuel === undefined ? undefined : actuel === "oui"} onClick={() => choisir("oui")}>
        {t("consent.accept")}
      </button>
    </div>
  );
}

/** Fenêtre de première ouverture. */
export function DemandeAccord() {
  const actuel = useAccord();
  const [reporte, setReporte] = useState(false);
  const fenetre = useRef<HTMLDialogElement>(null);
  const ouverte = actuel === null && !reporte;
  useEffect(() => {
    const d = fenetre.current;
    if (!ouverte || !d || d.open) return;
    d.showModal();
    // pas de bouton présélectionné : ni accepter ni refuser n'est poussé
    d.focus();
  }, [ouverte]);
  if (!ouverte) return null;
  return (
    <dialog ref={fenetre} className="accord" tabIndex={-1} aria-labelledby="accord-titre" aria-describedby="accord-texte" onClose={() => setReporte(true)}>
      <h2 id="accord-titre">{t("consent.title")}</h2>
      <div id="accord-texte">
        <p>{t("consent.body")}</p>
        <p className="strong">{t("consent.anonymous")}</p>
      </div>
      <Boutons />
      <a className="accord-plus" href="#/confidentialite">
        {t("consent.more")}
      </a>
    </dialog>
  );
}

/** Choix actuel, modifiable, dans la page Confidentialité. */
export function ChoixAccord() {
  const actuel = useAccord();
  return (
    <section className="card accord-choix" aria-labelledby="accord-choix-titre">
      <h2 id="accord-choix-titre">{t("consent.choice")}</h2>
      <p role="status">{t(actuel === "oui" ? "consent.statusYes" : actuel === "non" ? "consent.statusNo" : "consent.statusNone")}</p>
      <Boutons actuel={actuel} />
    </section>
  );
}
