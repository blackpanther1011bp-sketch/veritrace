// Ce qu'on dit à l'avatar → ce qu'il entend (ouie.ts) → ce qu'il comprend (parole.ts) → ce qu'il répond (voix.ts) et ce qu'il fait (monde.ts).
import { charger, comprendre, type Classeur } from "../guide/comprendre";
import { PETITS } from "../guide/savoir";
import type { Demande } from "./allure";
import { TYPES } from "./articles";
import type { Magasin } from "./monde";
import { entendre, exercice, inachevee, retenir, type Appris, type Entendu } from "./ouie";
import { estNon, estOui, marqueDans, repondre, simplifier, typeDans, type Contexte, type Ordre, type Reponse } from "./parole";
import { Oreille, Voix } from "./voix";

export interface EtatParole {
  /** ce qu'il dit */
  bulle: string | null;
  /** la phrase à laquelle il répond */
  toi: string | null;
  /** ce que le micro entend en ce moment */
  entendu: string;
  ecoute: boolean;
  /** le micro écoute à cet instant ; sinon il parle, ou le micro s'ouvre */
  pret: boolean;
  /** il est en train de parler */
  parle: boolean;
  /** la voix est transcrite sur l'appareil */
  surPlace: boolean;
  erreur: string | null;
  /** il attend un oui ou un non */
  question: boolean;
  /** il apprend une voix */
  lecon: boolean;
}
export const SILENCE: EtatParole = { bulle: null, toi: null, entendu: "", ecoute: false, pret: false, parle: false, surPlace: false, erreur: null, question: false, lecon: false };

/** Les mots appris restent sur cet appareil. */
const CLE = "vt_voix";
const lireAppris = (): Appris => {
  try {
    return JSON.parse(localStorage.getItem(CLE) ?? "{}") as Appris;
  } catch {
    return {};
  }
};

export class Conversation {
  readonly voix = new Voix();
  private etat = SILENCE;
  private sujet: string | null = null;
  private attente: Ordre[] | null = null;
  private doute: Entendu["doute"] | null = null;
  private appris = lireAppris();
  private efface = 0;
  /** début de phrase resté en l'air : « montre-moi les… » */
  private reste = "";
  private patience = 0;
  private lecon = -1;
  private oreille = new Oreille({
    pendant: (t) => {
      if (t) window.clearTimeout(this.patience);
      this.changer({ entendu: `${this.reste} ${t}`.trim() });
    },
    phrase: (lectures) => {
      window.clearTimeout(this.patience);
      const entieres = lectures.map((t) => `${this.reste} ${t}`.trim());
      this.reste = "";
      if (this.lecon >= 0) return this.lire(lectures);
      if (!inachevee(entieres[0])) return this.ecouter(entieres);
      this.reste = entieres[0];
      this.changer({ entendu: this.reste });
      this.patience = window.setTimeout(() => {
        this.reste = "";
        this.ecouter(entieres);
      }, 1900);
    },
    pret: (pret) => this.changer(pret ? { pret } : { pret, entendu: "" }),
    etat: (ecoute) => {
      this.reste = "";
      if (!ecoute) this.lecon = -1;
      this.changer({ ecoute, entendu: "", surPlace: this.oreille.surPlace, lecon: this.lecon >= 0 });
      this.magasin.ecoute = ecoute;
    },
    erreur: (erreur) => this.changer({ erreur }),
  });

  private classeur: Classeur | null = null;
  /** on lui a demandé de changer d'allure */
  onAllure: (d: Demande) => void = () => undefined;

  constructor(private magasin: Magasin, private onChange: (e: EtatParole) => void) {
    void charger().then((c) => (this.classeur = c));
    this.voix.onParle = (oui) => {
      this.oreille.suspendre(oui);
      this.changer({ parle: oui });
      if (!oui) {
        this.magasin.parler(false);
        window.clearTimeout(this.efface);
        this.efface = window.setTimeout(() => this.changer({ bulle: null, toi: null }), 5000);
      }
    };
    this.voix.onPhrase = (t) => this.magasin.levres(t);
    this.voix.onMot = (i) => this.magasin.mot(i);
  }

  private contexte(): Contexte {
    const m = this.magasin;
    return { articles: [...m.articles.values()], mains: m.mains(), rayon: m.rayonIci(), proche: m.etiquette(), sujet: this.sujet, attente: this.attente };
  }
  /** Il répond et il agit. `visible` : la phrase vient de quelqu'un, on la montre dans la bulle. */
  demander(phrase: string, visible = true) {
    if (visible) this.ecouter([phrase]);
    else this.repondre(repondre(phrase, this.contexte()));
  }
  /** Une phrase dite ou écrite, avec les autres lectures que propose la dictée. */
  private ecouter(lectures: string[]) {
    this.changer({ entendu: "" });
    const { doute } = this;
    this.doute = null;
    if (doute && estOui(lectures[0])) {
      // il avait bien deviné : la prochaine fois, il ne redemandera pas
      this.retenir([doute.mots], doute.type);
      return this.repondre(repondre(doute.phrase, this.contexte()), doute.phrase);
    }
    if (doute && estNon(lectures[0])) return this.repondre({ texte: "D'accord. Redis-le autrement, ou touche le nom du rayon en haut.", ordres: [{ fais: "regarder" }] }, lectures[0]);
    if (lectures.some((t) => /apprends? .*(ma )?voix|tu (me )?comprends? mal/i.test(t))) return this.apprendre();
    const e = entendre(lectures, this.contexte(), this.appris);
    const su = this.savoir(lectures, e.reponse);
    if (su) return this.repondre(su, lectures[0]);
    this.repondre(e.reponse, e.phrase);
    if (e.doute) {
      this.doute = e.doute;
      this.changer({ question: true });
    }
  }

