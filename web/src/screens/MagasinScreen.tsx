import { useCallback, useEffect, useRef, useState } from "react";
import { GradeBadge, GradeScale } from "../components/Grade";
import { Logo } from "../components/Icons";
import { fetchProduct } from "../lib/api";
import { gain } from "../lib/gain";
import { navigate } from "../lib/router";
import type { Article } from "../magasin/articles";
import type { Etat, Magasin, Main } from "../magasin/monde";
import { PLAN } from "../magasin/plan";
import "../magasin/magasin.css";

// Le magasin VeriTrace (#/magasin), essai : un avatar se promène dans un grand magasin en 3D ; devant un vêtement, l'étiquette
// s'ouvre avec la vraie note ; il en prend un dans chaque main pour les comparer. Page d'essai, en français, sans lien depuis
// l'application. Aucune caméra, aucune donnée envoyée.

const doigt = window.matchMedia("(pointer: coarse)").matches;
type Etape = "accueil" | "charge" | "ouvert";
// page en français seulement : 1 340 et non 1,340, quelle que soit la langue de l'application
const nombre = (n: number) => Math.round(n).toLocaleString("fr-FR");
const avecLe = (a: Article) => `${/^(Chemise|Robe|Veste)$/.test(a.category) ? "la" : "le"} ${a.category.toLowerCase()} ${a.marque}`;
const RIEN: Etat = { proche: null, mains: { D: null, G: null }, rayon: null, marche: false };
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
  const [bouge, setBouge] = useState(false);
  const [epure, setEpure] = useState(false);
  const [, relire] = useState(0);
  const lus = useRef(new Set<string>());

  useEffect(() => () => arret.current(), []);

  const entrer = useCallback(async () => {
    setErreur(null);
    setPart(0);
    setEtape("charge");
    let fini = false;
    const aFermer: (() => void)[] = [() => (fini = true)];
    arret.current = () => aFermer.splice(0).forEach((f) => f());
    try {
      const { Magasin } = await import("../magasin/monde");
      const t = toile.current!;
      const m = await Magasin.ouvrir(t, (p) => !fini && setPart(p));
      aFermer.push(() => m.fermer());
      if (fini) return m.fermer();
      magasin.current = m;
      m.onEtat = (e) => {
        setEtat(e);
        if (e.marche) setBouge(true);
      };
      // lu par les essais automatiques (e2e/magasin.spec.ts)
      (window as unknown as { __magasin: Magasin }).__magasin = m;

      const touches = new Set<string>();
      const commander = () => {
        const s = [...touches].reduce(([x, y], c) => [x + (MARCHE[c]?.[0] ?? 0), y + (MARCHE[c]?.[1] ?? 0)], [0, 0]);
        Object.assign(m.commande, { x: Math.sign(s[0]), y: Math.sign(s[1]), vite: touches.has("ShiftLeft") || touches.has("ShiftRight") });
      };
      const bas = (e: KeyboardEvent) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (MARCHE[e.code]) e.preventDefault();
        if (MARCHE[e.code] || e.code.startsWith("Shift")) touches.add(e.code);
        else if (e.repeat) return;
        else if (e.code === "KeyE") m.prendre();
        else if (e.code === "KeyR") (["D", "G"] as const).forEach((x) => m.poser(x));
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
            e.style.top = `clamp(70px, calc(${p.y * 100}% + 8px), calc(100% - ${e.offsetHeight + 92}px))`;
          }
        }
        requestAnimationFrame(boucle);
      };
      requestAnimationFrame(boucle);
      setEtape("ouvert");
    } catch (e) {
      arret.current();
      setVisite((n) => n + 1);
      console.error(e);
      setErreur("Le magasin n'a pas pu s'ouvrir sur ce navigateur. Essaie avec Chrome ou Edge sur un ordinateur.");
      setEtape("accueil");
    }
  }, []);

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
    magasin.current = null;
    setEtat(RIEN);
    setEtape("accueil");
    // un canevas dont le moteur 3D est fermé ne peut plus servir
    setVisite((n) => n + 1);
  };

  return (
    <div className={epure ? "magasin magasin-epure" : "magasin"} ref={page}>
      <canvas key={visite} ref={toile} className="magasin-scene" aria-label="Magasin VeriTrace en 3D" data-ouvert={etape === "ouvert" || undefined} />
      {etape === "ouvert" ? (
        <>
          <div className="magasin-haut">
            <span className="magasin-logo">
              <Logo size={26} /> VeriTrace
            </span>
            <span className="magasin-boutons">
              <button type="button" onClick={pleinEcran}>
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
              prendre={() => magasin.current?.prendre()}
              poser={(e) => {
                carte.current = e;
                if (e) e.dataset.ean = proche.ean;
              }}
            />
          )}
          {droite && gauche && !etat.marche && <Comparaison x={droite} y={gauche} />}
          <div className="magasin-mains">
            {([["D", droite], ["G", gauche]] as const).map(([cote, a]) => a && <EnMain key={cote} a={a} cote={cote} poser={() => magasin.current?.poser(cote)} />)}
          </div>
          <nav className="magasin-rayons" aria-label="Rayons">
            {PLAN.rayons.map((r) => (
              <button key={r.type} type="button" aria-current={etat.rayon === r.type || undefined} onClick={() => magasin.current?.allerRayon(r.type)}>
                {r.titre}
              </button>
            ))}
          </nav>
          {!bouge && <p className="magasin-aide">{doigt ? "Pour marcher, touche le sol, un vêtement ou un rayon" : "Flèches du clavier pour marcher, ou clique sur le sol, un vêtement ou un rayon"}</p>}
          <p className="magasin-mention">Notes et points : registre officiel et VeriTrace. Photos d'illustration.</p>
        </>
      ) : (
        <main className="magasin-accueil">
          <p className="magasin-logo">
            <Logo size={30} /> VeriTrace
          </p>
          <h1>Le magasin</h1>
          <p className="magasin-chapeau">Entre et promène-toi entre les rayons. Devant chaque vêtement, sa vraie note s'ouvre.</p>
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
              <li>Marcher : touche le sol, un vêtement ou le nom d'un rayon.</li>
              <li>Regarder autour : fais glisser ton doigt.</li>
            </ul>
          ) : (
            <ul>
              <li>Marcher : les flèches du clavier (Maj pour aller plus vite), ou un clic là où tu veux aller.</li>
              <li>Regarder autour : fais glisser la souris. Approcher ou reculer : la molette.</li>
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
