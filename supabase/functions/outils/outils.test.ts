// Tests de la lecture d'étiquette et du passeport (node --experimental-strip-types --test)
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseComposition } from "./core.ts";
import { countryFromName, fixOcr, fromAiReading, LabelError, readLabelText } from "./label.ts";
import { isValidGtin, MANAGEMENT_KEY, managementKey, managementKeyHash, passportQuery, stagesFromLifeCycle, validatePassport } from "./passport.ts";
import { alertText, etudesParams, httpsUrl, MIN_CODE_LENGTH, sameCode, socialChoice, validateSocial } from "./equipe.ts";
import { validateAvis } from "./avis.ts";
import { validateAvisAtelier } from "./avis_atelier.ts";

const err = (fn: () => unknown, code: string) =>
  assert.throws(fn, (e: unknown) => e instanceof LabelError && e.code === code);

test("étiquette multilingue : tissu principal, doublure ignorée, pays", () => {
  const r = readLabelText(`SHELL / EXTERIOR / EXTÉRIEUR
95% COTTON · ALGODÓN · COTON
5% ELASTANE · ELASTANO · ÉLASTHANNE
LINING / FORRO / DOUBLURE
100% POLYESTER
MADE IN MOROCCO · HECHO EN MARRUECOS`);
  assert.equal(r.composition, "95 % coton, 5 % élasthanne");
  assert.equal(r.country?.code, "MA");
  assert.ok(r.notes.some((n) => n.includes("doublure")));
  assert.doesNotThrow(() => parseComposition(r.composition));
});

test("composition répétée dans plusieurs langues : un seul bloc", () => {
  const r = readLabelText("60% coton 40% polyester / 60% cotton 40% polyester / 60% algodón 40% poliéster  Fabriqué au Bangladesh");
  assert.equal(r.composition, "60 % coton, 40 % polyester");
  assert.equal(r.country?.label, "Bangladesh");
});

test("erreurs de lecture classiques : % lu « 96 », O au lieu de 0, %100 turc", () => {
  assert.equal(fixOcr("6096 COTTON 4096 POLYESTER"), "60% COTTON 40% POLYESTER");
  assert.equal(readLabelText("10096 COTTON MADE IN CHINA").composition, "100 % coton");
  assert.equal(readLabelText("1O0% coton").composition, "100 % coton");
  const tr = readLabelText("%100 PAMUK / COTTON  Made in Turkey");
  assert.equal(tr.composition, "100 % coton");
  assert.equal(tr.country?.code, "TR");
});

test("matière avant le pourcentage, arabe", () => {
  const r = readLabelText("قطن 100%  صنع في المغرب");
  assert.equal(r.composition, "100 % coton");
  assert.equal(r.country?.code, "MA");
  assert.equal(readLabelText("Cotton 80% Polyester 20%").composition, "80 % coton, 20 % polyester");
});

test("matières recyclées, bio, approximations", () => {
  assert.equal(readLabelText("70% recycled polyester 30% organic cotton").composition, "70 % polyester recyclé, 30 % coton bio");
  assert.doesNotThrow(() => parseComposition("70 % polyester recyclé, 30 % coton bio"));
  assert.equal(readLabelText("50% Baumwolle 50% Lyocell").composition, "50 % coton, 50 % modal");
});

test("refus clairs", () => {
  err(() => readLabelText("70% wool 30% cashmere"), "matiere_non_prise_en_charge");
  err(() => readLabelText("Prix 99 DH taille M"), "composition_introuvable");
  err(() => readLabelText("60% cotton"), "composition_incomplete");
  err(() => readLabelText(""), "illisible");
});

test("pays dans plusieurs langues", () => {
  assert.equal(countryFromName("China")?.code, "CN");
  assert.equal(countryFromName("Türkiye")?.code, "TR");
  assert.equal(countryFromName("المغرب")?.code, "MA");
  assert.equal(countryFromName("Portugal")?.code, "REO");
  assert.equal(countryFromName("Marruecos")?.code, "MA");
  assert.equal(countryFromName("Guinea")?.label, "Guinée");
  assert.equal(countryFromName("Sénégal")?.code, "RAF");
  assert.equal(readLabelText("95 % coton 5 % élasthanne Fabriqué en Côte d'Ivoire").country?.label, "Côte d’Ivoire");
  assert.equal(countryFromName("nulle part"), null);
  assert.equal(countryFromName(null), null);
});

