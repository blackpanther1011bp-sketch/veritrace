// Mise à jour du site pendant qu'un onglet est ouvert : les fichiers de l'ancienne version (écran caméra,
// langues, 3D…) n'existent plus sur le serveur, et leur chargement échoue (« Failed to fetch dynamically imported
// module »). Plutôt que l'écran d'erreur, on recharge la page une fois pour prendre la nouvelle version.

const KEY = "veritrace-rechargement";

/** L'erreur vient-elle d'un fichier du site introuvable (ancienne version) ? */
export function isStaleChunkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(message);
}

/** Recharge la page pour prendre la nouvelle version ; une fois par minute au plus (jamais en boucle). */
export function reloadForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false; // stockage indisponible : pas de rechargement automatique (l'écran d'erreur propose le bouton)
  }
  window.location.reload();
  return true;
}
