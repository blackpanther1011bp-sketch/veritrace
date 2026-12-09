// Page Équipe, onglet Études (#/equipe/etudes) : tableau de bord des études anonymes, en direct depuis la base.
// Réservé à l'équipe (code EQUIPE_CODE), en français. Le serveur ne renvoie que des agrégats (migration 029) : aucun
// identifiant de visite. Les règles de qualité (démo exclue, visites anormales écartées, classement à 2 visites)
// sont appliquées côté base et rappelées en bas de page.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { TeamLogin, TeamTabs } from "../components/Equipe";
import { GradeBadge } from "../components/Grade";
import { Barres, Courbe, Fiabilite } from "../components/Graphiques";
import { Header } from "../components/Header";
import { rememberCode, savedCode, teamEtudes } from "../lib/equipe";
import {
  avancement,
  compte,
  dateCourte,
  dateHeure,
  echantillons,
  jourCourt,
  libellePeriode,
  libellePoint,
  margeErreur,
  nombre,
  pct,
  PERIODES,
  SEUIL_REPRESENTATIF,
  type Etudes,
  type Periode,
} from "../lib/etudesCalc";
import { GRADES } from "../lib/grades";
import { ServiceError } from "../lib/outils";

const message = (e: unknown) => (e instanceof ServiceError || e instanceof Error ? e.message : "Erreur inattendue : réessayez.");
const pourcent = (v: number | null) => (v === null ? "—" : `${v} %`);

/** Tableau qui peut défiler sur un écran étroit : la zone est atteignable au clavier et nommée. */
function Defilant({ nom, children }: { nom: string; children: ReactNode }) {
  return (
    <div className="et-table-scroll" tabIndex={0} role="region" aria-label={nom}>
      {children}
    </div>
  );
}

function Carte({ titre, sous, n, proportion, large, children }: { titre: string; sous?: string; n?: number; proportion?: boolean; large?: boolean; children: ReactNode }) {
  return (
    <section className={large ? "card et-carte et-large" : "card et-carte"}>
      <div className="et-tete">
        <h2>{titre}</h2>
        {n !== undefined && <Fiabilite n={n} proportion={proportion} />}
      </div>
      {sous && <p className="et-sous">{sous}</p>}
      {children}
    </section>
  );
}

function Une({ e }: { e: Etudes }) {
  const a = avancement(e.visites);
  const reste = Math.max(0, SEUIL_REPRESENTATIF - e.visites);
  return (
    <section className="card et-carte et-large et-une" aria-labelledby="et-visites">
      <div className="et-hero">
        <p className="et-hero-label" id="et-visites">
          {e.demo_incluse ? "Visites, démonstration comprise" : "Visites réelles"} · {libellePeriode(e.periode_jours)}
        </p>
        <p className="et-hero-valeur">{nombre(e.visites)}</p>
        <Fiabilite n={e.visites} proportion={false} />
      </div>
      <div className="et-pret">
        <div className="et-pret-tete">
          <span>Prêt pour une étude représentative</span>
          <span>{a} %</span>
        </div>
        <div className="et-jauge" role="img" aria-label={`${nombre(e.visites)} visites sur les ${SEUIL_REPRESENTATIF} d'un échantillon représentatif (${a} %)`}>
          {a > 0 && <span style={{ width: `max(6px, ${a}%)` }} />}
        </div>
        <p className="muted-sm">
          {reste > 0
            ? `Encore ${compte(reste, "visite", "visites")} pour un échantillon représentatif : les proportions seront alors fiables à ±5 points.`
            : "Échantillon représentatif atteint : les proportions sont fiables à ±5 points."}
        </p>
      </div>
      <ul className="et-exclusions muted-sm">
        <li>
          {e.demo_incluse
            ? `Code de démonstration inclus (${compte(e.visites_demo, "visite l'a utilisé", "visites l'ont utilisé")})`
            : `Lectures du code de démonstration exclues (${compte(e.visites_demo, "visite concernée", "visites concernées")})`}
        </li>
        {e.visites_anormales_exclues > 0 && (
          <li>{compte(e.visites_anormales_exclues, "visite anormale écartée", "visites anormales écartées")} (plus de 50 codes lus en une visite)</li>
        )}
        <li>Dernière activité : {dateHeure(e.derniere_activite)}</li>
      </ul>
    </section>
  );
}

