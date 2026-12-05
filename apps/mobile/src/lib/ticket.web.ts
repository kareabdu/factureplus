import { htmlTicket, texteTicket, type LargeurTicket, type Parametres } from '@factureplus/core';

import { chargerDonneesTicket } from '@/lib/ticket-donnees';

// Version installée : ticket.ts (expo-print)

export type OptionsTicket = { recu?: number | null; boutique?: string | null };

const CLE_LARGEUR = 'factureplus.ticket.largeur';

export function lireLargeurTicket(): LargeurTicket {
  try { return localStorage.getItem(CLE_LARGEUR) === '58' ? 58 : 80; } catch { return 80; }
}

export function ecrireLargeurTicket(l: LargeurTicket) {
  try { localStorage.setItem(CLE_LARGEUR, String(l)); } catch { /* stockage indisponible */ }
}

/** Imprime le ticket seul, dans un cadre invisible (expo-print imprimerait toute la page). */
export async function imprimerTicket(documentId: string, parametres: Parametres, largeur: LargeurTicket, options: OptionsTicket = {}) {
  const d = await chargerDonneesTicket(documentId, parametres, options);
  const cadre = document.createElement('iframe');
  Object.assign(cadre.style, { position: 'fixed', width: '0', height: '0', border: '0' });
  document.body.appendChild(cadre);
  const doc = cadre.contentDocument!;
  doc.open();
  doc.write(htmlTicket({ ...d, largeur }));
  doc.close();
  await new Promise((r) => setTimeout(r, 300)); // logo
  cadre.contentWindow!.focus();
  cadre.contentWindow!.print();
  setTimeout(() => cadre.remove(), 1000);
}

/** Partage le ticket en texte (feuille de partage du téléphone, sinon WhatsApp). */
export async function partagerTicket(documentId: string, parametres: Parametres, options: OptionsTicket = {}) {
  const texte = texteTicket(await chargerDonneesTicket(documentId, parametres, options));
  if (navigator.share) {
    try { await navigator.share({ text: texte }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(texte)}`, '_blank');
}
