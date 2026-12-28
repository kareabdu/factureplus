import type { TypeRemise, TypeTaxe } from "./taxe";

/** Types des lignes de la base (voir supabase/migrations). Montants : entiers ; quantités : décimaux. */

export type RoleEquipe = "proprietaire" | "admin" | "membre";

/** Mise en page des factures, proformas et bons de livraison */
export type ModeleDocument = "classique" | "bandeau" | "client" | "moderne" | "elegant" | "colore" | "compact" | "sobre";

export interface Profil {
  id: string;
  email: string | null;
  nom_complet: string | null;
  telephone: string | null;
  essai_fin: string;
  abonnement_statut: "essai" | "en_attente" | "actif" | "expire" | "aucun";
  abonnement_plan: "mensuel" | "annuel" | null;
  abonnement_fin: string | null;
  /** Rappels par e-mail de fin d'essai / d'abonnement */
  rappels_email?: boolean;
  /** Formule (nombre d'utilisateurs) : solo, equipe, pro */
  abonnement_formule?: "solo" | "equipe" | "pro";
}

export interface MonEquipe {
  id: string;
  nom: string;
  role: RoleEquipe;
  /** Emplacements autorisés (null : tous) ; fixés par le propriétaire */
  emplacements?: string[] | null;
}

export interface Parametres {
  equipe_id: string;
  nom_entreprise: string;
  adresse: string | null;
  telephone: string | null;
  telephone2: string | null;
  telephone3?: string | null;
  telephone4?: string | null;
  telephone5?: string | null;
  email: string | null;
  site_web: string | null;
  identifiant_fiscal: string | null;
  rccm: string | null;
  ninea: string | null;
  devise: string;
  symbole_devise: string;
  prefixe_facture: string;
  prefixe_proforma: string;
  prefixe_bl: string;
  prefixe_avoir: string;
  prefixe_acompte?: string;
  format_numero: string;
  prefixe_ref_produit: string;
  ref_produit_auto: boolean;
  unite_defaut: string;
  taxe_type: TypeTaxe;
  taxe_nom: string;
  taxe_taux: number;
  taxe_incluse: boolean;
  pied_facture: string | null;
  conditions_defaut: string | null;
  logo_url: string | null;
  /** Signature des factures : dessinée (SVG) ou image / cachet. */
  signature_url: string | null;
  couleur_document: string;
  /** Vente / sortie au-delà du stock acceptée (quantité négative) ; sinon « Stock insuffisant ». */
  autoriser_stock_negatif: boolean;
  /** Modèle des factures (et des autres documents sans modèle propre) */
  modele_document: ModeleDocument;
  /** Modèle des proformas et des bons de livraison (null : celui des factures) */
  modele_proforma?: ModeleDocument | null;
  modele_bl?: ModeleDocument | null;
  /** Colonne « Image » du produit sur les documents (désactivée par défaut) */
  images_produits_document?: boolean;
}

export type ParametresModifiables = Partial<Omit<Parametres, "equipe_id">>;

export interface Categorie {
  id: string;
  equipe_id: string;
  nom: string;
  description: string | null;
  couleur: string | null;
}

export interface Fournisseur {
  id: string;
  equipe_id: string;
  nom: string;
  telephone: string | null;
  email: string | null;
  adresse: string | null;
  contact: string | null;
  notes: string | null;
}

export interface Produit {
  id: string;
  equipe_id: string;
  nom: string;
  reference: string | null;
  code_barres: string | null;
  categorie_id: string | null;
  description: string | null;
  unite: string;
  prix_vente: number;
  prix_achat: number;
  seuil_alerte: number;
  quantite: number;
  image_url: string | null;
  actif: boolean;
  created_at: string;
  updated_at: string;
}

/** Champs saisis sur la fiche produit */
export interface SaisieProduit {
  nom: string;
  reference?: string | null;
  code_barres?: string | null;
  categorie_id?: string | null;
  description?: string | null;
  unite?: string;
  prix_vente?: number;
  prix_achat?: number;
  seuil_alerte?: number;
  image_url?: string | null;
}

export type TypeMouvement = "entree" | "sortie" | "ajustement";

export interface MouvementStock {
  id: number;
  produit_id: string;
  type: TypeMouvement;
  variation: number;
  quantite_avant: number;
  quantite_apres: number;
  motif: string | null;
  reference: string | null;
  document_id: string | null;
  achat_id: string | null;
  inventaire_id: string | null;
  /** Emplacement du mouvement et quantités avant / après dans cet emplacement */
  emplacement_id: string | null;
  emplacement_avant: number | null;
  emplacement_apres: number | null;
  transfert_id: string | null;
  created_at: string;
  produits?: { nom: string; unite: string } | null;
}

export interface AlerteStock {
  id: string;
  produit_id: string;
  quantite: number;
  seuil: number;
  statut: "active" | "resolue";
  created_at: string;
  produits?: { nom: string; unite: string } | null;
}

export interface Inventaire {
  id: string;
  reference: string;
  date: string;
  statut: "brouillon" | "cloture";
  notes: string | null;
  ecarts: number;
  /** Emplacement compté (null : principal) */
  emplacement_id: string | null;
  created_at: string;
  cloture_le: string | null;
}

export interface LigneInventaire {
  inventaire_id: string;
  produit_id: string;
  quantite_theorique: number;
  quantite_comptee: number | null;
  produits?: { nom: string; unite: string; code_barres: string | null; reference: string | null } | null;
}

