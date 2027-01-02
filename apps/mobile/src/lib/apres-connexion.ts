import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

/**
 * Version navigateur (/app) seulement : la page Abonnement demandée avant la connexion (lien « M'abonner » des rappels
 * par e-mail, retour de Wave ou Max It sur une session expirée) est rouverte juste après, au lieu de l'accueil.
 * Même clé que le site (même domaine) : le site y note la page demandée avant de renvoyer vers la connexion.
 */
const CLE = 'factureplus.apres-connexion';

/** Session Supabase déjà enregistrée dans le navigateur (dans ce cas, rien à retenir). */
function sessionEnregistree(): boolean {
  for (let i = 0; i < localStorage.length; i++) {
    const cle = localStorage.key(i);
    if (cle && /^sb-.+-auth-token$/.test(cle) && localStorage.getItem(cle)?.includes('refresh_token')) return true;
  }
  return false;
}

// Lu au chargement, avant que la navigation ne remplace l'adresse par celle de la connexion
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  try {
    const { pathname, search } = window.location;
    if (/^\/app\/abonnement\/?$/.test(pathname) && !sessionEnregistree()) sessionStorage.setItem(CLE, `/abonnement${search}`);
  } catch {
    // stockage indisponible
  }
}

/** Une fois connecté (entreprise chargée), rouvre la page Abonnement si elle était demandée. */
export function useRetourApresConnexion(pret: boolean) {
  useEffect(() => {
    if (!pret || Platform.OS !== 'web') return;
    let cible: string | null = null;
    try {
      cible = sessionStorage.getItem(CLE);
      // Seule la page Abonnement existe sous le même nom dans l'app ; toute autre page notée par le site est oubliée
      if (cible) sessionStorage.removeItem(CLE);
    } catch {
      return;
    }
    if (!cible || !/^\/abonnement(\?|$)/.test(cible) || window.location.pathname.startsWith('/app/abonnement')) return;
    const t = setTimeout(() => router.push(cible as '/abonnement'), 0);
    return () => clearTimeout(t);
  }, [pret]);
}
