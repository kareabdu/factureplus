import type { PaiementAbonnement } from '@factureplus/core';

/**
 * Pixel Meta : uniquement dans la version navigateur (/app, voir pixel-meta.web.tsx).
 * Les apps iOS et Android natives n'envoient rien à Meta (déclaration App Store : aucun pistage).
 */
export function BandeauPixelMeta() {
  return null;
}

export function signalerAbonnementsMeta(_paiements: PaiementAbonnement[]) {}
