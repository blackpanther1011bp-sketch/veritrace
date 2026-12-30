// Parler et écouter, avec ce que le navigateur sait faire : gratuit, sans serveur à nous. L'avatar lit ses réponses à voix
// haute ; le micro ne s'ouvre que si l'on appuie sur « Parler ».
import { pourVoix } from "./parole";

/** Une voix d'homme en français si l'appareil en a une, sinon une voix française. */
function choisirVoix(): SpeechSynthesisVoice | null {
  const fr = (window.speechSynthesis?.getVoices() ?? []).filter((v) => v.lang.toLowerCase().startsWith("fr"));
  const homme = /henri|r[ée]my|paul|claude|thomas|nicolas|antoine|alain|g[ée]rard|jacques|maurice|yves|lucien/i;
  const note = (v: SpeechSynthesisVoice) => (homme.test(v.name) ? 4 : 0) + (/natural|premium|enhanced|am[ée]lior/i.test(v.name) ? 2 : 0) + (v.lang.toLowerCase() === "fr-fr" ? 1 : 0);
  return fr.sort((a, b) => note(b) - note(a))[0] ?? null;
}

export class Voix {
  muette = false;
  private file: { texte: string; debut: () => void; fin: () => void }[] = [];
  private enCours: { fin: () => void; minuteur: number } | null = null;
  /** ce qui se passe quand il commence et quand il a tout dit */
  onParle: (oui: boolean) => void = () => undefined;
  /** il commence cette phrase, puis il en est à ce caractère : les lèvres suivent */
  onPhrase: (texte: string) => void = () => undefined;
  onMot: (caractere: number) => void = () => undefined;

  constructor() {
    // certaines voix n'arrivent qu'après un premier appel
    window.speechSynthesis?.getVoices();
  }
  /** À appeler pendant un clic : sans cela, certains téléphones refusent de parler ensuite. */
  reveiller() {
    if (window.speechSynthesis) window.speechSynthesis.speak(new SpeechSynthesisUtterance(""));
  }
  /** Dit ce texte après ce qu'il est déjà en train de dire. */
  dire(texte: string, debut: () => void, fin: () => void = () => undefined) {
    this.file.push({ texte, debut, fin });
    if (!this.enCours) this.suivant();
  }
  /** Se tait tout de suite. */
  taire() {
    this.file = [];
    const c = this.enCours;
    this.enCours = null;
    if (c) window.clearTimeout(c.minuteur);
    window.speechSynthesis?.cancel();
    if (c) this.onParle(false);
  }
  private suivant() {
    const x = this.file.shift();
    if (!x) return;
    const lu = pourVoix(x.texte);
    // sans voix, on laisse le temps de lire la bulle
    const duree = 900 + lu.split(" ").length * 330;
    const voix = this.muette ? null : choisirVoix();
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
    // une phrase à la fois : les longs textes sont parfois coupés par le navigateur
    const phrases = lu.match(/[^.!?…]+[.!?…]*/g) ?? [lu];
    phrases.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p.trim());
      u.voice = voix;
      u.lang = voix.lang;
      u.rate = 1.06;
      u.pitch = 0.96;
      u.onstart = () => {
        entendue = true;
        this.onPhrase(p.trim());
      };
      u.onboundary = (e) => e.name === "word" && this.onMot(e.charIndex);
      if (i === phrases.length - 1) u.onend = u.onerror = finie;
      window.speechSynthesis.speak(u);
    });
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
        r.phrases = MOTS.map((m) => new Mot(m, 4));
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
