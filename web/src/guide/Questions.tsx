import { useEffect, useRef, useState, type FormEvent } from "react";
import { Dialogue, type EtatDialogue } from "./dialogue";
import { SUJETS, type Sujet } from "./savoir";

const THEMES = [...new Set(SUJETS.map((s) => s.theme))];

/** Lui poser une question : à voix haute, par écrit, ou en la touchant. */
export function Questions({ etat, parle, elle, demander, toucher, micro, fermer }: { etat: EtatDialogue; parle: boolean; elle: boolean; demander: (t: string) => void; toucher: (s: Sujet) => void; micro: () => void; fermer: () => void }) {
  const [texte, setTexte] = useState("");
  const [toutes, setToutes] = useState(false);
  const liste = useRef<HTMLDivElement>(null);
  const attend = etat.ecoute && !etat.pret;
  useEffect(() => {
    if (toutes) liste.current?.focus();
  }, [toutes]);
  const envoyer = (e: FormEvent) => {
    e.preventDefault();
    if (!texte.trim()) return;
    demander(texte.trim());
    setTexte("");
    // le clavier se range : on voit le guide répondre
    (document.activeElement as HTMLElement | null)?.blur();
  };
  const choisir = (s: Sujet) => {
    setToutes(false);
    toucher(s);
  };
  return (
    <section className="guide-questions" aria-label="Poser une question au guide">
      {toutes && (
        <div className="guide-toutes" ref={liste} tabIndex={-1} role="region" aria-label="Toutes les questions">
          {THEMES.map((t) => (
            <div key={t}>
              <h3>{t}</h3>
              {SUJETS.filter((s) => s.theme === t).map((s) => (
                <button key={s.id} type="button" onClick={() => choisir(s)}>
                  {s.question}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
      {etat.erreur && (
        <p className="guide-souci" role="alert">
          {etat.erreur}
        </p>
      )}
      {!toutes && (
        // de nouvelles idées : la liste repart du début
        <div className="guide-idees" key={etat.idees.map((s) => s.id).join()}>
          {etat.idees.map((s) => (
            <button key={s.id} type="button" onClick={() => choisir(s)}>
              {s.question}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={envoyer}>
        {Dialogue.sait() && (
          <button type="button" className="guide-micro" aria-pressed={etat.ecoute} data-attend={attend || undefined} onClick={micro}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M12 14.5a3.2 3.2 0 0 0 3.2-3.2V6.2a3.2 3.2 0 0 0-6.4 0v5.1a3.2 3.2 0 0 0 3.2 3.2Zm6-3.4a6 6 0 0 1-12 0M12 17.2V21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            {!etat.ecoute ? "Parler" : etat.pret ? "J'écoute" : parle ? (elle ? "Elle parle" : "Il parle") : "Un instant"}
          </button>
        )}
        <input value={etat.entendu || texte} onChange={(e) => setTexte(e.target.value)} placeholder={etat.pret ? "Parlez…" : "Écrivez ici"} aria-label="Votre question" enterKeyHint="send" maxLength={160} autoComplete="off" />
        <button type="submit" className="guide-envoyer" aria-label="Envoyer" disabled={!texte.trim()}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M12 19V5m0 0-6 6m6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </form>
      <div className="guide-pied">
        <button type="button" aria-expanded={toutes} onClick={() => setToutes(!toutes)}>
          {toutes ? "Fermer la liste" : "Toutes les questions"}
        </button>
        <button type="button" onClick={fermer}>
          Revenir au vêtement
        </button>
      </div>
      {etat.ecoute && <p className="guide-prive">{etat.surPlace ? "Votre voix est transcrite sur cet appareil : rien ne part." : "Le service vocal du téléphone transcrit votre voix. VeriTrace n'enregistre rien."}</p>}
    </section>
  );
}
