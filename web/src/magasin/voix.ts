// Parler et écouter, avec ce que le navigateur sait faire : gratuit, sans serveur à nous. L'avatar lit ses réponses à voix
// haute ; le micro ne s'ouvre que si l'on appuie sur « Parler ».
import { pourVoix } from "./parole";
import { laquelle } from "./timbre";

export class Voix {
  muette = false;
  private file: { texte: string; debut: () => void; fin: () => void; muet: boolean }[] = [];
  private enCours: { fin: () => void; minuteur: number } | null = null;
  /** la voix d'avant vient d'être coupée : le téléphone met un instant à se taire vraiment */
  private coupee = 0;
  /** une autre page de l'application, restée ouverte ailleurs, parle : une seule voix à la fois */
  private canal = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("vt_voix");
  /** la phrase en train d'être dite */
  dite: SpeechSynthesisUtterance | null = null;
  /** la voix d'un homme ou d'une femme, comme le guide */
  sexe = "homme";
  /** ce qui se passe quand il commence et quand il a tout dit */
  onParle: (oui: boolean) => void = () => undefined;
  /** il commence cette phrase, puis il en est à ce caractère : les lèvres suivent */
  onPhrase: (texte: string) => void = () => undefined;
  onMot: (caractere: number) => void = () => undefined;

  constructor() {
    // certaines voix n'arrivent qu'après un premier appel
    window.speechSynthesis?.getVoices();
    if (this.canal) this.canal.onmessage = () => this.taire();
  }
  /** La page se ferme : plus rien ne parle, et elle n'écoute plus les autres. */
  fermer() {
    this.taire();
    this.canal?.close();
  }
  /** À appeler pendant un clic : sans cela, certains téléphones refusent de parler ensuite. */
  reveiller() {
    if (window.speechSynthesis) window.speechSynthesis.speak(new SpeechSynthesisUtterance(""));
  }
  /** Dit ce texte après ce qu'il est déjà en train de dire. `muet` : sans voix, le temps de lire la bulle. */
  dire(texte: string, debut: () => void, fin: () => void = () => undefined, muet = false) {
    this.file.push({ texte, debut, fin, muet });
    if (!this.enCours) this.suivant();
  }
  /** Se tait tout de suite. */
  taire() {
    this.file = [];
    const c = this.enCours;
    this.enCours = null;
    if (c) window.clearTimeout(c.minuteur);
    const s = window.speechSynthesis;
    if (s?.speaking || s?.pending) this.coupee = performance.now();
    s?.cancel();
    if (c) this.onParle(false);
  }
  private suivant() {
    const x = this.file.shift();
    if (!x) return;
    const lu = pourVoix(x.texte);
    // sans voix, on laisse le temps de lire la bulle
    const duree = 900 + lu.split(" ").length * 330;
    const choisie = this.muette || x.muet ? null : laquelle(window.speechSynthesis?.getVoices() ?? [], this.sexe);
    const voix = choisie?.voix;
    let clos = false;
    const fin = () => {
      if (clos) return;
      clos = true;
      if (this.enCours?.fin !== fin) return;
      window.clearTimeout(this.enCours.minuteur);
      this.enCours = null;
      x.fin();
      if (this.file.length) this.suivant();
      else this.onParle(false);
    };
    this.enCours = { fin, minuteur: window.setTimeout(fin, voix ? duree * 2.2 + 3000 : duree) };
    x.debut();
    this.onParle(true);
    if (!voix) return this.onPhrase(lu);
    // certains navigateurs annoncent des voix mais ne disent rien : la phrase « finit » sans avoir commencé.
    // On garde alors la bulle et les lèvres le temps de la lire.
    let entendue = false;
    const finie = () => {
      if (entendue) return fin();
      if (clos || this.enCours?.fin !== fin) return;
      window.clearTimeout(this.enCours.minuteur);
      this.enCours.minuteur = window.setTimeout(fin, duree);
      this.onPhrase(lu);
    };
    // une phrase après l'autre, jamais deux en attente : les longs textes sont parfois coupés, et deux phrases en file se
    // chevauchent sur certains téléphones
    const phrases = lu.match(/[^.!?…]+[.!?…]*/g) ?? [lu];
    const prononcer = (i: number) => {
      if (clos || this.enCours?.fin !== fin) return;
      const p = phrases[i].trim();
      const u = new SpeechSynthesisUtterance(p);
      u.voice = voix;
      u.lang = voix.lang;
      // à sa vitesse et à sa hauteur d'origine : les changer la fait résonner
      // un peu plus lent que la normale : on l'écoute dans un magasin, en regardant autre chose
      u.rate = 0.9;
      u.pitch = choisie!.accord ? 1 : this.sexe === "femme" ? 1.25 : 0.8;
      u.onstart = () => {
        entendue = true;
        if (this.enCours?.fin === fin) this.onPhrase(p);
      };
      u.onboundary = (e) => e.name === "word" && this.enCours?.fin === fin && this.onMot(e.charIndex);
      u.onend = u.onerror = () => (i + 1 < phrases.length ? prononcer(i + 1) : finie());
      // gardée en vie : sinon certains navigateurs l'oublient avant la fin
      this.dite = u;
      window.speechSynthesis.speak(u);
    };
    this.canal?.postMessage("");
    const attendre = 160 - (performance.now() - this.coupee);
    if (attendre > 0) window.setTimeout(() => prononcer(0), attendre);
    else prononcer(0);
  }
}

