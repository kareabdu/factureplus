import type { SupabaseClient } from "@supabase/supabase-js";

import { verifier, verifierUnique } from "./erreurs";

/**
 * Emplacements de stock (boutiques, dépôts, entrepôts). Chaque équipe a un emplacement principal, créé d'office ;
 * les choix d'emplacement ne s'affichent qu'à partir de deux emplacements actifs (multiEmplacements).
 * produits.quantite reste le total ; le détail par emplacement est dans stocks_emplacement.
 */
export type TypeEmplacement = "boutique" | "depot" | "entrepot" | "autre";

export const LIBELLES_TYPE_EMPLACEMENT: Record<TypeEmplacement, string> = {
  boutique: "Boutique",
  depot: "Dépôt",
  entrepot: "Entrepôt",
  autre: "Autre",
};

export interface Emplacement {
  id: string;
  equipe_id: string;
  nom: string;
  type: TypeEmplacement;
  adresse: string | null;
  principal: boolean;
  actif: boolean;
  created_at: string;
}

export interface SaisieEmplacement {
  nom: string;
  type: TypeEmplacement;
  adresse?: string | null;
}

export interface Transfert {
  id: string;
  numero: string;
  date: string;
  source_id: string;
  destination_id: string;
  notes: string | null;
  created_at: string;
}

export interface LigneTransfert {
  produit_id: string;
  quantite: number;
  produits?: { nom: string; unite: string } | null;
}

/** Principal d'abord, puis par nom */
export function trierEmplacements(liste: Emplacement[]): Emplacement[] {
  return [...liste].sort((a, b) => Number(b.principal) - Number(a.principal) || a.nom.localeCompare(b.nom, "fr"));
}

/** Plus d'un emplacement actif : l'interface propose les choix d'emplacement */
export function plusieursEmplacements(liste: Emplacement[]): boolean {
  return liste.filter((e) => e.actif).length > 1;
}

export async function listerEmplacements(sb: SupabaseClient, equipeId: string): Promise<Emplacement[]> {
  return trierEmplacements(verifier(await sb.from("emplacements").select("*").eq("equipe_id", equipeId)) ?? []);
}

export async function creerEmplacement(sb: SupabaseClient, equipeId: string, saisie: SaisieEmplacement): Promise<Emplacement> {
  return verifierUnique(await sb.from("emplacements").insert({
    equipe_id: equipeId, nom: saisie.nom.trim(), type: saisie.type, adresse: saisie.adresse?.trim() || null,
  }).select().single());
}

export async function modifierEmplacement(
  sb: SupabaseClient, id: string, champs: Partial<SaisieEmplacement> & { actif?: boolean },
) {
  const maj: Record<string, unknown> = {};
  if (champs.nom !== undefined) maj.nom = champs.nom.trim();
  if (champs.type !== undefined) maj.type = champs.type;
  if (champs.adresse !== undefined) maj.adresse = champs.adresse?.trim() || null;
  if (champs.actif !== undefined) maj.actif = champs.actif;
  verifier(await sb.from("emplacements").update(maj).eq("id", id));
}

export async function definirEmplacementPrincipal(sb: SupabaseClient, id: string) {
  verifier(await sb.rpc("definir_emplacement_principal", { p_emplacement: id }));
}

/** Suppression d'un emplacement jamais utilisé (sinon : le désactiver) */
export async function supprimerEmplacement(sb: SupabaseClient, id: string) {
  verifier(await sb.from("emplacements").delete().eq("id", id));
}

/** Quantité d'un produit dans chaque emplacement (emplacement_id → quantité) */
export async function stocksDuProduit(sb: SupabaseClient, produitId: string): Promise<Map<string, number>> {
  const lignes = verifier(await sb.from("stocks_emplacement").select("emplacement_id, quantite").eq("produit_id", produitId)) ?? [];
  return new Map(lignes.map((l: { emplacement_id: string; quantite: number }) => [l.emplacement_id, Number(l.quantite)]));
}

