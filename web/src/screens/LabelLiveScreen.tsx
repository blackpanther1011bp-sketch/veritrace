import { useEffect, useReducer, useRef, useState } from "react";
import { GradeBadge } from "../components/Grade";
import { IconBack, IconCamera, IconChevron } from "../components/Icons";
import { badgeOrigin, mapToView, type Box, type Size } from "../lib/arGeometry";
import { cameraErrorMessage, openBackCamera, setTorch, torchAvailable, tuneForSmallText } from "../lib/camera";
import { CATEGORIES } from "../lib/contribute";
import { VERDICT } from "../lib/grades";
import { identify } from "../lib/identify";
import { t, tv } from "../lib/i18n";
import { toSource, type PreparedLabel } from "../lib/labelCanvas";
import { compositionInText, compositionLabel, compositionMemory, compositionPreview, labelLines, madeIn, originSeen, textForServer, type Part, type Rect } from "../lib/labelLive";
import { createLabelPreparer } from "../lib/labelPrep";
import { createOcrWorker, READ_LABEL } from "../lib/ocr";
import { readLabel, ServiceError } from "../lib/outils";
import { goBack, navigate } from "../lib/router";
import { addToHistory } from "../lib/storage";
import { suivreTaille } from "../lib/tailleVue";
import { track } from "../lib/track";
import type { Product } from "../lib/types";

/**
 * Réalité augmentée sur l'étiquette cousue : on vise l'étiquette de composition, le texte est lu en continu
 * sur le téléphone, et la note s'affiche directement sur l'étiquette dès que la composition est complète.
 * Pas de photo à prendre, pas de code-barres nécessaire.
 */

const BADGE: Size = { width: 260, height: 72 };
const TOP_RESERVED = 72;
const BOTTOM_RESERVED = 230;
const MAX_SIDE = 2000; // taille de l'image analysée : assez nette pour lire, assez petite pour aller vite
/** Sans lecture au bout de ce délai, on propose la photo (plus précise : appareil photo du téléphone, mode macro). */
const SLOW_AFTER_MS = 12000;
const RETRY_AFTER_MS = 4000;
/** Composition lue mais pas le pays : on laisse passer quelques images avant de s'en passer (la note en dépend un peu). */
const WAIT_FOR_COUNTRY = 2;
const CATEGORY_KEY = "vt_live_category";

type Phase = "scanning" | "sending" | "result" | "failed";

interface Frame {
  canvas: HTMLCanvasElement;
  /** passage des coordonnées de l'image analysée à celles de la vidéo */
  sx: number;
  sy: number;
  k: number;
}

function savedCategory(): string | null {
  try {
    const c = localStorage.getItem(CATEGORY_KEY);
    return c && (CATEGORIES as readonly string[]).includes(c) ? c : null;
  } catch {
    return null;
  }
}

/**
 * Zone analysée, en fraction de l'écran : autour du cadre de visée (texte plus grand, lecture plus rapide). Assez haute
 * pour une étiquette entière : la composition est en haut, le pays de fabrication tout en bas.
 */
const ZONE = { x0: 0.06, y0: 0.18, x1: 0.94, y1: 0.68 };

/** Zone de visée de la vidéo (affichage « cover »), réduite si besoin pour la lecture. */
function grabVisible(video: HTMLVideoElement, view: Size, canvas: HTMLCanvasElement): Frame | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh || !view.width || !view.height) return null;
  const scale = Math.max(view.width / vw, view.height / vh);
  // coin haut-gauche de l'écran dans la vidéo, puis zone de visée
  const ox = (vw - view.width / scale) / 2;
  const oy = (vh - view.height / scale) / 2;
  const sx = ox + (ZONE.x0 * view.width) / scale;
  const sy = oy + (ZONE.y0 * view.height) / scale;
  const w = ((ZONE.x1 - ZONE.x0) * view.width) / scale;
  const h = ((ZONE.y1 - ZONE.y0) * view.height) / scale;
  const k = Math.min(1.5, MAX_SIDE / Math.max(w, h));
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  canvas.getContext("2d")!.drawImage(video, sx, sy, w, h, 0, 0, canvas.width, canvas.height);
  return { canvas, sx, sy, k };
}

