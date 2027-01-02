import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { openBackCamera } from "../lib/camera";
import { track } from "../lib/track";
import type { Product } from "../lib/types";
import { fetchAlternatives } from "../lib/api";
import { garder, gardee, type Allure, type Page } from "../magasin/allure";
import { PanneauAllure } from "../magasin/PanneauAllure";
import { Conteur } from "./conteur";
import { charger } from "./comprendre";
import { demanderCapteurs, mesurerLumiere, suivre } from "./capteurs";
import { Dialogue, REPOS, sujets } from "./dialogue";
import { BIENVENUE, choisirMieux, colonnes, direColonne, expliquer, type Moment, type Phrase, type Scene } from "./explication";
import "./guide.css";
import { Questions } from "./Questions";
import { PETITS, reponses, type Petit, type Sujet } from "./savoir";
import type { SceneGuide } from "./scene";

type Etape = "charge" | "accueil" | "sol" | "visite" | "erreur";
const NOMS: Record<Scene, string> = { note: "La note", climat: "Le climat", etapes: "Les étapes", mieux: "Mieux" };
/** pendant que le son arrive */
const PATIENCE = "Un instant…";

/** Safari demande la permission d'utiliser les capteurs ; ailleurs, aucune question. */
const IPHONE = /iPhone|iPad/.test(navigator.userAgent);

/**
 * Le guide en réalité augmentée : il apparaît dans la pièce, à taille réelle, et explique la note du vêtement. En français
 * seulement ; les autres langues gardent le panneau 3D (ArPanel). L'image de la caméra ne quitte pas le téléphone.
 */
