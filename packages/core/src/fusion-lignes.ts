import type { LigneDocument } from "./types";

/**
 * Affichage (PDF, aperçu, impression) : les lignes d'un même produit sont regroupées en une seule, quantités et
 * montants additionnés, à la place de la première. Cas courant : un même produit sorti de plusieurs emplacements.
 * Seulement si tout ce qui s'affiche est identique (produit, désignation, description, unité, prix unitaire, taxe) :
 * un prix différent garde deux lignes, pour que le PDF reste exactement celui de la facture.
 * La facture et le stock par emplacement ne changent pas. Sans dépendance : testé par tests/regles.test.ts.
 */
export function fusionnerLignesProduit<L extends LigneDocument>(lignes: L[]): L[] {
  const resultat: L[] = [];
  const index = new Map<string, number>();
  for (const l of lignes) {
    if (!l.produit_id) { resultat.push(l); continue; }
    const cle = JSON.stringify([l.produit_id, l.designation.trim(), l.description ?? null, l.unite ?? null, l.prix_unitaire, l.taxable]);
    const i = index.get(cle);
    if (i === undefined) {
      index.set(cle, resultat.length);
      resultat.push(l);
      continue;
    }
    const a = resultat[i];
    const total = (x: LigneDocument) => x.total ?? Math.round(x.prix_unitaire * x.quantite);
    resultat[i] = {
      ...a,
      quantite: Math.round((a.quantite + l.quantite) * 1000) / 1000,
      total: total(a) + total(l),
      emplacement_id: a.emplacement_id === l.emplacement_id ? a.emplacement_id : null,
    };
  }
  return resultat;
}
