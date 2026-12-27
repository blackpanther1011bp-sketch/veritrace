// Page Équipe, onglet Étude pro (#/equipe/etude-pro) : l'étude anonyme telle qu'un professionnel la recevrait, et ce qui
// la rend possible. Réservée à l'équipe (code EQUIPE_CODE) tant que Bangaly n'a pas décidé de la publier : aucun lien
// public n'y mène, et les chiffres réels ne sortent du serveur qu'avec le code.
// Trois origines de chiffres, toujours étiquetées : réel, simulé, hypothèse du plan.

import "@fontsource/inter/latin-700.css";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { TeamLogin, TeamTabs } from "../components/Equipe";
import { Gestes, Mailles, Place, type LigneGestes } from "../components/EtudePro";
import { Header } from "../components/Header";
import { rememberCode, savedCode, teamEtudes } from "../lib/equipe";
import { mieuxQue, pretes } from "../lib/etudeProCalc";
import { EXEMPLE, MARQUES, PLAN, PRIX_ETUDE_DH, RAYONS, type Periode } from "../lib/etudeProDonnees";
import { compte, dateHeure, libellePoint, margeErreur, nombre, SEUIL_REPRESENTATIF, type Etudes } from "../lib/etudesCalc";
import { GRADES } from "../lib/grades";
import { ServiceError } from "../lib/outils";
import { usePresentation } from "../lib/presentation";
import { filtrer, SEUIL_AFFICHAGE, valeurs, type Rayons } from "../lib/rayons";
import type { Grade } from "../lib/types";

type Origine = "reel" | "simule" | "hypothese";
const ORIGINE: Record<Origine, string> = { reel: "Réel", simule: "Simulé", hypothese: "Hypothèse" };
function Etiquette({ origine, children }: { origine: Origine; children?: ReactNode }) {
  return <span className={`ep-origine ep-${origine}`}>{children ?? ORIGINE[origine]}</span>;
}

function Carte({ titre, etiquette, place, children }: { titre: string; etiquette?: ReactNode; place: string; children: ReactNode }) {
  return (
    <section className={`card et-carte ${place}`}>
      <div className="et-tete">
        <h3 className="ep-titre-carte">{titre}</h3>
        {etiquette}
      </div>
      {children}
    </section>
  );
}

function Choix<T extends string | number>({ nom, valeur, options, onChoix }: { nom: string; valeur: T; options: { v: T; texte: string }[]; onChoix: (v: T) => void }) {
  return (
    <div className="ep-choix">
      <span aria-hidden="true">{nom}</span>
      <div className="segmented" role="group" aria-label={nom} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <button key={o.v} type="button" className={o.v === valeur ? "seg seg-on" : "seg"} aria-pressed={o.v === valeur} onClick={() => onChoix(o.v)}>
            {o.texte}
          </button>
        ))}
      </div>
    </div>
  );
}

// --- Ce que le professionnel reçoit ---------------------------------------------------------------------------

const TSHIRT = RAYONS[0].type;
const pourcent = (n: number, total: number) => `${Math.round((100 * n) / total)} %`;
const exemple = (note: Grade) => EXEMPLE.find((e) => e.note === note) ?? EXEMPLE[0];
const alternativesDe = (note: Grade) => pourcent(exemple(note).alternatives, exemple(note).vues);

