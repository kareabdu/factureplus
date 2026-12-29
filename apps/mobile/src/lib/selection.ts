import { router } from 'expo-router';

/**
 * Écrans de sélection (scanner, choix d'un produit ou d'un client) qui renvoient une valeur
 * à l'écran appelant : l'appelant attend une promesse, l'écran choisi la résout puis se ferme.
 */

type Resolveur = (valeur: unknown) => void;
const enAttente = new Map<string, Resolveur>();

function attendre<T>(cle: string, ouvrir: () => void): Promise<T | null> {
  // Une seule attente par type : la précédente est abandonnée (null)
  enAttente.get(cle)?.(null);
  return new Promise<T | null>((resoudre) => {
    enAttente.set(cle, resoudre as Resolveur);
    ouvrir();
  });
}

/** Appelé par l'écran de sélection. `null` = abandon. Ferme l'écran. */
export function repondre(cle: string, valeur: unknown) {
  const r = enAttente.get(cle);
  enAttente.delete(cle);
  r?.(valeur);
  if (router.canGoBack()) router.back();
}

/** Réponse donnée à la fermeture de l'écran (geste, bouton retour) : sans navigation supplémentaire. */
export function repondreSansNaviguer(cle: string, valeur: unknown) {
  const r = enAttente.get(cle);
  enAttente.delete(cle);
  r?.(valeur);
}

/** Abandon (écran fermé par geste) sans navigation supplémentaire. */
export function abandonner(cle: string) {
  const r = enAttente.get(cle);
  enAttente.delete(cle);
  r?.(null);
}

export type ProduitChoisi = { id: string; nom: string; unite: string; prix_vente: number; prix_achat: number; quantite: number };
export type ClientChoisi = { id: string; nom: string; telephone: string | null; adresse: string | null };
export type FournisseurChoisi = { id: string; nom: string };

/** Ouvre la caméra et renvoie le code lu (ou null). */
export const scannerCode = (titre?: string) =>
  attendre<string>('scan', () => router.push({ pathname: '/scanner', params: titre ? { titre } : {} }));

export const choisirProduit = () => attendre<ProduitChoisi>('produit', () => router.push('/choisir/produit'));
export const choisirClient = () => attendre<ClientChoisi>('client', () => router.push('/choisir/client'));
export const choisirFournisseur = () => attendre<FournisseurChoisi>('fournisseur', () => router.push('/choisir/fournisseur'));

// ---------------------------------------------------------------------------
// Écran « Article » : saisie ou modification d'une ligne de facture / proforma
// ---------------------------------------------------------------------------

/** Ligne éditée (stock connu si elle vient d'un produit). */
export type LigneEditee = {
  produit_id: string | null;
  designation: string;
  unite: string | null;
  prix_unitaire: number;
  quantite: number;
  taxable: boolean;
  stock?: number;
  /** Factures : emplacement d'où sort le produit (null = celui de la facture) */
  emplacement_id?: string | null;
};

export type ResultatArticle = { action: 'enregistrer'; ligne: LigneEditee } | { action: 'supprimer' };

let ligneInitiale: LigneEditee | null = null;
let controleStock = false;
let emplacementDocument: string | null = null;

/** Ligne à pré-remplir dans l'écran Article (lue une seule fois à son ouverture). */
export function lireLigneInitiale() {
  return { ligne: ligneInitiale, controleStock, emplacementDocument };
}

/**
 * Ouvre l'écran Article. `ligne` absente = nouvel article.
 * `stock` : factures (alerte de stock insuffisant, choix de l'emplacement de la ligne).
 * `emplacement` : emplacement de la facture (null = principal), proposé par défaut.
 */
export function editerArticle(ligne: LigneEditee | null, stock = false, emplacement: string | null = null) {
  ligneInitiale = ligne;
  controleStock = stock;
  emplacementDocument = emplacement;
  return attendre<ResultatArticle>('article', () => router.push('/document/article'));
}

// ---------------------------------------------------------------------------
// Écran « Lire un document » : lignes d'une facture, d'un reçu ou d'un bordereau fournisseur
// ---------------------------------------------------------------------------

/** Résultat vérifié par l'utilisateur, à verser dans l'achat. */
export type DocumentAchatLu = {
  fournisseur_id: string | null;
  fournisseur_nom: string | null;
  reference: string | null;
  /** AAAA-MM-JJ */
  date: string | null;
  lignes: { produit_id: string; nom: string; unite: string; quantite: number; cout_unitaire: number }[];
};

/** Ouvre l'appareil photo sur un document fournisseur et renvoie les lignes vérifiées (ou null). */
export const lireDocumentAchat = () => attendre<DocumentAchatLu>('document-achat', () => router.push('/achat/lire-document'));
