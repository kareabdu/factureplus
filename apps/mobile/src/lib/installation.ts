/**
 * Installation de la version navigateur sur l'écran d'accueil (Android) : voir installation.web.ts.
 * Apps natives : rien à installer.
 */
export function useInstallation(): (() => Promise<void>) | null {
  return null;
}

/** Lien App Store à proposer dans le navigateur d'un iPhone / iPad (installation.web.ts) ; apps natives : null. */
export function lienAppStore(): string | null {
  return null;
}
