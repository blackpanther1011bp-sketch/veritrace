import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { GradeBadge, GradeScale } from "../components/Grade";
import { Logo } from "../components/Icons";
import { fetchProduct } from "../lib/api";
import { gain } from "../lib/gain";
import { navigate } from "../lib/router";
import { reloadForNewVersion, versionDepassee } from "../lib/version";
import { adapter, garder, gardee, type Allure, type Page } from "../magasin/allure";
import type { Article } from "../magasin/articles";
import { SILENCE, type Conversation, type EtatParole } from "../magasin/conversation";
import type { Etat, Magasin, Main } from "../magasin/monde";
import { PanneauAllure } from "../magasin/PanneauAllure";
import { PLAN } from "../magasin/plan";
import { saitEcouter } from "../magasin/voix";
import "../magasin/magasin.css";

// Le magasin VeriTrace (#/magasin), essai : un avatar se promène dans un grand magasin en 3D ; devant un vêtement, l'étiquette
// s'ouvre avec la vraie note ; il en décroche un dans chaque main pour les comparer. On le guide au clavier, au doigt, en
// écrivant ou à la voix, et il répond. Page d'essai, en français, sans lien depuis l'application. Aucune caméra.

const doigt = window.matchMedia("(pointer: coarse)").matches;
/** à faire après un rechargement : entrer dans le magasin */
const SUITE = "veritrace-magasin-entrer";
/** Recharge la page pour prendre la nouvelle version, puis rentre dans le magasin ; false si c'est déjà fait. */
function reprendre(): boolean {
  try {
    sessionStorage.setItem(SUITE, "1");
  } catch {
    return false;
  }
  if (reloadForNewVersion()) return true;
  sessionStorage.removeItem(SUITE);
  return false;
}
function aReprendre(): boolean {
  try {
    const oui = sessionStorage.getItem(SUITE) === "1";
    sessionStorage.removeItem(SUITE);
    return oui;
  } catch {
    return false;
  }
}
type Etape = "accueil" | "charge" | "ouvert";
// page en français seulement : 1 340 et non 1,340, quelle que soit la langue de l'application
const nombre = (n: number) => Math.round(n).toLocaleString("fr-FR");
/** ni « T-shirt » ni « VeriTrace ! » coupés en bout de ligne */
const insecable = (t: string) => t.replaceAll("T-shirt", "T\u2011shirt").replace(/ ([!?:;%])/g, "\u00a0$1").replace(/(\d) (?=kg|points|%)/g, "$1\u00a0");
const avecLe = (a: Article) => `${/^(Chemise|Robe|Veste)$/.test(a.category) ? "la" : "le"} ${a.category.toLowerCase()} ${a.marque}`;
const RIEN: Etat = { proche: null, mains: { D: null, G: null }, rayon: null, marche: false, occupe: false };
const MARCHE: Record<string, [number, number]> = {
  ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  // la place des touches, pas leur lettre : ZQSD sur un clavier français, WASD sur un clavier anglais
  KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0],
};

function Etiquette({ a, poser, prendre, plein }: { a: Article; poser: (e: HTMLDivElement | null) => void; prendre: () => void; plein: boolean }) {
  return (
    <div className="magasin-etiquette" ref={poser}>
      <GradeBadge grade={a.grade} size={58} round />
      <div>
        <p className="magasin-marque">{a.marque}</p>
        <p className="magasin-type">{a.category}</p>
        <p className="magasin-points">{nombre(a.eco_cost)} points</p>
      </div>
      <GradeScale grade={a.grade} />
      <button type="button" className="magasin-prendre" onClick={prendre} disabled={plein}>
        {plein ? "Tes deux mains sont prises" : "Prendre"}
        {!plein && !doigt && <kbd>E</kbd>}
      </button>
      <button type="button" className="magasin-fiche" onClick={() => navigate(`/p/${a.ean}`)}>
        Voir sa fiche
      </button>
    </div>
  );
}