test("lecture par IA : contrôles", () => {
  const ok = fromAiReading({
    is_care_label: true,
    legible: true,
    main_fabric: [{ material: "coton biologique", percent: 95 }, { material: "élasthanne", percent: 5 }],
    other_parts: [{ part: "doublure", composition: "100 % polyester" }],
    country_of_manufacture: "Maroc",
    brand: "  Marwa ",
    raw_text: "95% organic cotton 5% elastane",
  });
  assert.equal(ok.composition, "95 % coton bio, 5 % élasthanne");
  assert.equal(ok.country?.code, "MA");
  assert.equal(ok.brand, "Marwa");
  assert.ok(ok.notes[0].includes("doublure"));
  err(() => fromAiReading({ is_care_label: false, legible: true, main_fabric: [] }), "pas_une_etiquette");
  err(() => fromAiReading({ is_care_label: true, legible: false, main_fabric: [] }), "illisible");
  err(() => fromAiReading({ is_care_label: true, legible: true, main_fabric: [{ material: "soie", percent: 100 }] }), "matiere_non_prise_en_charge");
  err(() => fromAiReading({ is_care_label: true, legible: true, main_fabric: [{ material: "coton", percent: 90 }] }), "composition_incomplete");
});

const form = {
  company: "Atelier Textile Casablanca",
  city: "Casablanca",
  product_name: "T-shirt col rond",
  reference: "TS-24",
  gtin: "6111234567895",
  category: "T-shirt",
  composition: "100 % coton bio",
  mass_g: "160",
  country_spinning: "Turquie",
  country_fabric: "Maroc",
  country_dyeing: "Maroc",
  country_making: "Maroc",
  air_transport_pct: "0",
  contact_email: "Contact@Atelier-Casa.ma",
  company_number: "ICE 001234567000089",
};

test("passeport : saisie valide → requête Ecobalyse complète, fiabilité haute", () => {
  assert.ok(isValidGtin("6111234567895"));
  const p = validatePassport(form);
  assert.equal(p.mass_kg, 0.16);
  assert.equal(p.country_making.code, "MA");
  assert.equal(p.air_transport_ratio, 0);
  const built = passportQuery(p);
  assert.equal(built.product, "tshirt");
  assert.equal(built.query.mass, 0.16);
  assert.equal(built.query.countrySpinning, "TR");
  assert.equal(built.query.countryMaking, "MA");
  assert.equal(built.query.airTransportRatio, 0);
  assert.equal(built.confidence, "haute");
  // sans prix, modèles ni type d'entreprise : Ecobalyse prend la durabilité la plus basse, et la page le dit
  assert.equal(built.query.business, undefined);
  assert.ok(built.notes.some((n) => n.startsWith("type d'entreprise non renseigné")));
  assert.ok(built.notes.some((n) => n.startsWith("prix de vente non renseigné")));
  assert.ok(built.notes.some((n) => n.startsWith("nombre de modèles au catalogue non renseigné")));
});

test("passeport : durabilité (prix, modèles au catalogue, type d'entreprise) transmise à Ecobalyse", () => {
  const p = validatePassport({ ...form, price_eur: "35,90 €", references: "200", business: "small-business" });
  assert.equal(p.price_eur, 35.9);
  assert.equal(p.references, 200);
  assert.equal(p.business, "small-business");
  const built = passportQuery(p);
  assert.equal(built.query.price, 35.9);
  assert.equal(built.query.numberOfReferences, 200);
  assert.equal(built.query.business, "small-business");
  assert.ok(!built.notes.some((n) => /entreprise|prix|modèles/.test(n)));
  // facultatifs : vides, ils sont ignorés ; hors des bornes d'Ecobalyse, message clair
  assert.equal(validatePassport({ ...form, price_eur: "", references: " ", business: "" }).business, null);
  err(() => validatePassport({ ...form, price_eur: "0" }), "prix");
  err(() => validatePassport({ ...form, price_eur: "2500" }), "prix");
  err(() => validatePassport({ ...form, references: "12,5" }), "references");
  err(() => validatePassport({ ...form, references: "0" }), "references");
  err(() => validatePassport({ ...form, business: "multinationale" }), "type_entreprise");
});