export default function GuideRA({ product, onClose, onPanneau }: { product: Product; onClose: () => void; onPanneau: () => void }) {
  const page = useRef<HTMLDivElement>(null);
  const toile = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  const guide = useRef<SceneGuide | null>(null);
  const voix = useRef<Conteur | null>(null);
  const moments = useRef<Moment[]>([]);
  const mieux = useRef<Product | null>(null);
  const arrets = useRef<(() => void)[]>([]);
  const suite = useRef(0);
  const [etape, setEtape] = useState<Etape>("charge");
  const [scene, setScene] = useState<Scene | null>(null);
  const [parties, setParties] = useState<Scene[]>([]);
  const [bulle, setBulle] = useState("");
  const [muette, setMuette] = useState(false);
  const [filme, setFilme] = useState(false);
  const [cote, setCote] = useState<"gauche" | "droite" | null>(null);
  const [avis, setAvis] = useState<string | null>(null);
  const [xr, setXr] = useState(false);
  /** WebXR est ouvert : le téléphone montre la pièce lui-même */
  const [ancre, setAncre] = useState(false);
  /** homme ou femme, visage, tenue : gardé sur ce téléphone, comme au magasin */
  const [allure, setAllure] = useState<Allure>(gardee);
  const [miroir, setMiroir] = useState<Page | null>(null);
  const [souci, setSouci] = useState<string | null>(null);
  const panneau = useRef<Page | null>(null);
  /** on lui pose des questions ; fermé, il parle du vêtement */
  const [questions, setQuestions] = useState(false);
  const [dialogue, setDialogue] = useState(REPOS);
  const [parle, setParle] = useState(false);
  /** le son de la réponse n'est pas arrivé */
  const [sansSon, setSansSon] = useState(false);
  const oreille = useRef<Dialogue | null>(null);
  /** la partie où l'on était avant de poser des questions */
  const avant = useRef<Scene>("note");
  /** les dernières phrases dites : « répétez » */
  const dernieres = useRef<Phrase[]>([]);
  /** il attend le son de ce qu'il va dire ; autre chose commence : il n'attend plus */
  const attente = useRef<object | null>(null);
  const choisir = useRef<HTMLButtonElement>(null);
  const fermer = useRef(onClose);
  fermer.current = onClose;

  /** Dit ces phrases l'une après l'autre, puis `fini`. */
  const dire = useCallback((phrases: Phrase[], fini: () => void = () => undefined) => {
    const [v, g] = [voix.current, guide.current];
    if (!v || !g) return;
    window.clearTimeout(suite.current);
    attente.current = null;
    v.taire();
    dernieres.current = phrases;
    phrases.forEach((p, i) =>
      v.dire(
        p,
        () => {
          setBulle(p.texte);
          g.parler(true, p.geste);
          g.viser(p.vise);
        },
        i === phrases.length - 1 ? fini : undefined,
      ),
    );
  }, []);

  /** Télécharge d'avance tout ce qu'il ou elle dira de ce vêtement, et ce qui se dit si l'on touche l'écran. */
  const preparerVoix = useCallback(
    (v: Conteur, sexe: string) => {
      const c = colonnes(product);
      v.visite = v.preparer([BIENVENUE, ...expliquer(product, mieux.current, sexe).flatMap((m) => m.phrases), ...c.map((x) => direColonne(x, c))]);
    },
    [product],
  );

  /** Ouvre une partie ; tout s'enchaîne, sauf si l'on a choisi soi-même. */
  const ouvrir = useCallback(
    (s: Scene, enchaine: boolean, seul = false) => {
      const g = guide.current;
      const m = moments.current.find((x) => x.scene === s);
      if (!g || !m) return;
      const rang = (x: string | null) => moments.current.findIndex((y) => y.scene === x);
      const sens = rang(s) < rang(g.scene) ? -1 : 1;
      setScene(s);
      g.montrer(s, product, mieux.current, sens, seul);
      const apres = moments.current[moments.current.indexOf(m) + 1];
      dire(m.phrases, () => {
        if (enchaine && apres) suite.current = window.setTimeout(() => ouvrir(apres.scene, true), 900);
      });
    },
    [dire, product],
  );

  /** Ce qu'il répond est enregistré aussi. On attend le son : jamais une autre voix au milieu de la conversation. */
  const direBientot = useCallback(
    async (phrases: Phrase[]) => {
      const v = voix.current;
      if (!v) return;
      window.clearTimeout(suite.current);
      v.taire();
      setSansSon(false);
      const jeton = (attente.current = {});
      const patience = window.setTimeout(() => attente.current === jeton && setBulle(PATIENCE), 500);
      await Promise.race([v.preparer(phrases, true), new Promise((ok) => window.setTimeout(ok, 12_000))]);
      window.clearTimeout(patience);
      if (attente.current === jeton) dire(phrases);
    },
    [dire],
  );
  const discuter = useCallback(() => {
    if (oreille.current) return oreille.current;
    const d = new Dialogue(
      {
        sujet: (s: Sujet) => {
          const g = guide.current;
          if (!g) return;
          setScene(null);
          g.montrer({ titre: s.theme, grand: s.ecran[0], legende: s.ecran[1] }, product, mieux.current);
          // ce qu'on lui demandera sans doute après
          void direBientot(s.phrases).then(() => voix.current?.avancer(sujets(s.suite).flatMap((x) => x.phrases)));
        },
        petit: (p: Petit) => void direBientot([PETITS[p === "doute" && gardee().sexe === "femme" ? "douteElle" : p]]),
        scene: (s) => {
          if (!moments.current.some((m) => m.scene === s)) return false;
          ouvrir(s, false);
          return true;
        },
        taire: () => {
          attente.current = null;
          window.clearTimeout(suite.current);
          voix.current?.taire();
        },
        encore: () => void direBientot(dernieres.current),
      },
      setDialogue,
    );
    d.onMicro = (ouvert) => voix.current?.micro(ouvert);
    return (oreille.current = d);
  }, [direBientot, ouvrir, product]);

  useEffect(() => {
    let fini = false;
    track("ar3d_view", { ean: product.ean, grade: product.global_grade });
    titre.current?.focus();
    void (async () => {
      try {
        const [{ SceneGuide: Classe }, liste] = await Promise.all([import("./scene"), fetchAlternatives(product.ean).catch(() => [])]);
        if (fini || !toile.current) return;
        mieux.current = choisirMieux(product, liste);
        moments.current = expliquer(product, mieux.current, gardee().sexe);
        setParties(moments.current.map((m) => m.scene));
        const sait = await Classe.saitXR();
        const g = await Classe.ouvrir(toile.current, gardee());
        if (fini) return g.fermer();
        setXr(sait);
        guide.current = g;
        (window as unknown as { __guide?: SceneGuide }).__guide = g;
        const v = new Conteur();
        v.sexe = gardee().sexe;
        v.onParle = (oui) => {
          setParle(oui);
          oreille.current?.parle(oui);
          if (!oui) g.parler(false);
        };
        v.onPhrase = (t, duree, suivi) => g.levres(t, duree, suivi);
        v.onMot = (c) => g.mot(c);
        v.onManque = () => setSansSon(true);
        voix.current = v;
        preparerVoix(v, gardee().sexe);
        g.onColonne = (c) => dire([direColonne(c, colonnes(product))]);
        g.onLettre = () => {
          const lettre = moments.current[0].phrases.find((p) => p.vise === "lettre");
          if (lettre) dire([lettre]);
        };
        g.onCote = setCote;
        await g.preparer(moments.current.map((m) => m.scene), product, mieux.current);
        if (fini) return;
        g.attendre();
        g.tourne(true);
        setEtape("accueil");
      } catch (e) {
        console.warn("Guide indisponible", e);
        if (!fini) setEtape("erreur");
      }
    })();
    const taille = () => guide.current?.taille();
    window.addEventListener("resize", taille);
    const touche = (e: KeyboardEvent) => e.key === "Escape" && (panneau.current ? setMiroir(null) : fermer.current());
    window.addEventListener("keydown", touche);
    // l'écran se verrouille ou on change d'application : il se tait
    const cache = () => document.hidden && voix.current?.taire();
    document.addEventListener("visibilitychange", cache);
    return () => {
      fini = true;
      window.removeEventListener("resize", taille);
      window.removeEventListener("keydown", touche);
      document.removeEventListener("visibilitychange", cache);
      window.clearTimeout(suite.current);
      arrets.current.forEach((f) => f());
      arrets.current = [];
      oreille.current?.fermer();
      oreille.current = null;
      voix.current?.fermer();
      guide.current?.fermer();
      guide.current = null;
    };
  }, [product, dire, preparerVoix]);

  const changer = (a: Allure) => {
    setAllure(a);
    garder(a);
    setSouci(null);
    if (voix.current && a.sexe !== allure.sexe) {
      voix.current.sexe = a.sexe;
      preparerVoix(voix.current, a.sexe);
    }
    guide.current?.habiller(a).catch(() => setSouci("Ce choix n'a pas pu se télécharger. Vérifiez la connexion, puis choisissez-le de nouveau."));
  };
  // le panneau est ouvert : la caméra montre le guide dans la place qu'il laisse
  useLayoutEffect(() => {
    const cadrer = () => {
      const p = page.current?.querySelector<HTMLElement>(".magasin-allure");
      const large = !!p && p.offsetWidth < page.current!.clientWidth * 0.8;
      guide.current?.mirer(miroir, p ? (large ? { x: p.offsetWidth + 18, y: 0 } : { x: 0, y: p.offsetHeight }) : undefined);
    };
    const ouvert = panneau.current;
    panneau.current = miroir;
    if (etape !== "accueil") return;
    cadrer();
    // le panneau se ferme : on revient au bouton qui l'a ouvert
    if (ouvert && !miroir) choisir.current?.focus();
    if (!miroir) return;
    window.addEventListener("resize", cadrer);
    return () => window.removeEventListener("resize", cadrer);
  }, [miroir, etape]);

  const commencer = (g: SceneGuide) => {
    // « elle m'arrive au menton » : cela dépend de qui le dit
    moments.current = expliquer(product, mieux.current, allure.sexe);
    setEtape("visite");
    setBulle("");
    g.onArrive = () => {
      g.onArrive = () => undefined;
      const v = voix.current;
      if (!v) return;
      const jeton = (attente.current = {});
      const patience = window.setTimeout(() => attente.current === jeton && setBulle(PATIENCE), 500);
      // la voix se choisit maintenant, pour toute la visite : un réseau lent ne doit pas donner celle du téléphone
      void Promise.race([v.visite, new Promise((ok) => window.setTimeout(ok, 8000))]).then(() => {
        window.clearTimeout(patience);
        if (attente.current !== jeton) return;
        dire([BIENVENUE], () => (suite.current = window.setTimeout(() => ouvrir("note", true), 250)));
        // les premières questions, pendant qu'il parle du vêtement
        void v.avancer([...Object.values(PETITS), ...REPOS.idees.flatMap((s) => s.phrases)]);
      });
    };
    g.entrer();
  };

  /** Pendant l'appui : la voix, les capteurs et la caméra doivent être demandés tout de suite. */
  const demarrer = async (avecCamera: boolean) => {
    const [g, v] = [guide.current, voix.current];
    if (!g || !v) return;
    v.reveiller();
    setAvis(null);
    track("ar3d_place", { ean: product.ean, grade: product.global_grade });
    if (avecCamera && xr && page.current) {
      try {
        g.onSol = (trouve) => {
          if (!trouve) return setEtape("sol");
          commencer(g);
        };
        // la session finie, l'écran de la pièce disparaît : on revient à la fiche
        g.onFinXR = () => fermer.current();
        g.cacher();
        setAncre(true);
        await g.ouvrirXR(page.current);
        setFilme(true);
        return;
      } catch (e) {
        console.warn("Réalité augmentée ancrée indisponible, caméra simple", e);
        setXr(false);
        setAncre(false);
      }
    }
    if (avecCamera) {
      const capteurs = demanderCapteurs();
      // pour le fond de l'image, c'est assez fin ; plus, et le téléphone ralentit
      const flux = openBackCamera({ width: 1280, height: 720 });
      await capteurs;
      try {
        const s = await flux;
        if (!guide.current || !video.current) return s.getTracks().forEach((t) => t.stop());
        const e = video.current;
        e.srcObject = s;
        arrets.current.push(() => s.getTracks().forEach((t) => t.stop()));
        await e.play();
        const taille = () => g.filmer(e.videoWidth ? { l: e.videoWidth, h: e.videoHeight } : null);
        e.addEventListener("resize", taille);
        taille();
        arrets.current.push(mesurerLumiere(e, (c, t) => g.eclairer(c, t)));
        setFilme(true);
      } catch {
        setAvis("La caméra n'est pas disponible : le guide vous explique quand même, sans la pièce.");
      }
      // le premier angle arrive tout de suite, ou jamais : il doit entrer du bon côté
      await new Promise<void>((ok) => {
        arrets.current.push(suivre((q) => (g.orienter(q), ok())));
        window.setTimeout(ok, 400);
      });
    }
    if (guide.current) commencer(g);
  };

  /** le doigt posé sur l'image ; `tient` : il a pris la page de l'écran ou un vêtement */
  const glisse = useRef<{ x: number; y: number; loin: boolean; tient: boolean; t: number } | null>(null);
  const placeDe = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2] as const;
  };

  const son = () => {
    const v = voix.current;
    if (!v) return;
    v.muette = !muette;
    setMuette(!muette);
    // la phrase en cours reprend, avec ou sans voix
    if (scene) ouvrir(scene, false);
  };
  const suivante = scene && parties[parties.indexOf(scene) + 1];
  const questionner = () => {
    discuter();
    if (scene) avant.current = scene;
    // la visite n'avance plus toute seule
    window.clearTimeout(suite.current);
    attente.current = null;
    voix.current?.taire();
    setBulle("");
    setSansSon(false);
    // toutes ses réponses arrivent doucement, sauf si l'on économise ses données
    if (!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData) void voix.current?.avancer([...REPOS.idees.flatMap((s) => s.phrases), ...reponses(allure.sexe)]);
    setDialogue(REPOS);
    setQuestions(true);
    void charger();
    void voix.current?.preparer(Object.values(PETITS));
    void direBientot([PETITS.ecoute]);
  };
  const reprendre = () => {
    oreille.current?.fermer();
    attente.current = null;
    setQuestions(false);
    ouvrir(scene ?? avant.current, false);
  };

  return (
    <div className="guide-ra" ref={page} role="dialog" aria-modal="true" aria-labelledby="guide-titre" data-etape={etape} data-filme={filme || undefined} data-xr={ancre || undefined}>
      <video ref={video} className="guide-video" playsInline muted aria-hidden="true" />
      <canvas
        ref={toile}
        className="guide-toile"
        aria-hidden="true"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const tient = etape === "visite" && !!guide.current?.saisir(...placeDe(e));
          glisse.current = { x: e.clientX, y: e.clientY, loin: false, tient, t: e.timeStamp };
        }}
        onPointerMove={(e) => {
          const q = glisse.current;
          if (!q || etape !== "visite") return;
          const [dx, dy] = [e.clientX - q.x, e.clientY - q.y];
          if (!q.loin && Math.hypot(dx, dy) < 9) return;
          if (q.tient) guide.current?.glisser(dx / e.currentTarget.clientWidth, (e.timeStamp - q.t) / 1000);
          else guide.current?.tourner(dx / e.currentTarget.clientWidth, dy / e.currentTarget.clientHeight);
          glisse.current = { ...q, x: e.clientX, y: e.clientY, loin: true, t: e.timeStamp };
        }}
        onPointerUp={(e) => {
          const q = glisse.current;
          glisse.current = null;
          const sens = guide.current?.lacher() ?? 0;
          if (!q || etape !== "visite") return;
          if (!q.loin) return void guide.current?.toucher(...placeDe(e));
          const voisine = scene && parties[parties.indexOf(scene) + sens];
          if (sens && voisine) ouvrir(voisine, false, true);
        }}
        onPointerCancel={() => {
          glisse.current = null;
          guide.current?.lacher();
        }}
      />

      <div className="guide-haut">
        <button type="button" onClick={onClose}>
          Fermer
        </button>
        {etape === "visite" && (
          <span>
            <button type="button" aria-pressed={muette} onClick={son}>
              {muette ? "Remettre le son" : "Couper le son"}
            </button>
            {filme && (
              <button type="button" onClick={() => guide.current?.recentrer()}>
                Devant moi
              </button>
            )}
          </span>
        )}
      </div>

      {cote && etape === "visite" && (
        <p className="guide-cote" data-cote={cote}>
          Le guide est à {cote}
        </p>
      )}

      {miroir && etape === "accueil" && <PanneauAllure titre="Votre guide" allure={allure} page={miroir} changer={changer} tourner={setMiroir} fermer={() => setMiroir(null)} erreur={souci} />}

      {etape !== "visite" && !miroir && (
        <section className="guide-accueil">
          <h2 id="guide-titre" ref={titre} tabIndex={-1}>
            {etape === "sol" ? "Cherchez le sol" : "Votre guide vous explique la note"}
          </h2>
          {etape === "charge" && <p role="status">Votre guide arrive…</p>}
          {etape === "erreur" && <p role="alert">Le guide n'a pas pu s'ouvrir sur ce téléphone. Le panneau 3D montre les mêmes chiffres.</p>}
          {etape === "sol" && <p role="status">Visez le sol devant vous et bougez doucement le téléphone. Le guide viendra s'y poser.</p>}
          {etape === "accueil" && <p>Votre guide apparaît dans la pièce, à taille réelle, et vous explique l'impact de ce vêtement. Vous pouvez aussi lui poser vos questions. Faites deux pas de recul. L'image de la caméra reste sur votre téléphone.{IPHONE && " Votre iPhone va demander deux autorisations : les mouvements, puis la caméra."}</p>}
          {etape === "accueil" && (
            <>
              <button type="button" className="guide-oui" onClick={() => void demarrer(true)}>
                Ouvrir la caméra
              </button>
              <button type="button" className="guide-non" ref={choisir} onClick={() => setMiroir("visage")}>
                Choisir votre guide
              </button>
            </>
          )}
          {(etape === "accueil" || etape === "erreur") && (
            <div className="guide-liens">
              {etape === "accueil" && (
                <button type="button" className="guide-lien" onClick={() => void demarrer(false)}>
                  Continuer sans caméra
                </button>
              )}
              <button type="button" className="guide-lien" onClick={onPanneau}>
                Voir le panneau 3D
              </button>
            </div>
          )}
        </section>
      )}

      {etape === "visite" && (
        <div className="guide-bas">
          {avis && (
            <p className="guide-avis" role="status">
              {avis}
            </p>
          )}
          {bulle && (
            <div className="guide-bulle" role="status">
              {questions && dialogue.toi && <p className="guide-toi">{dialogue.toi[0].toUpperCase() + dialogue.toi.slice(1)}</p>}
              <p>{bulle}</p>
              {questions && dialogue.source && <p className="guide-source">Source : {dialogue.source}</p>}
            </div>
          )}
          {questions && sansSon && (
            <p className="guide-avis" role="status">
              Le son de cette réponse n'arrive pas : vous pouvez la lire.
            </p>
          )}
          {questions && <Questions etat={dialogue} parle={parle} elle={allure.sexe === "femme"} demander={(t) => void discuter().demander([t])} toucher={(s) => discuter().repondre(s)} micro={() => (voix.current?.reveiller(), discuter().micro())} fermer={reprendre} />}
          {!questions && <div className="guide-parties" role="group" aria-label="Ce que le guide explique">
            {parties.map((s) => (
              <button key={s} type="button" aria-pressed={s === scene} data-suivante={s === suivante || undefined} onClick={() => ouvrir(s, false)}>
                {NOMS[s]}
              </button>
            ))}
          </div>}
          {!questions && (
            <button type="button" className="guide-demander" onClick={questionner}>
              Poser une question
            </button>
          )}
          {scene === "etapes" && (
            // les colonnes sont dessinées dans la scène : voici les mêmes pour le clavier et les lecteurs d'écran
            <div className="guide-cache" role="group" aria-label="Les étapes">
              {colonnes(product).map((c, _, liste) => (
                <button
                  key={c.court}
                  type="button"
                  onClick={() => dire([direColonne(c, liste)])}
                >
                  {c.court} : {c.part} %
                </button>
              ))}
            </div>
          )}
          {scene && <p className="guide-mention">{scene === "note" || scene === "mieux" ? "Vêtement en photo d'illustration" : scene === "climat" ? "Équivalent CO₂. Volume du gaz pur à 15 °C" : "Parts du coût environnemental"}</p>}
        </div>
      )}
    </div>
  );
}
