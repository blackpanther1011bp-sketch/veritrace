// Ce qu'il dit à voix haute : des phrases enregistrées d'avance (enregistres.ts), la même voix sur tous les téléphones, avec de
// vrais silences. S'il manque un seul morceau, ou sans réseau, c'est la voix du téléphone qui parle, du début à la fin.
import { relireSons, type Son } from "../magasin/bouche";
import { Voix } from "../magasin/voix";
import { adresse, empreinte, morceaux } from "./enregistres";
import type { Phrase } from "./explication";

/** entre deux morceaux d'une même phrase, puis entre deux phrases, en secondes */
const SOUFFLE = 0.22;
const PAUSE = 0.5;

/** Une marque arrivée au registre après l'enregistrement : il dit tout le reste, son nom se lit dans la bulle. */
const facultatif = (texte: string) => texte.startsWith("De la marque ");

/** Ce qu'on entend en ce moment : les sons de l'enregistrement, et où on en est, en secondes. */
export interface Suivi {
  sons: Son[];
  heure: () => number;
}
/** Le premier instant où l'on entend quelque chose. Certains téléphones gardent un court silence au début des MP3, d'autres non. */
function depart(son: AudioBuffer): number {
  const x = son.getChannelData(0);
  const i = x.findIndex((v) => Math.abs(v) > 0.02);
  return Math.max(0, i) / son.sampleRate;
}

interface AParler {
  phrase: Phrase;
  debut: () => void;
  fin: () => void;
}

export class Conteur {
  onParle: (oui: boolean) => void = () => undefined;
  /** il commence ce morceau ; `duree` en secondes si on la connaît, et `suivi` si on connaît ses sons : les lèvres les suivent */
  onPhrase: (texte: string, duree?: number, suivi?: Suivi) => void = () => undefined;
  onMot: (caractere: number) => void = () => undefined;
  private secours = new Voix();
  private sons = new Map<string, Promise<AudioBuffer>>();
  private prets = new Map<string, AudioBuffer>();
  private levres = new Map<string, Record<string, string>>();
  private sortie: AudioContext | null = null;
  private file: AParler[] = [];
  private enCours: AParler | null = null;
  private source: AudioBufferSourceNode | null = null;
  private minuteur = 0;
  private canal = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("vt_voix");
  private qui = "homme";
  private silence = false;
  /** tout est téléchargé pour cette voix */
  private complet = "";
  /** décidé à la première phrase, et gardé : on ne change pas de voix au milieu d'une visite */
  private mode: "sons" | "telephone" | null = null;

  constructor() {
    this.secours.onParle = (oui) => this.onParle(oui);
    this.secours.onPhrase = (t) => this.onPhrase(t);
    this.secours.onMot = (c) => this.onMot(c);
    // une autre page de l'application se met à parler : celle-ci se tait
    if (this.canal) this.canal.onmessage = () => this.source && this.taire();
  }
  set sexe(s: string) {
    if (s !== this.qui) this.mode = null;
    this.qui = this.secours.sexe = s;
  }
  set muette(oui: boolean) {
    this.silence = this.secours.muette = oui;
  }

  /** Télécharge d'avance tout ce qu'il dira. Renvoie faux si un morceau manque : le téléphone parlera à sa place. */
  async preparer(phrases: readonly Phrase[]): Promise<boolean> {
    const qui = this.qui;
    const textes = [...new Set(phrases.flatMap(morceaux))];
    // sans ce fichier, il parle quand même : la bouche devine les sons
    if (!this.levres.has(qui)) void fetch(`/voix/levres-${qui}.json`).then((r) => r.json()).then((j: Record<string, string>) => this.levres.set(qui, j), () => undefined);
    try {
      await Promise.all(textes.map((t) => this.charger(adresse(t, qui)).catch((e: unknown) => { if (!facultatif(t)) throw e; })));
      this.complet = qui;
      return true;
    } catch {
      return false;
    }
  }
  private charger(a: string): Promise<AudioBuffer> {
    let p = this.sons.get(a);
    if (!p) {
      p = (async () => {
        const r = await fetch(a);
        // une adresse inconnue renvoie la page de l'application, pas un son
        if (!r.ok || !(r.headers.get("content-type") ?? "").startsWith("audio/")) throw new Error(a);
        const son = await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(await r.arrayBuffer());
        this.prets.set(a, son);
        return son;
      })();
      p.catch(() => this.sons.delete(a));
      this.sons.set(a, p);
    }
    return p;
  }

