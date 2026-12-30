// Ce qu'on dit à l'avatar → ce qu'il comprend (parole.ts) → ce qu'il répond (voix.ts) et ce qu'il fait (monde.ts).
import type { Magasin } from "./monde";
import { repondre, type Ordre, type Reponse } from "./parole";
import { Oreille, Voix } from "./voix";

export interface EtatParole {
  /** ce qu'il dit */
  bulle: string | null;
  /** la phrase à laquelle il répond */
  toi: string | null;
  /** ce que le micro entend en ce moment */
  entendu: string;
  ecoute: boolean;
  /** la voix est transcrite sur l'appareil */
  surPlace: boolean;
  erreur: string | null;
  /** il attend un oui ou un non */
  question: boolean;
}
export const SILENCE: EtatParole = { bulle: null, toi: null, entendu: "", ecoute: false, surPlace: false, erreur: null, question: false };

export class Conversation {
  readonly voix = new Voix();
  private etat = SILENCE;
  private sujet: string | null = null;
  private attente: Ordre[] | null = null;
  private efface = 0;
  private oreille = new Oreille({
    entendu: (t, fini) => {
      if (!fini) return this.changer({ entendu: t });
      this.changer({ entendu: "" });
      if (t) this.demander(t);
    },
    etat: (ecoute) => {
      this.changer({ ecoute, entendu: "", surPlace: this.oreille.surPlace });
      this.magasin.ecoute = ecoute;
    },
    erreur: (erreur) => this.changer({ erreur }),
  });

  constructor(private magasin: Magasin, private onChange: (e: EtatParole) => void) {
    this.voix.onParle = (oui) => {
      this.oreille.suspendre(oui);
      if (!oui) {
        this.magasin.parler(false);
        window.clearTimeout(this.efface);
        this.efface = window.setTimeout(() => this.changer({ bulle: null, toi: null }), 5000);
      }
    };
  }

  /** Il répond et il agit. `visible` : la phrase vient de quelqu'un, on la montre dans la bulle. */
  demander(phrase: string, visible = true) {
    const m = this.magasin;
    const r = repondre(phrase, { articles: [...m.articles.values()], mains: m.mains(), rayon: m.rayonIci(), proche: m.etiquette(), sujet: this.sujet, attente: this.attente });
    this.repondre(r, visible ? phrase : null);
  }
  repondre(r: Reponse, toi: string | null = null) {
    this.voix.taire();
    if (r.sujet) this.sujet = r.sujet;
    this.attente = null;
    this.changer({ erreur: null, question: false });
    this.dire(r.texte, toi, r.geste);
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
    this.onChange = () => undefined;
    this.oreille.fermer();
    this.voix.taire();
  }
  private changer(e: Partial<EtatParole>) {
    this.etat = { ...this.etat, ...e };
    this.onChange(this.etat);
  }
}
