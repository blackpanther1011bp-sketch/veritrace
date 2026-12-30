import { useCallback, useEffect, useRef, useState } from "react";
import { GradeBadge } from "../components/Grade";
import { Logo } from "../components/Icons";
import { fetchProduct } from "../lib/api";
import { gain } from "../lib/gain";
import { GRADE_COLOR, GRADES } from "../lib/grades";
import { formatNumber } from "../lib/reliability";
import { navigate } from "../lib/router";
import { Detourage, type MainFilmee } from "../miroir/detourage";
import { type Cadre, type Pt, versScene } from "../miroir/geste";
import { contreJour, eclaircir, mesurerLumiere, releveUtile, tropSombre } from "../miroir/lumiere";
import { type Ouverte, Scene } from "../miroir/scene";
import { creerSuivi, type Suivi } from "../miroir/suivi";
import { VETEMENTS } from "../miroir/vetements";
import "../miroir/miroir.css";

// Le miroir VeriTrace (#/miroir), essai : la personne se voit dans la boutique et prend un vêtement avec la main ; son
// étiquette s'ouvre avec la vraie note. Page d'essai, en français, sans lien depuis l'application. L'image de la caméra
// est analysée dans l'appareil et n'en sort pas.

type Etape = "accueil" | "charge" | "ouvert";
const AIDE = {
  rien: "Lève une main devant la caméra",
  main: "Tends la main vers un vêtement",
  vise: "Pince le pouce et l'index pour le prendre",
  tient: "Ouvre les doigts pour le reposer. Avec l'autre main, compare !",
};
const OMBRE = { dos: "Trop de lumière derrière toi : tourne-toi pour l'avoir en face", piece: "Il fait trop sombre : allume une lampe devant toi" };
/** Hauteur de la scène dans ses propres unités ; elle est dessinée en points réels de l'écran (densité). */
const HAUTEUR = 720;
const DENSITE_MAX = 2;

const image = (src: string) =>
  new Promise<HTMLImageElement>((ok, non) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => non(new Error(src));
    i.src = src;
  });

/** Les notes du registre, relues dans la base ; sans réseau, celles relevées dans le code. */
const fiches = () =>
  Promise.all(
    VETEMENTS.map(async (v) => {
      const p = await Promise.race([fetchProduct(v.ean).catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 4000))]);
      return p?.eco_cost ? { ...v, grade: p.global_grade, eco_cost: p.eco_cost, climate_kg: p.climate_kg ?? v.climate_kg } : v;
    }),
  );

function pourquoi(e: unknown): string {
  const nom = e instanceof Error ? e.name : "";
  if (nom === "NotAllowedError") return "La caméra est bloquée. Autorise-la avec l'icône à gauche de l'adresse du site, puis réessaie.";
  if (nom === "NotFoundError" || nom === "OverconstrainedError") return "Aucune caméra trouvée sur cet appareil.";
  if (nom === "NotReadableError") return "La caméra est déjà utilisée par une autre application (Zoom, Teams…). Ferme-la, puis réessaie.";
  return "Le miroir n'a pas pu démarrer sur ce navigateur. Essaie avec Chrome ou Edge sur un ordinateur.";
}

function Etiquette({ o, poser }: { o: Ouverte; poser: (e: HTMLDivElement | null) => void }) {
  const { v } = o;
  return (
    <div className={o.tenu ? "miroir-etiquette miroir-tenue" : "miroir-etiquette"} ref={poser}>
      <span className="miroir-oeillet" aria-hidden="true" />
      <GradeBadge grade={v.grade} size={64} round />
      <div>
        <p className="miroir-marque">{v.marque}</p>
        <p className="miroir-type">{v.category}</p>
        <p className="miroir-points">{formatNumber(v.eco_cost, 0)} points</p>
      </div>
      <span className="miroir-echelle" aria-hidden="true">
        {GRADES.map((g) => (
          <span key={g} style={{ background: GRADE_COLOR[g], opacity: g === v.grade ? 1 : 0.35, transform: g === v.grade ? "scaleY(1.7)" : undefined }} />
        ))}
      </span>
    </div>
  );
}

/** Un vêtement dans chaque main, du même type : ce que l'on gagne à choisir l'autre. */
function Comparaison({ ouvertes }: { ouvertes: Ouverte[] }) {
  if (ouvertes.length < 2 || ouvertes[0].v.category !== ouvertes[1].v.category) return null;
  const [mieux, moins] = [...ouvertes].sort((a, b) => a.v.eco_cost - b.v.eco_cost).map((o) => o.v);
  const g = gain(moins, mieux);
  if (!g) return null;
  return (
    <div className="miroir-gain" role="status">
      <strong>{g.pourcent} % d'impact en moins</strong>
      <span>
        avec le {mieux.category.toLowerCase()} {mieux.marque}
        {g.kg !== null && `, soit environ ${formatNumber(g.kg, 0)} kg de CO₂e`}
      </span>
    </div>
  );
}

