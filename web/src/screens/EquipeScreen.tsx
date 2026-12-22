// Page Équipe (#/equipe) : passeports et preuves sociales à vérifier, avis des marques testeuses. Réservée à l'équipe VeriTrace, en français
// seulement ; chargée à part pour ne pas alourdir le site. Les décisions passent par la fonction « outils ».

import "@fontsource/inter/latin-700.css";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { TeamLogin, TeamTabs } from "../components/Equipe";
import { GradeBadge } from "../components/Grade";
import { Header } from "../components/Header";
import { Compteur } from "../components/TableauVisuels";
import { ServiceError } from "../lib/outils";
import {
  AFFICHAGE,
  ATELIERS,
  CITATION,
  FONCTIONS,
  INFOS,
  label,
  OUI_PARTIEL_NON,
  OUI_PEUT_ETRE_NON,
  PRIX,
  REFERENCES,
  TEMPS,
  TESTE,
  type TeamAvis,
} from "../lib/avis";
import {
  CERTIFICATIONS,
  CITATION_ATELIER,
  CORRESPOND,
  DEMANDES,
  DONNEES,
  MODELES_AN,
  PAYER_ATELIER,
  PAYS_CLIENTS,
  PRIX_DH,
  TESTE_ATELIER,
  type TeamAvisAtelier,
} from "../lib/avisAtelier";
import {
  gradeFor,
  rememberCode,
  savedCode,
  splitEmail,
  teamAction,
  teamList,
  type Control,
  type Level,
  type SocialChoice,
  type SocialChoices,
  socialTotal,
  type TeamDecision,
  type TeamList,
  type TeamPassport,
  type TeamSocial,
  type TeamPrivate,
} from "../lib/equipe";
import type { Grade } from "../lib/types";

const LEVEL_ORDER: Record<Level, number> = { bloquant: 0, attention: 1, info: 2, ok: 3 };
const LEVEL_LABEL: Record<Level, string> = { bloquant: "Bloquant", attention: "À contrôler", info: "Info", ok: "OK" };

const date = (iso: string) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
const message = (e: unknown) => (e instanceof ServiceError || e instanceof Error ? e.message : "Erreur inattendue : réessayez.");

/** Adresse affichée sans « https:// », coupée seulement après une barre oblique (jamais au milieu d'un numéro). */
function UrlLabel({ url }: { url: string }) {
  const parts = url.replace(/^https?:\/\//, "").replace(/\/$/, "").split("/");
  return (
    <>
      {parts.map((part, i) => (
        <span key={i}>
          {i > 0 && "/"}
          {i > 0 && <wbr />}
          {part}
        </span>
      ))}
    </>
  );
}

/** Texte avec ses adresses https cliquables (liens vers l'annuaire des entreprises, VIES…). */
function Linkify({ text }: { text: string }) {
  const parts = text.split(/(https:\/\/[^\s)]+)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("https://") ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer">
            <UrlLabel url={p} />
          </a>
        ) : (
          p
        ),
      )}
    </>
  );
}

