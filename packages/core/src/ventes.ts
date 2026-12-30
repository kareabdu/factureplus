import type { SupabaseClient } from "@supabase/supabase-js";

import { verifier } from "./erreurs";
import type {
  CreditClient, Document, EnteteDocument, LigneDocument, ModePaiement, Reglement, StatutDocument, TypeDocument,
} from "./types";

/**
 * Document encore modifiable ? Non : facture annulée, proforma acceptée ou refusée, bon de livraison ou avoir validé
 * (même règle que public.enregistrer_document).
 */
export function documentModifiable(d: Pick<Document, "type" | "statut">): boolean {
  if (d.statut === "brouillon") return true;
  if (d.type === "bl" || d.type === "avoir" || d.statut === "annule") return false;
  return !(d.type === "proforma" && (d.statut === "accepte" || d.statut === "refuse"));
}

export interface FiltreDocuments {
  recherche?: string;
  statuts?: StatutDocument[];
  clientId?: string;
  /** Auteur du document (vendeur) */
  utilisateurId?: string;
  limite?: number;
  /** Sans les documents annulés (listes de ventes ; la fiche client les garde) */
  sansAnnules?: boolean;
}

export async function listerDocuments(
  sb: SupabaseClient, equipeId: string, type: TypeDocument, filtre: FiltreDocuments = {},
): Promise<Document[]> {
  let q = sb.from("documents").select("*").eq("equipe_id", equipeId).eq("type", type)
    .order("date", { ascending: false }).order("created_at", { ascending: false }).limit(filtre.limite ?? 200);
  if (filtre.statuts?.length) q = q.in("statut", filtre.statuts);
  if (filtre.sansAnnules) q = q.neq("statut", "annule");
  if (filtre.clientId) q = q.eq("client_id", filtre.clientId);
  if (filtre.utilisateurId) q = q.eq("user_id", filtre.utilisateurId);
  if (filtre.recherche?.trim()) {
    const m = `%${filtre.recherche.trim().replace(/[%_\\]/g, "\\$&").replace(/[,()]/g, " ")}%`;
    q = q.or(`numero.ilike.${m},client_nom.ilike.${m}`);
  }
  return verifier(await q) ?? [];
}

export async function chargerDocument(
  sb: SupabaseClient, id: string,
): Promise<{ document: Document; lignes: LigneDocument[]; reglements: Reglement[] }> {
  const [document, lignes, reglements] = await Promise.all([
    sb.from("documents").select("*").eq("id", id).single().then(verifier),
    sb.from("document_lignes").select("*").eq("document_id", id).order("position").then(verifier),
    sb.from("reglements").select("*").eq("document_id", id).order("date").then(verifier),
  ]);
  return {
    document: document as Document, lignes: await avecImagesProduits(sb, (lignes ?? []) as LigneDocument[]),
    reglements: (reglements ?? []) as Reglement[],
  };
}

/** Image des produits des lignes (colonne « Image » des documents) ; sans image : ligne inchangée. */
async function avecImagesProduits(sb: SupabaseClient, lignes: LigneDocument[]): Promise<LigneDocument[]> {
  const ids = [...new Set(lignes.map((l) => l.produit_id).filter((id): id is string => !!id))];
  if (!ids.length) return lignes;
  const { data } = await sb.from("produits").select("id, image_url").in("id", ids);
  const images = new Map((data ?? []).map((p: { id: string; image_url: string | null }) => [p.id, p.image_url]));
  return lignes.map((l) => (l.produit_id && images.get(l.produit_id) ? { ...l, image_url: images.get(l.produit_id) } : l));
}

/** Crée (id null) ou met à jour un brouillon. Renvoie son id. */
export async function enregistrerDocument(
  sb: SupabaseClient, equipeId: string, type: TypeDocument, id: string | null, entete: EnteteDocument, lignes: LigneDocument[],
): Promise<string> {
  const lignesPropres = lignes.map(({ produit_id, designation, description, unite, prix_unitaire, quantite, taxable, emplacement_id }) => ({
    produit_id, designation, description, unite, prix_unitaire, quantite, taxable, emplacement_id: emplacement_id ?? null,
  }));
  return verifier(await sb.rpc("enregistrer_document", {
    p_equipe: equipeId, p_type: type, p_id: id, p_entete: entete, p_lignes: lignesPropres,
  }));
}

/** Valide : attribue le numéro et, pour une facture, déduit le stock. Renvoie le numéro. */
export async function validerDocument(sb: SupabaseClient, id: string): Promise<string> {
  return verifier(await sb.rpc("valider_document", { p_document: id }));
}

/** Annule un document validé ; une facture réinjecte son stock. */
export async function annulerDocument(sb: SupabaseClient, id: string) {
  verifier(await sb.rpc("annuler_document", { p_document: id }));
}

export async function supprimerBrouillon(sb: SupabaseClient, id: string) {
  verifier(await sb.from("documents").delete().eq("id", id).eq("statut", "brouillon"));
}

/** Proforma acceptée → nouvelle facture brouillon (renvoie son id). */
export async function convertirProforma(sb: SupabaseClient, id: string): Promise<string> {
  return verifier(await sb.rpc("convertir_proforma", { p_proforma: id }));
}

