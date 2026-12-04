/**
 * Trésorerie (règles pures, sans accès aux données) : comptes caisse / Wave / Orange Money / banque et compte
 * associé à un mode de paiement. Même règle que prive.type_compte_du_mode / prive.compte_pour_mode (SQL).
 */
export type TypeCompte = "especes" | "wave" | "orange_money" | "banque" | "autre";

export const LIBELLES_TYPE_COMPTE: Record<TypeCompte, string> = {
  especes: "Caisse (espèces)",
  wave: "Wave",
  orange_money: "Orange Money",
  banque: "Banque",
  autre: "Autre",
};

export interface CompteTresorerie {
  id: string;
  equipe_id: string;
  nom: string;
  type: TypeCompte;
  emplacement_id: string | null;
  solde_initial: number;
  actif: boolean;
  created_at: string;
}

export type OrigineMouvementTresorerie = "encaissement" | "depense" | "achat" | "apport" | "retrait" | "transfert" | "ajustement" | "cloture";

export const LIBELLES_ORIGINE_TRESORERIE: Record<OrigineMouvementTresorerie, string> = {
  encaissement: "Encaissement",
  depense: "Dépense",
  achat: "Achat",
  apport: "Apport",
  retrait: "Retrait",
  transfert: "Transfert",
  ajustement: "Ajustement",
  cloture: "Clôture de caisse",
};

export interface MouvementTresorerie {
  date: string;
  created_at: string;
  compte_id: string;
  /** + entrée d'argent, − sortie */
  montant: number;
  origine: OrigineMouvementTresorerie;
  libelle: string;
  reference: string | null;
  document_id: string | null;
  achat_id: string | null;
  depense_id: string | null;
  operation_id: string | null;
}

/** Type de compte d'un mode de paiement (crédit : aucun, l'argent n'est pas encore reçu). */
export function typeCompteDuMode(mode: string | null | undefined): TypeCompte | null {
  switch (mode) {
    case "especes": return "especes";
    case "wave": return "wave";
    case "orange_money": return "orange_money";
    case "carte": case "virement": case "cheque": return "banque";
    case "credit": case null: case undefined: return null;
    default: return "especes";
  }
}

/** Compte proposé pour un mode : premier compte actif du type (par date de création), sinon la caisse. */
export function compteDuMode(comptes: CompteTresorerie[], mode: string | null | undefined): CompteTresorerie | null {
  const type = typeCompteDuMode(mode);
  if (!type) return null;
  const actifs = [...comptes].filter((c) => c.actif)
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.nom.localeCompare(b.nom));
  return actifs.find((c) => c.type === type) ?? actifs.find((c) => c.type === "especes") ?? null;
}