  /** À appeler pendant un appui : sans cela, le téléphone refuse le son. */
  reveiller() {
    this.secours.reveiller();
    // iPhone en mode silencieux : ce n'est pas une sonnerie, c'est une voix qu'on a demandée
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback";
    try {
      this.sortie ??= new AudioContext();
      void this.sortie.resume();
      // un son vide, tout de suite : c'est lui qui ouvre le haut-parleur
      const vide = this.sortie.createBufferSource();
      vide.buffer = this.sortie.createBuffer(1, 1, 22_050);
      vide.connect(this.sortie.destination);
      vide.start();
    } catch {
      this.sortie = null;
    }
  }

  /** Le micro s'ouvre ou se ferme. Sur iPhone, une page réglée pour parler seulement ne peut pas écouter. */
  micro(ouvert: boolean) {
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = ouvert ? "play-and-record" : "playback";
  }

  /** Dit cette phrase après celles qui attendent. */
  dire(phrase: Phrase, debut: () => void, fin: () => void = () => undefined) {
    this.mode ??= this.complet === this.qui && this.sortie ? "sons" : "telephone";
    const sait = this.mode === "sons" && !this.silence && !!this.sortie && morceaux(phrase).every((t) => facultatif(t) || this.prets.has(adresse(t, this.qui)));
    if (!sait && !this.enCours) return this.secours.dire(phrase.texte, debut, fin);
    this.file.push({ phrase, debut, fin });
    if (!this.enCours) this.suivante();
  }
  taire() {
    this.file = [];
    const parlait = !!this.enCours;
    this.enCours = null;
    window.clearTimeout(this.minuteur);
    this.couper();
    this.secours.taire();
    if (parlait) this.onParle(false);
  }
  fermer() {
    this.taire();
    this.secours.fermer();
    this.canal?.close();
    void this.sortie?.close().catch(() => undefined);
    this.sortie = null;
  }
  private couper() {
    const s = this.source;
    this.source = null;
    if (!s) return;
    s.onended = null;
    try {
      s.stop();
    } catch {
      // déjà fini
    }
  }
  private suivante() {
    const x = (this.enCours = this.file.shift() ?? null);
    if (!x) return this.onParle(false);
    this.canal?.postMessage("");
    x.debut();
    this.onParle(true);
    const liste = morceaux(x.phrase);
    const jouer = (i: number, reveille = false) => {
      if (this.enCours !== x) return;
      const a = adresse(liste[i], this.qui);
      const son = this.prets.get(a);
      const attendre = (s: number, suite: () => void) => (this.minuteur = window.setTimeout(() => this.enCours === x && suite(), s * 1000));
      const apres = () => {
        this.couper();
        if (i + 1 < liste.length) return attendre(SOUFFLE, () => jouer(i + 1));
        attendre(PAUSE, () => {
          this.enCours = null;
          x.fin();
          // `fin` a pu lancer autre chose
          if (!this.enCours) this.suivante();
        });
      };
      if (!son || !this.sortie) return void apres();
      const sortie = this.sortie;
      // le micro ou un appel a pu arrêter le son du téléphone : on le rouvre avant de parler
      if (sortie.state !== "running" && !reveille) {
        const suite = () => this.enCours === x && this.source === null && jouer(i, true);
        void sortie.resume().then(suite, suite);
        this.minuteur = window.setTimeout(suite, 700);
        return;
      }
      window.clearTimeout(this.minuteur);
      const s = sortie.createBufferSource();
      s.buffer = son;
      s.connect(sortie.destination);
      const debut = sortie.currentTime + 0.02;
      s.start(debut);
      this.source = s;
      const code = this.levres.get(this.qui)?.[empreinte(liste[i])];
      if (code) {
        const { depart: prevu, sons } = relireSons(code);
        const zero = debut + depart(son) - prevu;
        // entre le calcul du son et le haut-parleur, il y a un délai, long avec un casque sans fil
        this.onPhrase(liste[i], son.duration, { sons, heure: () => sortie.currentTime - (sortie.outputLatency || sortie.baseLatency || 0) - zero });
      } else this.onPhrase(liste[i], son.duration);
      // la fin du son est comptée, pas attendue : un appel ou un écran verrouillé ne laisse pas le guide muet pour toujours
      attendre(son.duration + 0.02, apres);
    };
    jouer(0);
  }
}
