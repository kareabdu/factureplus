import type { RoleEquipe } from "./types";

/**
 * Droits par rôle (identiques aux contrôles de la base, migration …_equipe.sql) :
 * propriétaire = tout ; gérant (admin) = tout sauf l'équipe et l'abonnement ;
 * vendeur (membre) = ventes, caisse, clients, consultation des produits et du stock.
 * Sans dépendance : testé par tests/regles.test.ts.
 */

export type Module =
  | "ventes" | "caisse" | "clients" | "produits"
  | "gerer_produits" | "prix_achat" | "marges" | "stock" | "inventaires" | "transferts" | "emplacements"
  | "categories" | "fournisseurs" | "import" | "achats" | "depenses" | "tresorerie"
  | "annuler" | "supprimer" | "modifier_valide" | "parametres" | "journal"
  | "equipe" | "abonnement";

const VENDEUR: readonly Module[] = ["ventes", "caisse", "clients", "produits"];
const RESERVE_PROPRIETAIRE: readonly Module[] = ["equipe", "abonnement"];

/** Le rôle permet-il d'utiliser ce module ? (null : pas encore chargé → rien) */
export function peutRole(role: RoleEquipe | null | undefined, module: Module): boolean {
  if (!role) return false;
  if (role === "proprietaire") return true;
  if (role === "admin") return !RESERVE_PROPRIETAIRE.includes(module);
  return VENDEUR.includes(module);
}

export const LIBELLES_ROLE: Record<RoleEquipe, string> = {
  proprietaire: "Propriétaire",
  admin: "Gérant",
  membre: "Vendeur",
};

export const DESCRIPTIONS_ROLE: Record<Exclude<RoleEquipe, "proprietaire">, string> = {
  admin: "Tout gérer, sauf l'équipe et l'abonnement",
  membre: "Vendre, encaisser, gérer les clients ; ne voit ni les prix d'achat, ni les marges, ni la trésorerie",
};
