import type { SupabaseClient } from "@supabase/supabase-js";

import { verifier } from "./erreurs";
import type { FormuleAbonnement, PlanAbonnement } from "./regles-abonnement";
import type { RoleEquipe } from "./types";

/** Équipe à plusieurs : membres, invitations par e-mail, sièges, journal d'activité. */

export interface MembreEquipe {
  membre_id: string;
  user_id: string;
  role: RoleEquipe;
  nom: string;
  email: string | null;
  depuis: string;
  /** Emplacements autorisés (null : tous) */
  emplacements: string[] | null;
}

export interface InvitationEquipe {
  id: string;
  email: string;
  role: RoleEquipe;
  expire_le: string;
  created_at: string;
}

export interface MonInvitation {
  id: string;
  equipe_id: string;
  equipe_nom: string;
  role: RoleEquipe;
  invite_par: string | null;
  expire_le: string;
}

export interface SiegesEquipe {
  /** Formule du propriétaire */
  formule: FormuleAbonnement;
  /** Employés permis par la formule */
  payes: number;
  employes: number;
  invitations: number;
  /** Essai gratuit (ou administrateur) : employés sans limite */
  illimite: boolean;
  etat: string;
  plan: PlanAbonnement | null;
  fin: string | null;
}

export interface EntreeJournal {
  id: number;
  created_at: string;
  user_id: string | null;
  auteur: string;
  action: string;
  objet_type: string | null;
  objet_id: string | null;
  libelle: string;
  details: Record<string, unknown> | null;
}

export const LIBELLES_ACTION_JOURNAL: Record<string, string> = {
  document_annule: "Annulation",
  document_supprime: "Suppression",
  document_modifie: "Modification",
  reglement_supprime: "Règlement supprimé",
  mouvement_stock: "Stock",
  inventaire_cloture: "Inventaire",
  transfert_stock: "Transfert",
  operation_tresorerie: "Trésorerie",
  prix_modifie: "Prix",
  produit_supprime: "Produit supprimé",
  depense_supprimee: "Dépense supprimée",
  achat_annule: "Achat annulé",
  invitation: "Invitation",
  membre_ajoute: "Équipe",
  role_modifie: "Équipe",
  membre_retire: "Équipe",
};

export async function listerMembres(sb: SupabaseClient, equipeId: string): Promise<MembreEquipe[]> {
  return verifier(await sb.rpc("membres_de_equipe", { p_equipe: equipeId })) ?? [];
}

export async function listerInvitations(sb: SupabaseClient, equipeId: string): Promise<InvitationEquipe[]> {
  return verifier(await sb.from("invitations_equipe").select("id, email, role, expire_le, created_at")
    .eq("equipe_id", equipeId).is("acceptee_le", null).gt("expire_le", new Date().toISOString())
    .order("created_at", { ascending: false })) ?? [];
}

export async function chargerSieges(sb: SupabaseClient, equipeId: string): Promise<SiegesEquipe> {
  const s = verifier(await sb.rpc("sieges_equipe", { p_equipe: equipeId })) as Record<string, unknown>;
  return {
    formule: (s.formule as FormuleAbonnement | null) ?? "solo",
    payes: Number(s.payes ?? 0), employes: Number(s.employes ?? 0), invitations: Number(s.invitations ?? 0),
    illimite: !!s.illimite, etat: String(s.etat ?? ""), plan: (s.plan as PlanAbonnement | null) ?? null, fin: (s.fin as string | null) ?? null,
  };
}

/** Invite par e-mail ; l'e-mail d'invitation part ensuite (fonction Edge invitation-equipe). Renvoie l'id. */
export async function inviterMembre(sb: SupabaseClient, equipeId: string, email: string, role: Exclude<RoleEquipe, "proprietaire">): Promise<string> {
  const id = verifier(await sb.rpc("inviter_membre", { p_equipe: equipeId, p_email: email.trim(), p_role: role })) as string;
  // L'e-mail est un plus : l'invitation reste valable même s'il ne part pas (l'invité la voit à sa connexion)
  await sb.functions.invoke("invitation-equipe", { body: { invitation_id: id } }).catch(() => undefined);
  return id;
}

export async function annulerInvitation(sb: SupabaseClient, id: string) {
  verifier(await sb.rpc("annuler_invitation", { p_invitation: id }));
}

export async function mesInvitations(sb: SupabaseClient): Promise<MonInvitation[]> {
  return verifier(await sb.rpc("mes_invitations")) ?? [];
}

/** Rejoint l'équipe de l'invitation ; renvoie l'id de l'équipe. */
export async function accepterInvitation(sb: SupabaseClient, id: string): Promise<string> {
  return verifier(await sb.rpc("accepter_invitation", { p_invitation: id }));
}

export async function changerRoleMembre(sb: SupabaseClient, membreId: string, role: Exclude<RoleEquipe, "proprietaire">) {
  verifier(await sb.rpc("changer_role_membre", { p_membre: membreId, p_role: role }));
}

/** Retire un membre (propriétaire) ou quitte la boutique (soi-même). */
export async function retirerMembre(sb: SupabaseClient, membreId: string) {
  verifier(await sb.rpc("retirer_membre", { p_membre: membreId }));
}

/** Limite un membre à certains emplacements (liste vide : tous). */
export async function definirEmplacementsMembre(sb: SupabaseClient, membreId: string, emplacements: string[]) {
  verifier(await sb.rpc("definir_emplacements_membre", { p_membre: membreId, p_emplacements: emplacements }));
}

export async function journalEquipe(sb: SupabaseClient, equipeId: string, filtre: {
  utilisateurId?: string | null; du?: string | null; au?: string | null; limite?: number;
} = {}): Promise<EntreeJournal[]> {
  return verifier(await sb.rpc("journal_equipe", {
    p_equipe: equipeId, p_utilisateur: filtre.utilisateurId ?? null, p_du: filtre.du ?? null, p_au: filtre.au ?? null,
    p_limite: filtre.limite ?? 200,
  })) ?? [];
}

// Équipe active mémorisée sur l'appareil (un compte peut appartenir à plusieurs boutiques)
const CLE_EQUIPE = "factureplus.equipe";

export function lireEquipeCourante(): string | null {
  try { return (globalThis as { localStorage?: Storage }).localStorage?.getItem(CLE_EQUIPE) ?? null; } catch { return null; }
}

export function ecrireEquipeCourante(id: string) {
  try { (globalThis as { localStorage?: Storage }).localStorage?.setItem(CLE_EQUIPE, id); } catch { /* stockage indisponible */ }
}
