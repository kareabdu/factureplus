/**
 * Calcul de la taxe d'un document — même règle que la base (prive.recalculer_document),
 * reprise de l'ancienne app. Sert à l'aperçu en direct dans l'éditeur ; la base fait foi.
 */

export type TypeTaxe = "aucune" | "total" | "deduction" | "par_article";

export const TYPES_TAXE: { valeur: TypeTaxe; libelle: string }[] = [
  { valeur: "aucune", libelle: "Aucune" },
  { valeur: "total", libelle: "Sur le total" },
  { valeur: "deduction", libelle: "Déduction (retenue)" },
  { valeur: "par_article", libelle: "Par article" },
];

export interface ReglageTaxe {
  taxe_type: TypeTaxe;
  taxe_nom: string;
  taxe_taux: number;
  taxe_incluse: boolean;
}

export interface LigneCalcul {
  prix_unitaire: number;
  quantite: number;
  taxable?: boolean;
}

/** Remise facultative sur l'ensemble d'un document (documents.remise_type / remise_valeur). */
export type TypeRemise = "aucune" | "pourcentage" | "montant";

export interface Remise {
  remise_type: TypeRemise;
  /** Taux (0 à 100) ou montant en devise */
  remise_valeur: number;
}

export const SANS_REMISE: Remise = { remise_type: "aucune", remise_valeur: 0 };

export interface Totaux {
  sous_total: number;
  /** Remise calculée (jamais plus que le sous-total) */
  montant_remise: number;
  base_taxable: number;
  montant_taxe: number;
  total: number;
}

const arrondi = (v: number) => Math.sign(v) * Math.round(Math.abs(v));

export function totalLigne(l: LigneCalcul): number {
  return arrondi(l.prix_unitaire * l.quantite);
}

/** Remise en devise sur un sous-total (même règle que prive.recalculer_document). */
export function montantRemise(sous_total: number, remise: Remise | null | undefined): number {
  const v = Number(remise?.remise_valeur) || 0;
  const brut = remise?.remise_type === "pourcentage" ? arrondi((sous_total * v) / 100)
    : remise?.remise_type === "montant" ? arrondi(v) : 0;
  return Math.max(0, Math.min(brut, sous_total));
}

/**
 * Totaux d'un document : sous-total, remise (avant la taxe, base taxable réduite au prorata), taxe sur le net, total.
 * Même règle que prive.recalculer_document.
 */
export function calculerTotaux(lignes: LigneCalcul[], taxe: ReglageTaxe, remise?: Remise | null): Totaux {
  const sous_total = lignes.reduce((s, l) => s + totalLigne(l), 0);
  const montant_remise = montantRemise(sous_total, remise);
  let base_taxable = lignes.filter((l) => l.taxable !== false).reduce((s, l) => s + totalLigne(l), 0);
  if (montant_remise > 0) base_taxable -= arrondi((montant_remise * base_taxable) / sous_total);
  const net = sous_total - montant_remise;
  let montant_taxe = 0;
  let total = net;
  const taux = Number(taxe.taxe_taux) || 0;
  if (taxe.taxe_type !== "aucune" && taux > 0) {
    if (taxe.taxe_incluse && taxe.taxe_type !== "deduction") {
      montant_taxe = arrondi(base_taxable - base_taxable / (1 + taux / 100));
    } else {
      montant_taxe = arrondi((base_taxable * taux) / 100) * (taxe.taxe_type === "deduction" ? -1 : 1);
      total = net + montant_taxe;
    }
  }
  return { sous_total, montant_remise, base_taxable, montant_taxe, total };
}

/** Remise d'un document lu en base (colonnes absentes : aucune). */
export function remiseDuDocument(d: { remise_type?: TypeRemise | null; remise_valeur?: number | string | null }): Remise {
  const v = Number(d.remise_valeur) || 0;
  return d.remise_type && d.remise_type !== "aucune" && v > 0 ? { remise_type: d.remise_type, remise_valeur: v } : SANS_REMISE;
}

/** « Remise 10 % » ou « Remise » (montant), pour les totaux affichés et imprimés. */
export function libelleRemise(remise: Remise): string {
  return remise.remise_type === "pourcentage"
    ? `Remise ${formaterTaux(remise.remise_valeur)} %` : "Remise";
}

/** 12.5 → « 12,5 » ; taux repris d'un avoir (3,3333…) : 2 décimales au plus. */
export function formaterTaux(taux: number): string {
  return String(Math.round(Number(taux) * 100) / 100).replace(".", ",");
}

/** Lit un taux de remise saisi (« 10 », « 12,5 ») : entre 0 et 100, 2 décimales au plus ; null si invalide. */
export function lireTaux(saisie: string): number | null {
  const nettoye = saisie.replace(/[\s  %]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(nettoye)) return null;
  const v = Number(nettoye);
  return v <= 100 ? v : null;
}
