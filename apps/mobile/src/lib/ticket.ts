import { htmlTicket, texteTicket, type LargeurTicket, type Parametres } from '@factureplus/core';
import * as Print from 'expo-print';
import { Share } from 'react-native';

import { chargerDonneesTicket as donneesTicket } from '@/lib/ticket-donnees';

// Version navigateur (/app) : ticket.web.ts (impression de la page du ticket seule)

export type OptionsTicket = { recu?: number | null; boutique?: string | null };

const CLE_LARGEUR = 'factureplus.ticket.largeur';

/** Largeur du rouleau mémorisée sur l'appareil (80 mm par défaut). */
export function lireLargeurTicket(): LargeurTicket {
  try { return globalThis.localStorage?.getItem(CLE_LARGEUR) === '58' ? 58 : 80; } catch { return 80; }
}

export function ecrireLargeurTicket(l: LargeurTicket) {
  try { globalThis.localStorage?.setItem(CLE_LARGEUR, String(l)); } catch { /* stockage indisponible */ }
}

/** Imprime le ticket (imprimante thermique AirPrint / service d'impression Android). Largeur en points à 72 ppp. */
export async function imprimerTicket(documentId: string, parametres: Parametres, largeur: LargeurTicket, options: OptionsTicket = {}) {
  const d = await donneesTicket(documentId, parametres, options);
  await Print.printAsync({ html: htmlTicket({ ...d, largeur }), width: Math.round((largeur / 25.4) * 72) });
}

/** Partage le ticket en texte (WhatsApp, SMS…). */
export async function partagerTicket(documentId: string, parametres: Parametres, options: OptionsTicket = {}) {
  const d = await donneesTicket(documentId, parametres, options);
  await Share.share({ message: texteTicket(d) });
}
