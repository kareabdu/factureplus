import type { SupabaseClient } from "@supabase/supabase-js";

import type { PaiementAbonnement } from "./abonnement";
import { FORMULES, type EtatAcces, type FormuleAbonnement, type PlanAbonnement } from "./regles-abonnement";
import { verifier } from "./erreurs";
import type { Ton } from "./libelles";

// Administration de la plateforme FacturePlus (réservée aux administrateurs :
// contrôle côté serveur par prive.verifier_admin_plateforme).

export interface StatistiquesPlateforme {
  utilisateurs: number;
  nouveaux_7_jours: number;
  en_essai: number;
  abonnes: number;
  expires: number;
  revenus_mois: number;
  revenus_total: number;
  paiements_en_attente: number;
}

export interface UtilisateurPlateforme {
  id: string;
  email: string | null;
  nom_complet: string | null;
  telephone: string | null;
  created_at: string;
  essai_fin: string;
  abonnement_statut: string;
  abonnement_plan: PlanAbonnement | null;
  abonnement_fin: string | null;
  etat: EtatAcces;
  entreprise: string | null;
  documents: number;
  derniere_activite: string | null;
  abonnement_formule: FormuleAbonnement;
}

export interface PaiementPlateforme extends Pick<PaiementAbonnement, "id" | "plan" | "montant" | "moyen" | "statut" | "reference" | "created_at" | "paye_le"> {
  utilisateur_id: string;
  email: string | null;
  formule: FormuleAbonnement;
}

export const LIBELLES_ETATS_ACCES: Record<EtatAcces, string> = {
  admin: "Administrateur",
  actif: "Abonné",
  essai: "Essai",
  expire: "Expiré",
};

export const TONS_ETATS_ACCES: Record<EtatAcces, Ton> = { admin: "info", actif: "succes", essai: "attention", expire: "danger" };

export async function suisAdminPlateforme(sb: SupabaseClient): Promise<boolean> {
  const { data, error } = await sb.rpc("suis_admin_plateforme");
  return !error && data === true;
}

export async function statistiquesPlateforme(sb: SupabaseClient): Promise<StatistiquesPlateforme> {
  const s = verifier(await sb.rpc("admin_statistiques")) as Record<string, number | string>;
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, Number(v)])) as unknown as StatistiquesPlateforme;
}

export async function listerUtilisateursPlateforme(sb: SupabaseClient, recherche = ""): Promise<UtilisateurPlateforme[]> {
  const lignes: UtilisateurPlateforme[] = verifier(await sb.rpc("admin_utilisateurs", { p_recherche: recherche.trim() || null })) ?? [];
  return lignes.map((u) => ({ ...u, documents: Number(u.documents) }));
}

export async function listerPaiementsPlateforme(sb: SupabaseClient, limite = 200): Promise<PaiementPlateforme[]> {
  const lignes: PaiementPlateforme[] = verifier(await sb.rpc("admin_paiements", { p_limite: limite })) ?? [];
  return lignes.map((p) => ({ ...p, montant: Number(p.montant) }));
}

/** Compte supprimé encore restaurable (corbeille de 30 jours). */
export interface CompteSupprime {
  id: string;
  email: string | null;
  nom_complet: string | null;
  boutiques: string | null;
  produits: number;
  documents: number;
  supprime_le: string;
  expire_le: string;
  restaure_le: string | null;
  restaure_vers_email: string | null;
}

export async function listerComptesSupprimes(sb: SupabaseClient, recherche = ""): Promise<CompteSupprime[]> {
  return verifier(await sb.rpc("admin_comptes_supprimes", { p_recherche: recherche.trim() || null })) ?? [];
}

/** Restaure les boutiques d'un compte supprimé dans le compte FacturePlus de cet e-mail (le commerçant réinscrit). */
export async function restaurerCompte(
  sb: SupabaseClient, archiveId: string, email: string,
): Promise<{ boutiques: number; produits: number; documents: number }> {
  return verifier(await sb.rpc("admin_restaurer_compte", { p_archive: archiveId, p_email: email.trim() }));
}

/**
 * Active (formule + période + date de fin, montant encaissé facultatif) ou arrête l'accès (plan null).
 * formule null : formule du compte inchangée.
 */
export async function definirAbonnement(
  sb: SupabaseClient, utilisateurId: string, plan: PlanAbonnement | null, fin?: string | null, montant = 0,
  formule: FormuleAbonnement | null = null,
) {
  verifier(await sb.rpc("admin_definir_abonnement", {
    p_utilisateur: utilisateurId, p_plan: plan, p_fin: fin ?? null, p_montant: montant, p_formule: formule,
  }));
}

export async function prolongerEssai(sb: SupabaseClient, utilisateurId: string, jours: number) {
  verifier(await sb.rpc("admin_prolonger_essai", { p_utilisateur: utilisateurId, p_jours: jours }));
}

/** Date de fin proposée pour une activation manuelle (AAAA-MM-JJ). */
export function finProposee(plan: PlanAbonnement, depuis = new Date()): string {
  const d = new Date(depuis);
  d.setDate(d.getDate() + (plan === "annuel" ? 365 : 30));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Export CSV (séparateur « ; » pour Excel en français). */
export function csvUtilisateurs(utilisateurs: UtilisateurPlateforme[]): string {
  const echapper = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const entete = ["E-mail", "Nom", "Téléphone", "Entreprise", "Inscription", "État", "Formule", "Plan", "Fin d'abonnement", "Fin d'essai", "Documents"];
  const lignes = utilisateurs.map((u) => [
    u.email, u.nom_complet, u.telephone, u.entreprise, u.created_at.slice(0, 10), LIBELLES_ETATS_ACCES[u.etat],
    FORMULES[u.abonnement_formule]?.libelle ?? "",
    u.abonnement_plan ?? "", u.abonnement_fin ?? "", u.essai_fin.slice(0, 10), u.documents,
  ].map(echapper).join(";"));
  return [entete.join(";"), ...lignes].join("\n");
}

// -----------------------------------------------------------------------------
// Annonce d'une nouvelle version de l'app iPhone (notification push à tous les iPhone enregistrés)
// -----------------------------------------------------------------------------

export interface AnnonceVersion {
  version: string;
  titre: string;
  corps: string;
  appareils: number;
  annoncee_le: string;
}

/** Appareils iOS (et comptes) qui recevraient la notification. */
export async function apercuAnnonceVersion(sb: SupabaseClient): Promise<{ appareils: number; comptes: number }> {
  const [r] = (verifier(await sb.rpc("admin_apercu_annonce_version")) ?? []) as { appareils: number; comptes: number }[];
  return { appareils: Number(r?.appareils ?? 0), comptes: Number(r?.comptes ?? 0) };
}

/** Versions déjà annoncées, la plus récente d'abord. */
export async function listerAnnoncesVersion(sb: SupabaseClient): Promise<AnnonceVersion[]> {
  return verifier(await sb.rpc("admin_annonces_version")) ?? [];
}

/** Envoie la notification (une fois par version) ; renvoie le nombre d'appareils visés. */
export async function annoncerVersion(sb: SupabaseClient, version: string, titre: string, corps: string): Promise<number> {
  return Number(verifier(await sb.rpc("admin_annoncer_version", { p_version: version.trim(), p_titre: titre.trim(), p_corps: corps.trim() })));
}

/** Texte proposé pour l'annonce d'une version. */
export function texteAnnonceVersion(version: string): { titre: string; corps: string } {
  return {
    titre: `FacturePlus ${version.trim()} est disponible`,
    corps: "Une nouvelle version de l'application est sur l'App Store. Touchez pour la mettre à jour.",
  };
}
