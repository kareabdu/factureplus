/**
 * Page demandée avant la connexion (lien « M'abonner » des rappels par e-mail, par exemple) : retrouvée juste après,
 * au lieu du tableau de bord. Même clé que la version navigateur de l'app (/app), sur le même domaine.
 */
export const CLE_APRES_CONNEXION = "factureplus.apres-connexion";

/** Adresse interne au site seulement (jamais un autre domaine). */
export function destinationValide(chemin: string | null | undefined): string | null {
  if (!chemin || !chemin.startsWith("/") || chemin.startsWith("//") || chemin.includes("\\")) return null;
  if (/^\/(connexion|inscription|mot-de-passe-oublie)(\/|\?|$)/.test(chemin)) return null;
  return chemin;
}

export function noterDestination(chemin: string) {
  const d = destinationValide(chemin);
  if (!d) return;
  try { sessionStorage.setItem(CLE_APRES_CONNEXION, d); } catch { /* stockage indisponible */ }
}

/** Destination notée (effacée une fois lue), sinon le tableau de bord. */
export function destinationApresConnexion(): string {
  try {
    const d = destinationValide(sessionStorage.getItem(CLE_APRES_CONNEXION));
    sessionStorage.removeItem(CLE_APRES_CONNEXION);
    if (d) return d;
  } catch { /* stockage indisponible */ }
  return "/tableau-de-bord";
}
