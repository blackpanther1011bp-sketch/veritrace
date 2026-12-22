// Page Équipe, onglet Études (#/equipe/etudes) : tableau de bord des études anonymes, en direct depuis la base.
// Réservé à l'équipe (code EQUIPE_CODE), en français. Le serveur ne renvoie que des agrégats (migration 029) : aucun
// identifiant de visite. Les règles de qualité (démo exclue, visites anormales écartées, classement à 2 visites)
// sont appliquées côté base et rappelées en bas de page.

import "@fontsource/inter/latin-700.css";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { TeamLogin, TeamTabs } from "../components/Equipe";
import { GradeBadge } from "../components/Grade";
import { Barres, Courbe, Fiabilite } from "../components/Graphiques";
import { Header } from "../components/Header";
import { Anneaux, Colonnes, Compteur, Ruban, Trame } from "../components/TableauVisuels";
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
import { GRADE_COLOR, GRADES } from "../lib/grades";
import { ServiceError } from "../lib/outils";

const ACTUALISATION_MS = 60_000;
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

function Carte({ titre, sous, n, proportion, large, place = "", children }: { titre: string; sous?: string; n?: number; proportion?: boolean; large?: boolean; place?: string; children: ReactNode }) {
  return (
    <section className={`card et-carte ${large ? "et-large" : place}`}>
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
        <p className="et-hero-valeur" style={{ "--caracteres": nombre(e.visites).length } as CSSProperties}>
          <Compteur valeur={e.visites} />
        </p>
        <Fiabilite n={e.visites} proportion={false} />
      </div>
      <div className="et-pret">
        <div className="et-pret-tete">
          <span>Prêt pour une étude représentative</span>
          <span>{a} %</span>
        </div>
        <Trame
          faits={e.visites}
          total={SEUIL_REPRESENTATIF}
          description={`${nombre(e.visites)} visites sur les ${SEUIL_REPRESENTATIF} d'un échantillon représentatif (${a} %)`}
        />
        <p className="muted-sm">
          {reste > 0
            ? `Chaque maille est une visite. Encore ${compte(reste, "visite", "visites")} pour un échantillon représentatif : les proportions seront alors fiables à ±5 points.`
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
    { titre: "Vêtements cherchés", valeur: <Compteur valeur={e.vetements_cherches} />, sous: compte(e.vetements_differents, "code différent", "codes différents") },
    { titre: "Cherchés sans fiche", valeur: part === null ? "—" : <Compteur valeur={part} suffixe=" %" />, sous: `${nombre(e.vetements_sans_fiche)} sur ${nombre(e.vetements_cherches)}` },
    { titre: "Fiches consultées", valeur: <Compteur valeur={e.fiches_vues} />, sous: "avec une note de A à E" },
    { titre: "Scans", valeur: <Compteur valeur={e.scans} />, sous: compte(e.evenements, "événement en tout", "événements en tout") },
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
      place="et-7"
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
    <Carte place="et-5" titre="Notes affichées" sous={`Note du vêtement sur ${compte(total, "fiche consultée", "fiches consultées")}.`} n={total}>
      {total === 0 ? (
        <p className="et-vide">Aucune fiche consultée sur cette période.</p>
      ) : (
        <Colonnes
          etiquette="Fiches consultées par note"
          lignes={GRADES.map((g) => ({
            cle: g,
            nom: `Note ${g}`,
            valeur: e.notes[g],
            sous: pourcent(pct(e.notes[g], total)),
            couleur: GRADE_COLOR[g],
            pied: <GradeBadge grade={g} size={32} />,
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
    part: pct(v, m.vues) ?? 0,
  });
  return (
    <Carte
      place="et-5"
      titre="Après une note D ou E"
      sous={`Ce que font les visiteurs devant un vêtement mal noté (${compte(m.vues, "fiche", "fiches")})${marge !== null ? `, marge d'erreur ±${marge} points` : ""}.`}
      n={m.vues}
    >
      {m.vues === 0 ? (
        <p className="et-vide">Aucune fiche notée D ou E consultée sur cette période.</p>
      ) : (
        <Anneaux
          etiquette="Réactions à une note D ou E"
          lignes={[ligne("quittent", "Quittent l'appli sur cette fiche", m.quittent), ligne("alternatives", "Regardent les alternatives", m.alternatives), ligne("details", "Ouvrent le détail de la note", m.details)]}
        />
      )}
    </Carte>
  );
}

function Parcours({ e }: { e: Etudes }) {
  const p = e.parcours;
  const etape = (cle: string, nom: string, v: number) => ({ cle, nom, valeur: v, sous: pourcent(pct(v, p.cherche)) });
  return (
    <Carte place="et-7" titre="Parcours dans l'appli" sous="Visites ayant atteint chaque étape. Les pourcentages se rapportent aux visites qui ont cherché un vêtement." n={p.cherche}>
      {p.cherche === 0 ? (
        <p className="et-vide">Aucun vêtement cherché sur cette période.</p>
      ) : (
        <Ruban
          etiquette="Visites par étape du parcours"
          etapes={[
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
    <Carte place="et-5" titre="Fonctions utilisées" sous="Nombre de visites qui ont utilisé chaque fonction.">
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
      place="et-7"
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

  const load = useCallback(async (c: string, j: Periode, d: boolean, remember?: boolean, discret = false) => {
    const id = ++demande.current;
    if (!discret) setLoading(true);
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

  // tableau vivant : relu chaque minute quand la page est visible, sans l'atténuer
  const connecte = data !== null;
  useEffect(() => {
    if (!code || !connecte) return;
    const minuterie = setInterval(() => {
      if (!document.hidden) void load(code, jours, demo, undefined, true);
    }, ACTUALISATION_MS);
    return () => clearInterval(minuterie);
  }, [code, connecte, jours, demo, load]);

  // mode présentation : sans filtres ni barre du haut (Échap pour sortir). Il ne dépend pas du navigateur : le vrai
  // plein écran est demandé en plus, et peut être refusé (navigateur intégré, iPhone) sans rien bloquer.
  const ecran = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState(false);
  const [astuce, setAstuce] = useState(false);
  useEffect(() => {
    if (!scene) return;
    window.scrollTo(0, 0);
    const suivre = () => {
      if (document.fullscreenElement) setAstuce(false);
      else setScene(false);
    };
    // en vrai plein écran, Échap est géré par le navigateur (fullscreenchange)
    const clavier = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.fullscreenElement) setScene(false);
    };
    const montrer = setTimeout(() => setAstuce(!document.fullscreenElement), 800);
    const cacher = setTimeout(() => setAstuce(false), 8000);
    document.addEventListener("fullscreenchange", suivre);
    document.addEventListener("keydown", clavier);
    return () => {
      clearTimeout(montrer);
      clearTimeout(cacher);
      setAstuce(false);
      document.removeEventListener("fullscreenchange", suivre);
      document.removeEventListener("keydown", clavier);
    };
  }, [scene]);
  function basculerScene() {
    if (scene) {
      setScene(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      return;
    }
    setScene(true);
    try {
      // refus ou fonction absente : la présentation reste ouverte dans la fenêtre
      void ecran.current?.requestFullscreen?.()?.catch(() => {});
    } catch {
      // même cas, sur un navigateur qui lève l'erreur tout de suite
    }
  }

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
    <div ref={ecran} className={`screen screen-wide${code && (data || loading) ? " et-nuit" : ""}${scene ? " et-scene" : ""}`}>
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
            <div className="et-titre">
              <h2>Ce que les visiteurs scannent, et ce qu'ils en font</h2>
              <p className="et-direct">
                <span className="et-direct-point" aria-hidden="true" />
                En direct · {dateHeure(data.genere_le)}
              </p>
              {astuce && <p className="et-astuce">Touche F11 : masquer la barre du navigateur</p>}
              <button type="button" className="btn btn-accent et-presenter" onClick={basculerScene}>
                {scene ? "Quitter la présentation" : "Présenter en plein écran"}
              </button>
            </div>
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
              <Notes e={data} />
              <Parcours e={data} />
              <EffetNote e={data} />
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
