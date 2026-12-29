import type { SupabaseClient } from "@supabase/supabase-js";

import type { ProduitRapprochable } from "./lecture-document";
import { verifier } from "./erreurs";
import type { Achat, EnteteAchat, LigneAchat } from "./types";

export async function listerAchats(sb: SupabaseClient, equipeId: string, fournisseurId?: string): Promise<Achat[]> {
  let q = sb.from("achats").select("*").eq("equipe_id", equipeId)
    .order("date", { ascending: false }).order("created_at", { ascending: false }).limit(200);
  if (fournisseurId) q = q.eq("fournisseur_id", fournisseurId);
  return verifier(await q) ?? [];
}

export async function chargerAchat(sb: SupabaseClient, id: string): Promise<{ achat: Achat; lignes: LigneAchat[] }> {
  const [achat, lignes] = await Promise.all([
    sb.from("achats").select("*").eq("id", id).single().then(verifier),
    sb.from("achat_lignes").select("*, produits(nom, unite)").eq("achat_id", id).order("position").then(verifier),
  ]);
  return { achat: achat as Achat, lignes: (lignes ?? []) as LigneAchat[] };
}

export async function enregistrerAchat(
  sb: SupabaseClient, equipeId: string, id: string | null, entete: EnteteAchat, lignes: LigneAchat[],
): Promise<string> {
  return verifier(await sb.rpc("enregistrer_achat", {
    p_equipe: equipeId, p_id: id, p_entete: entete,
    p_lignes: lignes.map(({ produit_id, quantite, cout_unitaire }) => ({ produit_id, quantite, cout_unitaire })),
  }));
}

/** Réception : entrées de stock et mise à jour du coût d'achat. Renvoie le numéro ACH-…. */
export async function receptionnerAchat(sb: SupabaseClient, id: string): Promise<string> {
  return verifier(await sb.rpc("receptionner_achat", { p_achat: id }));
}

export async function annulerAchat(sb: SupabaseClient, id: string) {
  verifier(await sb.rpc("annuler_achat", { p_achat: id }));
}

export async function supprimerAchatBrouillon(sb: SupabaseClient, id: string) {
  verifier(await sb.from("achats").delete().eq("id", id).eq("statut", "brouillon"));
}

/** Produits actifs avec leurs références chez les fournisseurs, pour rapprocher les lignes d'un document lu. */
export async function produitsRapprochables(sb: SupabaseClient, equipeId: string): Promise<(ProduitRapprochable & { unite: string; prix_achat: number })[]> {
  const [produits, refs] = await Promise.all([
    sb.from("produits").select("id, nom, reference, code_barres, unite, prix_achat").eq("equipe_id", equipeId).eq("actif", true).then(verifier),
    sb.from("produit_fournisseurs").select("produit_id, reference").eq("equipe_id", equipeId).not("reference", "is", null).then(verifier),
  ]);
  const parProduit = new Map<string, string[]>();
  for (const r of (refs ?? []) as { produit_id: string; reference: string }[]) {
    parProduit.set(r.produit_id, [...(parProduit.get(r.produit_id) ?? []), r.reference]);
  }
  return ((produits ?? []) as { id: string; nom: string; reference: string | null; code_barres: string | null; unite: string; prix_achat: number }[])
    .map((p) => ({ ...p, prix_achat: Number(p.prix_achat), references_fournisseur: parProduit.get(p.id) ?? [] }));
}