export async function refuserProforma(sb: SupabaseClient, id: string) {
  verifier(await sb.rpc("refuser_proforma", { p_proforma: id }));
}

/**
 * Bon de livraison depuis une facture validée, avec le nom du livreur affiché sur le bon et sa date
 * (AAAA-MM-JJ, aujourd'hui par défaut). Renvoie son id.
 */
export async function creerBonLivraison(sb: SupabaseClient, factureId: string, livreur?: string | null, date?: string | null): Promise<string> {
  return verifier(await sb.rpc("creer_bl", { p_facture: factureId, p_livreur: livreur?.trim() || null, p_date: date || null }));
}

/** Date d'un bon de livraison, même validé (pas annulé) : même règle que public.modifier_date_document. */
export function dateModifiable(d: Pick<Document, "type" | "statut">): boolean {
  return d.type === "bl" && d.statut !== "annule";
}

/** Change la date d'un bon de livraison (AAAA-MM-JJ). Vendeur : réservé au gérant une fois le bon validé. */
export async function modifierDateDocument(sb: SupabaseClient, id: string, date: string) {
  verifier(await sb.rpc("modifier_date_document", { p_document: id, p_date: date }));
}

export async function enregistrerReglement(
  sb: SupabaseClient, documentId: string, montant: number, mode: ModePaiement, date?: string, reference?: string,
  compteId?: string | null,
): Promise<string> {
  return verifier(await sb.rpc("enregistrer_reglement", {
    p_document: documentId, p_montant: montant, p_mode: mode, p_date: date ?? null, p_reference: reference ?? null,
    p_compte: compteId ?? null,
  }));
}

export async function supprimerReglement(sb: SupabaseClient, reglementId: string) {
  verifier(await sb.rpc("supprimer_reglement", { p_reglement: reglementId }));
}

/** Ligne vide ou issue d'un produit, pour l'éditeur. */
export function ligneDepuisProduit(p: { id: string; nom: string; unite: string; prix_vente: number }, quantite = 1): LigneDocument {
  return { produit_id: p.id, designation: p.nom, unite: p.unite, prix_unitaire: p.prix_vente, quantite, taxable: true };
}

/** Nom donné à une facture validée sans client (même règle que valider_document). */
export const CLIENT_DE_PASSAGE = "Client de passage";

/** Article saisi librement dans un document (ligne sans produit du catalogue). */
export interface ArticleLibre {
  designation: string;
  prix_unitaire: number;
  unite: string | null;
  taxable: boolean;
  utilisations: number;
  derniere_date: string;
}

/** Articles saisis librement, sans doublon, de la saisie la plus récente à la plus ancienne (derniers prix). */
export async function listerArticlesLibres(
  sb: SupabaseClient, equipeId: string, recherche = "", limite = 30,
): Promise<ArticleLibre[]> {
  const lignes = verifier(await sb.rpc("articles_libres", { p_equipe: equipeId, p_recherche: recherche.trim() || null, p_limite: limite })) as
    { designation: string; prix_unitaire: number | string; unite: string | null; taxable: boolean; utilisations: number | string; derniere_date: string }[];
  return (lignes ?? []).map((l) => ({ ...l, prix_unitaire: Number(l.prix_unitaire), utilisations: Number(l.utilisations) }));
}

/** Ligne de document reprenant un article saisi librement. */
export function ligneDepuisArticleLibre(a: ArticleLibre, quantite = 1): LigneDocument {
  return { produit_id: null, designation: a.designation, unite: a.unite, prix_unitaire: a.prix_unitaire, quantite, taxable: a.taxable };
}

// ---------------------------------------------------------------------------
// Avoirs et crédits des clients
// ---------------------------------------------------------------------------

/** Avoir (brouillon) depuis une facture validée : lignes, client et taxe repris ; gérant ou propriétaire. Renvoie son id. */
export async function creerAvoir(sb: SupabaseClient, factureId: string): Promise<string> {
  return verifier(await sb.rpc("creer_avoir", { p_facture: factureId }));
}

/** Avoirs d'une facture (non annulés d'abord). */
export async function avoirsDeFacture(sb: SupabaseClient, factureId: string): Promise<Document[]> {
  return (verifier(await sb.from("documents").select("*").eq("source_id", factureId).eq("type", "avoir")
    .order("created_at", { ascending: false })) ?? []) as Document[];
}

/** Acomptes et avoirs validés d'un client, avec leur reste disponible (même règle que public.credits_client). */
export async function creditsClient(sb: SupabaseClient, clientId: string): Promise<CreditClient[]> {
  const lignes = (verifier(await sb.rpc("credits_client", { p_client: clientId })) ?? []) as CreditClient[];
  return lignes.map((c) => ({ ...c, montant: Number(c.montant), disponible: Number(c.disponible) }));
}

/** Impute un acompte ou un avoir du client sur sa facture (sans mouvement de trésorerie). */
export async function imputerCredit(sb: SupabaseClient, factureId: string, credit: Pick<CreditClient, "type" | "id">, montant: number) {
  verifier(await sb.rpc("imputer_credit", {
    p_facture: factureId, p_montant: montant,
    p_acompte: credit.type === "acompte" ? credit.id : null, p_avoir: credit.type === "avoir" ? credit.id : null,
  }));
}
