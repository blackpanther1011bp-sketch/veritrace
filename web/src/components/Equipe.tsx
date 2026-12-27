// Éléments communs aux pages de l'équipe (#/equipe, #/equipe/etudes et #/equipe/etude-pro) : formulaire du code et onglets.

import { useState, type FormEvent } from "react";

export function TeamLogin({ onCode, error }: { onCode: (code: string, remember: boolean) => void; error: string | null }) {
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

/** Onglets de l'espace équipe : vérifications, études et démonstration pour les professionnels. */
export function TeamTabs({ current }: { current: "verifier" | "etudes" | "etude-pro" }) {
  const tabs = [
    { id: "verifier", href: "#/equipe", label: "À vérifier" },
    { id: "etudes", href: "#/equipe/etudes", label: "Études" },
    { id: "etude-pro", href: "#/equipe/etude-pro", label: "Étude pro" },
  ] as const;
  return (
    <nav className="segmented team-tabs" aria-label="Espace équipe">
      {tabs.map((t) => (
        <a key={t.id} href={t.href} className={t.id === current ? "seg seg-on" : "seg"} aria-current={t.id === current ? "page" : undefined}>
          {t.label}
        </a>
      ))}
    </nav>
  );
}
