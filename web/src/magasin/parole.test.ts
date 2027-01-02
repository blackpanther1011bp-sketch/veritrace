import assert from "node:assert/strict";
import { test } from "node:test";
import { articlesDe, TYPES } from "./articles.ts";
import { comparaison, pourVoix, repondre, type Contexte, type Ordre } from "./parole.ts";

const articles = TYPES.flatMap((t) => articlesDe(t));
const ean = (marque: string, type: string) => articles.find((a) => a.marque === marque && a.category === type)!.ean;
const c = (x: Partial<Contexte> = {}): Contexte => ({ articles, mains: { D: null, G: null }, rayon: null, proche: null, sujet: null, attente: null, ...x });
/** « rayon Jean », « prendre Lagoped », « poser Kiabi »… */
const faits = (o: Ordre[]) => o.map((x) => (x.fais === "rayon" ? `rayon ${x.type}` : "ean" in x ? `${x.fais} ${articles.find((a) => a.ean === x.ean)!.marque}` : x.fais === "pas" ? x.sens : x.fais));
const verifier = (cas: [string, string[], Partial<Contexte>?][]) => {
  for (const [phrase, attendu, contexte] of cas) assert.deepEqual(faits(repondre(phrase, c(contexte)).ordres), attendu, phrase);
};

test("aller à un rayon, dit de plusieurs façons", () => {
  verifier([
    ["Emmène-moi aux jeans", ["rayon Jean"]],
    ["on va voir les robes", ["rayon Robe"]],
    ["où sont les tee-shirts ?", ["rayon T-shirt"]],
    ["Montre-moi les vestes s'il te plaît", ["rayon Veste"]],
    ["les pulls", ["rayon Pull"]],
    ["je cherche des chemises", ["rayon Chemise"]],
    ["va au rayon pantalon", ["rayon Pantalon"]],
  ]);
});

test("décrocher un vêtement : note, marque, couleur, rang, superlatif", () => {
  verifier([
    ["décroche le t-shirt le mieux noté", ["prendre Lagoped", "montrer"]],
    ["prends le jean Levi's", ["prendre Levi's", "montrer"]],
    ["prends le jean levis", ["prendre Levi's", "montrer"]],
    ["montre-moi le pire pull", ["prendre Gémo", "montrer"]],
    ["prends le t-shirt le moins polluant", ["prendre Lagoped", "montrer"]],
    ["et le plus polluant", ["prendre La Halle", "montrer"], { rayon: "T-shirt" }],
    ["donne-moi une robe notée C", ["prendre Pimkie", "montrer"]],
    ["prends un jean", ["prendre 1083", "montrer"]],
    ["prends le dernier", ["prendre Superdry", "montrer"], { rayon: "Veste" }],
    ["décroche-le", ["prendre Loom", "montrer"], { proche: ean("Loom", "Chemise"), rayon: "Chemise" }],
    ["le vêtement le moins polluant du magasin", ["prendre Lagoped", "montrer"], { rayon: "Jean" }],
    ["montre-moi la chemise qui habite", ["prendre Kiabi", "montrer"]],
    ["le suivant", ["prendre Maison Lemahieu", "montrer"], { sujet: ean("Lagoped", "T-shirt"), rayon: "T-shirt" }],
  ]);
});

test("une main se libère si les deux sont prises", () => {
  const mains = { D: ean("Lagoped", "T-shirt"), G: ean("1083", "Jean") };
  verifier([["prends le t-shirt le moins bon", ["poser 1083", "prendre La Halle", "montrer"], { mains }]]);
});

test("raccrocher", () => {
  const mains = { D: ean("Lagoped", "T-shirt"), G: ean("La Halle", "T-shirt") };
  verifier([
    ["repose tout", ["poser Lagoped", "poser La Halle", "regarder"], { mains }],
    ["raccroche le La Halle", ["poser La Halle", "regarder"], { mains }],
    ["raccroche le moins bon", ["poser La Halle", "regarder"], { mains }],
    ["repose celui de gauche", ["poser La Halle", "regarder"], { mains }],
    ["remets-le à sa place", ["poser Lagoped", "regarder"], { mains: { D: mains.D, G: null } }],
    ["repose tout", ["regarder"]],
  ]);
});