test("passeport : composition saisie dans une autre langue, traduite pour le calcul", () => {
  const es = validatePassport({ ...form, composition: "100 % algodón" });
  assert.equal(es.composition, "100 % algodón"); // affichée telle que saisie
  assert.equal(es.composition_eco, "100 % coton");
  const built = passportQuery(es);
  assert.deepEqual(built.query.materials, parseComposition("100 % coton").materials);
  assert.equal(built.notes[0], "composition comprise comme : 100 % coton");
  const de = validatePassport({ ...form, composition: "95 % Bio-Baumwolle, 5 % Elasthan" });
  assert.equal(de.composition_eco, "95 % coton bio, 5 % élasthanne");
  assert.equal(validatePassport({ ...form, composition: "60 % cotone, 40 % poliestere" }).composition_eco, "60 % coton, 40 % polyester");
  assert.equal(validatePassport({ ...form, composition: "100 % algodão orgânico" }).composition_eco, "100 % coton bio");
  // français ou anglais : inchangée, sans note
  const fr = validatePassport(form);
  assert.equal(fr.composition_eco, "100 % coton bio");
  assert.ok(!passportQuery(fr).notes.some((n) => n.startsWith("composition comprise")));
  // matière inconnue ou absente d'Ecobalyse : toujours refusée, avec le message du calcul
  err(() => validatePassport({ ...form, composition: "100 % seda" }), "composition");
  err(() => validatePassport({ ...form, composition: "60 % algodón, 30 % poliéster" }), "composition");
});

test("passeport : contact privé de la marque (e-mail obligatoire, numéro d'entreprise facultatif)", () => {
  const p = validatePassport(form);
  assert.equal(p.contact_email, "contact@atelier-casa.ma");
  assert.equal(p.company_number, "ICE 001234567000089");
  assert.equal(validatePassport({ ...form, company_number: "" }).company_number, null);
  assert.equal(validatePassport({ ...form, company_number: "SIREN 123 456 789" }).company_number, "SIREN 123 456 789");
  err(() => validatePassport({ ...form, contact_email: "" }), "email");
  err(() => validatePassport({ ...form, contact_email: "contact@atelier" }), "email");
  err(() => validatePassport({ ...form, contact_email: "pas un e-mail" }), "email");
  err(() => validatePassport({ ...form, company_number: "<script>" }), "numero_entreprise");
  // jamais transmis à Ecobalyse
  assert.ok(!JSON.stringify(passportQuery(p).query).includes("atelier-casa"));
});

test("passeport : erreurs de saisie", () => {
  err(() => validatePassport({ ...form, company: "" }), "entreprise");
  err(() => validatePassport({ ...form, gtin: "6111234567890" }), "gtin");
  err(() => validatePassport({ ...form, mass_g: "3" }), "poids");
  err(() => validatePassport({ ...form, country_making: "" }), "pays");
  err(() => validatePassport({ ...form, country_dyeing: "Atlantide" }), "pays");
  err(() => validatePassport({ ...form, composition: "100 % soie" }), "composition");
  err(() => validatePassport({ ...form, category: "Chaussures" }), "categorie");
  err(() => validatePassport({ ...form, air_transport_pct: "150" }), "avion");
  assert.equal(validatePassport({ ...form, gtin: "" }).gtin, null);
  assert.equal(validatePassport({ ...form, air_transport_pct: "" }).air_transport_ratio, null);
});

