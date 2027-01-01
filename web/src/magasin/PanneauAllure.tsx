import { useEffect, useRef } from "react";
import { aChoisir, ALLURE, auHasard, CHOIX, PAGES, type Allure, type Choix, type Page, type Trait } from "./allure";
import "./allure.css";

/** Le panneau où l'on choisit à quoi ressemble le guide. Chaque choix se voit tout de suite sur lui. */
export function PanneauAllure({ titre = "Ton guide", allure, page, changer, tourner, fermer, erreur }: { titre?: string; allure: Allure; page: Page; changer: (a: Allure) => void; tourner: (p: Page) => void; fermer: () => void; erreur: string | null }) {
  const entete = useRef<HTMLHeadingElement>(null);
  useEffect(() => entete.current?.focus(), []);
  return (
    <section className="magasin-allure" aria-labelledby="allure-titre">
      <header>
        <h2 id="allure-titre" ref={entete} tabIndex={-1}>
          {titre}
        </h2>
        <button type="button" className="magasin-allure-fin" onClick={fermer}>
          Terminer
        </button>
        <Rangee trait="sexe" choisi={allure.sexe} choisir={(id) => changer({ ...allure, sexe: id })} />
      </header>
      <div className="magasin-allure-pages">
        {(Object.keys(PAGES) as Page[]).map((p) => (
          <button key={p} type="button" aria-pressed={p === page} onClick={() => tourner(p)}>
            {PAGES[p].nom}
          </button>
        ))}
      </div>
      <div className="magasin-allure-traits">
        {PAGES[page].traits.filter(([trait]) => aChoisir(trait, allure)).map(([trait, nom]) => (
          <Rangee key={trait} trait={trait} nom={trait === "haut" && !aChoisir("bas", allure) ? "Couleur de la robe" : nom} choisi={allure[trait]} choisir={(id) => changer({ ...allure, [trait]: id })} />
        ))}
        {erreur && (
          <p className="magasin-souci" role="alert">
            {erreur}
          </p>
        )}
      </div>
      <footer>
        <button type="button" onClick={() => changer(auHasard(allure))}>
          Au hasard
        </button>
        <button type="button" onClick={() => changer({ ...ALLURE, sexe: allure.sexe })}>
          Revenir au départ
        </button>
      </footer>
    </section>
  );
}

/** Une ligne de choix ; sans `nom`, elle se passe de titre : homme ou femme. */
function Rangee({ trait, nom, choisi, choisir }: { trait: Trait; nom?: string; choisi: string; choisir: (id: string) => void }) {
  const liste: Choix[] = CHOIX[trait];
  const couleurs = !!liste[0].couleur;
  return (
    <fieldset className={nom ? undefined : "magasin-allure-qui"} aria-label={nom ? undefined : "Homme ou femme"} data-couleurs={couleurs || undefined}>
      {nom && (
        <legend>
          {nom}
          {couleurs && <span>{liste.find((c) => c.id === choisi)?.nom}</span>}
        </legend>
      )}
      {liste.map((c) => (
        <label key={c.id} title={couleurs ? c.nom : undefined}>
          <input type="radio" name={`allure-${trait}`} value={c.id} checked={c.id === choisi} onChange={() => choisir(c.id)} aria-label={c.nom} />
          <span style={c.couleur ? { background: c.couleur } : undefined}>{couleurs ? null : c.nom}</span>
        </label>
      ))}
    </fieldset>
  );
}