function Tuiles({ e }: { e: Etudes }) {
  const part = pct(e.vetements_sans_fiche, e.vetements_cherches);
  const tuiles = [
    { titre: "Vêtements cherchés", valeur: nombre(e.vetements_cherches), sous: compte(e.vetements_differents, "code différent", "codes différents") },
    { titre: "Cherchés sans fiche", valeur: pourcent(part), sous: `${nombre(e.vetements_sans_fiche)} sur ${nombre(e.vetements_cherches)}` },
    { titre: "Fiches consultées", valeur: nombre(e.fiches_vues), sous: "avec une note de A à E" },
    { titre: "Scans", valeur: nombre(e.scans), sous: compte(e.evenements, "événement en tout", "événements en tout") },
  ];
  return (
    <dl className="et-tuiles et-large">
      {tuiles.map((t) => (
        <div key={t.titre} className="et-tuile">
          <dt>{t.titre}</dt>
          <dd className="et-tuile-valeur">{t.valeur}</dd>
          <dd className="et-tuile-sous">{t.sous}</dd>
        </div>
      ))}
    </dl>
  );
}

function Evolution({ e }: { e: Etudes }) {
  const parJour = e.evolution.pas === "jour";
  const points = e.evolution.points.map((p) => ({
    label: libellePoint(p.debut, e.evolution.pas),
    axe: libellePoint(p.debut, "jour"),
    valeur: p.visites,
    detail: compte(p.scans, "scan", "scans"),
  }));
  const titre = parJour ? "Visites par jour" : "Visites par semaine";
  return (
    <Carte
      titre={titre}
      sous={`Visites ${e.demo_incluse ? "(démonstration comprise)" : "réelles"}, ${libellePeriode(e.periode_jours)}. ${parJour ? "La dernière valeur est celle d'aujourd'hui." : "Chaque point est une semaine, datée de son lundi ; la dernière est la semaine en cours."}`}
      large
    >
      <Courbe points={points} unite={["visite", "visites"]} description={`${titre}, ${libellePeriode(e.periode_jours)}.`} />
      <details className="et-details">
        <summary>Voir les chiffres</summary>
        <Defilant nom={`Chiffres : ${titre.toLowerCase()}`}>
          <table className="et-table">
            <caption className="et-sr">{titre}</caption>
            <thead>
              <tr>
                <th scope="col">{parJour ? "Jour" : "Semaine"}</th>
                <th scope="col" className="num">
                  Visites
                </th>
                <th scope="col" className="num">
                  Scans
                </th>
              </tr>
            </thead>
            <tbody>
              {e.evolution.points.map((p) => (
                <tr key={p.debut}>
                  <td>{libellePoint(p.debut, e.evolution.pas)}</td>
                  <td className="num">{nombre(p.visites)}</td>
                  <td className="num">{nombre(p.scans)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Defilant>
      </details>
    </Carte>
  );
}

function Notes({ e }: { e: Etudes }) {
  const total = e.fiches_vues;
  return (
    <Carte titre="Notes affichées" sous={`Note du vêtement sur ${compte(total, "fiche consultée", "fiches consultées")}.`} n={total}>
      {total === 0 ? (
        <p className="et-vide">Aucune fiche consultée sur cette période.</p>
      ) : (
        <Barres
          etiquette="Fiches consultées par note"
          lignes={GRADES.map((g) => ({
            cle: g,
            avant: <GradeBadge grade={g} size={28} />,
            nom: `Note ${g}`,
            valeur: e.notes[g],
            bulle: `${nombre(e.notes[g])} sur ${nombre(total)} (${pourcent(pct(e.notes[g], total))})`,
          }))}
        />
      )}
    </Carte>
  );
}

function EffetNote({ e }: { e: Etudes }) {
  const m = e.apres_mauvaise_note;
  const marge = margeErreur(m.vues);
  const ligne = (cle: string, nom: string, v: number) => ({
    cle,
    nom,
    sous: `${nombre(v)} sur ${nombre(m.vues)}`,
    valeur: v,
    affiche: pourcent(pct(v, m.vues)),
  });
  return (
    <Carte
      titre="Après une note D ou E"
      sous={`Ce que font les visiteurs devant un vêtement mal noté (${compte(m.vues, "fiche", "fiches")})${marge !== null ? `, marge d'erreur ±${marge} points` : ""}.`}
      n={m.vues}
    >
      {m.vues === 0 ? (
        <p className="et-vide">Aucune fiche notée D ou E consultée sur cette période.</p>
      ) : (
        <Barres
          etiquette="Réactions à une note D ou E"
          total={m.vues}
          piste
          lignes={[ligne("quittent", "Quittent l'appli sur cette fiche", m.quittent), ligne("alternatives", "Regardent les alternatives", m.alternatives), ligne("details", "Ouvrent le détail de la note", m.details)]}
        />
      )}
    </Carte>
  );
}

function Parcours({ e }: { e: Etudes }) {
  const p = e.parcours;
  const etape = (cle: string, nom: string, v: number) => ({ cle, nom, valeur: v, bulle: `${compte(v, "visite", "visites")}, ${pourcent(pct(v, p.cherche))} des visites qui ont cherché un vêtement` });
  return (
    <Carte titre="Parcours dans l'appli" sous="Visites ayant atteint chaque étape, dans l'ordre du parcours." n={p.cherche}>
      {p.cherche === 0 ? (
        <p className="et-vide">Aucun vêtement cherché sur cette période.</p>
      ) : (
        <Barres
          etiquette="Visites par étape du parcours"
          total={p.cherche}
          lignes={[
            etape("cherche", "Ont cherché un vêtement", p.cherche),
            etape("fiche", "Ont vu une fiche", p.fiche),
            etape("detail", "Ont ouvert le détail", p.detail),
            etape("alternatives", "Ont regardé les alternatives", p.alternatives),
          ]}
        />
      )}
    </Carte>
  );
}

function Fonctions({ e }: { e: Etudes }) {
  const f = e.fonctions;
  const lignes = [
    { cle: "etiquette", nom: "Lecture d'étiquette", valeur: f.etiquette },
    { cle: "passeport_vu", nom: "Passeport consulté", valeur: f.passeport_vu },
    { cle: "passeport_cree", nom: "Passeport créé", valeur: f.passeport_cree },
    { cle: "realite_augmentee", nom: "Réalité augmentée", valeur: f.realite_augmentee },
    { cle: "comparaison", nom: "Comparaison", valeur: f.comparaison },
    { cle: "contribution", nom: "Vêtement ajouté", valeur: f.contribution },
    { cle: "signalement", nom: "Vêtement signalé", valeur: f.signalement },
  ].sort((a, b) => b.valeur - a.valeur);
  return (
    <Carte titre="Fonctions utilisées" sous="Nombre de visites qui ont utilisé chaque fonction.">
      <Barres etiquette="Visites par fonction" lignes={lignes.map((l) => ({ ...l, bulle: compte(l.valeur, "visite", "visites") }))} />
    </Carte>
  );
}

function CodesSansFiche({ e }: { e: Etudes }) {
  const isoles = e.codes_sans_fiche_une_visite;
  return (
    <Carte
      titre="Codes-barres cherchés sans fiche"
      sous={`${compte(e.codes_sans_fiche_differents, "code réel cherché", "codes réels cherchés")} sans trouver de fiche${isoles ? `, dont ${compte(isoles, "cherché", "cherchés")} par une seule visite (non classés)` : ""}. À ajouter en priorité au catalogue.`}
      large
    >
      {e.sans_fiche_top.length === 0 ? (
        <p className="et-vide">Aucun code cherché par au moins 2 visites pour l'instant. Le classement ne retient que ces codes, pour écarter les lectures isolées.</p>
      ) : (
        <Defilant nom="Codes-barres cherchés sans fiche">
          <table className="et-table">
            <caption className="et-sr">Codes-barres cherchés sans fiche, par nombre de visites</caption>
            <thead>
              <tr>
                <th scope="col">Code-barres et suite</th>
                <th scope="col" className="num">
                  Visites
                </th>
                <th scope="col" className="num">
                  Dernière
                </th>
              </tr>
            </thead>
            <tbody>
              {e.sans_fiche_top.map((c) => (
                <tr key={c.ean}>
                  <td>
                    <span className="et-code">{c.ean}</span>
                    <small className="et-suite">{c.au_catalogue ? "Ajouté au catalogue depuis" : c.signale ? "Déjà signalé : à vérifier" : "À ajouter"}</small>
                  </td>
                  <td className="num">{nombre(c.recherches)}</td>
                  <td className="num">{jourCourt(c.derniere)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Defilant>
      )}
    </Carte>
  );
}

function Methode({ e }: { e: Etudes }) {
  return (
    <Carte titre="Fiabilité et méthode" large>
      <ul className="et-fiab-liste" aria-label="Taille de l'échantillon et fiabilité de chaque indicateur">
        {echantillons(e).map((x) => {
          const marge = x.proportion ? margeErreur(x.n) : null;
          return (
            <li key={x.indicateur}>
              <span className="et-fiab-nom">{x.indicateur}</span>
              <span className="et-fiab-n">
                {compte(x.n, x.unite[0], x.unite[1])}
                {marge !== null && ` · marge d'erreur ±${marge} points`}
              </span>
              <Fiabilite n={x.n} proportion={x.proportion} />
            </li>
          );
        })}
      </ul>
      <ul className="et-methode">
        <li>Fiabilité : indicatif sous 30, tendance de 30 à 384, représentatif dès {SEUIL_REPRESENTATIF} (marge d'erreur de ±5 points à 95 % de confiance).</li>
        <li>Code de démonstration : ses lectures sont exclues une par une ; un visiteur qui l'essaie puis scanne un vrai vêtement compte pour ce vêtement.</li>
        <li>Visite anormale : plus de 50 codes différents en une visite (lecture automatique ou codes fantômes du scanner) ; toujours écartée.</li>
        <li>Seuls des chiffres agrégés sortent de la base : aucun identifiant de visite, aucune donnée personnelle.</li>
        <li>
          Archive anonyme : {e.archive.jours > 0 && e.archive.depuis ? `${compte(e.archive.jours, "jour", "jours")} de comptages conservés depuis le ${dateCourte(e.archive.depuis)}` : "démarre cette nuit"} ;
          elle garde les tendances au-delà de la suppression des événements après 13 mois.
        </li>
      </ul>
    </Carte>
  );
}

export default function EtudesScreen() {
  const [code, setCode] = useState<string | null>(savedCode);
  const [jours, setJours] = useState<Periode>(0);
  const [demo, setDemo] = useState(false);
  const [data, setData] = useState<Etudes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => savedCode() !== null);
  // seule la dernière demande compte (changements rapides de période ou de démo)
  const demande = useRef(0);

  const load = useCallback(async (c: string, j: Periode, d: boolean, remember?: boolean) => {
    const id = ++demande.current;
    setLoading(true);
    setError(null);
    try {
      const r = await teamEtudes(c, j, d);
      if (id !== demande.current) return;
      setData(r);
      setCode(c);
      if (remember !== undefined) rememberCode(remember ? c : null);
    } catch (e) {
      if (id !== demande.current) return;
      if (e instanceof ServiceError && (e.code === "code" || e.code === "quota" || e.code === "equipe_fermee")) {
        rememberCode(null);
        setCode(null);
        setData(null);
      }
      setError(message(e));
    } finally {
      if (id === demande.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const c = savedCode();
    if (c) void load(c, 0, false);
  }, [load]);

  function choisirPeriode(j: Periode) {
    setJours(j);
    if (code) void load(code, j, demo);
  }

  function choisirDemo(d: boolean) {
    setDemo(d);
    if (code) void load(code, jours, d);
  }

  function logout() {
    rememberCode(null);
    setCode(null);
    setData(null);
  }

  return (
    <div className="screen screen-wide">
      <Header title="Équipe VeriTrace" backTo="/" backLabel="Retour à l'accueil" />
      <main className="content etudes">
        {!code || !data ? (
          loading ? (
            <p className="muted">Chargement…</p>
          ) : (
            <TeamLogin onCode={(c, remember) => void load(c, jours, demo, remember)} error={error} />
          )
        ) : (
          <>
            <div className="team-top">
              <TeamTabs current="etudes" />
              <div className="et-filtres">
                <div className="segmented et-periodes" role="group" aria-label="Période">
                  {PERIODES.map((p) => (
                    <button key={p.jours} type="button" className={p.jours === jours ? "seg seg-on" : "seg"} aria-pressed={p.jours === jours} onClick={() => choisirPeriode(p.jours)}>
                      {p.court}
                    </button>
                  ))}
                </div>
                <label className="check-row et-demo">
                  <input type="checkbox" checked={demo} onChange={(ev) => choisirDemo(ev.target.checked)} /> Inclure le code de démonstration
                </label>
                <div className="team-actions">
                  <button type="button" className="btn btn-outline" disabled={loading} onClick={() => void load(code, jours, demo)}>
                    Actualiser
                  </button>
                  <button type="button" className="btn btn-text" onClick={logout}>
                    Se déconnecter
                  </button>
                </div>
              </div>
              {error && (
                <p className="field-error" role="alert">
                  {error}
                </p>
              )}
            </div>

            <div className={loading ? "et-grille is-busy" : "et-grille"} aria-busy={loading}>
              <Une e={data} />
              <Tuiles e={data} />
              <Evolution e={data} />
              <EffetNote e={data} />
              <Notes e={data} />
              <Parcours e={data} />
              <Fonctions e={data} />
              <CodesSansFiche e={data} />
              <Methode e={data} />
            </div>
            <p className="muted-xs">Chiffres calculés à l'instant depuis la base ({dateHeure(data.genere_le)}).</p>
          </>
        )}
      </main>
    </div>
  );
}
