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

/** iPhone ou iPad (un iPad récent se présente comme un Mac, mais avec un écran tactile). */
function appareilApple(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

/**
 * Ouverture du site sur iPhone par l'accueil ou la connexion (pas par un lien vers une page précise) : l'app iPhone
 * ne permet pas de payer (règles de l'App Store), on vient donc sur le site surtout pour s'abonner.
 */
let ouvertureIphone = false;

// Lu au chargement, avant que la navigation ne remplace l'adresse par celle de la connexion
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  try {
    const { pathname, search } = window.location;
    if (/^\/app\/abonnement\/?$/.test(pathname) && !sessionEnregistree()) sessionStorage.setItem(CLE, `/abonnement${search}`);
    ouvertureIphone = appareilApple() && /^\/app(\/|\/connexion\/?)?$/.test(pathname);
  } catch {
    // stockage indisponible
  }
}

/**
 * Une fois connecté (entreprise chargée), ouvre la page Abonnement :
 *  - si elle était demandée avant la connexion ;
 *  - sur iPhone, à l'ouverture du site, pour le propriétaire dont l'essai ou l'abonnement finit bientôt
 *    (7 jours ou moins) ou a expiré (aPayer ; null tant que l'accès n'est pas connu). Une fois par onglet :
 *    il peut ensuite aller ailleurs.
 */
export function useRetourApresConnexion(pret: boolean, aPayer: boolean | null) {
  useEffect(() => {
    if (!pret || Platform.OS !== 'web') return;
    let cible: string | null = null;
    try {
      cible = sessionStorage.getItem(CLE);
      // Accès pas encore connu : attendre avant de décider (la page demandée reste notée)
      if (!cible && ouvertureIphone && aPayer === null) return;
      // Seule la page Abonnement existe sous le même nom dans l'app ; toute autre page notée par le site est oubliée
      if (cible) sessionStorage.removeItem(CLE);
    } catch {
      return;
    }
    if (!cible || !/^\/abonnement(\?|$)/.test(cible)) {
      cible = null;
      if (ouvertureIphone && aPayer) cible = '/abonnement';
    }
    ouvertureIphone = false;
    if (!cible || window.location.pathname.startsWith('/app/abonnement')) return;
    const vers = cible;
    const t = setTimeout(() => router.push(vers as '/abonnement'), 0);
    return () => clearTimeout(t);
  }, [pret, aPayer]);
}
