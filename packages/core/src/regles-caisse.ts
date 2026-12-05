import type { ModePaiement, Produit } from "./types";

/**
 * Règles de la caisse (vente au comptoir), sans dépendance : panier, montant encaissé, monnaie.
 * Appel de la base et totaux : caisse.ts.
 */

export interface LignePanier {
  /** null : article hors catalogue */
  produit_id: string | null;
  designation: string;
  unite: string | null;
  prix_unitaire: number;
  quantite: number;
  taxable: boolean;
}

/** Modes proposés à la caisse ; « crédit » = rien d'encaissé (facture à régler plus tard). */
export const MODES_CAISSE: ModePaiement[] = ["especes", "wave", "orange_money", "carte", "credit"];

export function ligneDepuisProduitCaisse(p: Pick<Produit, "id" | "nom" | "unite" | "prix_vente">): LignePanier {
  return { produit_id: p.id, designation: p.nom, unite: p.unite, prix_unitaire: p.prix_vente, quantite: 1, taxable: true };
}

const cleLigne = (l: Pick<LignePanier, "produit_id" | "designation">) => l.produit_id ?? `libre:${l.designation.trim().toLowerCase()}`;

/** Ajoute la ligne (ou augmente sa quantité si le même article est déjà au panier). */
export function ajouterAuPanier(panier: LignePanier[], ligne: LignePanier): LignePanier[] {
  const cle = cleLigne(ligne);
  if (panier.some((l) => cleLigne(l) === cle)) {
    return panier.map((l) => (cleLigne(l) === cle ? { ...l, quantite: arrondirQuantite(l.quantite + ligne.quantite) } : l));
  }
  return [...panier, ligne];
}

/** Ajoute (delta > 0) ou retire (delta < 0) une quantité à la ligne `index` ; une ligne à zéro disparaît. */
export function changerQuantite(panier: LignePanier[], index: number, delta: number): LignePanier[] {
  return fixerQuantite(panier, index, (panier[index]?.quantite ?? 0) + delta);
}

/** Fixe la quantité de la ligne `index` ; zéro ou moins retire la ligne. */
export function fixerQuantite(panier: LignePanier[], index: number, quantite: number): LignePanier[] {
  const q = arrondirQuantite(quantite);
  return q > 0 ? panier.map((l, i) => (i === index ? { ...l, quantite: q } : l)) : panier.filter((_, i) => i !== index);
}

const arrondirQuantite = (q: number) => Math.round(q * 1000) / 1000;

/** Montant encaissé : le reçu plafonné au total (null ou vide = total) ; crédit = 0. */
export function montantEncaisse(total: number, recu: number | null, mode: ModePaiement): number {
  if (mode === "credit") return 0;
  return Math.max(0, Math.min(recu ?? total, total));
}

/** Monnaie à rendre au client (espèces). */
export function monnaieARendre(total: number, recu: number | null): number {
  return recu === null ? 0 : Math.max(0, Math.round(recu - total));
}

/** Billets proposés en un toucher pour le montant reçu : le total, puis les coupures rondes au-dessus. */
export function montantsRapides(total: number): number[] {
  if (total <= 0) return [];
  const coupures = [500, 1000, 2000, 5000, 10000];
  const suivants = coupures.map((c) => Math.ceil(total / c) * c).filter((m) => m > total);
  return [total, ...new Set(suivants)].slice(0, 4);
}