export interface Client {
  id: string;
  equipe_id: string;
  nom: string;
  telephone: string | null;
  email: string | null;
  adresse: string | null;
  notes: string | null;
}

/** avoir : note de crédit sur une facture (documents.source_id) */
export type TypeDocument = "facture" | "proforma" | "bl" | "avoir";
export type StatutDocument = "brouillon" | "emis" | "paye" | "accepte" | "refuse" | "annule";
/** avoir / acompte : imputation d'un crédit du client (jamais saisis comme un encaissement) */
export type ModePaiement = "especes" | "wave" | "orange_money" | "carte" | "virement" | "cheque" | "credit" | "autre" | "avoir" | "acompte";

export interface Document {
  id: string;
  equipe_id: string;
  type: TypeDocument;
  statut: StatutDocument;
  numero: string | null;
  date: string;
  echeance: string | null;
  client_id: string | null;
  client_nom: string;
  client_telephone: string | null;
  client_adresse: string | null;
  conditions: string | null;
  notes: string | null;
  images_notes?: string[];
  taxe_type: TypeTaxe;
  taxe_nom: string;
  taxe_taux: number;
  taxe_incluse: boolean;
  sous_total: number;
  /** Remise facultative sur l'ensemble du document, avant la taxe (bon de livraison : jamais) */
  remise_type?: TypeRemise;
  /** Taux (0 à 100) ou montant de la remise */
  remise_valeur?: number;
  /** Remise calculée par la base, en devise */
  montant_remise?: number;
  base_taxable: number;
  montant_taxe: number;
  total: number;
  montant_paye: number;
  /** Bon de livraison : nom du livreur, affiché sur le bon */
  livreur?: string | null;
  /** Emplacement d'où sort le stock d'une facture (null : principal) */
  emplacement_id?: string | null;
  source_id: string | null;
  valide_le: string | null;
  /** Auteur (vendeur) */
  user_id?: string | null;
  created_at: string;
  /** Avoir : produits remis en stock à la validation (sinon simple remise) */
  retour_stock?: boolean;
}

export interface LigneDocument {
  id?: string;
  produit_id: string | null;
  designation: string;
  description?: string | null;
  unite?: string | null;
  prix_unitaire: number;
  quantite: number;
  taxable: boolean;
  total?: number;
  /** Factures : emplacement d'où sort ce produit (null = celui de la facture) */
  emplacement_id?: string | null;
  /** Affichage seulement (lu avec le document, jamais enregistré) : image du produit */
  image_url?: string | null;
}

export interface EnteteDocument {
  client_id?: string | null;
  client_nom?: string;
  client_telephone?: string | null;
  client_adresse?: string | null;
  date?: string;
  echeance?: string | null;
  conditions?: string | null;
  notes?: string | null;
  /** Images sous les notes (URL publiques du stockage « produits »), 4 au plus. */
  images_notes?: string[];
  /** Avoir : produits remis en stock à la validation */
  retour_stock?: boolean;
  /** Remise sur le document (absente : inchangée ; ignorée pour un avoir, qui garde celle de sa facture) */
  remise_type?: TypeRemise;
  remise_valeur?: number;
}

export interface Reglement {
  id: string;
  document_id: string;
  montant: number;
  mode: ModePaiement;
  date: string;
  reference: string | null;
  /** Compte de trésorerie crédité (null : crédit, avoir ou acompte) */
  compte_id?: string | null;
  /** Imputation d'un avoir ou d'un acompte */
  avoir_id?: string | null;
  acompte_id?: string | null;
  created_at: string;
}

/** Acompte versé par un client avant sa facture (encaissé en trésorerie à la réception) */
export interface AcompteClient {
  id: string;
  equipe_id: string;
  client_id: string;
  numero: string;
  date: string;
  montant: number;
  mode: ModePaiement;
  compte_id: string | null;
  reference: string | null;
  notes: string | null;
  statut: "valide" | "annule";
  created_at: string;
}

/** Crédit d'un client : acompte ou avoir validé, avec son reste disponible */
export interface CreditClient {
  type: "acompte" | "avoir";
  id: string;
  numero: string;
  date: string;
  montant: number;
  disponible: number;
}

export type StatutAchat = "brouillon" | "recu" | "annule";

export interface Achat {
  id: string;
  equipe_id: string;
  numero: string | null;
  date: string;
  statut: StatutAchat;
  fournisseur_id: string | null;
  fournisseur_nom: string;
  reference_fournisseur: string | null;
  mode_paiement: ModePaiement;
  montant_paye: number;
  total: number;
  notes: string | null;
  /** Emplacement de réception (null : principal) */
  emplacement_id: string | null;
  /** Compte de trésorerie du paiement */
  compte_id?: string | null;
  created_at: string;
}

export interface LigneAchat {
  produit_id: string;
  quantite: number;
  cout_unitaire: number;
  total?: number;
  produits?: { nom: string; unite: string } | null;
}

export interface EnteteAchat {
  fournisseur_id?: string | null;
  fournisseur_nom?: string;
  date?: string;
  reference_fournisseur?: string | null;
  mode_paiement?: ModePaiement;
  montant_paye?: number;
  notes?: string | null;
  /** Emplacement de réception (absent ou null : principal) */
  emplacement_id?: string | null;
  /** Compte de trésorerie du paiement (absent : d'après le mode) */
  compte_id?: string | null;
}
