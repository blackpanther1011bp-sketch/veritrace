// Le registre officiel écrit beaucoup de marques en capitales. Affichage seulement : la base garde le nom déclaré.

const LIAISONS = new Set(["ET", "DE", "DES", "DU", "LA", "LE", "LES", "OU", "AU", "EN", "A", "D", "L", "S"]);
const SIGLES = new Set(["SA", "SAS", "AG", "AS", "LTD"]);
const majuscule = (mot: string) => mot[0] + mot.slice(1).toLowerCase();

/** « BONNETERIE CEVENOLE » → « Bonneterie Cevenole » ; les noms courts (« IRO », « CMC ») et les sigles restent tels quels. */
export function nomMarque(nom: string): string {
  const propre = nom.replace(/\s+/g, " ").trim();
  if (propre !== propre.toUpperCase() || !/\p{L}{4,}/u.test(propre)) return propre;
  return propre.replace(/\p{L}+/gu, (mot, place: number) => {
    if (LIAISONS.has(mot)) return place === 0 ? majuscule(mot) : mot.toLowerCase();
    if (SIGLES.has(mot)) return mot;
    return mot.length >= 4 || /[AEIOUY]/.test(mot) ? majuscule(mot) : mot;
  });
}