function PlaceDuVetement() {
  const [type, setType] = useState(TSHIRT);
  const [saisie, setSaisie] = useState("640");
  const rayon = RAYONS.find((r) => r.type === type) ?? RAYONS[0];
  const n = Number(saisie);
  const points = Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  return (
    <Carte titre="Où se placent mes vêtements ?" etiquette={<Etiquette origine="reel">Registre réel</Etiquette>} place="et-large">
      <p className="ep-texte">
        Chaque point représente 1 % des {nombre(rayon.vetements)} vêtements de ce type dans le registre officiel, comparés à poids égal ({rayon.masse} g). Plus un
        point est à gauche, plus le vêtement est léger pour la planète. Les t-shirts de Karim sont des exemples.
      </p>
      <div className="ep-commandes">
        <label className="ep-champ">
          Type de vêtement
          <select
            className="input"
            value={type}
            onChange={(e) => {
              const suivant = RAYONS.find((r) => r.type === e.target.value) ?? RAYONS[0];
              setType(suivant.type);
              setSaisie(String(suivant.points[34]));
            }}
          >
            {RAYONS.map((r) => (
              <option key={r.type}>{r.type}</option>
            ))}
          </select>
        </label>
        <label className="ep-champ">
          Coût de votre vêtement, en points à poids égal
          <input className="input" type="number" inputMode="numeric" min={1} step={10} value={saisie} onChange={(e) => setSaisie(e.target.value)} />
        </label>
      </div>
      <p className="ep-phrase" role="status">
        {points ? (
          <>
            À <b>{nombre(points)} points</b>, votre vêtement fait mieux que <b>{mieuxQue(rayon.points, points)} %</b> du rayon.
          </>
        ) : (
          "Entrez un coût en points pour situer votre vêtement."
        )}
      </p>
      <Place rayon={rayon} mien={points} reperes={type === TSHIRT ? EXEMPLE.map((e) => ({ points: e.points, nom: `Karim ${e.note}, ${nombre(e.points)}`, court: e.note })) : []} />
    </Carte>
  );
}

const LIGNES_EXEMPLE: LigneGestes[] = EXEMPLE.map((e) => ({ ...e, cle: e.note, sous: `${nombre(e.points)} points, ${nombre(e.vues)} vues` }));