function Controls({ controls }: { controls: Control[] }) {
  const sorted = [...controls].sort((a, b) => LEVEL_ORDER[a.niveau] - LEVEL_ORDER[b.niveau]);
  return (
    <ul className="team-controls">
      {sorted.map((c, i) => (
        <li key={i}>
          <span className={`status-pill niveau-${c.niveau}`}>
            {LEVEL_LABEL[c.niveau]}
          </span>
          <span>
            <strong>{c.controle}</strong> : <Linkify text={c.detail} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="team-fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Étapes de fabrication dans l'ordre, reliées par un fil ; pointillés quand le pays n'est pas renseigné. */
function Chaine({ etapes }: { etapes: readonly (readonly [string, string | null])[] }) {
  return (
    <ol className="team-chaine" aria-label="Chaîne de fabrication">
      {etapes.map(([etape, pays]) => (
        <li key={etape} className={pays ? undefined : "inconnu"}>
          <span className="team-chaine-etape">{etape}</span>
          <span className="team-chaine-pays">{pays ?? "non renseigné"}</span>
        </li>
      ))}
    </ol>
  );
}

function Vide({ children }: { children: ReactNode }) {
  return <p className="team-vide">{children}</p>;
}

/** « 1 passeport », « 2 passeports » */
const count = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

type Run = (action: () => Promise<string>) => Promise<void>;

function PassportCard({ p, code, run }: { p: TeamPassport; code: string; run: Run }) {
  const [motif, setMotif] = useState("");
  const [forcer, setForcer] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const chain = [
    ["Filature", p.filature],
    ["Tissage ou tricotage", p.tissage],
    ["Teinture", p.teinture],
    ["Confection", p.confection],
  ] as const;

  async function askProofs() {
    setBusy(true);
    try {
      setEmail(await teamAction(code, { op: "justificatifs", id: p.id }));
      setCopied(false);
    } catch (e) {
      setEmail(`Impossible de préparer l'e-mail : ${message(e)}`);
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  const mail = email && p.contact ? splitEmail(email) : null;

  return (
    <article className="card team-card">
      <div className="split">
        <div className="stack-4">
          <span className="overline-brand">{p.marque_cliente ? `${p.marque_cliente} (atelier ${p.marque})` : p.marque}</span>
          <span className="strong">{p.produit}</span>
          <span className="muted-sm">
            Reçu le {date(p.cree_le)}
            {p.prive ? " · privé" : ""} ·{" "}
            <a href={p.page} target="_blank" rel="noopener noreferrer">
              voir la page publique
            </a>
          </span>
        </div>
        <GradeBadge grade={p.note as Grade} size={56} round />
      </div>

      <Chaine etapes={chain} />

      <dl className="team-facts">
        {p.marque_cliente && <Row label="Marque cliente">{`${p.marque_cliente} : passeport rempli par l'atelier ${p.marque}`}</Row>}
        {p.prive && <Row label="Visibilité">privé : visible seulement par son lien, jamais au scan même vérifié</Row>}
        <Row label="Contact">{p.contact ? <a href={`mailto:${p.contact}`}>{p.contact}</a> : "aucun"}</Row>
        <Row label="N° d'entreprise">{p.numero_entreprise ?? "non indiqué"}</Row>
        <Row label="Code-barres">{p.code_barres ?? "aucun"}</Row>
        <Row label="Produit">
          {p.categorie} · {p.composition} · {Math.round(p.mass_kg * 1000)} g{p.ville ? ` · ${p.ville}` : ""}
        </Row>
        <Row label="Ateliers">
          {p.ateliers.length === 0 ? "aucun" : p.ateliers.map((w) => `${w.etape} : ${w.nom}${w.public ? " (public)" : " (privé)"}`).join(" · ")}
        </Row>
        <Row label="Marque reliée">
          {p.marque_reliee ? (
            <>
              {p.marque_reliee} (note sociale {p.note_sociale ?? "non évaluée"})
              {!p.marque_coherente && <span className="field-error"> nom différent : vérifier avant de valider</span>}
            </>
          ) : (
            "aucune (pas de note sociale)"
          )}
        </Row>
      </dl>

      <Controls controls={p.controles} />

      <div className="stack-6">
        <label className="field-label" htmlFor={`motif-${p.id}`}>
          Motif (gardé en privé)
        </label>
        <textarea id={`motif-${p.id}`} className="input" rows={2} maxLength={500} value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Ex. Facture de l'atelier reçue le 3/12" />
        {p.bloquants > 0 && (
          <label className="check-row">
            <input type="checkbox" checked={forcer} onChange={(e) => setForcer(e.target.checked)} /> Passer outre le point bloquant (raison dans le motif, 10 caractères au moins)
          </label>
        )}
      </div>
      <div className="sources-links">
        <button type="button" className="btn btn-outline" disabled={busy} onClick={askProofs}>
          Demander des justificatifs
        </button>
        <button type="button" className="btn btn-primary" disabled={busy || (p.bloquants > 0 && !forcer)} onClick={() => run(() => teamAction(code, { op: "verifier", id: p.id, motif, forcer }))}>
          Vérifier
        </button>
        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => run(() => teamAction(code, { op: "refuser", id: p.id, motif }))}>
          Refuser
        </button>
      </div>
      {email && (
        <div className="stack-6">
          <pre className="team-email">{email}</pre>
          <div className="sources-links">
            <button type="button" className="btn btn-outline" onClick={copy}>
              {copied ? "Copié" : "Copier le texte"}
            </button>
            {mail && (
              <a className="btn btn-outline" href={`mailto:${p.contact}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}`}>
                Ouvrir dans ma messagerie
              </a>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

// Note sociale v2 : cinq critères notés, puis deux preuves affichées pour information (0 point)
const CRITERIA = [
  { id: "usines", label: "Liste publique des usines", partial: true, info: false },
  { id: "sous_traitance", label: "Sous-traitance déclarée", partial: true, info: false },
  { id: "salaire_vital", label: "Salaire vital", partial: true, info: false },
  { id: "syndicats", label: "Syndicats indépendants dans les usines", partial: true, info: false },
  { id: "accord", label: "Accord contraignant signé avec des syndicats", partial: false, info: false },
  { id: "controle", label: "Contrôle par un organisme volontaire (pour information, 0 point)", partial: true, info: true },
  { id: "entreprise", label: "Certification B Corp (pour information, 0 point)", partial: false, info: true },
] as const;

function SocialCard({ s, code, run }: { s: TeamSocial; code: string; run: Run }) {
  const [choices, setChoices] = useState<SocialChoices>({});
  const [motif, setMotif] = useState("");
  const missingChoice = CRITERIA.some((c) => s[`${c.id}_url`] && !choices[c.id]);

  return (
    <article className="card team-card">
      <div className="split">
        <div className="stack-4">
          <span className="overline-brand">{s.marque}</span>
          <span className="muted-sm">
            Reçu le {date(s.recu_le)} ·{" "}
            <a href={s.site} target="_blank" rel="noopener noreferrer">
              <UrlLabel url={s.site} />
            </a>
          </span>
        </div>
        {!missingChoice && <GradeBadge grade={gradeFor(choices) as Grade} size={56} round />}
      </div>
      <dl className="team-facts">
        <Row label="Contact">
          <a href={`mailto:${s.contact}`}>{s.contact}</a>
        </Row>
        <Row label="N° d'entreprise">{s.numero_entreprise ?? "non indiqué"}</Row>
      </dl>

      <ul className="team-criteria">
        {CRITERIA.map((c) => {
          const url = s[`${c.id}_url`];
          const note = s[`${c.id}_note`];
          return (
            <li key={c.id} className="stack-6">
              <span className="strong">{c.label}</span>
              {url ? (
                <>
                  <a href={url} target="_blank" rel="noopener noreferrer" className="team-url">
                    <UrlLabel url={url} />
                  </a>
                  {note && <span className="muted-sm">Précision de la marque : {note}</span>}
                  <select className="input" aria-label={`Décision : ${c.label}`} value={choices[c.id] ?? ""} onChange={(e) => setChoices((x) => ({ ...x, [c.id]: (e.target.value || undefined) as SocialChoice | undefined }))}>
                    <option value="">Choisir après avoir ouvert le lien…</option>
                    <option value="oui">Oui : la preuve est solide</option>
                    {c.partial && <option value="partiel">Partiel</option>}
                    <option value="non_demontre">Non démontré</option>
                  </select>
                </>
              ) : (
                <span className="muted-sm">{c.info ? "Aucun lien : rien n'est affiché" : "Aucun lien : non démontré"}</span>
              )}
            </li>
          );
        })}
      </ul>

      <Controls controls={s.controles} />

      <div className="stack-6">
        <label className="field-label" htmlFor={`motif-s${s.id}`}>
          Motif (gardé en privé)
        </label>
        <textarea id={`motif-s${s.id}`} className="input" rows={2} maxLength={500} value={motif} onChange={(e) => setMotif(e.target.value)} />
      </div>
      {missingChoice && <p className="muted-sm">Choisissez une décision pour chaque lien avant de valider.</p>}
      <div className="sources-links">
        <button type="button" className="btn btn-primary" disabled={missingChoice} onClick={() => run(() => teamAction(code, { op: "valider_social", id: s.id, ...choices, motif }))}>
          {missingChoice ? "Valider" : `Valider (note sociale ${gradeFor(choices)}, ${String(socialTotal(choices)).replace(".", ",")} sur 5)`}
        </button>
        <button type="button" className="btn btn-outline" onClick={() => run(() => teamAction(code, { op: "refuser_social", id: s.id, motif }))}>
          Refuser
        </button>
      </div>
    </article>
  );
}

function Decisions({ items }: { items: TeamDecision[] }) {
  if (items.length === 0) return <Vide>Aucune décision pour l'instant.</Vide>;
  return (
    <section className="card team-card">
      <dl className="team-facts team-facts-plain">
        {items.map((d) => (
          <Row key={`${d.type}-${d.id}`} label={`${date(d.decided_at)} · ${d.type === "passeport" ? "Passeport" : "Preuves sociales"}`}>
            {d.marque}
            {d.produit ? ` – ${d.produit}` : ""} : {d.decision === "verifie" ? "vérifié" : "refusé"}
            {d.motif ? ` (${d.motif})` : ""}
          </Row>
        ))}
      </dl>
    </section>
  );
}

/** Réponses d'une marque testeuse au questionnaire du pilote (lecture seule). */
function AvisCard({ a }: { a: TeamAvis }) {
  const list = (opts: Parameters<typeof label>[0], values: string[]) => values.map((v) => label(opts, v)).join(", ");
  const extra = (text: string | null) => text && <span className="team-quote">« {text} »</span>;
  return (
    <article className="card team-card">
      <div className="stack-4">
        <span className="overline-brand">{a.marque}</span>
        <span className="muted-sm">
          Reçu le {date(a.recu_le)}
          {a.fonction ? `, ${a.fonction}` : ""}
        </span>
      </div>
      <dl className="team-facts">
        <Row label="Contact">
          <a href={`mailto:${a.contact}`}>{a.contact}</a>
        </Row>
        <Row label="Modèles par saison">{label(REFERENCES, a.references_saison)}</Row>
        <Row label="Affichage environnemental">{label(AFFICHAGE, a.affichage)}</Row>
        <Row label="A testé">{list(TESTE, a.teste)}</Row>
        <Row label="Note juste et claire">
          {label(OUI_PARTIEL_NON, a.note_juste)} {extra(a.note_remarque)}
        </Row>
        <Row label="Formulaire du passeport">
          {label(TEMPS, a.temps_formulaire)}
          {a.infos_manquantes.length > 0 && `. Manquait : ${list(INFOS, a.infos_manquantes).toLowerCase()}`}
        </Row>
        <Row label="Ateliers privés">
          {label(ATELIERS, a.ateliers_prives)} {extra(a.ateliers_condition)}
        </Row>
        <Row label="Ce qui manque ou bloque">{a.blocages ? extra(a.blocages) : "non renseigné"}</Row>
        <Row label="Prête à payer">
          {label(OUI_PEUT_ETRE_NON, a.payer)}
          {a.prix_mensuel && `, ${label(PRIX, a.prix_mensuel).toLowerCase()} par mois`}
        </Row>
        <Row label="Fonctions utiles">
          {[list(FONCTIONS, a.fonctions), a.fonction_autre].filter(Boolean).join(", ") || "non renseigné"}
        </Row>
        <Row label="Recommande">
          {label(OUI_PEUT_ETRE_NON, a.recommander)} {extra(a.recommander_pourquoi)}
        </Row>
        <Row label="Citation">
          {label(CITATION, a.citation)} {extra(a.avis)}
        </Row>
      </dl>
    </article>
  );
}

/** Passeport privé : bouton pour le rendre public quand l'atelier le demande (lien de gestion perdu). */
function PrivateCard({ p, code, run }: { p: TeamPrivate; code: string; run: Run }) {
  const [busy, setBusy] = useState(false);
  async function publish() {
    setBusy(true);
    await run(() => teamAction(code, { op: "publier", id: p.id }));
    setBusy(false);
  }
  return (
    <article className="card team-card">
      <div className="stack-4">
        <span className="overline-brand">{p.marque_cliente ? `${p.marque_cliente} (atelier ${p.atelier})` : p.atelier}</span>
        <span className="strong">{p.produit}</span>
        <span className="muted-sm">
          Créé le {date(p.cree_le)} · {p.verifie ? "vérifié" : "pas encore vérifié"} ·{" "}
          <a href={`#/passeport/${p.id}`} target="_blank" rel="noopener noreferrer">
            voir la page
          </a>
        </span>
      </div>
      <dl className="team-facts">
        <Row label="Contact">{p.contact ? <a href={`mailto:${p.contact}`}>{p.contact}</a> : "aucun"}</Row>
      </dl>
      <p className="muted-sm">À rendre public seulement si la demande vient de ce contact (l'atelier a perdu son lien de gestion).</p>
      <button type="button" className="btn btn-outline" disabled={busy} onClick={publish}>
        Rendre public
      </button>
    </article>
  );
}

/** « Les audits sociaux (amfori BSCI…) » → « les audits sociaux (amfori BSCI…) » : seule l'initiale change. */
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** Réponses d'un atelier testeur au questionnaire du pilote (lecture seule). */
function AvisAtelierCard({ a }: { a: TeamAvisAtelier }) {
  const list = (opts: Parameters<typeof label>[0], values: string[]) => values.map((v) => label(opts, v)).join(", ");
  const extra = (text: string | null) => text && <span className="team-quote">« {text} »</span>;
  return (
    <article className="card team-card">
      <div className="stack-4">
        <span className="overline-brand">{a.atelier}</span>
        <span className="muted-sm">
          Reçu le {date(a.recu_le)}
          {a.ville ? `, ${a.ville}` : ""}
        </span>
      </div>
      <dl className="team-facts">
        <Row label="Contact">
          <a href={`mailto:${a.contact}`}>{a.contact}</a>
        </Row>
        <Row label="Pays des clients">{list(PAYS_CLIENTS, a.pays_clients)}</Row>
        <Row label="Données demandées">
          {label(DEMANDES, a.demandes)}
          {a.donnees_demandees.length > 0 && ` : ${a.donnees_demandees.map((v) => lowerFirst(label(DONNEES, v))).join(", ")}`}
        </Row>
        <Row label="A testé">{label(TESTE_ATELIER, a.teste)}</Row>
        <Row label="Passeport adapté aux clients">
          {a.correspond ? label(CORRESPOND, a.correspond) : "sans objet"} {extra(a.manque)}
        </Row>
        <Row label="Audits et certifications">
          {[list(CERTIFICATIONS, a.certifications.filter((c) => c !== "autre")), a.certification_autre].filter(Boolean).join(", ") || "non renseigné"}
        </Row>
        <Row label="Modèles par an">{label(MODELES_AN, a.modeles_an)}</Row>
        <Row label="Prêt à payer">
          {label(PAYER_ATELIER, a.payer)}
          {a.prix_mensuel && (a.prix_mensuel === "ne_sait_pas" ? ", prix pas encore fixé" : `, ${lowerFirst(label(PRIX_DH, a.prix_mensuel))} par mois`)}
        </Row>
        <Row label="Citation">
          {label(CITATION_ATELIER, a.citation)} {extra(a.avis)}
        </Row>
      </dl>
    </article>
  );
}

/** Titre de la page : ce qui attend une décision. */
function aVerifier(d: TeamList): string {
  const parts = [
    d.passeports.length > 0 && count(d.passeports.length, "passeport", "passeports"),
    d.preuves.length > 0 && count(d.preuves.length, "dépôt de preuves", "dépôts de preuves"),
  ].filter(Boolean);
  return parts.length > 0 ? `${parts.join(" et ")} à vérifier` : "Rien à vérifier : tout est à jour";
}

function Resume({ d }: { d: TeamList }) {
  const bloques = d.passeports.filter((p) => p.bloquants > 0).length;
  const marques = d.avis?.length ?? 0;
  const ateliers = d.avis_ateliers?.length ?? 0;
  const tuiles = [
    { nom: "Passeports à vérifier", n: d.passeports.length, sous: bloques > 0 ? `${bloques} avec un point bloquant` : "aucun point bloquant" },
    { nom: "Preuves sociales à vérifier", n: d.preuves.length, sous: "envoyées par les marques" },
    { nom: "Passeports privés", n: d.prives?.length ?? 0, sous: "visibles par leur lien seulement" },
    { nom: "Avis de testeurs", n: marques + ateliers, sous: `${count(marques, "marque", "marques")}, ${count(ateliers, "atelier", "ateliers")}` },
  ];
  return (
    <dl className="et-tuiles">
      {tuiles.map((t) => (
        <div key={t.nom} className="et-tuile">
          <dt>{t.nom}</dt>
          <dd className="et-tuile-valeur">
            <Compteur valeur={t.n} />
          </dd>
          <dd className="et-tuile-sous">{t.sous}</dd>
        </div>
      ))}
    </dl>
  );
}

/** « Prêtes à payer : 2 oui, 1 peut-être, 0 non » */
function payerResume(avis: TeamAvis[]): string {
  const n = (v: string) => avis.filter((a) => a.payer === v).length;
  return `Prêtes à payer : ${n("oui")} oui, ${n("peut_etre")} peut-être, ${n("non")} non`;
}

export default function EquipeScreen() {
  const [code, setCode] = useState<string | null>(savedCode);
  const [data, setData] = useState<TeamList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => savedCode() !== null);

  const load = useCallback(async (c: string, remember?: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const r = await teamList(c);
      setData(r);
      setCode(c);
      if (remember !== undefined) rememberCode(remember ? c : null);
    } catch (e) {
      // code refusé : on l'oublie ; autre erreur (réseau) : on le garde
      if (e instanceof ServiceError && (e.code === "code" || e.code === "quota" || e.code === "equipe_fermee")) {
        rememberCode(null);
        setCode(null);
        setData(null);
      }
      setError(message(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const c = savedCode();
    if (c) void load(c);
  }, [load]);

  const run: Run = async (action) => {
    setNotice(null);
    try {
      setNotice(await action());
      window.scrollTo(0, 0);
      if (code) await load(code);
    } catch (e) {
      setNotice(`Refusé : ${message(e)}`);
      window.scrollTo(0, 0);
    }
  };

  function logout() {
    rememberCode(null);
    setCode(null);
    setData(null);
    setNotice(null);
  }

  return (
    <div className={`screen screen-wide${code && (data || loading) ? " et-nuit" : ""}`}>
      <Header title="Équipe VeriTrace" backTo="/" backLabel="Retour à l'accueil" />
      <main className={code && data ? "content two-cols team-layout" : "content"}>
        {!code || !data ? (
          loading ? (
            <p className="muted">Chargement…</p>
          ) : (
            <TeamLogin onCode={(c, remember) => void load(c, remember)} error={error} />
          )
        ) : (
          <>
            <div className="team-top">
              <div className="et-titre">
                <h2>{aVerifier(data)}</h2>
              </div>
              <div className="team-summary">
                <TeamTabs current="verifier" />
                <div className="team-actions">
                  <button type="button" className="btn btn-outline" disabled={loading} onClick={() => void load(code)}>
                    Actualiser
                  </button>
                  <button type="button" className="btn btn-text" onClick={logout}>
                    Se déconnecter
                  </button>
                </div>
              </div>
              {notice && (
                <aside className="note" role="status">
                  <p>{notice}</p>
                </aside>
              )}
              {error && (
                <p className="field-error" role="alert">
                  {error}
                </p>
              )}
              <Resume d={data} />
            </div>

            {/* ordinateur : passeports à gauche, preuves sociales et décisions à droite ; téléphone : l'un sous l'autre */}
            <div className="col">
              <h2 className="team-h2">
                Passeports à vérifier <span className="team-h2-count">{data.passeports.length}</span>
              </h2>
              {data.passeports.length === 0 ? (
                <Vide>Aucun passeport en attente.</Vide>
              ) : (
                data.passeports.map((p) => <PassportCard key={p.id} p={p} code={code} run={run} />)
              )}

              <h2 className="team-h2">
                Passeports privés <span className="team-h2-count">{data.prives?.length ?? 0}</span>
              </h2>
              {!data.prives || data.prives.length === 0 ? (
                <Vide>Aucun passeport privé. Les ateliers les rendent publics eux-mêmes avec leur lien de gestion.</Vide>
              ) : (
                data.prives.map((p) => <PrivateCard key={p.id} p={p} code={code} run={run} />)
              )}
            </div>
            <div className="col">
              <h2 className="team-h2">
                Preuves sociales à vérifier <span className="team-h2-count">{data.preuves.length}</span>
              </h2>
              {data.preuves.length === 0 ? (
                <Vide>Aucune preuve en attente.</Vide>
              ) : (
                data.preuves.map((s) => <SocialCard key={s.id} s={s} code={code} run={run} />)
              )}

              <h2 className="team-h2">Dernières décisions</h2>
              <Decisions items={data.decisions} />

              <h2 className="team-h2">
                Avis des marques testeuses <span className="team-h2-count">{data.avis?.length ?? 0}</span>
              </h2>
              {!data.avis || data.avis.length === 0 ? (
                <Vide>
                  Aucun avis pour l'instant. Le questionnaire : <a href="#/fabricants/avis">espace fabricants, page Avis</a>
                </Vide>
              ) : (
                <>
                  <p className="muted-sm">{payerResume(data.avis)}</p>
                  {data.avis.map((a) => (
                    <AvisCard key={a.id} a={a} />
                  ))}
                </>
              )}

              <h2 className="team-h2">
                Avis des ateliers testeurs <span className="team-h2-count">{data.avis_ateliers?.length ?? 0}</span>
              </h2>
              {!data.avis_ateliers || data.avis_ateliers.length === 0 ? (
                <Vide>
                  Aucun avis d'atelier pour l'instant. Le questionnaire : <a href="#/fabricants/avis-atelier">espace fabricants, page Avis des ateliers</a>
                </Vide>
              ) : (
                <>
                  <p className="muted-sm">{`Prêts à payer : ${(["oui", "peut_etre", "non"] as const).map((v) => `${data.avis_ateliers!.filter((a) => a.payer === v).length} ${v === "peut_etre" ? "peut-être" : v}`).join(", ")}`}</p>
                  {data.avis_ateliers.map((a) => (
                    <AvisAtelierCard key={a.id} a={a} />
                  ))}
                </>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