  /** Une question sur le projet, la méthode, le greenwashing ou les lois : il en sait plus que les règles du magasin. */
  private savoir(lectures: string[], r: Reponse): Reponse | null {
    if (!this.classeur || r.allure || r.ordres.some((o) => o.fais !== "regarder")) return null;
    const p = simplifier(lectures[0]);
    const c = this.contexte();
    // un vêtement, une marque ou « cette note » : c'est du magasin qu'on parle
    if (r.compris !== false && (typeDans(p) || marqueDans(p, c.articles.map((a) => a.marque)) || / (cette|sa|ce|celui|celle) /.test(p))) return null;
    const s = comprendre(lectures, this.classeur);
    if (s.sorte === "petit" && (s.petit === "argent" || s.petit === "prive")) return { texte: PETITS[s.petit].texte, geste: "non", ordres: [{ fais: "regarder" }] };
    if (s.sorte !== "sujet" || ["guide", "aide", "alternatives", "marque"].includes(s.sujet.id)) return null;
    return { texte: s.sujet.phrases.map((x) => x.texte).join(" "), geste: "expliquer", ordres: [{ fais: "regarder" }] };
  }

  // ── apprendre une voix : sept phrases à répéter ───────────────────────────────────────────────────────────────────
  apprendre() {
    this.doute = null;
    if (!this.oreille.active) this.micro();
    this.lecon = 0;
    this.changer({ lecon: true });
    this.repondre({ texte: `D'accord, j'apprends ta voix. Répète après moi : ${exercice(TYPES[0])}.`, ordres: [{ fais: "regarder" }] });
  }
  private lire(lectures: string[]) {
    const type = TYPES[this.lecon];
    const mots = retenir(lectures);
    this.retenir(mots, type);
    this.lecon++;
    const suite = TYPES[this.lecon];
    if (suite) return this.repondre({ texte: `${this.lecon === 1 ? "Très bien. Ensuite" : "Oui"} : ${exercice(suite)}.`, ordres: [] }, lectures[0]);
    this.lecon = -1;
    this.changer({ lecon: false });
    this.repondre({ texte: "Merci ! Maintenant je reconnais mieux ta voix. Essaie : décroche le jean le mieux noté.", geste: "oui", ordres: [{ fais: "regarder" }] }, lectures[0]);
  }
  arreterLecon() {
    this.lecon = -1;
    this.changer({ lecon: false });
    this.repondre({ texte: "On s'arrête là. Qu'est-ce que je te montre ?", ordres: [] });
  }
  private retenir(mots: string[], type: string) {
    for (const m of mots) this.appris[m] = type;
    try {
      localStorage.setItem(CLE, JSON.stringify(this.appris));
    } catch {
      // stockage refusé : appris pour cette visite seulement
    }
  }

  repondre(r: Reponse, toi: string | null = null) {
    this.voix.taire();
    if (r.sujet) this.sujet = r.sujet;
    this.attente = null;
    this.changer({ erreur: null, question: false });
    this.dire(r.texte, toi, r.geste);
    if (r.allure) return this.onAllure(r.allure);
    this.magasin.executer(r.ordres, (fait) => {
      if (!fait) return;
      if (r.apres) this.dire(r.apres, null, "expliquer");
      if (r.attente) {
        this.attente = r.attente;
        this.changer({ question: true });
      }
    });
  }
  private dire(texte: string, toi: string | null, geste?: Reponse["geste"]) {
    this.voix.dire(texte, () => {
      window.clearTimeout(this.efface);
      this.changer({ bulle: texte, toi });
      this.magasin.parler(true, geste);
    });
  }

  micro() {
    // il parle : on le coupe, et on l'écoute tout de suite
    if (this.oreille.active && this.magasin.parle()) return this.voix.taire();
    if (this.oreille.active) return this.oreille.fermer();
    this.voix.taire();
    this.changer({ erreur: null });
    void this.oreille.ouvrir();
  }
  son(actif: boolean) {
    this.voix.muette = !actif;
    if (!actif) this.voix.taire();
  }
  fermer() {
    window.clearTimeout(this.efface);
    window.clearTimeout(this.patience);
    this.onChange = () => undefined;
    this.oreille.fermer();
    this.voix.fermer();
  }
  private changer(e: Partial<EtatParole>) {
    this.etat = { ...this.etat, ...e };
    this.onChange(this.etat);
  }
}
