// Page Équipe (#/equipe) : passeports et preuves sociales à vérifier. Réservée à l'équipe VeriTrace, en français
// seulement ; chargée à part pour ne pas alourdir le site. Les décisions passent par la fonction « outils ».

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { GradeBadge } from "../components/Grade";
import { Header } from "../components/Header";
import { ServiceError } from "../lib/outils";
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
  type TeamDecision,
  type TeamList,
  type TeamPassport,
  type TeamSocial,
} from "../lib/equipe";
import type { Grade } from "../lib/types";

const LEVEL_STYLE: Record<Level, { color: string; background: string }> = {
  bloquant: { color: "#8A1C1C", background: "#FBE3E3" },
  attention: { color: "#7A4A00", background: "#FCEBCF" },
  info: { color: "#3F4A44", background: "#ECEFED" },
  ok: { color: "#1F6B4A", background: "#E1F2E8" },
};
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
          <span className="status-pill" style={LEVEL_STYLE[c.niveau]}>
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
          <span className="overline-brand">{p.marque}</span>
          <span className="strong">{p.produit}</span>
          <span className="muted-sm">
            Reçu le {date(p.cree_le)} ·{" "}
            <a href={p.page} target="_blank" rel="noopener noreferrer">
              voir la page publique
            </a>
          </span>
        </div>
        <GradeBadge grade={p.note as Grade} size={40} round />
      </div>

      <dl className="team-facts">
        <Row label="Contact">{p.contact ? <a href={`mailto:${p.contact}`}>{p.contact}</a> : "aucun"}</Row>
        <Row label="N° d'entreprise">{p.numero_entreprise ?? "non indiqué"}</Row>
        <Row label="Code-barres">{p.code_barres ?? "aucun"}</Row>
        <Row label="Produit">
          {p.categorie} · {p.composition} · {Math.round(p.mass_kg * 1000)} g{p.ville ? ` · ${p.ville}` : ""}
        </Row>
        <Row label="Chaîne">{chain.map(([step, country]) => `${step} : ${country ?? "non renseigné"}`).join(" · ")}</Row>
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

const CRITERIA = [
  { id: "usines", label: "Liste des usines publiée", partial: true },
  { id: "controle", label: "Contrôle indépendant des usines", partial: true },
  { id: "entreprise", label: "Certification sociale (B Corp)", partial: false },
] as const;

function SocialCard({ s, code, run }: { s: TeamSocial; code: string; run: Run }) {
  const [choices, setChoices] = useState<Partial<Record<"usines" | "controle" | "entreprise", SocialChoice>>>({});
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
        {!missingChoice && <GradeBadge grade={gradeFor(choices) as Grade} size={40} round />}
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
                <span className="muted-sm">Aucun lien : non démontré</span>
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
          {missingChoice ? "Valider" : `Valider (note sociale ${gradeFor(choices)})`}
        </button>
        <button type="button" className="btn btn-outline" onClick={() => run(() => teamAction(code, { op: "refuser_social", id: s.id, motif }))}>
          Refuser
        </button>
      </div>
    </article>
  );
}

function Decisions({ items }: { items: TeamDecision[] }) {
  if (items.length === 0) return <p className="muted-sm">Aucune décision pour l'instant.</p>;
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

function Login({ onCode, error }: { onCode: (code: string, remember: boolean) => void; error: string | null }) {
  const [code, setCode] = useState("");
  const [remember, setRemember] = useState(true);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (code.trim()) onCode(code.trim(), remember);
  }
  return (
    <form className="card form team-login" onSubmit={submit}>
      <p className="strong">Espace réservé à l'équipe VeriTrace</p>
      <div className="stack-6">
        <label htmlFor="team-code" className="field-label">
          Code de l'équipe
        </label>
        <input id="team-code" className="input" type="password" autoComplete="current-password" value={code} onChange={(e) => setCode(e.target.value)} />
      </div>
      <label className="check-row">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Rester connecté sur cet appareil
      </label>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary">
        Entrer
      </button>
    </form>
  );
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
    <div className="screen screen-wide">
      <Header title="Équipe VeriTrace" backTo="/" backLabel="Retour à l'accueil" />
      <main className={code && data ? "content two-cols team-layout" : "content"}>
        {!code || !data ? (
          loading ? (
            <p className="muted">Chargement…</p>
          ) : (
            <Login onCode={(c, remember) => void load(c, remember)} error={error} />
          )
        ) : (
          <>
            <div className="team-top">
              <div className="team-summary">
                <p className="team-count">
                  {count(data.passeports.length, "passeport", "passeports")} et {count(data.preuves.length, "dépôt de preuves", "dépôts de preuves")} à vérifier
                </p>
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
            </div>

            {/* ordinateur : passeports à gauche, preuves sociales et décisions à droite ; téléphone : l'un sous l'autre */}
            <div className="col">
              <h2 className="team-h2">
                Passeports à vérifier <span className="team-h2-count">{data.passeports.length}</span>
              </h2>
              {data.passeports.length === 0 ? (
                <p className="muted-sm">Aucun passeport en attente.</p>
              ) : (
                data.passeports.map((p) => <PassportCard key={p.id} p={p} code={code} run={run} />)
              )}
            </div>
            <div className="col">
              <h2 className="team-h2">
                Preuves sociales à vérifier <span className="team-h2-count">{data.preuves.length}</span>
              </h2>
              {data.preuves.length === 0 ? (
                <p className="muted-sm">Aucune preuve en attente.</p>
              ) : (
                data.preuves.map((s) => <SocialCard key={s.id} s={s} code={code} run={run} />)
              )}

              <h2 className="team-h2">Dernières décisions</h2>
              <Decisions items={data.decisions} />
            </div>
          </>
        )}
      </main>
    </div>
  );
}
