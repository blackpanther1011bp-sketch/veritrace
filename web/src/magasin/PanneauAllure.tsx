import { Fragment, useEffect, useRef } from "react";
import { ACCORDS, accorder, accordPorte, aChoisir, ALLURE, auHasard, changerTrait, choix, CHOIX, intitule, LIBRES, PAGES, type Allure, type Choix, type Page, type Trait } from "./allure";
import { vignette } from "./fichiers";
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
          <Fragment key={trait}>
            {trait === "haut" && aChoisir("bas", allure) && <Accords allure={allure} changer={changer} />}
            <Rangee trait={trait} nom={intitule(trait, nom, allure)} choisi={allure[trait]} choisir={(id) => changer(changerTrait(allure, trait, id))} />
          </Fragment>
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

/** Les deux couleurs d'un seul geste. Un deuxième appui les échange. */
function Accords({ allure, changer }: { allure: Allure; changer: (a: Allure) => void }) {
  const porte = accordPorte(allure);
  return (
    <div className="magasin-allure-accords" role="group" aria-labelledby="allure-accords">
      <p id="allure-accords">
        Accords de couleurs
        <span>{porte ? "Touchez encore pour inverser" : "Deux couleurs d'un seul geste"}</span>
      </p>
      {ACCORDS.map((x) => (
        <button key={x.id} type="button" aria-pressed={x.id === porte} aria-label={x.nom} title={x.nom} onClick={() => changer(accorder(allure, x.id))}>
          <span style={{ background: `linear-gradient(135deg, ${choix("haut", x.a).couleur} 50%, ${choix("haut", x.b).couleur} 50%)` }} />
        </button>
      ))}
    </div>
  );
}

/** Une ligne de choix ; sans `nom`, elle se passe de titre : homme ou femme. */
function Rangee({ trait, nom, choisi, choisir }: { trait: Trait; nom?: string; choisi: string; choisir: (id: string) => void }) {
  const liste: Choix[] = CHOIX[trait];
  const couleurs = !!liste[0].couleur;
  const image = trait === "tenue" ? "tenue" : trait === "tenueF" ? "femme-tenue" : null;
  const sienne = couleurs && choisi.startsWith("#");
  return (
    <fieldset className={nom ? undefined : "magasin-allure-qui"} aria-label={nom ? undefined : "Homme ou femme"} data-couleurs={couleurs || undefined} data-images={image ? true : undefined}>
      {nom && (
        <legend>
          {nom}
          {couleurs && <span>{choix(trait, choisi).nom}</span>}
        </legend>
      )}
      {liste.map((c) => (
        <label key={c.id} title={couleurs ? c.nom : undefined}>
          <input type="radio" name={`allure-${trait}`} value={c.id} checked={c.id === choisi} onChange={() => choisir(c.id)} aria-label={c.nom} />
          <span style={c.couleur ? { background: c.couleur } : undefined}>
            {image && <img src={vignette(`${image}-${c.id}`)} alt="" width={180} height={346} loading="lazy" decoding="async" />}
            {couleurs ? null : c.nom}
          </span>
        </label>
      ))}
      {LIBRES.includes(trait) && (
        <label className="magasin-allure-libre" title="Une autre couleur" data-choisie={sienne || undefined}>
          <input type="color" aria-label={`${nom} : une autre couleur`} value={choix(trait, choisi).couleur} onChange={(e) => choisir(e.target.value.toLowerCase())} />
          <span style={sienne ? { background: choisi } : undefined} />
        </label>
      )}
    </fieldset>
  );
}
