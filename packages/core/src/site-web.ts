/**
 * Adresse à ouvrir pour le site web saisi dans les réglages : « www.exemple.com » devient
 * « https://www.exemple.com ». Seuls http et https sont acceptés ; une saisie vide, avec des espaces
 * ou qui n'est pas une adresse (pas de point dans le nom de domaine) renvoie null : le site reste
 * alors affiché en simple texte. Sans `URL` (dont l'implémentation varie selon le moteur JavaScript).
 */
export function adresseSiteWeb(site: string | null | undefined): string | null {
  const s = (site ?? "").trim();
  if (!s || /\s/.test(s)) return null;
  const schema = /^(https?):\/\//i.exec(s);
  const reste = schema ? s.slice(schema[0].length) : s.replace(/^\/+/, "");
  const domaine = reste.split(/[/?#]/, 1)[0];
  // Nom de domaine avec au moins un point, port facultatif, sans identifiant (« nom@ ») ni autre schéma
  if (!/^[^:@]+\.[^:@.]+(:\d{1,5})?$/.test(domaine) || domaine.startsWith(".") || domaine.includes("..")) return null;
  return `${schema ? schema[1].toLowerCase() : "https"}://${reste}`;
}
