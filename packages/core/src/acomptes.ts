import type { SupabaseClient } from "@supabase/supabase-js";

import { verifier } from "./erreurs";
import type { AcompteClient, ModePaiement } from "./types";

// Acomptes clients : sommes versées avant la facture, encaissées en trésorerie à la réception (compte d'après le
// mode), puis imputées sur les factures du client (imputerCredit, ventes.ts). Règles en base : public.enregistrer_acompte,
// public.annuler_acompte (gérant ; refusé si l'acompte est déjà imputé).

/** Modes acceptés pour un acompte (ni crédit, ni avoir, ni acompte) */
export const MODES_ACOMPTE: ModePaiement[] = ["especes", "wave", "orange_money", "carte", "virement", "cheque", "autre"];

export async function enregistrerAcompte(sb: SupabaseClient, equipeId: string, saisie: {
  clientId: string; montant: number; mode: ModePaiement; date?: string | null; reference?: string | null;
  notes?: string | null; compteId?: string | null;
}): Promise<string> {
  return verifier(await sb.rpc("enregistrer_acompte", {
    p_equipe: equipeId, p_client: saisie.clientId, p_montant: saisie.montant, p_mode: saisie.mode,
    p_date: saisie.date || null, p_reference: saisie.reference?.trim() || null, p_notes: saisie.notes?.trim() || null,
    p_compte: saisie.compteId ?? null,
  }));
}

export async function annulerAcompte(sb: SupabaseClient, id: string) {
  verifier(await sb.rpc("annuler_acompte", { p_acompte: id }));
}

/** Acomptes d'un client (ou de l'équipe), les plus récents d'abord. */
export async function listerAcomptes(sb: SupabaseClient, equipeId: string, clientId?: string | null): Promise<AcompteClient[]> {
  let q = sb.from("acomptes_clients").select("*").eq("equipe_id", equipeId)
    .order("date", { ascending: false }).order("created_at", { ascending: false }).limit(200);
  if (clientId) q = q.eq("client_id", clientId);
  const lignes = (verifier(await q) ?? []) as AcompteClient[];
  return lignes.map((a) => ({ ...a, montant: Number(a.montant) }));
}