/** Lignes lues dans l'image redressée → cadre droit à l'écran, qui entoure l'étiquette même penchée. */
function toScreen(r: Rect, ready: PreparedLabel, f: Frame, video: HTMLVideoElement, view: Size): Box {
  const corners = [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]].map(([x, y]) => toSource(ready.geometry, x, y));
  const pts = mapToView(
    corners.map((p) => ({ x: f.sx + p.x / f.k, y: f.sy + p.y / f.k })),
    { width: video.videoWidth, height: video.videoHeight },
    view,
  );
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const pad = 10;
  return { left: Math.min(...xs) - pad, top: Math.min(...ys) - pad, right: Math.max(...xs) + pad, bottom: Math.max(...ys) + pad };
}

/** Composition lue en entier, avec l'image qui l'a donnée : envoyée dès que le type de vêtement est connu. */
interface Reading {
  parts: Part[];
  text: string;
  photo: HTMLCanvasElement;
  country: string | null;
}

export default function LabelLiveScreen({ ean }: { ean: string | null }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const viewRef = useRef<Size>({ width: 0, height: 0 });
  const [, rerender] = useReducer((n: number) => n + 1, 0);

  const [camera, setCamera] = useState<"starting" | "running" | "error">("starting");
  const [cameraError, setCameraError] = useState("");
  const [engineReady, setEngineReady] = useState(false);
  const [torch, setTorchState] = useState({ available: false, on: false });
  const [category, setCategory] = useState<string | null>(savedCategory);
  const [phase, setPhase] = useState<Phase>("scanning");
  const [seen, setSeen] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // la lecture en direct n'aboutit pas : on met la photo en avant
  const [slow, setSlow] = useState(false);

  // valeurs lues par la boucle de lecture (qui tourne hors du rendu React)
  const live = useRef({ category, phase, lastSentAt: 0, lastSent: "" });
  live.current.category = category;
  live.current.phase = phase;
  // étiquette lue avant le choix du type de vêtement : gardée, puis envoyée au moment du choix
  const waiting = useRef<Reading | null>(null);
  const sendRef = useRef<(r: Reading) => void>(() => undefined);
  const memory = useRef(compositionMemory());
  // pays lu sur une image récente de la même étiquette, et images passées à l'attendre
  const madeRef = useRef<{ country: string | null; waited: number }>({ country: null, waited: 0 });

  useEffect(() => {
    track("label_live_start", ean ? { ean } : {});
  }, [ean]);

  // vêtement reconnu par son code-barres : type prérempli si rien n'est encore choisi
  useEffect(() => {
    if (!ean) return;
    let alive = true;
    void identify(ean).then((found) => {
      if (alive && found?.category) setCategory((current) => current ?? found.category);
    });
    return () => {
      alive = false;
    };
  }, [ean]);

  useEffect(() => {
    if (!engineReady || phase !== "scanning") return;
    const id = window.setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => window.clearTimeout(id);
  }, [engineReady, phase]);

  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    // image arrêtée sur l'étiquette lue : une dernière lecture y place le cadre, puis plus aucun calcul
    let framed = false;
    let worker: Awaited<ReturnType<typeof createOcrWorker>> | null = null;
    const canvas = document.createElement("canvas");
    const preparer = createLabelPreparer();
    // sens de lecture : le dernier qui a donné du texte, sinon l'opposé de celui qui vient d'échouer
    let turn = 0;
    let attempt = 0;

    const taille = suivreTaille(rootRef, viewRef, () => {
      framed = false; // écran tourné : le cadre est à replacer
      rerender();
    });

    async function send({ parts, text, photo: image, country: made }: Reading) {
      const cat = live.current.category;
      if (!cat) return;
      waiting.current = null;
      live.current.lastSent = compositionPreview(parts);
      live.current.lastSentAt = Date.now();
      setPhase("sending");
      live.current.phase = "sending";
      framed = false;
      videoRef.current?.pause();
      try {
        const photo = await new Promise<Blob>((resolve, reject) =>
          image.toBlob((b) => (b ? resolve(b) : reject(new Error("image"))), "image/jpeg", 0.82),
        );
        const r = await readLabel({ photo, text: textForServer(parts, text, made), category: cat, ean, brand: "" });
        if (cancelled) return;
        navigator.vibrate?.(40);
        track("label_live_read", { ean: r.product.ean, grade: r.product.global_grade });
        addToHistory({ ean: r.product.ean, name: r.product.name, brand: r.product.brand.name, grade: r.product.global_grade });
        setProduct(r.product);
        setMessage(null);
        setPhase("result");
      } catch (err) {
        if (cancelled) return;
        const e = err instanceof ServiceError ? err : new ServiceError("serveur", t("common.unexpected"));
        // texte mal lu : on continue de lire (nouvel essai quand l'image change)
        if (["composition_incomplete", "composition_introuvable", "illisible"].includes(e.code)) {
          setMessage(t("live.imprecise"));
          setPhase("scanning");
          void videoRef.current?.play().catch(() => undefined);
        } else {
          setMessage(e.message);
          setPhase("failed");
        }
      }
    }

    sendRef.current = (r) => void send(r);

    async function loop() {
      if (cancelled) return;
      taille.mesurer();
      const video = videoRef.current;
      const st = live.current;
      const still = st.phase === "sending" || st.phase === "result";
      if (worker && video && video.readyState >= 2 && (st.phase === "scanning" || (still && !framed))) {
        const frame = grabVisible(video, viewRef.current, canvas);
        if (frame) {
          try {
            const prepared = await preparer.prepare(frame.canvas, turn, still ? 0 : attempt);
            if (cancelled) return;
            const { data } = await worker.recognize(prepared.image as never, {}, { text: true, blocks: true });
            if (cancelled) return;
            const c = compositionInText(data.text ?? "");
            turn = c.seen ? prepared.angle : prepared.angle + 180;
            // lecture incomplète : réglages un peu différents à l'image suivante
            attempt = c.complete && c.sure ? 0 : attempt + 1;
            const lines = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
            const rect = labelLines(lines);
            if (still) framed = true;
            // image arrêtée illisible (bougé) : le dernier cadre reste
            if (rect || !still) setBox(rect ? toScreen(rect, prepared, frame, video, viewRef.current) : null);
            if (!still && live.current.phase === "scanning") {
              const made = madeIn(data.text ?? "") ?? (c.seen ? madeRef.current.country : null);
              madeRef.current.country = made;
              const together = memory.current.add(c.partial);
              // nombre corrigé d'après le total : il faut le relire sur une autre image, aux réglages différents
              const parts = c.parts && (c.sure || memory.current.twice(c.parts)) ? c.parts : together;
              setSeen(c.seen);
              if (parts) {
                const key = compositionPreview(parts);
                setPreview(compositionLabel(parts));
                const tooSoon = key === live.current.lastSent && Date.now() - live.current.lastSentAt < RETRY_AFTER_MS;
                const noCountry = !made && !originSeen(data.text ?? "") && ++madeRef.current.waited <= WAIT_FOR_COUNTRY;
                if (!tooSoon && !noCountry) {
                  madeRef.current.waited = 0;
                  // copie de l'image : le canvas est réutilisé pour l'image suivante
                  const copy = document.createElement("canvas");
                  copy.width = frame.canvas.width;
                  copy.height = frame.canvas.height;
                  copy.getContext("2d")!.drawImage(frame.canvas, 0, 0);
                  const reading: Reading = { parts, text: data.text ?? "", photo: copy, country: made };
                  if (live.current.category) void send(reading);
                  else waiting.current = reading;
                }
              }
            }
          } catch {
            // image illisible : on passe à la suivante
          }
        }
      }
      if (!cancelled) timer = window.setTimeout(loop, live.current.phase === "scanning" ? 60 : 200);
    }

    async function start() {
      // moteur de lecture préparé pendant que la caméra s'ouvre
      const engine = createOcrWorker().then(async (w) => {
        await w.setParameters(READ_LABEL as never);
        return w;
      });
      engine.catch(() => undefined);
      const drop = () => void engine.then((w) => w.terminate()).catch(() => undefined);
      let stream: MediaStream;
      try {
        // la plus haute définition possible : les lettres d'une étiquette cousue font 1 à 2 mm
        stream = await openBackCamera({ width: 3840, height: 2160 });
      } catch (error) {
        if (!cancelled) {
          setCameraError(cameraErrorMessage(error));
          setCamera("error");
        }
        drop();
        return;
      }
      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop());
        drop();
        return;
      }
      streamRef.current = stream;
      await tuneForSmallText(stream);
      const video = videoRef.current;
      if (!video) return drop();
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // la lecture démarre au prochain geste sur certains navigateurs
      }
      setCamera("running");
      setTorchState({ available: torchAvailable(stream), on: false });
      try {
        worker = await engine;
      } catch {
        if (!cancelled) {
          setMessage(t("live.engineFailed"));
          setPhase("failed");
        }
        return;
      }
      if (cancelled) {
        void worker.terminate();
        return;
      }
      setEngineReady(true);
      void loop();
    }

    void start();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      taille.arreter();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      preparer.close();
      void worker?.terminate();
    };
  }, [ean]);

  // type gardé de la dernière fois ou prérempli : il peut être loin dans la liste, on l'amène à l'écran (sinon la note
  // serait calculée pour un type que l'on ne voit pas)
  const chipsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = chipsRef.current;
    const chip = list?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (list && chip) list.scrollLeft += chip.getBoundingClientRect().left + chip.offsetWidth / 2 - (list.getBoundingClientRect().left + list.clientWidth / 2);
  }, [category, camera, phase]);

  function chooseCategory(c: string) {
    setCategory(c);
    live.current.category = c;
    if (waiting.current && phase === "scanning") sendRef.current(waiting.current);
    try {
      localStorage.setItem(CATEGORY_KEY, c);
    } catch {
      // préférence non mémorisée : sans conséquence
    }
  }

  function restart() {
    setProduct(null);
    setMessage(null);
    setPreview(null);
    setSeen(false);
    setSlow(false);
    live.current.lastSent = "";
    waiting.current = null;
    memory.current.clear();
    madeRef.current = { country: null, waited: 0 };
    setBox(null);
    setPhase("scanning");
    void videoRef.current?.play().catch(() => undefined);
  }

  async function toggleTorch() {
    const next = !torch.on;
    try {
      await setTorch(streamRef.current, next);
      setTorchState({ available: true, on: next });
    } catch {
      setTorchState({ available: false, on: false });
    }
  }

  const view = viewRef.current;
  const complete = phase === "sending" || phase === "result";
  const origin = box ? badgeOrigin({ box, view, badge: BADGE, topLimit: TOP_RESERVED, bottomReserved: BOTTOM_RESERVED }) : null;

  let hint: string;
  if (!engineReady) hint = t("live.preparing");
  else if (phase === "sending") hint = t("live.computing");
  else if (message) hint = message;
  else if (preview && !category) hint = t("live.chooseType", { composition: preview });
  else if (seen) hint = t("live.readingProgress");
  else hint = t("live.aim");

  return (
    <div className="ar label-live" ref={rootRef}>
      <video ref={videoRef} className="ar-video" playsInline muted autoPlay aria-label={t("common.cameraImage")} />

      <svg className="ar-overlay" width={view.width} height={view.height} aria-hidden="true">
        {box ? (
          <rect
            className={complete ? "live-box live-box-done" : "live-box"}
            x={box.left}
            y={box.top}
            width={Math.max(0, box.right - box.left)}
            height={Math.max(0, box.bottom - box.top)}
            rx="12"
          />
        ) : (
          camera === "running" &&
          phase === "scanning" && (
            <rect
              className="live-guide"
              x={view.width * (ZONE.x0 + 0.02)}
              y={view.height * (ZONE.y0 + 0.02)}
              width={view.width * (ZONE.x1 - ZONE.x0 - 0.04)}
              height={view.height * (ZONE.y1 - ZONE.y0 - 0.04)}
              rx="18"
            />
          )
        )}
      </svg>

      {origin && (phase === "sending" || (phase === "result" && product)) && (
        <button
          type="button"
          className="ar-badge live-badge"
          style={{ transform: `translate(${Math.round(origin.x)}px, ${Math.round(origin.y)}px)` }}
          onClick={() => product && navigate(`/p/${product.ean}`)}
          aria-label={product ? t("live.badgeAria", { grade: product.global_grade, title: VERDICT[product.global_grade].title }) : t("live.computingGrade")}
        >
          {product ? <GradeBadge grade={product.global_grade} size={44} round /> : <span className="ar-spinner" aria-hidden="true" />}
          <span className="ar-badge-text">
            <span className="ar-badge-title">{product ? VERDICT[product.global_grade].title : t("live.computingGradeDots")}</span>
            <span className="ar-badge-sub">{product ? product.composition : preview}</span>
          </span>
          {product && <IconChevron size={20} className="row-chevron" />}
        </button>
      )}

      <div className="ar-top">
        <button type="button" className="ar-round" aria-label={t("common.back")} onClick={() => goBack(ean ? `/inconnu/${ean}` : "/")}>
          <IconBack />
        </button>
        <span className="ar-title">{t("live.title")}</span>
        {torch.available ? (
          <button type="button" className={torch.on ? "ar-round ar-round-on" : "ar-round"} aria-label={torch.on ? t("common.torchOff") : t("common.torchOn")} aria-pressed={torch.on} onClick={toggleTorch}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M8 2h8l-1 6H9z" />
              <path d="M9 8h6v12a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2z" />
              <path d="M12 12v3" />
            </svg>
          </button>
        ) : (
          <span className="ar-round-spacer" />
        )}
      </div>

      {camera === "starting" && <p className="ar-status">{t("common.openingCamera")}</p>}

      {camera === "error" ? (
        <div className="ar-error" role="alert">
          <p>{cameraError}</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate(ean ? `/etiquette/${ean}` : "/etiquette", { replace: true })}>
            {t("common.takePhotoInstead")}
          </button>
          <button type="button" className="btn btn-text ar-error-back" onClick={() => goBack("/")}>
            {t("common.back")}
          </button>
        </div>
      ) : (
        <div className="ar-bottom live-bottom">
          {phase === "result" && product ? (
            <>
              <button type="button" className="row-card ar-focus" onClick={() => navigate(`/p/${product.ean}`)}>
                <GradeBadge grade={product.global_grade} />
                <span className="row-text">
                  <span className="row-title">{product.name}</span>
                  <span className="row-sub">
                    {[product.origin_country !== "Non indiqué" ? product.origin_country : null, t("live.tapToOpen")].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <IconChevron size={20} className="row-chevron" />
              </button>
              <button type="button" className="btn btn-text live-again" onClick={restart}>
                {t("live.another")}
              </button>
            </>
          ) : phase === "failed" ? (
            <>
              <p className="ar-hint" role="alert">
                {message}
              </p>
              <button type="button" className="btn btn-primary" onClick={restart}>
                {t("common.retry")}
              </button>
            </>
          ) : (
            <>
              <p className="ar-hint" aria-live="polite">
                {slow && !message && category ? t("live.slow") : hint}
              </p>
              <div className="live-chips" ref={chipsRef} role="radiogroup" aria-label={t("live.typeGroup")}>
                {CATEGORIES.map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={c === category} className={c === category ? "chip chip-on" : "chip"} onClick={() => chooseCategory(c)}>
                    {tv(c)}
                  </button>
                ))}
              </div>
              <button type="button" className={slow ? "btn btn-primary live-photo" : "btn btn-text live-photo"} onClick={() => navigate(ean ? `/etiquette/${ean}` : "/etiquette")}>
                <IconCamera size={18} /> {t("common.takePhotoInstead")}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
