/**
 * Visite venue d'une publicité Meta (Facebook, Instagram, WhatsApp, Audience Network).
 * Le pixel Meta ne vise que ces visiteurs : l'arrivée par une publicité (fbclid ajouté par Meta, ou utm_source)
 * est notée sur l'appareil, et seuls ces visiteurs voient le bandeau d'accord et, s'ils acceptent, sont mesurés
 * (pages vues, puis abonnement payé dans la fenêtre ci-dessous). Rien n'est envoyé sans accord.
 */
export interface VisitePub {
  /** Identifiant du clic ajouté par Meta à l'adresse (fbclid), s'il y en a un */
  fbclid: string | null;
  /** Source déclarée dans l'adresse (utm_source), s'il y en a une */
  source: string | null;
  /** Date du clic (ms) */
  le: number;
}

/** Durée pendant laquelle un visiteur venu d'une publicité reste mesuré (essai de 7 jours, puis paiement) */
export const DUREE_VISITE_PUB_JOURS = 28;

const SOURCES_META = new Set(["facebook", "fb", "instagram", "ig", "meta", "whatsapp", "audience_network", "an", "messenger"]);
const CLE_VISITE_PUB = "factureplus.visite-pub";

/** Visite publicitaire d'après l'adresse de la page (null : arrivée sans publicité Meta). */
export function analyserVisitePub(recherche: string, maintenant = Date.now()): VisitePub | null {
  const params = new URLSearchParams(recherche);
  // fbclid : caractères sûrs pour un cookie seulement
  const fbclid = params.get("fbclid")?.trim().replace(/[^A-Za-z0-9_-]/g, "") || null;
  const source = params.get("utm_source")?.trim().toLowerCase() || null;
  if (!fbclid && !(source && SOURCES_META.has(source))) return null;
  return { fbclid, source, le: maintenant };
}

export function visitePubValide(visite: VisitePub | null, maintenant = Date.now()): visite is VisitePub {
  return !!visite && maintenant - visite.le >= 0 && maintenant - visite.le < DUREE_VISITE_PUB_JOURS * 86_400_000;
}

/** Valeur du cookie _fbc lu par le pixel (attribution du clic même après changement de page) */
export function valeurFbc(visite: VisitePub): string | null {
  return visite.fbclid ? `fb.1.${visite.le}.${visite.fbclid}` : null;
}

function stockage(): Storage | null {
  try { return (globalThis as { localStorage?: Storage }).localStorage ?? null; } catch { return null; }
}

export function lireVisitePub(): VisitePub | null {
  try {
    const v = JSON.parse(stockage()?.getItem(CLE_VISITE_PUB) ?? "null") as VisitePub | null;
    return v && typeof v.le === "number" ? v : null;
  } catch { return null; }
}

/**
 * À appeler à l'arrivée sur chaque page (avant toute redirection) : note une visite venue d'une publicité et pose
 * aussitôt le cookie _fbc du clic, sans attendre l'accord (il reste sur l'appareil : le pixel, qui seul l'envoie
 * à Meta, ne se charge qu'après accord). Un nouveau clic remplace l'ancien. Navigateur seulement.
 */
export function memoriserVisitePub(recherche: string): VisitePub | null {
  const visite = analyserVisitePub(recherche);
  if (visite) {
    try { stockage()?.setItem(CLE_VISITE_PUB, JSON.stringify(visite)); } catch { /* stockage indisponible */ }
    const fbc = valeurFbc(visite);
    const d = (globalThis as { document?: Document }).document;
    if (fbc && d) d.cookie = `_fbc=${fbc}; max-age=7776000; path=/; SameSite=Lax`;
  }
  return visite;
}

/** Visiteur venu d'une publicité Meta il y a moins de DUREE_VISITE_PUB_JOURS jours */
export function estVisiteurPub(maintenant = Date.now()): boolean {
  return visitePubValide(lireVisitePub(), maintenant);
}

/** Pose le cookie _fbc (90 jours) avant le chargement du pixel, si le clic a un fbclid et qu'aucun _fbc n'existe. */
export function poserCookieFbc() {
  const d = (globalThis as { document?: Document }).document;
  const visite = lireVisitePub();
  if (!d || !visitePubValide(visite) || /(?:^|;\s*)_fbc=/.test(d.cookie)) return;
  const fbc = valeurFbc(visite);
  if (fbc) d.cookie = `_fbc=${fbc}; max-age=7776000; path=/; SameSite=Lax`;
}
