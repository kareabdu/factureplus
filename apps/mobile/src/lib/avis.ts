import { Platform } from 'react-native';
import * as StoreReview from 'expo-store-review';

/**
 * Demande de note sur l'App Store (fenêtre native d'Apple, au plus 3 fois par an et par appareil, décidé par
 * Apple) après un moment réussi : la 3e, la 15e puis la 50e vente ou facture validée, et pas plus d'une fois
 * tous les 4 mois. Les notes et avis comptent beaucoup dans le classement de l'App Store.
 */
const CLE_SUCCES = 'factureplus.avis.succes';
const CLE_DERNIERE = 'factureplus.avis.derniere';
const PALIERS = [3, 15, 50];
const ECART_MS = 120 * 86_400_000;

function lire(cle: string): number {
  try { return Number(globalThis.localStorage?.getItem(cle) ?? 0) || 0; } catch { return 0; }
}
function ecrire(cle: string, valeur: number) {
  try { globalThis.localStorage?.setItem(cle, String(valeur)); } catch { /* stockage indisponible */ }
}

/** À appeler après une vente au comptoir ou une facture validée. Ne lève jamais d'erreur. */
export async function noterSucces() {
  if (Platform.OS === 'web') return;
  const n = lire(CLE_SUCCES) + 1;
  ecrire(CLE_SUCCES, n);
  if (!PALIERS.includes(n) || Date.now() - lire(CLE_DERNIERE) < ECART_MS) return;
  try {
    if (!(await StoreReview.isAvailableAsync())) return;
    // Laisse l'écran de confirmation s'afficher avant la fenêtre d'Apple
    await new Promise((r) => setTimeout(r, 1500));
    await StoreReview.requestReview();
    ecrire(CLE_DERNIERE, Date.now());
  } catch { /* fenêtre indisponible : rien */ }
}
