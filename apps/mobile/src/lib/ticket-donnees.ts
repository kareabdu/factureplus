import { chargerDocument, type DonneesTicket, type Parametres } from '@factureplus/core';

import { supabase } from '@/lib/supabase';

/** Facture, lignes et règlements nécessaires au ticket de caisse. */
export async function chargerDonneesTicket(
  documentId: string, parametres: Parametres, options: { recu?: number | null; boutique?: string | null },
): Promise<DonneesTicket> {
  const { document, lignes, reglements } = await chargerDocument(supabase, documentId);
  return { document, lignes, reglements, parametres, ...options };
}