export default function MiroirScreen() {
  const cible = useRef<HTMLCanvasElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const cartes = useRef(new Map<string, HTMLDivElement>());
  const arret = useRef<() => void>(() => undefined);
  const [etape, setEtape] = useState<Etape>("accueil");
  const [avecCamera, setAvecCamera] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ouvertes, setOuvertes] = useState<Ouverte[]>([]);
  const [aide, setAide] = useState<keyof typeof AIDE>("rien");
  const [epure, setEpure] = useState(false);
  const [sombre, setSombre] = useState<"dos" | "piece" | null>(null);
  const [lumiere, setLumiere] = useState(0);
  const reglage = useRef(0);
  reglage.current = lumiere;

  useEffect(() => () => arret.current(), []);

  const ouvrir = useCallback(async (camera: boolean) => {
    setErreur(null);
    setAvecCamera(camera);
    setEtape("charge");
    let fini = false;
    const aFermer: (() => void)[] = [() => (fini = true)];
    arret.current = () => aFermer.splice(0).forEach((f) => f());
    try {
      const video = document.createElement("video");
      if (camera) {
        // la caméra d'abord : si elle est refusée, inutile de télécharger les moteurs
        const flux = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user", width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } });
        aFermer.push(() => flux.getTracks().forEach((p) => p.stop()));
        video.muted = true;
        video.playsInline = true;
        video.srcObject = flux;
        await video.play();
      }
      const [vetements] = await Promise.all([fiches(), document.fonts.load('700 22px "IBM Plex Sans"')]);
      const [fond, ...photos] = await Promise.all(["/miroir/boutique.webp", ...vetements.map((v) => `/vetements/${v.photo}.webp`)].map(image));
      if (fini) return;
      const mesure = { analyses: 0, images: 0, mains: 0, duree: 0, contreJour: 0, releve: 1 };
      let cadre: Cadre;
      let scene: Scene;
      let detourage: Detourage | null = null;
      // la scène a exactement la forme de l'écran ; elle est refaite s'il change (plein écran, fenêtre agrandie)
      const monter = () => {
        cadre = { l: Math.round(HAUTEUR * Math.min(2.6, Math.max(1.2, window.innerWidth / window.innerHeight))), h: HAUTEUR };
        detourage?.fermer();
        const densite = Math.min(DENSITE_MAX, Math.max(1, (window.innerHeight * window.devicePixelRatio) / HAUTEUR));
        detourage = camera ? new Detourage({ l: Math.round(cadre.l * densite), h: Math.round(cadre.h * densite) }) : null;
        scene = new Scene(cible.current!, cadre, densite, vetements, photos, fond);
        scene.onOuvertes = setOuvertes;
        setOuvertes([]);
        // lu par les essais automatiques (e2e/miroir.spec.ts)
        (window as unknown as { __miroir: unknown }).__miroir = { mesure, scene, cadre };
      };
      monter();
      let attente = 0;
      const redimensionner = () => {
        window.clearTimeout(attente);
        attente = window.setTimeout(() => !fini && monter(), 180);
      };
      window.addEventListener("resize", redimensionner);
      aFermer.push(() => window.removeEventListener("resize", redimensionner), () => detourage?.fermer());
      let suivi: Suivi | null = null;
      if (camera) {
        const taille = () => ({ l: video.videoWidth, h: video.videoHeight });
        let dernieres = performance.now();
        // mains de l'image en cours ; vidées après usage : sur un ordinateur lent, un squelette en retard découperait à côté
        let filmees: MainFilmee[] = [];
        // lumière : mesurée quelques fois par seconde sur une image minuscule, corrigée en douceur
        // tout reste dans la carte graphique (willReadFrequently: false) : seules deux images de 64 × 36 en sont relues, sinon
        // chaque image entière en ressortait et le miroir perdait un tiers de sa vitesse
        const feuille = (l: number, h: number) => {
          const t = document.createElement("canvas");
          [t.width, t.height] = [l, h];
          return t.getContext("2d", { willReadFrequently: false })!;
        };
        const [petite, decoupe] = [feuille(64, 36), feuille(64, 36)];
        // ce que voient les deux moteurs : une image éclaircie s'il fait sombre. Petite pour le contour (son modèle travaille en
        // 256 × 144, une grande image y perd les bras), plus fine pour les doigts.
        const forme = video.videoHeight / video.videoWidth || 9 / 16;
        const [vuePersonne, vueMains] = [512, 1280].map((l) => feuille(l, Math.round(l * forme)));
        const preparer = () => {
          detourage?.prendre(video);
          eclaircir(vuePersonne, video, releve);
          eclaircir(vueMains, video, releve);
        };
        let [jour, nuit, tour, releve] = [0, 0, 0, 1];
        const mesurer = (vue: CanvasImageSource, masque: CanvasImageSource) => {
          for (const [t, source] of [[petite, vue], [decoupe, masque]] as const) {
            t.clearRect(0, 0, 64, 36);
            t.drawImage(source, 0, 0, 64, 36);
          }
          const opaque = decoupe.getImageData(0, 0, 64, 36).data;
          const m = mesurerLumiere(petite.getImageData(0, 0, 64, 36).data, opaque, 64);
          let [somme, poids] = [0, 0];
          for (let i = 0; i < 64 * 36; i++) {
            somme += ((i % 64) + 0.5) * opaque[i * 4 + 3];
            poids += opaque[i * 4 + 3];
          }
          if (poids > 64 * 36 * 2) scene.regarder(versScene({ x: somme / poids / 64, y: 0.5 }, taille(), cadre).x);
          if (m) {
            jour += (contreJour(m) - jour) * 0.25;
            nuit += (tropSombre(m.visage) - nuit) * 0.25;
            releve += (releveUtile(m.visage) - releve) * 0.35;
          }
          // personne trouvé : c'est peut-être trop sombre pour le modèle
          else releve += (3 - releve) * 0.2;
          setSombre(jour > (nuit > 0.5 ? 0.2 : 0.5) ? "dos" : nuit > 0.5 ? "piece" : null);
          mesure.contreJour = jour;
          mesure.releve = releve;
        };
        suivi = await creerSuivi(
          (r) => {
            if (fini || !detourage) return;
            detourage.poser(r.segmentationMask, taille(), filmees.splice(0), (1.1 + 1.8 * Math.max(jour, nuit)) * 1.18 ** reglage.current, releve);
            if (tour++ % 6 === 0) mesurer(video, r.segmentationMask);
            scene.poserPersonne(detourage.toile);
          },
          (r) => {
            const t = performance.now();
            filmees = [...(r.multiHandLandmarks ?? [])];
            const mains = (r.multiHandLandmarks ?? []).map((m) => m.map((p): Pt => versScene(p, taille(), cadre)));
            mesure.mains = mains.length;
            scene.poserMains(mains, (t - dernieres) / 1000);
            dernieres = t;
          },
        );
        aFermer.push(() => suivi?.fermer());
        // première analyse avant d'ouvrir : c'est la plus longue (préparation des moteurs)
        preparer();
        await suivi.analyser(vuePersonne.canvas, vueMains.canvas);
        void (async () => {
          let vue = -1;
          while (!fini) {
            if (video.currentTime !== vue && video.readyState >= 2) {
              vue = video.currentTime;
              const t = performance.now();
              preparer();
              await suivi!.analyser(vuePersonne.canvas, vueMains.canvas);
              mesure.duree += (performance.now() - t - mesure.duree) * 0.1;
              // ordinateur lent : une caméra moins fine, le miroir reste fluide
              if (++mesure.analyses === 40 && mesure.duree > 60) {
                const piste = (video.srcObject as MediaStream).getVideoTracks()[0];
                await piste.applyConstraints({ width: 1280, height: 720 }).catch(() => undefined);
              }
            }
            await new Promise((ok) => requestAnimationFrame(ok));
          }
        })().catch((e: unknown) => {
          if (!fini) {
            arret.current();
            setErreur(pourquoi(e));
            setEtape("accueil");
          }
        });
      }
      if (fini) return;

      const pointeur = (e: PointerEvent) => {
        const r = cible.current!.getBoundingClientRect();
        const p = { x: ((e.clientX - r.left) / r.width) * cadre.l, y: ((e.clientY - r.top) / r.height) * cadre.h };
        const parti = e.type === "pointerleave" || e.type === "pointercancel" || (e.type === "pointerup" && e.pointerType !== "mouse");
        scene.poserPointeur(parti ? null : p, e.buttons > 0);
      };
      const toile = cible.current!;
      for (const t of ["pointermove", "pointerdown", "pointerup", "pointerleave", "pointercancel"] as const) {
        toile.addEventListener(t, pointeur);
        aFermer.push(() => toile.removeEventListener(t, pointeur));
      }

      let avant = performance.now();
      const boucle = (t: number) => {
        if (fini) return;
        scene.image(Math.min(0.1, Math.max(0, (t - avant) / 1000)));
        avant = t;
        mesure.images++;
        for (const [ean, e] of cartes.current) {
          const p = scene.place(ean);
          if (p) {
            // deux étiquettes : une de chaque côté, elles ne se chevauchent jamais
            const [min, max] = cartes.current.size < 2 ? ["0px", "0px"] : scene.aGauche(ean) ? ["0px", "50%"] : ["50%", "0px"];
            e.style.left = `clamp(calc(${min} + var(--k) * 150px), ${p.x * 100}%, calc(100% - ${max} - var(--k) * 150px))`;
            e.style.top = `min(${p.y * 100}%, calc(100% - var(--k) * 146px))`;
          }
        }
        // tout grandit avec l'écran : lisible du fond de la salle au vidéoprojecteur
        page.current?.style.setProperty("--k", String(Math.min(2, Math.max(0.6, toile.clientWidth / 1280))));
        setAide(scene.geste());
        requestAnimationFrame(boucle);
      };
      requestAnimationFrame(boucle);
      setEtape("ouvert");
    } catch (e) {
      arret.current();
      setErreur(pourquoi(e));
      setEtape("accueil");
    }
  }, []);

  const pleinEcran = () => void (document.fullscreenElement ? document.exitFullscreen() : page.current?.requestFullscreen?.());
  useEffect(() => {
    if (etape !== "ouvert") return;
    const touche = (e: KeyboardEvent) => {
      if (e.key === "h" || e.key === "H") setEpure((x) => !x);
      if (e.key === "f" || e.key === "F") pleinEcran();
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [etape]);

  const quitter = () => {
    arret.current();
    setOuvertes([]);
    setEtape("accueil");
  };

  return (
    <div className={epure ? "miroir miroir-epure" : "miroir"} ref={page}>
      <canvas ref={cible} className="miroir-scene" aria-label="Boutique VeriTrace" hidden={etape !== "ouvert"} />
      {etape === "ouvert" ? (
        <>
          <div className="miroir-haut">
            <span className="miroir-logo">
              <Logo size={26} /> VeriTrace
            </span>
            <span className="miroir-boutons">
              {avecCamera && (
                <span className="miroir-lumiere" role="group" aria-label="Lumière sur toi">
                  <button type="button" aria-label="Moins de lumière" disabled={lumiere <= -3} onClick={() => setLumiere((x) => x - 1)}>
                    −
                  </button>
                  Lumière
                  <button type="button" aria-label="Plus de lumière" disabled={lumiere >= 6} onClick={() => setLumiere((x) => x + 1)}>
                    +
                  </button>
                </span>
              )}
              <button type="button" onClick={pleinEcran}>
                Plein écran
              </button>
              <button type="button" onClick={quitter}>
                Fermer
              </button>
            </span>
          </div>
          {ouvertes.map((o) => (
            <Etiquette
              key={o.v.ean}
              o={o}
              poser={(e) => {
                if (e) cartes.current.set(o.v.ean, e);
                else cartes.current.delete(o.v.ean);
              }}
            />
          ))}
          <Comparaison ouvertes={ouvertes} />
          {ouvertes.filter((o) => o.tenu).length < 2 && <p className="miroir-aide">{!avecCamera && aide === "rien" ? "Passe la souris sur un vêtement, puis clique pour le prendre" : sombre && aide !== "tient" ? OMBRE[sombre] : AIDE[aide]}</p>}
          <p className="miroir-mention">Points : registre officiel. Note : VeriTrace. Photos d'illustration.</p>
        </>
      ) : (
        <main className="miroir-accueil">
          <p className="miroir-logo">
            <Logo size={30} /> VeriTrace
          </p>
          <h1>Le miroir</h1>
          <p className="miroir-chapeau">Entre dans la boutique. Prends un vêtement avec la main : sa vraie note s'ouvre.</p>
          {erreur && (
            <p className="miroir-erreur" role="alert">
              {erreur}
            </p>
          )}
          <p className="miroir-tourner">Tourne ton téléphone à l'horizontale, ou ouvre cette page sur un ordinateur : il faut de la place pour les vêtements.</p>
          <button type="button" className="miroir-ouvrir" disabled={etape === "charge"} onClick={() => ouvrir(true)}>
            {etape === "charge" ? "Ouverture de la boutique…" : "Ouvrir la caméra"}
          </button>
          <button type="button" className="miroir-sans" disabled={etape === "charge"} onClick={() => ouvrir(false)}>
            Essayer sans caméra, à la souris
          </button>
          <ul>
            <li>Mets-toi à un mètre ou un mètre et demi de l'écran, la lumière en face de toi : jamais une fenêtre ou une lampe dans ton dos.</li>
            <li>Ton image reste dans ton appareil : elle n'est ni envoyée, ni enregistrée.</li>
            <li>La première ouverture prend quelques secondes de plus : il faut télécharger environ 20 Mo.</li>
            <li>Pour filmer : la touche H cache les boutons et l'aide, la touche F met en plein écran.</li>
          </ul>
          <button type="button" className="miroir-sans" onClick={() => navigate("/")}>
            Retour à l'application
          </button>
        </main>
      )}
    </div>
  );
}
