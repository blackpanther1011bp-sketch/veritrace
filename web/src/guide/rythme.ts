// Le téléphone suit-il ? On mesure le temps entre deux images ; s'il est trop long, l'image devient un peu moins fine. Mais si
// cela n'y change rien (le téléphone se limite lui-même à 30 images par seconde), on lui rend sa finesse.

/** images regardées avant de décider */
const LOT = 45;
/** au-delà, le mouvement paraît saccadé : 50 images par seconde */
const LENT = 1 / 50;
const MOINS = 1;

export class Rythme {
  private temps: number[] = [];
  /** la finesse d'avant le dernier essai, et le temps d'une image à ce moment-là */
  private avant: { finesse: number; duree: number } | null = null;
  private fini = false;

  /** `dt` : secondes depuis l'image d'avant. Renvoie la finesse à prendre, ou null si rien ne change. */
  image(dt: number, finesse: number): number | null {
    // une longue pause n'est pas une image lente : l'application était cachée, ou un fichier arrivait
    if (this.fini || dt >= 0.1) return null;
    this.temps.push(dt);
    if (this.temps.length < LOT) return null;
    const duree = this.temps.sort((a, b) => a - b)[Math.floor(LOT / 2)];
    this.temps = [];
    if (this.avant && duree > this.avant.duree * 0.93) {
      this.fini = true;
      return this.avant.finesse;
    }
    if (duree <= LENT || finesse <= MOINS) return null;
    this.avant = { finesse, duree };
    return Math.max(MOINS, Math.round(finesse * 8) / 10);
  }
}