test("étapes du cycle de vie", () => {
  const s = stagesFromLifeCycle([
    { label: "Matières premières", impacts: { ecs: 100.04, cch: 1.2345 }, transport: { impacts: { ecs: 2, cch: 0.01 } } },
    { label: "Confection", impacts: { ecs: 20, cch: 0.3 }, transport: { impacts: { ecs: 3, cch: 0.02 } } },
  ]);
  assert.deepEqual(s.map((x) => x.label), ["Matières premières", "Confection", "Transports (toutes étapes)"]);
  assert.equal(s[0].ecs, 100);
  assert.equal(s[2].ecs, 5);
  assert.throws(() => stagesFromLifeCycle(null));
});

test("doublure seule lisible : refus plutôt que noter la doublure", () => {
  assert.throws(
    () => readLabelText("SHELL / EXTERIOR\n5% COTTON\n5% ELASTANE\nLINING / DOUBLURE\n100% POLYESTER\nMADE IN MOROCCO"),
    (e: unknown) => e instanceof LabelError && e.code === "composition_incomplete",
  );
  const ok = readLabelText("SHELL\n95% COTTON\n5% ELASTANE\nLINING\n100% POLYESTER");
  assert.equal(ok.composition, "95 % coton, 5 % élasthanne");
});

test("adresse du client : l'en-tête écrit par le client ne contourne pas le quota", async () => {
  const { clientIp } = await import("./reseau.ts");
  const h = (o: Record<string, string>) => new Headers(o);
  assert.equal(clientIp(h({ "x-forwarded-for": "faux-1, 203.0.113.7" })), "203.0.113.7");
  assert.equal(clientIp(h({ "x-forwarded-for": "faux-2, 203.0.113.7" })), "203.0.113.7");
  assert.equal(clientIp(h({ "cf-connecting-ip": "198.51.100.4", "x-forwarded-for": "faux, 203.0.113.7" })), "198.51.100.4");
  assert.equal(clientIp(h({ "x-real-ip": "192.0.2.9" })), "192.0.2.9");
  assert.equal(clientIp(h({})), "inconnue");
});

test("clé de quota : IPv4 entière, IPv6 regroupée par /64 (pas de remise à zéro en changeant d'adresse dans son /64)", async () => {
  const { ipQuotaKey } = await import("./reseau.ts");
  // IPv4 : l'adresse entière
  assert.equal(ipQuotaKey("203.0.113.7"), "203.0.113.7");
  assert.equal(ipQuotaKey("::ffff:203.0.113.7"), "203.0.113.7");
  // IPv6 : deux adresses du même /64 donnent la même clé
  const a = ipQuotaKey("2a01:cb00:1234:5678:9abc:def0:1111:2222");
  const b = ipQuotaKey("2a01:cb00:1234:5678:ffff:ffff:ffff:ffff");
  assert.equal(a, b);
  assert.equal(a, "2a01:cb00:1234:5678::/64");
  // deux /64 différents donnent des clés différentes
  assert.notEqual(ipQuotaKey("2a01:cb00:1234:5678::1"), ipQuotaKey("2a01:cb00:1234:5679::1"));
  // forme abrégée « :: »
  assert.equal(ipQuotaKey("2a01:cb00::1"), "2a01:cb00:0000:0000::/64");
  assert.equal(ipQuotaKey("inconnue"), "inconnue");
});

test("adresse du client : les adresses internes de l'hébergeur sont ignorées (sinon quota commun à tous)", async () => {
  const { clientIp, ipSource, isInternalIp } = await import("./reseau.ts");
  const h = (o: Record<string, string>) => new Headers(o);
  assert.equal(clientIp(h({ "x-forwarded-for": "203.0.113.7, 10.0.4.12" })), "203.0.113.7");
  assert.equal(clientIp(h({ "x-forwarded-for": "faux, 203.0.113.7, 172.20.0.3, 100.70.1.1" })), "203.0.113.7");
  assert.equal(clientIp(h({ "x-forwarded-for": "2001:db8::1, fd00::5" })), "2001:db8::1");
  assert.equal(ipSource(h({ "x-forwarded-for": "faux, 203.0.113.7, 10.0.0.1" })), "x-forwarded-for (valeur 2 sur 3)");
  assert.equal(isInternalIp("192.168.1.1"), true);
  assert.equal(isInternalIp("::ffff:10.1.2.3"), true);
  assert.equal(isInternalIp("172.32.0.1"), false);
  assert.equal(isInternalIp("faux-1"), true);
});

