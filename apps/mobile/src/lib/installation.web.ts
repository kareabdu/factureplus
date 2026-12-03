import { useEffect, useState } from 'react';

/**
 * « Installer l'application » (Android, Chrome et navigateurs compatibles) : le navigateur annonce que /app peut
 * s'installer (manifeste du site, apps/web/app/manifest.ts) par l'événement beforeinstallprompt, gardé ici pour
 * proposer un bouton. Chrome garde aussi sa propre proposition (pas de preventDefault).
 * iPhone : pas d'événement, l'App Store est proposé par la bannière de Safari (apple-itunes-app).
 */
type EvenementInstallation = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

let evenement: EvenementInstallation | null = null;
const abonnes = new Set<() => void>();
const prevenir = () => abonnes.forEach((f) => f());

if (typeof window !== 'undefined') {
  // Écouté dès le chargement du module : l'événement arrive souvent avant l'affichage des écrans
  window.addEventListener('beforeinstallprompt', (e) => { evenement = e as EvenementInstallation; prevenir(); });
  window.addEventListener('appinstalled', () => { evenement = null; prevenir(); });
}

/** Fonction qui ouvre la fenêtre d'installation du navigateur, ou null (déjà installée, ou pas proposée). */
export function useInstallation(): (() => Promise<void>) | null {
  const [, rafraichir] = useState(0);
  useEffect(() => {
    const f = () => rafraichir((n) => n + 1);
    abonnes.add(f);
    return () => { abonnes.delete(f); };
  }, []);
  if (!evenement) return null;
  return async () => {
    const e = evenement;
    if (!e) return;
    await e.prompt();
    await e.userChoice;
    evenement = null; // un événement ne sert qu'une fois
    prevenir();
  };
}

/**
 * Navigateur d'un iPhone ou d'un iPad (les iPad récents se présentent comme un Mac tactile) : lien vers l'app
 * FacturePlus de l'App Store. Safari affiche aussi sa propre bannière ; Chrome et les autres navigateurs iOS non.
 */
export function lienAppStore(): string | null {
  if (typeof navigator === 'undefined') return null;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return ios ? 'https://apps.apple.com/app/id6836078001' : null;
}