// ── écouter ─────────────────────────────────────────────────────────────────────────────────────────────────────────
interface Reconnaissance extends EventTarget {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  phrases?: unknown[];
  start(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}
interface Fabrique {
  new (): Reconnaissance;
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string>;
}
const fabrique = () => {
  const w = window as unknown as { SpeechRecognition?: Fabrique; webkitSpeechRecognition?: Fabrique };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
export const saitEcouter = () => !!fabrique();

const ERREURS: Record<string, string> = {
  "not-allowed": "Le micro est bloqué. Autorise-le dans ton navigateur, ou écris-moi.",
  "service-not-allowed": "Ce navigateur ne permet pas la dictée. Écris-moi, ou essaie avec Chrome ou Edge.",
  "audio-capture": "Je ne trouve pas de micro. Branche-en un, ou écris-moi.",
  network: "La dictée a besoin d'Internet. Vérifie la connexion, ou écris-moi.",
  "language-not-supported": "La dictée en français n'est pas disponible ici. Écris-moi.",
};
/** Le guide de la réalité augmentée vouvoie. */
export const poliment = (m: string) => m.replace("Autorise-le dans ton navigateur, ou écris-moi", "Autorisez-le dans les réglages, ou écrivez votre question").replace("Écris-moi, ou essaie", "Écrivez votre question, ou essayez").replace("Branche-en un, ou écris-moi", "Branchez-en un, ou écrivez votre question").replace("Vérifie la connexion, ou écris-moi", "Vérifiez la connexion, ou écrivez votre question").replace("Écris-moi.", "Écrivez votre question.");

/** Les mots du magasin : quand la dictée se fait sur l'appareil, elle les attend. */
const MOTS = ["T-shirt", "T-shirts", "chemise", "chemises", "pull", "pulls", "jean", "jeans", "pantalon", "pantalons", "robe", "robes", "veste", "vestes", "décroche", "raccroche", "compare", "le mieux noté", "le moins bon", "VeriTrace"];

export class Oreille {
  /** conversation ouverte : on réécoute après chaque réponse */
  active = false;
  /** la voix est transcrite sur l'appareil, rien ne part */
  surPlace = false;
  private r: Reconnaissance | null = null;
  private pause = false;
  private sansMots = false;
  constructor(
    private on: {
      /** ce qui s'entend pour l'instant */
      pendant: (texte: string) => void;
      /** une phrase finie, avec ses autres lectures possibles */
      phrase: (lectures: string[]) => void;
      etat: (active: boolean) => void;
      /** le micro écoute vraiment, à cet instant */
      pret: (oui: boolean) => void;
      erreur: (message: string) => void;
    },
    /** les mots qu'elle doit attendre */
    private mots: readonly string[] = MOTS,
  ) {}

  async ouvrir() {
    const F = fabrique();
    if (!F) return this.on.erreur(ERREURS["service-not-allowed"]);
    this.active = true;
    this.on.etat(true);
    // si le français est déjà installé dans le navigateur, la voix reste sur l'appareil
    this.surPlace = (await F.available?.({ langs: ["fr-FR"], processLocally: true }).catch(() => "")) === "available";
    if (this.active) {
      this.on.etat(true);
      this.ecouter();
    }
  }
  fermer() {
    this.active = false;
    this.couper();
    this.on.etat(false);
  }
  /** Il parle : on ferme l'oreille, sinon il s'entendrait lui-même. */
  suspendre(oui: boolean) {
    this.pause = oui;
    if (oui) this.couper();
    // le temps que le haut-parleur se taise
    else if (this.active) window.setTimeout(() => this.ecouter(), 180);
  }
  private couper() {
    const { r } = this;
    this.r = null;
    r?.abort();
    this.on.pret(false);
  }
  private ecouter() {
    const F = fabrique();
    if (!F || this.r || this.pause || !this.active) return;
    const r = new F();
    r.lang = "fr-FR";
    r.interimResults = true;
    // sur ordinateur, l'écoute continue à travers les silences : le début de la phrase suivante n'est pas perdu
    r.continuous = !window.matchMedia("(pointer: coarse)").matches;
    r.maxAlternatives = 6;
    if (this.surPlace) r.processLocally = true;
    const Mot = (window as unknown as { SpeechRecognitionPhrase?: new (t: string, force: number) => unknown }).SpeechRecognitionPhrase;
    if (Mot && "phrases" in r && !this.sansMots) {
      try {
        r.phrases = this.mots.map((m) => new Mot(m, 4));
      } catch {
        this.sansMots = true;
      }
    }
    r.onstart = () => this.r === r && this.on.pret(true);
    r.onresult = (e) => {
      if (this.r !== r) return;
      let pendant = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const x = e.results[i];
        const lectures = Array.from({ length: x.length }, (_, j) => x[j].transcript.trim()).filter(Boolean);
        if (x.isFinal && lectures.length) this.on.phrase(lectures);
        else pendant += ` ${lectures[0] ?? ""}`;
        if (this.r !== r) return; // il répond déjà
      }
      this.on.pendant(pendant.trim());
    };
    r.onerror = (e) => {
      if (this.r !== r) return;
      // la dictée en ligne ne prend pas de liste de mots ; celle de l'appareil peut manquer : on recommence sans
      if (e.error === "phrases-not-supported") return void (this.sansMots = true);
      if (e.error === "language-not-supported" && this.surPlace) return void (this.surPlace = false);
      const m = ERREURS[e.error];
      if (!m) return; // silence : on continue
      this.active = false;
      this.on.etat(false);
      this.on.erreur(m);
    };
    r.onend = () => {
      if (this.r !== r) return;
      this.r = null;
      this.on.pret(false);
      // un long silence ferme l'écoute : on la rouvre tant que la conversation est ouverte
      if (this.active && !this.pause) window.setTimeout(() => this.ecouter(), 60);
    };
    this.r = r;
    try {
      r.start();
    } catch {
      this.r = null;
    }
  }
}