function GestesReels({ rayons }: { rayons: Rayons | undefined }) {
  const [marque, setMarque] = useState("");
  const [type, setType] = useState("");
  if (!rayons) return <p className="et-vide">Les données réelles demandent la dernière version du serveur.</p>;
  const choisies = filtrer(rayons.lignes, marque, type);
  const vues = choisies.reduce((s, l) => s + l.vues, 0);
  const lignes = GRADES.flatMap((note): LigneGestes[] => {
    const l = choisies.filter((x) => x.note === note);
    const total = (f: (x: (typeof l)[number]) => number) => l.reduce((s, x) => s + f(x), 0);
    const n = total((x) => x.vues);
    return n >= SEUIL_AFFICHAGE
      ? [{ cle: note, note, nom: `Vêtements notés ${note}`, sous: compte(n, "vue", "vues"), vues: n, alternatives: total((x) => x.alternatives), detail: total((x) => x.detail) }]
      : [];
  });
  const liste = (nom: string, tous: string, champ: "marque" | "type", valeur: string, change: (v: string) => void) => (
    <label className="ep-champ">
      {nom}
      <select className="input" value={valeur} onChange={(e) => change(e.target.value)}>
        <option value="">{tous}</option>
        {valeurs(rayons.lignes, champ).map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      <div className="ep-commandes">
        {liste("Marque", "Toutes les marques", "marque", marque, setMarque)}
        {liste("Type de vêtement", "Tous les types", "type", type, setType)}
      </div>
      <p className="ep-phrase" role="status">
        <b>{compte(vues, "vue", "vues")}</b> avec l'accord du visiteur, sur {SEUIL_REPRESENTATIF} pour une étude fiable.
      </p>
      {lignes.length > 0 ? (
        <Gestes lignes={lignes} etiquette="Gestes des visiteurs selon la note, données réelles" />
      ) : (
        <p className="et-vide">Pas encore de pourcentage : il faut au moins {SEUIL_AFFICHAGE} vues pour une même note.</p>
      )}
    </>
  );
}

function GestesDevantLaNote({ rayons }: { rayons: Rayons | undefined }) {
  const [source, setSource] = useState<"exemple" | "reel">("exemple");
  const vues = EXEMPLE.reduce((s, e) => s + e.vues, 0);
  return (
    <Carte titre="Que font les acheteurs devant ma note ?" etiquette={<Etiquette origine={source === "exemple" ? "simule" : "reel"} />} place="et-large">
      <Choix
        nom="Chiffres affichés"
        valeur={source}
        options={[
          { v: "exemple", texte: "Exemple de Karim" },
          { v: "reel", texte: "Données réelles" },
        ]}
        onChoix={setSource}
      />
      {source === "exemple" ? (
        <>
          <p className="ep-texte">
            {nombre(vues)} fiches vues en 3 mois. Le trait fin montre la marge d'erreur : ±{margeErreur(exemple("D").vues)} points.
          </p>
          <Gestes lignes={LIGNES_EXEMPLE} etiquette="Gestes des acheteurs devant trois t-shirts, exemple simulé" />
        </>
      ) : (
        <GestesReels rayons={rayons} />
      )}
    </Carte>
  );
}

function Decisions() {
  return (
    <Carte titre="Ce que Karim peut décider" place="et-large">
      <ol className="ep-decisions">
        <li>
          <h4>Refaire d'abord le t-shirt noté D</h4>
          <p>
            {alternativesDe("D")} des acheteurs y regardent un autre vêtement, contre {alternativesDe("B")} pour le B.
          </p>
        </li>
        <li>
          <h4>Mettre le t-shirt noté B en avant</h4>
          <p>Avec une note B ou mieux, il peut aussi acheter un encart « Sponsorisé ».</p>
        </li>
        <li>
          <h4>Mesurer l'effet du changement</h4>
          <p>Une seconde étude, après la nouvelle matière, dit si les acheteurs restent.</p>
        </li>
      </ol>
      <p className="et-sous ep-limite">L'étude ne dit jamais le nom, l'âge, le sexe ou l'adresse des acheteurs, ni s'ils ont acheté le vêtement.</p>
    </Carte>
  );
}

// --- Faisabilité ----------------------------------------------------------------------------------------------

function MarquesPretes() {
  const [periode, setPeriode] = useState<Periode>("fin 2028");
  const [mois, setMois] = useState(3);
  const { scans } = PLAN[periode];
  const p = pretes(scans, mois, SEUIL_REPRESENTATIF);
  return (
    <Carte titre="Combien de marques auraient assez de vues ?" etiquette={<Etiquette origine="hypothese">Hypothèse du plan</Etiquette>} place="et-7">
      <div className="ep-commandes">
        <Choix nom="Audience" valeur={periode} options={(Object.keys(PLAN) as Periode[]).map((v) => ({ v, texte: v.replace("fin", "Fin") }))} onChoix={setPeriode} />
        <Choix nom="Durée de l'étude" valeur={mois} options={[1, 3, 6].map((v) => ({ v, texte: `${v} mois` }))} onChoix={setMois} />
      </div>
      <p className="ep-phrase" role="status">
        Avec <b>{nombre(scans)}</b> scans par mois, <b>{p.marques}</b> marques sur <b>{MARQUES.length}</b> ont assez de vues pour leur propre étude.
      </p>
      <Mailles scansParMois={scans} mois={mois} repere={SEUIL_REPRESENTATIF} prets={p.marques} />
      <p className="ep-cle">
        <span>
          <i className="ep-ok" aria-hidden="true" />
          assez de vues
        </span>
        <span>
          <i aria-hidden="true" />
          pas encore
        </span>
        <span>Une case = une marque du registre</span>
      </p>
      <p className="et-sous ep-limite">
        Un petit atelier achète plutôt l'étude de son rayon, par exemple tous les t-shirts : {p.types} types de vêtement sur {RAYONS.length} ont alors assez de vues.
        Calcul : les scans se répartissent comme les vêtements du registre français, qui ne compte pas toutes les marques vendues au Maroc.
      </p>
    </Carte>
  );
}

function OuEnSommesNous({ e }: { e: Etudes }) {
  const semaines = e.evolution.points.slice(-8);
  const max = Math.max(1, ...semaines.map((s) => s.visites));
  const [a, b] = [PLAN["fin 2028"].etudes, PLAN["fin 2029"].etudes];
  return (
    <Carte titre="Où en sommes-nous ?" etiquette={<Etiquette origine="reel">Réel, en direct</Etiquette>} place="et-5">
      <p className="viz-valeur ep-grand">{nombre(e.fiches_vues)}</p>
      <p className="ep-texte">
        {e.fiches_vues < 2 ? "fiche vue" : "fiches vues"} depuis le début, nos essais compris. Il en faut {SEUIL_REPRESENTATIF} pour un seul professionnel.
      </p>
      <div className="ep-jauge" role="img" aria-label={`${nombre(e.fiches_vues)} vues sur ${SEUIL_REPRESENTATIF}`}>
        <span style={{ width: `${Math.min(100, (100 * e.fiches_vues) / SEUIL_REPRESENTATIF)}%` }} />
      </div>
      <p className="et-sous ep-limite">Visites de l'appli par semaine, {nombre(e.visites)} au total</p>
      <ol className="ep-semaines" style={{ gridTemplateColumns: `repeat(${Math.max(1, semaines.length)}, minmax(0, 1fr))` }}>
        {semaines.map((s) => (
          <li key={s.debut}>
            <span className="et-sr">{libellePoint(s.debut, "semaine")} : </span>
            <b>{nombre(s.visites)}</b>
            <span className="ep-colonne" style={{ height: `${Math.round((56 * s.visites) / max)}px` }} aria-hidden="true" />
          </li>
        ))}
      </ol>
      <p className="ep-texte">
        Aujourd'hui, aucune étude n'est vendable. Notre plan en vend {a} en 2028, puis {b} en 2029 : {nombre(a * PRIX_ETUDE_DH)} DH, puis {nombre(b * PRIX_ETUDE_DH)} DH.
      </p>
    </Carte>
  );
}

const CONDITIONS: { nom: string; etat: "pret" | "faire" | "attente"; detail: string }[] = [
  { nom: "Compter les gestes sans compte", etat: "pret", detail: "L'appli compte les scans, les fiches vues et les alternatives regardées. Le numéro de visite est tiré au hasard et change à chaque fois." },
  { nom: "Demander l'accord de l'acheteur", etat: "pret", detail: "La question est posée à la première ouverture, avec le droit de refuser. L'appli Android ne la pose pas encore : ses vues n'entrent dans aucune étude." },
  { nom: "Ne sortir que des totaux", etat: "pret", detail: `Aucune ligne par personne, et aucun pourcentage sous ${SEUIL_AFFICHAGE} vues. Les visites anormales sont écartées.` },
  { nom: "Trier par marque et par type", etat: "pret", detail: "Chaque fiche vue est reliée au registre officiel : bouton « Données réelles » ci-dessus." },
  { nom: "Comparer au marché", etat: "pret", detail: `Notre base contient ${nombre(MARQUES.reduce((s, n) => s + n, 0))} vêtements du registre officiel français.` },
  { nom: "Déclarer la vente d'études à la CNDP", etat: "faire", detail: "Notre dossier, encore en brouillon, dit « pas de vente de données ». Il faut le modifier et le déposer avant la première vente." },
  { nom: "Avoir assez de vues", etat: "attente", detail: "Cela dépend du référencement et des vidéos, prévus dès 2027." },
];
const ETAT = { pret: "Prêt", faire: "À faire", attente: "En attente" } as const;

function Conditions() {
  return (
    <Carte titre="Ce qui est prêt, ce qui reste à faire" place="et-large">
      <ul className="ep-conditions">
        {CONDITIONS.map((c) => (
          <li key={c.nom}>
            <span className="ep-condition">{c.nom}</span>
            <span className={`ep-etat ep-${c.etat}`}>{ETAT[c.etat]}</span>
            <span className="ep-detail">{c.detail}</span>
          </li>
        ))}
      </ul>
    </Carte>
  );
}

export default function EtudeProScreen() {
  const [code, setCode] = useState<string | null>(savedCode);
  const [data, setData] = useState<Etudes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => savedCode() !== null);
  const demande = useRef(0);
  const { ecran, scene, astuce, basculer } = usePresentation();

  const load = useCallback(async (c: string, remember?: boolean) => {
    const id = ++demande.current;
    setLoading(true);
    setError(null);
    try {
      const r = await teamEtudes(c, 0, false);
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
      setError(e instanceof Error ? e.message : "Erreur inattendue : réessayez.");
    } finally {
      if (id === demande.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const c = savedCode();
    if (c) void load(c);
  }, [load]);

  function logout() {
    rememberCode(null);
    setCode(null);
    setData(null);
  }

  return (
    <div ref={ecran} className={`screen screen-wide${code && (data || loading) ? " et-nuit" : ""}${scene ? " et-scene" : ""}`}>
      <Header title="Équipe VeriTrace" backTo="/" backLabel="Retour à l'accueil" />
      <main className="content etudes etude-pro">
        {!code || !data ? (
          loading ? (
            <p className="muted">Chargement…</p>
          ) : (
            <TeamLogin onCode={(c, remember) => void load(c, remember)} error={error} />
          )
        ) : (
          <>
            <div className="et-titre">
              <h2>L'étude anonyme, vue par un professionnel</h2>
              {astuce && <p className="et-astuce">Touche F11 : masquer la barre du navigateur</p>}
              <button type="button" className="btn btn-accent et-presenter" onClick={basculer}>
                {scene ? "Quitter la présentation" : "Présenter en plein écran"}
              </button>
            </div>
            <div className="team-top">
              <TeamTabs current="etude-pro" />
              <p className="ep-prive">Page privée : visible seulement avec le code de l'équipe.</p>
              <div className="team-actions">
                <button type="button" className="btn btn-text" onClick={logout}>
                  Se déconnecter
                </button>
              </div>
            </div>

            <div className="et-grille">
              <section className="card et-carte et-large ep-intro" aria-label="Le principe">
                <p className="ep-chapo">
                  Karim fabrique des t-shirts à Tanger. Pour <b>{nombre(PRIX_ETUDE_DH)} DH</b>, il apprend où se placent ses vêtements et ce que font les acheteurs
                  devant leur note. Il ne sait jamais qui ils sont.
                </p>
                <ol className="ep-flux">
                  <li>
                    <h3>L'acheteur scanne</h3>
                    <p>Il accepte ou refuse d'être compté à la première ouverture. Il ne crée pas de compte.</p>
                  </li>
                  <li>
                    <h3>L'appli compte</h3>
                    <p>Elle garde le vêtement, la note et le geste. Aucun nom, aucun e-mail.</p>
                  </li>
                  <li>
                    <h3>Le professionnel lit des totaux</h3>
                    <p>Il reçoit des pourcentages, avec leur marge d'erreur. Jamais une ligne par personne.</p>
                  </li>
                </ol>
                <ul className="ep-legende" aria-label="Origine des chiffres">
                  <li>
                    <Etiquette origine="reel" /> mesuré
                  </li>
                  <li>
                    <Etiquette origine="simule" /> exemple inventé, pour montrer la forme
                  </li>
                  <li>
                    <Etiquette origine="hypothese" /> chiffre de notre plan
                  </li>
                </ul>
              </section>

              <h2 className="ep-partie et-large">Ce que Karim reçoit</h2>
              <PlaceDuVetement />
              <GestesDevantLaNote rayons={data.rayons_accord} />
              <Decisions />

              <h2 className="ep-partie et-large">Est-ce faisable ?</h2>
              <MarquesPretes />
              <OuEnSommesNous e={data} />
              <Conditions />
            </div>
            <p className="muted-xs">Chiffres réels lus à l'instant ({dateHeure(data.genere_le)}). Registre officiel : déclarations jusqu'au 1er décembre 2026.</p>
          </>
        )}
      </main>
    </div>
  );
}
