/** Lien de l'app FacturePlus sur l'App Store (même lien que le badge du site) */
export const LIEN_APP_STORE = "https://apps.apple.com/app/id6836078001";

/** Vrai si la version `nouvelle` (ex. « 1.0.10 ») est plus récente que `actuelle` (« 1.0.9 ») ; numéros seuls. */
export function versionPlusRecente(nouvelle: string, actuelle: string): boolean {
  const n = nouvelle.split(".").map((x) => parseInt(x, 10) || 0);
  const a = actuelle.split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(n.length, a.length); i++) {
    if ((n[i] ?? 0) !== (a[i] ?? 0)) return (n[i] ?? 0) > (a[i] ?? 0);
  }
  return false;
}