test("comparer", () => {
  const D = ean("Lagoped", "T-shirt");
  verifier([
    ["compare le meilleur et le pire jean", ["prendre 1083", "prendre Karl Lagerfeld", "montrer"]],
    ["compare avec le moins bon", ["prendre La Halle", "montrer"], { mains: { D, G: null }, rayon: "T-shirt" }],
    ["compare", ["montrer"], { mains: { D, G: ean("Kiabi", "T-shirt") } }],
    ["lequel est le mieux ?", ["montrer"], { mains: { D, G: ean("Kiabi", "T-shirt") } }],
  ]);
  const t = comparaison(articles.find((a) => a.ean === D)!, articles.find((a) => a.marque === "La Halle")!);
  assert.match(t, /73 % d'impact en moins/);
});

test("il répond aux questions, sans inventer", () => {
  const mains = { D: ean("Lagoped", "T-shirt"), G: null };
  const dit = (p: string, x: Partial<Contexte> = {}) => repondre(p, c(x)).texte.replace(/[\u00a0\u202f]/g, " ");
  assert.match(dit("Quelle est sa note ?", { mains }), /Lagoped : note A, 360 points, environ 1,6 kg/);
  assert.match(dit("pourquoi cette note ?", { mains }), /10 % les moins impactants/);
  assert.match(dit("combien de CO2 ?", { mains }), /1,6 kg de CO₂/);
  assert.match(dit("ça coûte combien ?", { mains }), /Je ne connais pas les prix/);
  assert.match(dit("qui es-tu ?"), /guide/);
  assert.match(dit("Bonjour !"), /bienvenue/);
  assert.match(dit("merci beaucoup"), /plaisir/);
  assert.match(dit("comment vous calculez la note ?"), /Ecobalyse/);
  assert.match(dit("c'est quoi le greenwashing ?"), /sans le prouver/);
  assert.match(dit("c'est quoi VeriTrace"), /gratuite/);
  assert.match(dit("les marques vous payent ?"), /Aucune marque/);
  assert.match(dit("que penses-tu de la marque Levi's ?"), /une note vaut pour un article/);
  assert.match(dit("tu as un jean Maje ?"), /pas de jean/);
  assert.match(dit("bla bla trotinette"), /pas compris/);
});

test("il propose, et « oui » suffit", () => {
  const r = repondre("emmène-moi aux jeans", c());
  assert.match(r.apres!, /1083/);
  verifier([["oui vas-y", ["prendre 1083", "montrer"], { attente: r.attente }], ["oui", ["regarder"]], ["non merci", ["regarder"], { attente: r.attente }], ["oui les robes", ["rayon Robe"], { attente: r.attente }]]);
});

test("devant un public, et questions générales", () => {
  const dit = (p: string) => repondre(p, c()).texte;
  assert.match(dit("dis bonjour à la classe"), /toutes et à tous/);
  assert.match(dit("présente le projet"), /gratuite et sans compte/);
  assert.match(dit("que veut dire la note A ?"), /10 % les moins/);
  assert.match(dit("quelle est la différence entre A et E ?"), /10 %.*20 %/);
  assert.match(dit("où est la caisse ?"), /ne vend rien/);
  assert.match(dit("tu connais Nike ?"), /scanne l'étiquette/);
  verifier([
    ["le t-shirt numéro 3", ["prendre Cache-Cache", "montrer"]],
    ["celui à côté", ["prendre Levi's", "montrer"], { rayon: "Jean", proche: ean("Kiabi", "Jean") }],
    ["repose le vert", ["poser La Halle", "regarder"], { mains: { D: ean("Lagoped", "T-shirt"), G: ean("La Halle", "T-shirt") } }],
    ["compare avec un jean", ["regarder"], { mains: { D: ean("Lagoped", "T-shirt"), G: null } }],
    ["retourne à l'entrée", ["entree", "regarder"]],
  ]);
});

test("toutes ses réponses parlent d'un vêtement qui existe, avec ses vrais chiffres", () => {
  for (const a of articles) {
    const r = repondre(`décroche ${a.category} ${a.marque}`, c());
    assert.deepEqual(faits(r.ordres), [`prendre ${a.marque}`, "montrer"], a.marque);
    assert.equal((r.ordres[0] as { ean: string }).ean, a.ean, `${a.category} ${a.marque}`);
    assert.ok(r.apres!.includes(`note ${a.grade}`), r.apres);
  }
});

test("bouger, s'arrêter", () => {
  verifier([["avance", ["avant"]], ["va à gauche", ["gauche"]], ["stop !", ["stop", "regarder"]], ["regarde-moi", ["regarder"]]]);
});

test("ce qui est lu à voix haute", () => {
  assert.equal(pourVoix("Le T-shirt : 1 340 points, 4 kg de CO₂"), "Le tee-shirt : 1340 points, 4 kilos de C O 2");
  // les noms étrangers s'écrivent comme ils se disent, pour une voix qui lit en français
  assert.equal(pourVoix("la robe Sessùn, le jean Levi's, et Fairly Made, GOTS ou Oeko-Tex."), "la robe Séssoune, le jean Livaïsse, et Fèrli Mèïde, Gotse ou Écotexe.");
  // un nom court ne se change pas au milieu d'un autre mot
  assert.equal(pourVoix("un texte, un textile, Kiabi, La Halle"), "un texte, un textile, Kiabi, La Halle");
});
