import type { SupabaseClient } from "@supabase/supabase-js";

import { verifier, verifierUnique } from "./erreurs";
import type { CompteTresorerie, MouvementTresorerie, TypeCompte } from "./regles-tresorerie";

/**
 * Trésorerie : comptes (caisse, Wave, Orange Money, banque), soldes et mouvements calculés en base à partir des
 * encaissements, dépenses, achats payés et opérations (apports, retraits, transferts, clôtures de caisse).
 */
export async function listerComptes(sb: SupabaseClient, equipeId: string): Promise<CompteTresorerie[]> {
  return verifier(await sb.from("comptes_tresorerie").select("*").eq("equipe_id", equipeId)
    .order("created_at").order("nom")) ?? [];
}

/** Solde de chaque compte (compte_id → solde) */
export async function soldesTresorerie(sb: SupabaseClient, equipeId: string): Promise<Map<string, number>> {
  const lignes = verifier(await sb.rpc("soldes_tresorerie", { p_equipe: equipeId })) as { compte_id: string; solde: number }[] | null;
  return new Map((lignes ?? []).map((l) => [l.compte_id, Number(l.solde)]));
}

export async function mouvementsTresorerie(
  sb: SupabaseClient, equipeId: string, options: { compteId?: string | null; du?: string | null; au?: string | null; limite?: number } = {},
): Promise<MouvementTresorerie[]> {
  const lignes = verifier(await sb.rpc("mouvements_tresorerie", {
    p_equipe: equipeId, p_compte: options.compteId ?? null, p_du: options.du ?? null, p_au: options.au ?? null,
    p_limite: options.limite ?? 300,
  })) as MouvementTresorerie[] | null;
  return (lignes ?? []).map((m) => ({ ...m, montant: Number(m.montant) }));
}

/** Apport (+), retrait (−) ou ajustement (montant signé) */
export async function operationTresorerie(
  sb: SupabaseClient, compteId: string, type: "apport" | "retrait" | "ajustement", montant: number, libelle?: string | null, date?: string | null,
): Promise<string> {
  return verifier(await sb.rpc("operation_tresorerie", {
    p_compte: compteId, p_type: type, p_montant: montant, p_libelle: libelle?.trim() || null, p_date: date ?? undefined,
  }));
}

export async function transfertTresorerie(
  sb: SupabaseClient, sourceId: string, destinationId: string, montant: number, libelle?: string | null, date?: string | null,
): Promise<string> {
  return verifier(await sb.rpc("transfert_tresorerie", {
    p_source: sourceId, p_destination: destinationId, p_montant: montant, p_libelle: libelle?.trim() || null, p_date: date ?? undefined,
  }));
}

/** Clôture de caisse : le montant compté devient le solde. Renvoie l'écart (compté − attendu). */
export async function cloturerCaisse(sb: SupabaseClient, compteId: string, montantCompte: number, libelle?: string | null): Promise<number> {
  return Number(verifier(await sb.rpc("cloturer_caisse", { p_compte: compteId, p_montant_compte: montantCompte, p_libelle: libelle?.trim() || null })));
}

export interface SaisieCompte {
  nom: string;
  type: TypeCompte;
  solde_initial?: number;
  emplacement_id?: string | null;
}

export async function creerCompte(sb: SupabaseClient, equipeId: string, saisie: SaisieCompte): Promise<CompteTresorerie> {
  return verifierUnique(await sb.from("comptes_tresorerie").insert({
    equipe_id: equipeId, nom: saisie.nom.trim(), type: saisie.type, solde_initial: saisie.solde_initial ?? 0,
    emplacement_id: saisie.emplacement_id ?? null,
  }).select().single());
}

export async function modifierCompte(sb: SupabaseClient, id: string, champs: Partial<SaisieCompte> & { actif?: boolean }) {
  const maj: Record<string, unknown> = { ...champs };
  if (champs.nom !== undefined) maj.nom = champs.nom.trim();
  verifier(await sb.from("comptes_tresorerie").update(maj).eq("id", id));
}

/** Suppression d'un compte jamais utilisé (sinon : le désactiver) */
export async function supprimerCompte(sb: SupabaseClient, id: string) {
  verifier(await sb.from("comptes_tresorerie").delete().eq("id", id));
}
