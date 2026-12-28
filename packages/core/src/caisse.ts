import type { SupabaseClient } from "@supabase/supabase-js";

import { verifier } from "./erreurs";
import { LIBELLES_MODE_PAIEMENT } from "./libelles";
import { calculerTotaux, type ReglageTaxe, type Remise, type Totaux } from "./taxe";
import type { LignePanier } from "./regles-caisse";
import type { ModePaiement } from "./types";

/**
 * Caisse : vente au comptoir en une étape (facture créée, validée et encaissée par le RPC vente_comptoir).
 * Logique partagée web / mobile ; l'interface ne fait qu'appeler ces fonctions.
 */

export const libelleModeCaisse = (m: ModePaiement) => LIBELLES_MODE_PAIEMENT[m];

/** Totaux du panier (remise facultative comprise), avec la même règle que la base (la base fait foi). */
export function totauxPanier(panier: LignePanier[], taxe: ReglageTaxe, remise?: Remise | null): Totaux & { articles: number } {
  return { ...calculerTotaux(panier, taxe, remise), articles: Math.round(panier.reduce((s, l) => s + l.quantite, 0) * 1000) / 1000 };
}

export interface SaisieVenteComptoir {
  equipeId: string;
  panier: LignePanier[];
  mode: ModePaiement;
  /** Montant reçu du client (null = total exact) ; plafonné au total par la base. */
  recu?: number | null;
  compteId?: string | null;
  emplacementId?: string | null;
  clientId?: string | null;
  clientNom?: string | null;
  /** Remise sur la vente (facultative) */
  remise?: Remise | null;
}

export interface ResultatVenteComptoir {
  id: string;
  numero: string;
  total: number;
  encaisse: number;
}

/** Crée, valide et encaisse la facture en une seule transaction (tout ou rien). */
export async function vendreAuComptoir(sb: SupabaseClient, s: SaisieVenteComptoir): Promise<ResultatVenteComptoir> {
  if (s.panier.length === 0) throw new Error("Le panier est vide.");
  const r = verifier(await sb.rpc("vente_comptoir", {
    p_equipe: s.equipeId,
    p_lignes: s.panier.map(({ produit_id, designation, unite, prix_unitaire, quantite, taxable }) =>
      ({ produit_id, designation, unite, prix_unitaire, quantite, taxable })),
    p_mode: s.mode,
    p_montant: s.mode === "credit" ? 0 : s.recu ?? null,
    p_compte: s.mode === "credit" ? null : s.compteId ?? null,
    p_emplacement: s.emplacementId ?? null,
    p_client_id: s.clientId ?? null,
    p_client_nom: s.clientNom?.trim() || null,
    // Sans remise : paramètres omis (base pas encore à jour ou ancienne fonction : même résultat)
    ...(s.remise && s.remise.remise_type !== "aucune" && s.remise.remise_valeur > 0
      ? { p_remise_type: s.remise.remise_type, p_remise_valeur: s.remise.remise_valeur } : {}),
  })) as { id: string; numero: string; total: number | string; encaisse: number | string };
  return { id: r.id, numero: r.numero, total: Number(r.total), encaisse: Number(r.encaisse) };
}