function EnMain({ a, cote, poser }: { a: Article; cote: Main; poser: () => void }) {
  return (
    <div className="magasin-main">
      <GradeBadge grade={a.grade} size={40} round />
      <span>
        <strong>{a.marque}</strong>
        {a.category} · {nombre(a.eco_cost)} points
      </span>
      <button type="button" onClick={poser} aria-label={`Reposer ${a.category} ${a.marque} (main ${cote === "D" ? "droite" : "gauche"})`}>
        Reposer
      </button>
    </div>
  );
}

function Comparaison({ x, y }: { x: Article; y: Article }) {
  if (x.category !== y.category) return <p className="magasin-gain magasin-gain-non">Prends deux vêtements du même rayon pour les comparer.</p>;
  const [mieux, moins] = [x, y].sort((a, b) => a.eco_cost - b.eco_cost);
  const g = gain(moins, mieux);
  if (!g) return <p className="magasin-gain magasin-gain-non">Ces deux vêtements ont presque le même impact.</p>;
  return (
    <div className="magasin-gain" role="status">
      <strong>{g.pourcent} % d'impact en moins</strong>
      <span>
        avec {avecLe(mieux)}
        {g.kg !== null && `, soit environ ${nombre(g.kg)} kg de CO₂e`}
      </span>
    </div>
  );
}

/** Ce qu'on peut lui dire maintenant. */
function idees(p: EtatParole, tenus: number): string[] {
  if (p.lecon) return [];
  if (p.question) return ["Oui, vas-y", "Non merci"];
  if (tenus === 2) return ["Lequel est le mieux ?", "Pourquoi cette note ?", "Repose tout"];
  if (tenus === 1) return ["Compare avec le moins bon", "Pourquoi cette note ?", "Raccroche-le"];
  return ["Emmène-moi aux jeans", "Décroche le T-shirt le mieux noté", "Que sais-tu faire ?"];
}

function Discussion({ parole, tenus, demander, micro, lecon }: { parole: EtatParole; tenus: number; demander: (t: string) => void; micro: () => void; lecon: (oui: boolean) => void }) {
  const attend = parole.ecoute && !parole.pret;
  const [texte, setTexte] = useState("");
  const envoyer = (e: FormEvent) => {
    e.preventDefault();
    if (texte.trim()) demander(texte.trim());
    setTexte("");
  };
  return (
    <div className="magasin-discussion">
      {parole.erreur && (
        <p className="magasin-souci" role="alert">
          {parole.erreur}
        </p>
      )}
      <div className="magasin-idees">
        {parole.lecon && (
          <button type="button" onClick={() => lecon(false)}>
            Arrêter la leçon
          </button>
        )}
        {idees(parole, tenus).map((t) => (
          <button key={t} type="button" onClick={() => demander(t)}>
            {t}
          </button>
        ))}
      </div>
      <form onSubmit={envoyer}>
        {saitEcouter() && (
          <button type="button" className="magasin-micro" aria-pressed={parole.ecoute} data-attend={attend || undefined} onClick={micro}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M12 14.5a3.2 3.2 0 0 0 3.2-3.2V6.2a3.2 3.2 0 0 0-6.4 0v5.1a3.2 3.2 0 0 0 3.2 3.2Zm6-3.4a6 6 0 0 1-12 0M12 17.2V21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            {!parole.ecoute ? "Parler" : parole.pret ? "Je t'écoute" : parole.parle ? "Le couper" : "Un instant…"}
          </button>
        )}
        <input
          value={parole.entendu || texte}
          onChange={(e) => setTexte(e.target.value)}
          placeholder={parole.pret ? "Parle, il t'entend…" : attend ? "Attends qu'il ait fini" : "Dis-lui quoi faire, ou pose une question"}
          aria-label="Ce que tu veux dire au guide"
          enterKeyHint="send"
          maxLength={160}
        />
        <button type="submit">Envoyer</button>
      </form>
      {parole.ecoute && (
        <p className="magasin-vie-privee">
          {parole.surPlace ? "Ta voix est transcrite sur cet appareil : rien ne part." : "Ta voix est transcrite par le service vocal de ton navigateur. VeriTrace n'enregistre rien."}
          {!parole.lecon && (
            <button type="button" onClick={() => lecon(true)}>
              Il te comprend mal ? Apprends-lui ta voix
            </button>
          )}
        </p>
      )}
    </div>
  );
}

