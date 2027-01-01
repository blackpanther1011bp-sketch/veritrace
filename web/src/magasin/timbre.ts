// Quelle voix choisir parmi celles de l'appareil : d'homme ou de femme, et qui sonne juste.
/** Ce que l'on sait d'une voix du téléphone ou du navigateur. */
type Timbre = Pick<SpeechSynthesisVoice, "name" | "lang" | "voiceURI">;
const LUI = /henri|r[ée]my|paul|claude|thomas|nicolas|antoine|alain|g[ée]rard|maurice|yves|lucien|daniel|mathieu/i;
const ELLE = /denise|[ée]lo[iï]se|vivienne|brigitte|c[ée]leste|coralie|jacqueline|jos[ée]phine|yvette|julie|hortense|audrey|aur[ée]lie|marie|am[ée]lie|virginie|charline|sylvie|chantal/i;
/** les voix de synthèse « Eloquence » d'Apple : métalliques, comme dans un tuyau. Le téléphone les donne mêlées aux autres. */
const TUYAU = /eloquence|\b(eddy|flo|grandma|grandpa|jacques|reed|rocko|sandy|shelley)\b/i;
/** La meilleure voix française pour lui ou pour elle ; jamais une voix métallique s'il y en a une autre. */
export function laquelle<V extends Timbre>(voix: readonly V[], sexe: string): { voix: V; accord: boolean } | null {
  const [oui, non] = sexe === "femme" ? [ELLE, LUI] : [LUI, ELLE];
  const note = (v: V) => (TUYAU.test(`${v.name} ${v.voiceURI}`) ? -20 : 0) + (oui.test(v.name) ? 4 : non.test(v.name) ? -4 : 0) + (/natural|premium|enhanced|am[ée]lior/i.test(`${v.name} ${v.voiceURI}`) ? 2 : 0) + (/^fr[-_]fr/i.test(v.lang) ? 1 : 0);
  const mieux = voix.filter((v) => /^fr/i.test(v.lang)).sort((a, b) => note(b) - note(a))[0];
  return mieux ? { voix: mieux, accord: !non.test(mieux.name) } : null;
}