test("passeport : ateliers facultatifs, privés par défaut", () => {
  assert.deepEqual(validatePassport(form).workshops, []);
  const p = validatePassport({
    ...form,
    workshops: [
      { stage: "confection", name: "  Atelier   Atlas  ", public: true },
      { stage: "teinture", name: "Teinturerie du Nord" },
      { stage: "tissage", name: "Tissage Sud", public: "true" },
      { stage: "filature", name: "" },
      { stage: "confection", name: "Doublon" },
      { stage: "lavage", name: "Étape inconnue", public: true },
    ],
  });
  assert.deepEqual(p.workshops, [
    { stage: "confection", name: "Atelier Atlas", is_public: true },
    { stage: "teinture", name: "Teinturerie du Nord", is_public: false },
    { stage: "tissage", name: "Tissage Sud", is_public: false },
  ]);
  err(() => validatePassport({ ...form, workshops: [{ stage: "filature", name: "X" }] }), "atelier");
  assert.deepEqual(validatePassport({ ...form, workshops: "pas une liste" }).workshops, []);
});

// ---------------------------------------------------------------------------------------------
// Espace équipe et preuves sociales

test("preuves sociales : liens https, site complété, au moins une preuve", () => {
  const ok = validateSocial({
    company: "  Atelier   Nord ", email: "Contact@AtelierNord.com", company_number: "443 061 841", website: "www.ateliernord.com",
    usines_url: "https://ateliernord.com/usines", usines_note: "Liste à jour", controle_url: "", entreprise_url: null,
  });
  assert.equal(ok.company, "Atelier Nord");
  assert.equal(ok.email, "contact@ateliernord.com");
  assert.equal(ok.website, "https://www.ateliernord.com/");
  assert.equal(ok.usines_url, "https://ateliernord.com/usines");
  assert.equal(ok.usines_note, "Liste à jour");
  assert.equal(ok.controle_url, null);
  assert.equal(ok.controle_note, null);
  assert.equal(ok.salaire_vital_url, null);
  const base = { company: "Atelier Nord", email: "a@ateliernord.com", website: "https://ateliernord.com" };
  err(() => validateSocial(base), "preuve");
  // note sociale v2 : un des cinq critères notés suffit ; une preuve « pour information » seule ne suffit pas
  const v2 = validateSocial({ ...base, accord_url: "https://internationalaccord.org/signatories", syndicats_url: "https://a.fr/syndicats", syndicats_note: "Rapport 2026" });
  assert.equal(v2.accord_url, "https://internationalaccord.org/signatories");
  assert.equal(v2.syndicats_note, "Rapport 2026");
  err(() => validateSocial({ ...base, controle_url: "https://www.fairwear.org/brands/x", entreprise_url: "https://www.bcorporation.net/x" }), "preuve");
  err(() => validateSocial({ ...base, salaire_vital_url: "http://a.fr/salaires" }), "lien");
  err(() => validateSocial({ ...base, usines_url: "http://ateliernord.com/usines" }), "lien");
  err(() => validateSocial({ ...base, usines_url: "javascript:alert(1)" }), "lien");
  err(() => validateSocial({ ...base, website: "ftp://x", usines_url: "https://a.fr" }), "site");
  err(() => validateSocial({ ...base, email: "pas-un-email", usines_url: "https://a.fr" }), "email");
  err(() => validateSocial({ ...base, company: "A", usines_url: "https://a.fr" }), "marque");
  err(() => validateSocial({ ...base, company_number: "<script>", usines_url: "https://a.fr" }), "numero");
  assert.equal(httpsUrl("https://user:pass@a.fr/x"), null);
  assert.equal(httpsUrl("https://localhost/x"), null);
});

