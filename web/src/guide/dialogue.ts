// Lui parler, lui écrire, ou toucher une question : ce qu'il entend → ce qu'il comprend (comprendre.ts) → ce qu'il répond
// (savoir.ts). Tout se décide dans le téléphone ; le micro ne s'ouvre que si l'on appuie.
import { Oreille, poliment, saitEcouter } from "../magasin/voix";
import { charger, comprendre } from "./comprendre";
import type { Scene } from "./explication";
import { sujet, type Petit, type Sujet } from "./savoir";

export interface EtatDialogue {
  /** la question à laquelle il répond */
  toi: string | null;
  source: string | null;
  /** les questions qu'on peut toucher maintenant */
  idees: Sujet[];
  /** ce que le micro entend en ce moment */
  entendu: string;
  ecoute: boolean;
  /** le micro écoute à cet instant ; sinon il parle, ou le micro s'ouvre */
  pret: boolean;
  surPlace: boolean;
  erreur: string | null;
}
const DEBUT = ["greenwashing", "veritrace", "note", "concurrents", "lois", "gestes"];
export const sujets = (ids: readonly string[]): Sujet[] => ids.map(sujet).filter((s): s is Sujet => !!s);
export const REPOS: EtatDialogue = { toi: null, source: null, idees: sujets(DEBUT), entendu: "", ecoute: false, pret: false, surPlace: false, erreur: null };
const MOTS = ["greenwashing", "VeriTrace", "Ecobalyse", "écoblanchiment", "fast fashion", "passeport numérique", "coût environnemental", "label", "Clear Fashion", "Good On You", "polyester", "HESTIM", "Shein", "salaire vital", "alternatives"];

/** Ce que le guide fait de la réponse. */
export interface Agir {
  sujet: (s: Sujet) => void;
  petit: (p: Petit) => void;
  /** renvoie faux si cette partie n'existe pas pour ce vêtement */
  scene: (s: Scene) => boolean;
  taire: () => void;
  encore: () => void;
}

export class Dialogue {
  static sait = saitEcouter;
  private etat = REPOS;
  private dernier: Sujet | null = null;
  /** il vient de demander « est-ce l'une de ces questions ? » */
  private propose: Sujet[] = [];
  private tour = 0;
  private oreille = new Oreille(
    {
      pendant: (entendu) => this.changer({ entendu }),
      phrase: (lectures) => void this.demander(lectures),
      pret: (pret) => this.changer(pret ? { pret } : { pret, entendu: "" }),
      etat: (ecoute) => {
        this.onMicro(ecoute);
        this.changer({ ecoute, entendu: "", surPlace: this.oreille.surPlace });
      },
      erreur: (m) => this.changer({ erreur: poliment(m) }),
    },
    MOTS,
  );
  onMicro: (ouvert: boolean) => void = () => undefined;

  constructor(private agir: Agir, private onChange: (e: EtatDialogue) => void) {}

  /** Une phrase dite ou écrite, avec les autres lectures que propose la dictée. */
  async demander(lectures: string[]) {
    const tour = ++this.tour;
    this.changer({ entendu: "", erreur: null });
    const c = await charger();
    if (tour !== this.tour) return;
    if (!c) return this.changer({ erreur: "Vérifiez la connexion, ou touchez une question." });
    const r = comprendre(lectures, c, this.propose);
    const { propose } = this;
    this.propose = [];
    const toi = lectures[0];
    if (r.sorte === "choix") return this.repondre(propose[r.rang]);
    if (r.sorte === "sujet") return this.repondre(r.sujet, toi);
    if (r.sorte === "scene") {
      if (this.agir.scene(r.scene)) return this.changer({ toi, source: null });
      return this.repondre(sujet(r.scene === "mieux" ? "alternatives" : r.scene === "climat" ? "carbone" : "acv")!, toi);
    }
    if (r.sorte === "ordre") {
      if (r.ordre === "stop") return this.agir.taire();
      if (r.ordre === "encore") return this.agir.encore();
      return this.repondre(sujet(this.dernier?.suite[0] ?? "greenwashing")!);
    }
    if (r.sorte === "doute") this.propose = r.sujets;
    const idees = r.sorte === "doute" ? r.sujets : (r.sujets ?? sujets(DEBUT));
    this.changer({ toi, source: null, idees });
    this.agir.petit(r.sorte === "doute" ? "doute" : r.petit);
  }
  /** On a touché une question, ou il l'a reconnue. */
  repondre(s: Sujet, toi = s.question) {
    this.tour++;
    this.propose = [];
    this.dernier = s;
    this.changer({ toi, source: s.source ?? null, idees: sujets(s.suite), erreur: null });
    this.agir.sujet(s);
  }

  /** Pendant un appui. */
  micro() {
    this.changer({ erreur: null });
    if (this.oreille.active) return this.oreille.fermer();
    this.agir.taire();
    void this.oreille.ouvrir();
  }
  /** Il parle : l'oreille se ferme, sinon il s'entendrait lui-même. */
  parle(oui: boolean) {
    this.oreille.suspendre(oui);
  }
  fermer() {
    this.tour++;
    this.propose = [];
    if (this.oreille.active) this.oreille.fermer();
  }
  private changer(e: Partial<EtatDialogue>) {
    this.etat = { ...this.etat, ...e };
    this.onChange(this.etat);
  }
}