/** Quantités de tous les produits dans un emplacement (produit_id → quantité ; absent = 0) */
export async function stocksDeLEmplacement(sb: SupabaseClient, emplacementId: string): Promise<Map<string, number>> {
  const resultat = new Map<string, number>();
  for (let debut = 0; ; debut += 1000) {
    const page = verifier(await sb.from("stocks_emplacement").select("produit_id, quantite")
      .eq("emplacement_id", emplacementId).range(debut, debut + 999)) ?? [];
    for (const l of page as { produit_id: string; quantite: number }[]) resultat.set(l.produit_id, Number(l.quantite));
    if (page.length < 1000) break;
  }
  return resultat;
}

/** Stock de tous les produits par emplacement (produit_id → emplacement_id → quantité), pour l'export */
export async function stocksParEmplacement(sb: SupabaseClient, equipeId: string): Promise<Map<string, Map<string, number>>> {
  const resultat = new Map<string, Map<string, number>>();
  for (let debut = 0; ; debut += 1000) {
    const page = verifier(await sb.from("stocks_emplacement").select("produit_id, emplacement_id, quantite")
      .eq("equipe_id", equipeId).order("produit_id").range(debut, debut + 999)) ?? [];
    for (const l of page as { produit_id: string; emplacement_id: string; quantite: number }[]) {
      if (!resultat.has(l.produit_id)) resultat.set(l.produit_id, new Map());
      resultat.get(l.produit_id)!.set(l.emplacement_id, Number(l.quantite));
    }
    if (page.length < 1000) break;
  }
  return resultat;
}

/** Transfert validé immédiatement (sortie de la source, entrée dans la destination). Renvoie son id. */
export async function transfererStock(
  sb: SupabaseClient, equipeId: string, sourceId: string, destinationId: string,
  lignes: { produit_id: string; quantite: number }[], notes?: string | null,
): Promise<string> {
  return verifier(await sb.rpc("transferer_stock", {
    p_equipe: equipeId, p_source: sourceId, p_destination: destinationId,
    p_lignes: lignes.filter((l) => l.quantite > 0), p_notes: notes?.trim() || null,
  }));
}

export async function listerTransferts(sb: SupabaseClient, equipeId: string): Promise<Transfert[]> {
  return verifier(await sb.from("transferts_stock").select("*").eq("equipe_id", equipeId)
    .order("created_at", { ascending: false }).limit(200)) ?? [];
}

export async function chargerTransfert(sb: SupabaseClient, id: string): Promise<{ transfert: Transfert; lignes: LigneTransfert[] }> {
  const [transfert, lignes] = await Promise.all([
    sb.from("transferts_stock").select("*").eq("id", id).single().then(verifier),
    sb.from("transfert_lignes").select("produit_id, quantite, produits(nom, unite)").eq("transfert_id", id).order("position")
      .then(verifier),
  ]);
  return { transfert: transfert as Transfert, lignes: (lignes ?? []) as unknown as LigneTransfert[] };
}

/** Emplacement d'un document de vente : le stock d'une facture émise suit (réinjecté / sorti). */
export async function choisirEmplacementDocument(sb: SupabaseClient, documentId: string, emplacementId: string) {
  verifier(await sb.rpc("choisir_emplacement_document", { p_document: documentId, p_emplacement: emplacementId }));
}

// ---------------------------------------------------------------------------
// Emplacement courant de l'appareil (ventes, achats, inventaires par défaut)
// ---------------------------------------------------------------------------
const cleCourant = (equipeId: string) => `factureplus.emplacement.${equipeId}`;

export function lireEmplacementCourant(equipeId: string): string | null {
  try { return (globalThis as { localStorage?: Storage }).localStorage?.getItem(cleCourant(equipeId)) ?? null; } catch { return null; }
}

export function ecrireEmplacementCourant(equipeId: string, emplacementId: string) {
  try { (globalThis as { localStorage?: Storage }).localStorage?.setItem(cleCourant(equipeId), emplacementId); } catch { /* stockage indisponible */ }
}

/** Emplacement courant s'il est encore actif, sinon le principal */
export function emplacementParDefaut(liste: Emplacement[], courantId: string | null): Emplacement | null {
  const actifs = liste.filter((e) => e.actif);
  return actifs.find((e) => e.id === courantId) ?? actifs.find((e) => e.principal) ?? actifs[0] ?? null;
}

export function nomEmplacement(liste: Emplacement[], id: string | null | undefined): string {
  if (!id) return liste.find((e) => e.principal)?.nom ?? "Principal";
  return liste.find((e) => e.id === id)?.nom ?? "—";
}