test("code de l'équipe : comparaison exacte", async () => {
  const code = "un-code-long-de-test-2026";
  assert.equal(await sameCode(code, code), true);
  assert.equal(await sameCode(code.toUpperCase(), code), false);
  assert.equal(await sameCode("", code), false);
  assert.equal(await sameCode(undefined, code), false);
  assert.equal(await sameCode("x".repeat(300), code), false);
  assert.ok(MIN_CODE_LENGTH >= 16);
});

test("choix de l'équipe et alerte sans données privées", () => {
  assert.equal(socialChoice("oui"), "oui");
  assert.equal(socialChoice("non_demontre"), "non_demontre");
  assert.equal(socialChoice("OUI"), null);
  assert.equal(socialChoice(undefined), null);
  const a = alertText("social", "Atelier Nord", "https://veritrace-wine.vercel.app");
  assert.match(a.subject, /preuves sociales/);
  assert.match(a.text, /#\/equipe/);
});

test("questionnaire des marques testeuses : réponses contrôlées", () => {
  const base = {
    company: "  Atelier   Nord ", email: "Hello@AtelierNord.com", role: "Fondatrice", references_saison: "20_100", affichage: "prepare",
    teste: ["passeport", "qr", "passeport"], note_juste: "partiel", note_remarque: "  Le poids  par défaut \n\n\n surprend ",
    temps_formulaire: "10_30", infos_manquantes: ["aucune", "filature"], ateliers_prives: "indispensable", blocages: "",
    payer: "peut_etre", prix_mensuel: "20_50", fonctions: ["import", "statistiques"], recommander: "oui", citation: "oui_anonyme",
    avis: "Enfin un outil simple pour le passeport numérique.",
  };
  const a = validateAvis(base);
  assert.equal(a.company, "Atelier Nord");
  assert.equal(a.email, "hello@ateliernord.com");
  assert.deepEqual(a.teste, ["passeport", "qr"]);
  assert.deepEqual(a.infos_manquantes, ["filature"]);
  assert.equal(a.note_remarque, "Le poids par défaut \n\n surprend");
  assert.equal(a.blocages, null);
  assert.equal(a.avis, "Enfin un outil simple pour le passeport numérique.");
  // pas de prix sans intention de payer, pas de citation sans accord, pas d'informations manquantes sans formulaire
  assert.equal(validateAvis({ ...base, payer: "non" }).prix_mensuel, null);
  assert.equal(validateAvis({ ...base, citation: "non" }).avis, null);
  assert.deepEqual(validateAvis({ ...base, temps_formulaire: "pas_rempli" }).infos_manquantes, []);
  err(() => validateAvis({ ...base, company: "A" }), "marque");
  err(() => validateAvis({ ...base, email: "pas-un-email" }), "email");
  err(() => validateAvis({ ...base, teste: [] }), "reponse");
  err(() => validateAvis({ ...base, teste: ["piratage"] }), "reponse");
  err(() => validateAvis({ ...base, payer: undefined }), "reponse");
  err(() => validateAvis({ ...base, citation: "peut-etre" }), "reponse");
  assert.throws(() => validateAvis({ ...base, recommander: "" }), /question 9/);
  assert.equal(alertText("avis", "Atelier Nord", "https://x.app").subject, "VeriTrace : Nouvel avis d'une marque testeuse (Atelier Nord)");
});

test("passeport d'atelier : marque cliente obligatoire, passeport privé sur demande", () => {
  const marque = validatePassport(form);
  assert.equal(marque.client_brand, null);
  assert.equal(marque.prive, false);
  // une marque cliente envoyée sans « atelier » est ignorée (passeport de la marque)
  assert.equal(validatePassport({ ...form, client_brand: "Maison Lumière" }).client_brand, null);
  const atelier = validatePassport({ ...form, filled_by: "atelier", client_brand: "  Maison   Lumière ", prive: true });
  assert.equal(atelier.client_brand, "Maison Lumière");
  assert.equal(atelier.prive, true);
  err(() => validatePassport({ ...form, filled_by: "atelier", client_brand: "" }), "marque_cliente");
  err(() => validatePassport({ ...form, filled_by: "atelier", client_brand: "M" }), "marque_cliente");
  // seul true rend le passeport privé
  assert.equal(validatePassport({ ...form, prive: "true" }).prive, false);
});

test("lien de gestion : 32 caractères, seule l'empreinte SHA-256 est gardée", async () => {
  const key = managementKey(new Uint8Array(16).fill(171));
  assert.equal(key, "ab".repeat(16));
  assert.ok(MANAGEMENT_KEY.test(key));
  assert.ok(!MANAGEMENT_KEY.test(key.slice(1)));
  const h = await managementKeyHash("abc");
  assert.equal(h, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.notEqual(await managementKeyHash(key), key);
});

test("questionnaire des ateliers : réponses contrôlées", () => {
  const base = {
    atelier: "  Atelier   Casa Confection ",
    ville: "Casablanca",
    email: "Contact@AtelierCasa.ma",
    pays_clients: ["espagne", "france", "espagne"],
    demandes: "parfois",
    donnees_demandees: ["composition", "aucune", "origine"],
    teste: "passeport_cree",
    correspond: "partiel",
    manque: "Les audits BSCI",
    certifications: ["bsci", "autre"],
    certification_autre: "Sedex",
    modeles_an: "200_1000",
    payer: "peut_etre",
    prix_mensuel: "200_500",
    citation: "oui_anonyme",
    avis: "Utile pour nos clients espagnols.",
  };
  const a = validateAvisAtelier(base);
  assert.equal(a.atelier, "Atelier Casa Confection");
  assert.equal(a.email, "contact@ateliercasa.ma");
  assert.deepEqual(a.pays_clients, ["espagne", "france"]);
  assert.deepEqual(a.donnees_demandees, ["composition", "origine"]);
  assert.equal(a.certification_autre, "Sedex");
  assert.equal(a.prix_mensuel, "200_500");
  assert.equal(a.avis, "Utile pour nos clients espagnols.");
  // réponses sans objet effacées
  const b = validateAvisAtelier({ ...base, demandes: "jamais", teste: "pas_encore", correspond: "oui", certifications: ["bsci"], payer: "non", citation: "non" });
  assert.deepEqual(b.donnees_demandees, []);
  assert.equal(b.correspond, null);
  assert.equal(b.certification_autre, null);
  assert.equal(b.prix_mensuel, null);
  assert.equal(b.avis, null);
  // questions obligatoires
  err(() => validateAvisAtelier({ ...base, atelier: "" }), "atelier");
  err(() => validateAvisAtelier({ ...base, email: "x@y" }), "email");
  assert.throws(() => validateAvisAtelier({ ...base, pays_clients: [] }), /question 1/);
  assert.throws(() => validateAvisAtelier({ ...base, demandes: "" }), /question 2/);
  assert.throws(() => validateAvisAtelier({ ...base, correspond: undefined }), /question 5/);
  assert.throws(() => validateAvisAtelier({ ...base, modeles_an: undefined }), /question 7/);
  assert.throws(() => validateAvisAtelier({ ...base, payer: "peut-être" }), /non reconnue/);
  assert.throws(() => validateAvisAtelier({ ...base, pays_clients: ["maroc"] }), /non reconnue/);
});

test("tableau des études : période connue, démo exclue par défaut", () => {
  assert.deepEqual(etudesParams({}), { jours: 0, demo: false });
  assert.deepEqual(etudesParams({ jours: 30, demo: true }), { jours: 30, demo: true });
  assert.deepEqual(etudesParams({ jours: 7 }), { jours: 7, demo: false });
  // période inconnue ou mal formée : tout l'historique
  assert.deepEqual(etudesParams({ jours: 9999 }), { jours: 0, demo: false });
  assert.deepEqual(etudesParams({ jours: "30" }), { jours: 0, demo: false });
  assert.deepEqual(etudesParams({ jours: -7 }), { jours: 0, demo: false });
  // seule la valeur true inclut la démo
  assert.deepEqual(etudesParams({ jours: 90, demo: "true" }), { jours: 90, demo: false });
  assert.deepEqual(etudesParams({ demo: 1 }), { jours: 0, demo: false });
});