export default function MagasinScreen() {
  const page = useRef<HTMLDivElement>(null);
  const toile = useRef<HTMLCanvasElement>(null);
  const magasin = useRef<Magasin | null>(null);
  const carte = useRef<HTMLDivElement | null>(null);
  const arret = useRef<() => void>(() => undefined);
  const [etape, setEtape] = useState<Etape>("accueil");
  const [part, setPart] = useState(0);
  const [visite, setVisite] = useState(0);
  const [erreur, setErreur] = useState<string | null>(null);
  const [etat, setEtat] = useState<Etat>(RIEN);
  const bulle = useRef<HTMLDivElement>(null);
  const conversation = useRef<Conversation | null>(null);
  const [parole, setParole] = useState<EtatParole>(SILENCE);
  const [son, setSon] = useState(true);
  const [epure, setEpure] = useState(false);
  const [, relire] = useState(0);
  const lus = useRef(new Set<string>());
  const [allure, setAllure] = useState<Allure>(gardee);
  const [miroir, setMiroir] = useState<Page | null>(null);
  const [souci, setSouci] = useState<string | null>(null);
  const changer = useRef<(a: Allure) => void>(() => undefined);


  const entrer = useCallback(async () => {
    setErreur(null);
    setPart(0);
    setEtape("charge");
    let fini = false;
    const aFermer: (() => void)[] = [() => (fini = true)];
    arret.current = () => aFermer.splice(0).forEach((f) => f());
    // page restée ouverte pendant une mise à jour : on prend la nouvelle version, puis on entre
    if ((await versionDepassee()) && reprendre()) return;
    if (fini) return;
    try {
      const [{ Magasin }, { Conversation }] = await Promise.all([import("../magasin/monde"), import("../magasin/conversation")]);
      const t = toile.current!;
      const m = await Magasin.ouvrir(t, gardee(), (p) => !fini && setPart(p));
      aFermer.push(() => m.fermer());
      if (fini) return m.fermer();
      magasin.current = m;
      m.onEtat = setEtat;
      const c = new Conversation(m, setParole);
      conversation.current = c;
      c.voix.sexe = gardee().sexe;
      c.onAllure = ({ page, change }) => {
        setMiroir(page);
        if (Object.keys(change).length) changer.current({ ...gardee(), ...adapter(change, gardee()) });
      };
      aFermer.push(() => c.fermer());
      // lu par les essais automatiques (e2e/magasin.spec.ts)
      (window as unknown as { __magasin: Magasin }).__magasin = m;

      const touches = new Set<string>();
      const commander = () => {
        const s = [...touches].reduce(([x, y], c) => [x + (MARCHE[c]?.[0] ?? 0), y + (MARCHE[c]?.[1] ?? 0)], [0, 0]);
        Object.assign(m.commande, { x: Math.sign(s[0]), y: Math.sign(s[1]), vite: touches.has("ShiftLeft") || touches.has("ShiftRight") });
      };
      const bas = (e: KeyboardEvent) => {
        const cible = e.target as HTMLElement;
        if (e.ctrlKey || e.metaKey || e.altKey || cible.tagName === "INPUT") return;
        if (MARCHE[e.code]) e.preventDefault();
        if (MARCHE[e.code] || e.code.startsWith("Shift")) touches.add(e.code);
        else if (e.repeat) return;
        else if (e.code === "KeyE") m.etiquette() && c.demander("décroche-le", false);
        else if (e.code === "KeyR") c.demander("repose tout", false);
        else if (e.code === "Space" && cible.tagName !== "BUTTON") {
          e.preventDefault();
          c.micro();
        } else if (e.code === "Enter" && cible.tagName !== "BUTTON") page.current?.querySelector("input")?.focus();
        else if (e.code === "KeyF") pleinEcran();
        else if (e.code === "KeyH") setEpure((x) => !x);
        commander();
      };
      const haut = (e: KeyboardEvent) => {
        touches.delete(e.code);
        commander();
      };
      const lacher = () => {
        touches.clear();
        commander();
      };
      window.addEventListener("keydown", bas);
      window.addEventListener("keyup", haut);
      window.addEventListener("blur", lacher);

      let appui: { x: number; y: number; glisse: boolean } | null = null;
      const enfonce = (e: PointerEvent) => {
        appui = { x: e.clientX, y: e.clientY, glisse: false };
        t.setPointerCapture(e.pointerId);
      };
      const bougeP = (e: PointerEvent) => {
        if (!appui) return;
        const [dx, dy] = [e.clientX - appui.x, e.clientY - appui.y];
        if (!appui.glisse && Math.hypot(dx, dy) < 7) return;
        m.regarder(dx / t.clientHeight, dy / t.clientHeight);
        appui = { x: e.clientX, y: e.clientY, glisse: true };
      };
      const leve = (e: PointerEvent) => {
        if (appui && !appui.glisse && e.type === "pointerup") {
          const r = t.getBoundingClientRect();
          m.cliquer(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
        }
        appui = null;
      };
      const roue = (e: WheelEvent) => {
        e.preventDefault();
        m.zoomer(Math.sign(e.deltaY) * 0.08);
      };
      t.addEventListener("pointerdown", enfonce);
      t.addEventListener("pointermove", bougeP);
      t.addEventListener("pointerup", leve);
      t.addEventListener("pointercancel", leve);
      t.addEventListener("wheel", roue, { passive: false });
      const taille = new ResizeObserver(() => m.taille());
      taille.observe(t);
      aFermer.push(() => {
        window.removeEventListener("keydown", bas);
        window.removeEventListener("keyup", haut);
        window.removeEventListener("blur", lacher);
        taille.disconnect();
      });

      let avant = performance.now();
      let [images, somme] = [0, 0];
      const boucle = (maintenant: number) => {
        if (fini) return;
        const dt = (maintenant - avant) / 1000;
        avant = maintenant;
        m.image(Math.min(0.05, Math.max(0, dt)));
        // appareil lent, moins de 24 images par seconde : le décor s'allège. Un navigateur qui économise la batterie se
        // limite à 30 : l'alléger ne servirait à rien. Les pauses d'un onglet caché ne comptent pas.
        if (dt < 0.25 && ++images > 30) somme += dt;
        if (images === 120) {
          if (somme / 90 > 0.042) m.alleger();
          [images, somme] = [0, 0];
        }
        const e = carte.current;
        if (e?.dataset.ean) {
          const p = m.place(e.dataset.ean);
          e.style.visibility = p ? "visible" : "hidden";
          if (p) {
            // sous le vêtement : il reste visible, ses voisins aussi
            e.style.left = `clamp(12px, calc(${p.x * 100}% - ${e.offsetWidth * 0.35}px), calc(100% - ${e.offsetWidth + 12}px))`;
            e.style.top = `clamp(70px, calc(${p.y * 100}% + 8px), calc(100% - ${e.offsetHeight + (t.clientWidth > 700 ? 150 : 170)}px))`;
          }
        }
        // la bulle suit sa tête : à gauche s'il y a la place, sinon au-dessus
        const b = bulle.current;
        const h = b && m.tete();
        if (b) {
          const [l, marge] = [t.clientWidth, 14];
          const [x, y] = h ? [h.x * l, h.y * t.clientHeight] : [l / 2, 120];
          const cote = x - b.offsetWidth - 0.075 * t.clientHeight;
          const large = cote > marge;
          b.dataset.cote = large ? "gauche" : "haut";
          b.style.left = `${Math.max(marge, Math.min(l - b.offsetWidth - marge, large ? cote : x - b.offsetWidth / 2))}px`;
          // au-dessus de sa main et du vêtement qu'il tient, sous le bandeau de comparaison
          const g = page.current?.querySelector<HTMLElement>(".magasin-gain");
          const plafond = Math.max(l > 1240 ? 74 : 122, g?.offsetHeight ? g.offsetTop + g.offsetHeight + 8 : 0);
          b.style.top = `${Math.max(plafond, large ? y - b.offsetHeight * 0.72 : y - b.offsetHeight - 0.13 * t.clientHeight)}px`;
        }
        requestAnimationFrame(boucle);
      };
      requestAnimationFrame(boucle);
      setEtape("ouvert");
      window.setTimeout(() => !fini && c.repondre({ texte: "Bonjour, et bienvenue au magasin VeriTrace ! Dis-moi ce que tu veux voir, et je te le décroche.", geste: "saluer", ordres: [] }), 700);
    } catch (e) {
      arret.current();
      setVisite((n) => n + 1);
      console.error(e);
      setErreur("Le magasin n'a pas pu s'ouvrir sur ce navigateur. Essaie avec Chrome ou Edge sur un ordinateur.");
      setEtape("accueil");
    }
  }, []);

  // le panneau est ouvert : la caméra cadre le guide à côté de lui, à gauche sur un grand écran, au-dessus sur un téléphone
  useEffect(() => {
    const cadrer = () => {
      const p = page.current?.querySelector<HTMLElement>(".magasin-allure");
      const large = !!p && p.offsetWidth < page.current!.clientWidth * 0.8;
      magasin.current?.mirer(miroir, p ? (large ? { x: p.offsetWidth + 18, y: 0 } : { x: 0, y: p.offsetHeight }) : undefined);
    };
    cadrer();
    if (!miroir) return;
    window.addEventListener("resize", cadrer);
    return () => window.removeEventListener("resize", cadrer);
  }, [miroir]);
  // il repart, ou s'occupe d'un vêtement : le panneau se ferme
  useEffect(() => {
    if (etat.marche || etat.occupe) setMiroir(null);
  }, [etat.marche, etat.occupe]);
  const changerAllure = (a: Allure) => {
    setAllure(a);
    garder(a);
    setSouci(null);
    if (conversation.current) conversation.current.voix.sexe = a.sexe;
    magasin.current?.habiller(a).catch(async () => (await versionDepassee()) && reprendre() ? undefined : setSouci("Cette tenue n'a pas pu se télécharger. Vérifie ta connexion, puis choisis-la de nouveau."));
  };
  changer.current = changerAllure;

  useEffect(() => {
    // la page vient d'être rechargée pour une nouvelle version : il voulait entrer
    const suite = window.setTimeout(() => aReprendre() && void entrer());
    return () => {
      window.clearTimeout(suite);
      arret.current();
    };
  }, [entrer]);

  const demander = (t: string, visible = true) => conversation.current?.demander(t, visible);
  const pleinEcran = () => void (document.fullscreenElement ? document.exitFullscreen() : page.current?.requestFullscreen?.());
  const article = (ean: string | null) => (ean ? (magasin.current?.articles.get(ean) ?? null) : null);
  const [proche, droite, gauche] = [article(etat.proche), article(etat.mains.D), article(etat.mains.G)];

  // la note est relue dans la base la première fois que l'étiquette s'ouvre
  useEffect(() => {
    const ean = etat.proche;
    if (!ean || lus.current.has(ean)) return;
    lus.current.add(ean);
    fetchProduct(ean)
      .then((p) => {
        if (p?.ean !== ean || !p.eco_cost) return;
        magasin.current?.noter(ean, p.global_grade, p.eco_cost, p.climate_kg ?? 0);
        relire((x) => x + 1);
      })
      .catch(() => undefined);
  }, [etat.proche]);

  const quitter = () => {
    arret.current();
    magasin.current = conversation.current = null;
    setEtat(RIEN);
    setParole(SILENCE);
    setMiroir(null);
    setEtape("accueil");
    // un canevas dont le moteur 3D est fermé ne peut plus servir
    setVisite((n) => n + 1);
  };

  return (
    <div className={epure ? "magasin magasin-epure" : "magasin"} data-miroir={miroir ?? undefined} ref={page}>
      <canvas key={visite} ref={toile} className="magasin-scene" aria-label="Magasin VeriTrace en 3D" data-ouvert={etape === "ouvert" || undefined} />
      {etape === "ouvert" ? (
        <>
          <div className="magasin-haut">
            <span className="magasin-logo">
              <Logo size={26} /> VeriTrace
            </span>
            <nav className="magasin-rayons" aria-label="Rayons">
              {PLAN.rayons.map((r) => (
                <button key={r.type} type="button" aria-current={etat.rayon === r.type || undefined} onClick={() => demander(`va au rayon ${r.titre}`, false)}>
                  {r.titre}
                </button>
              ))}
            </nav>
            <span className="magasin-boutons">
              <button type="button" aria-pressed={!!miroir} onClick={() => setMiroir(miroir ? null : "visage")}>
                Personnaliser
              </button>
              <button
                type="button"
                aria-pressed={son}
                onClick={() => {
                  conversation.current?.son(!son);
                  setSon(!son);
                }}
              >
                {son ? "Couper le son" : "Mettre le son"}
              </button>
              <button type="button" className="magasin-plein" onClick={pleinEcran}>
                Plein écran
              </button>
              <button type="button" onClick={quitter}>
                Sortir
              </button>
            </span>
          </div>
          {proche && (
            <Etiquette
              key={proche.ean}
              a={proche}
              plein={!!droite && !!gauche}
              prendre={() => demander("décroche-le", false)}
              poser={(e) => {
                carte.current = e;
                if (e) e.dataset.ean = proche.ean;
              }}
            />
          )}
          {droite && gauche && !etat.marche && !etat.occupe && <Comparaison x={droite} y={gauche} />}
          <div className="magasin-mains">
            {([["D", droite], ["G", gauche]] as const).map(([cote, a]) => a && <EnMain key={cote} a={a} cote={cote} poser={() => demander(`repose celui de ${cote === "D" ? "droite" : "gauche"}`, false)} />)}
          </div>
          {parole.bulle && (
            <div className="magasin-bulle" ref={bulle} role="status">
              {parole.toi && <span>« {parole.toi} »</span>}
              <p>{insecable(parole.bulle)}</p>
            </div>
          )}
          {miroir && <PanneauAllure allure={allure} page={miroir} changer={changerAllure} tourner={setMiroir} fermer={() => setMiroir(null)} erreur={souci} />}
          <Discussion parole={parole} tenus={(droite ? 1 : 0) + (gauche ? 1 : 0)} demander={demander} micro={() => conversation.current?.micro()} lecon={(oui) => (oui ? conversation.current?.apprendre() : conversation.current?.arreterLecon())} />
          <p className="magasin-mention">Notes et points : registre officiel et VeriTrace. Photos d'illustration.</p>
        </>
      ) : (
        <main className="magasin-accueil">
          <p className="magasin-logo">
            <Logo size={30} /> VeriTrace
          </p>
          <h1>Le magasin</h1>
          <p className="magasin-chapeau">Un guide t'attend à l'intérieur. Dis-lui ce que tu veux voir : il t'y emmène, décroche le vêtement et te donne sa vraie note.</p>
          {erreur && (
            <p className="magasin-erreur" role="alert">
              {erreur}
            </p>
          )}
          <button type="button" className="magasin-entrer" disabled={etape === "charge"} onClick={entrer}>
            {etape === "charge" ? `Ouverture… ${Math.round(part * 100)} %` : "Entrer dans le magasin"}
          </button>
          {doigt ? (
            <ul>
              <li>Lui parler : touche « Parler », ou écris-lui.</li>
              <li>Le faire marcher : touche le sol, un vêtement ou le nom d'un rayon.</li>
              <li>Regarder autour : fais glisser ton doigt.</li>
              <li>Changer son visage et sa tenue : le bouton « Personnaliser ».</li>
            </ul>
          ) : (
            <ul>
              <li>Lui parler : la barre d'espace ouvre le micro. Tu peux aussi lui écrire.</li>
              <li>Le faire marcher : les flèches du clavier (Maj pour aller plus vite), ou un clic là où tu veux aller.</li>
              <li>Regarder autour : fais glisser la souris. Approcher ou reculer : la molette.</li>
              <li>Changer son visage et sa tenue : le bouton « Personnaliser », ou dis-lui « change de look ».</li>
              <li>Prendre un vêtement : E. Tout reposer : R. Plein écran : F. Cacher les boutons : H.</li>
            </ul>
          )}
          <button type="button" className="magasin-retour" onClick={() => navigate("/")}>
            Retour à l'application
          </button>
        </main>
      )}
    </div>
  );
}
