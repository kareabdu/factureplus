// ---------------------------------------------------------------------------
// Lecture d'un document fournisseur (facture, reçu, bordereau de livraison) à partir du texte reconnu
// sur le téléphone (ML Kit) : reconstitution des rangées, lignes d'achat (désignation, quantité, coût),
// fournisseur, numéro, date et total ; puis rapprochement de chaque ligne avec un produit du catalogue.
// Règles pures, sans service extérieur : testées dans packages/core/tests/lecture-document.test.ts.
// ---------------------------------------------------------------------------

/** Morceau de texte reconnu, avec sa position dans l'image (pixels, origine en haut à gauche). */
export interface TexteReconnu {
  texte: string;
  gauche: number;
  haut: number;
  droite: number;
  bas: number;
}

export interface LigneLue {
  /** Texte de la rangée d'origine, pour la vérification */
  brut: string;
  designation: string;
  quantite: number;
  /** Coût unitaire en unités de devise (entier) */
  cout_unitaire: number;
  /** Montant lu sur le document (null si absent) */
  montant: number | null;
  /** Code-barres ou référence trouvés sur la ligne */
  code: string | null;
  /** quantité × coût = montant lu (à 1 % près) : la ligne est sûre */
  coherente: boolean;
}

export interface DocumentLu {
  fournisseur: string | null;
  reference: string | null;
  /** AAAA-MM-JJ */
  date: string | null;
  total: number | null;
  lignes: LigneLue[];
  /** Somme des lignes lues */
  totalLignes: number;
}

// ----- Rangées --------------------------------------------------------------

/** Regroupe les morceaux de texte en rangées (même hauteur dans l'image), chacune triée de gauche à droite. */
export function rangees(morceaux: TexteReconnu[]): TexteReconnu[][] {
  const valides = morceaux.filter((m) => m.texte.trim() && m.bas > m.haut);
  if (!valides.length) return [];
  const hauteurs = valides.map((m) => m.bas - m.haut).sort((a, b) => a - b);
  const mediane = hauteurs[Math.floor(hauteurs.length / 2)];
  const tries = [...valides].sort((a, b) => (a.haut + a.bas) - (b.haut + b.bas));
  const groupes: { centre: number; elements: TexteReconnu[] }[] = [];
  for (const m of tries) {
    const centre = (m.haut + m.bas) / 2;
    const g = groupes[groupes.length - 1];
    if (g && Math.abs(centre - g.centre) <= mediane * 0.6) {
      g.elements.push(m);
      g.centre = g.elements.reduce((s, e) => s + (e.haut + e.bas) / 2, 0) / g.elements.length;
    } else {
      groupes.push({ centre, elements: [m] });
    }
  }
  return groupes.map((g) => g.elements.sort((a, b) => a.gauche - b.gauche));
}

// ----- Nombres --------------------------------------------------------------

const DEVISE = /\b(f\s?cfa|cfa|xof|fcfa|frs?|f)\b\.?/gi;

/** Texte normalisé pour les comparaisons : minuscules, sans accents. */
export function normaliser(t: string): string {
  return t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/**
 * Lit un montant ou une quantité écrit à la française : « 12 500 », « 12.500 », « 12,5 », « 2 500 F ».
 * Renvoie null si le texte n'est pas un nombre seul.
 */
export function lireNombre(texte: string): number | null {
  let t = texte.replace(DEVISE, "").replace(/[\s\u00a0\u202f]+/g, " ").trim();
  t = t.replace(/^[x×*]\s*/i, "").replace(/\s*[x×*]$/i, "");
  if (!/^-?\d[\d .,']*$/.test(t)) return null;
  t = t.replace(/['\s]/g, "");
  // 1.250.000 ou 1,250,000 : séparateurs de milliers
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) return Number(t.replace(/[.,]/g, ""));
  // 12,5 ou 12.50 : décimales
  if (/^\d+[.,]\d{1,2}$/.test(t)) return Number(t.replace(",", "."));
  if (/^\d+$/.test(t)) return Number(t);
  return null;
}

/** Code-barres (8 à 14 chiffres) : jamais un montant. */
function estCodeBarres(t: string): boolean {
  return /^\d{8,14}$/.test(t.replace(/\s/g, ""));
}

/** Découpe un morceau de texte mêlant mots et nombres (« Riz 25kg 2 x 12 500 25 000 ») en mots et nombres. */
function decouper(texte: string): { mots: string; nombres: number[] } {
  // Les nombres « 12 500 » gardent leurs espaces de milliers : groupe de 1 à 3 chiffres suivi de groupes de 3
  const motif = /(?<![\w.,])(\d{1,3}(?:[ \u00a0\u202f.]\d{3})+|\d+(?:[.,]\d{1,2})?)(?![\w.,])/g;
  const nombres: number[] = [];
  const mots = texte.replace(motif, (m) => {
    const n = lireNombre(m);
    if (n == null) return m;
    nombres.push(n);
    return " ";
  });
  return { mots: mots.replace(/\s+[x×*]\s+/gi, " ").replace(/\s+/g, " ").trim(), nombres };
}

// ----- Lignes ---------------------------------------------------------------

const MOTS_TOTAL = /\b(total|sous[- ]?total|net a payer|montant (ttc|ht|total)|tva|taxe|remise|rendu|monnaie|especes|acompte|reste|solde|arrete|a payer)\b/;
const MOTS_ENTETE = /\b(designation|libelle|article|produit|description|qte|qty|quantite|prix|p\.?u\.?|montant|unitaire)\b/g;
const MOTS_IGNORES = /\b(tel|telephone|fax|email|e-mail|www|ninea|rccm|adresse|merci|page|client|caissier|vendeur|signature|cachet|date|facture|bon de livraison|bordereau|recu|ticket)\b/;

/** Écart toléré entre quantité × coût et le montant lu : 1 %, au moins 2 unités. */
function concorde(quantite: number, cout: number, montant: number): boolean {
  return Math.abs(quantite * cout - montant) <= Math.max(2, montant * 0.01);
}

/** Déduit quantité, coût unitaire et montant des nombres d'une rangée (dans l'ordre de lecture). */
export function repartirNombres(nombres: number[]): { quantite: number; cout_unitaire: number; montant: number | null; coherente: boolean } | null {
  const n = nombres.filter((x) => x > 0);
  if (!n.length) return null;
  // Trois nombres ou plus : chercher q × pu = montant, en partant de la droite (colonnes Qté, PU, Montant)
  for (let k = n.length - 1; k >= 2; k--) {
    for (let j = k - 1; j >= 1; j--) {
      for (let i = j - 1; i >= 0; i--) {
        if (concorde(n[i], n[j], n[k])) {
          // Le plus petit des deux est la quantité (colonnes « Qté, PU » ou « PU, Qté »)
          const [q, pu] = n[i] <= n[j] ? [n[i], n[j]] : [n[j], n[i]];
          return { quantite: q, cout_unitaire: Math.round(pu), montant: Math.round(n[k]), coherente: true };
        }
      }
    }
  }
  if (n.length >= 2) {
    const [a, b] = n.slice(-2);
    // « 3 … 7 500 » : quantité puis montant (ou coût unitaire)
    if (Number.isInteger(a) && a < 1000 && b >= a) {
      const cout = b / a;
      return Number.isInteger(cout) || a === 1
        ? { quantite: a, cout_unitaire: Math.round(cout), montant: Math.round(b), coherente: false }
        : { quantite: a, cout_unitaire: Math.round(b), montant: null, coherente: false };
    }
    return { quantite: 1, cout_unitaire: Math.round(b), montant: Math.round(b), coherente: false };
  }
  return { quantite: 1, cout_unitaire: Math.round(n[0]), montant: Math.round(n[0]), coherente: false };
}

/** Quantité connue (« x2 ») : les nombres restants sont le coût unitaire et / ou le montant de la ligne. */
function avecQuantite(q: number, nombres: number[]): ReturnType<typeof repartirNombres> {
  const n = nombres.filter((x) => x > 0);
  if (!n.length || q <= 0) return null;
  if (n.length >= 2) {
    const [a, b] = n.slice(-2);
    if (concorde(q, a, b)) return { quantite: q, cout_unitaire: Math.round(a), montant: Math.round(b), coherente: true };
  }
  // Un seul nombre : sur un ticket, c'est le montant de la ligne
  const montant = n[n.length - 1];
  return { quantite: q, cout_unitaire: Math.round(montant / q), montant: Math.round(montant), coherente: false };
}

/** Lit une rangée comme ligne d'achat, ou null (en-tête, total, adresse…). */
export function lireLigne(rangee: TexteReconnu[]): LigneLue | null {
  const brut = rangee.map((m) => m.texte.trim()).join("  ");
  const norm = normaliser(brut);
  if (MOTS_TOTAL.test(norm) || MOTS_IGNORES.test(norm)) return null;
  let code: string | null = null;
  let quantiteExplicite: number | null = null;
  const mots: string[] = [];
  const nombres: number[] = [];
  for (const m of rangee) {
    let t = m.texte.trim();
    // Quantité marquée « x2 », « ×3 », « 2x » dans la désignation (tickets de caisse)
    t = t.replace(/(^|\s)[x×*]\s?(\d{1,3}(?:[.,]\d{1,3})?)(?=\s|$)(?!\s\d{3}\b)/i, (_, avant: string, q: string) => {
      quantiteExplicite ??= lireNombre(q);
      return avant;
    }).replace(/(^|\s)(\d{1,3}(?:[.,]\d{1,3})?)\s?[x×*](?=\s|$)/i, (_, avant: string, q: string) => {
      quantiteExplicite ??= lireNombre(q);
      return avant;
    }).trim();
    if (!t) continue;
    if (estCodeBarres(t)) { code ??= t.replace(/\s/g, ""); continue; }
    const seul = lireNombre(t);
    if (seul != null) { nombres.push(seul); continue; }
    const d = decouper(t);
    // Code-barres collé à la désignation
    const cb = d.mots.match(/\b\d{8,14}\b/);
    if (cb) { code ??= cb[0]; d.mots = d.mots.replace(cb[0], " ").trim(); }
    if (d.mots) mots.push(d.mots);
    nombres.push(...d.nombres);
  }
  let designation = mots.join(" ").replace(/\s+/g, " ").trim();
  // Référence en tête de désignation (« REF-12 Riz… », « A102 Huile »)
  const ref = designation.match(/^([A-Z]{1,5}[-\/]?\d{2,8}|\d{2,6}[A-Z]{1,3})\s+(.+)$/);
  if (ref) { code ??= ref[1]; designation = ref[2]; }
  designation = designation.replace(/^[-–•*.:\s]+|[-–:\s]+$/g, "");
  if (designation.replace(/[^a-zA-Z\u00C0-\u017F]/g, "").length < 2) return null;
  const r = quantiteExplicite ? avecQuantite(quantiteExplicite, nombres) : repartirNombres(nombres);
  if (!r || r.cout_unitaire <= 0) return null;
  return { brut, designation, code, ...r };
}

// ----- En-tête du document --------------------------------------------------

const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];

/** Date du document au format AAAA-MM-JJ : « 29/12/2026 », « 29-12-26 », « 29 décembre 2026 ». */
export function lireDate(texte: string): string | null {
  const t = normaliser(texte);
  const iso = (a: number, m: number, j: number) =>
    m >= 1 && m <= 12 && j >= 1 && j <= 31 ? `${a}-${String(m).padStart(2, "0")}-${String(j).padStart(2, "0")}` : null;
  let r = t.match(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/);
  if (r) {
    const a = Number(r[3]) < 100 ? 2000 + Number(r[3]) : Number(r[3]);
    return iso(a, Number(r[2]), Number(r[1]));
  }
  r = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (r) return iso(Number(r[1]), Number(r[2]), Number(r[3]));
  r = t.match(new RegExp(`\\b(\\d{1,2})(?:er)?\\s+(${MOIS.join("|")})\\s+(\\d{4})\\b`));
  if (r) return iso(Number(r[3]), MOIS.indexOf(r[2]) + 1, Number(r[1]));
  return null;
}

/** Numéro de la facture ou du bordereau (« Facture N° FA-2026-118 », « BL : 4521 »). */
export function lireReference(texte: string): string | null {
  const r = texte.match(/\b(?:facture|fact\.?|bl|bon de livraison|bordereau|re[çc]u|ticket|n[°o]|num[ée]ro)\s*(?:n[°o]\.?|#|:)?\s*[:#]?\s*([A-Z0-9][A-Z0-9\-\/]{2,30})/i);
  if (!r) return null;
  const ref = r[1].replace(/[-\/]+$/, "");
  return /\d/.test(ref) ? ref : null;
}

/** Analyse complète d'un document : en-tête, lignes (entre l'en-tête du tableau et le total), total. */
export function analyserDocument(morceaux: TexteReconnu[]): DocumentLu {
  const rs = rangees(morceaux);
  const textes = rs.map((r) => r.map((m) => m.texte.trim()).join(" "));
  let fournisseur: string | null = null;
  let reference: string | null = null;
  let date: string | null = null;
  let total: number | null = null;

  // Début du tableau : rangée qui porte au moins deux intitulés de colonne
  let debut = -1;
  for (let i = 0; i < textes.length; i++) {
    if ((normaliser(textes[i]).match(MOTS_ENTETE) ?? []).length >= 2) { debut = i; break; }
  }
  // Fin : première rangée de total après le début
  let fin = rs.length;
  for (let i = Math.max(0, debut + 1); i < textes.length; i++) {
    if (/\b(total|net a payer|montant ttc|a payer)\b/.test(normaliser(textes[i]))) {
      fin = i;
      break;
    }
  }

  for (let i = 0; i < textes.length; i++) {
    const t = textes[i];
    reference ??= lireReference(t);
    date ??= lireDate(t);
    const n = normaliser(t);
    if (total == null && i >= fin && /\b(total ttc|net a payer|total a payer|montant ttc|total)\b/.test(n) && !/sous[- ]?total/.test(n)) {
      const nombres = decouper(t).nombres;
      if (nombres.length) total = Math.round(nombres[nombres.length - 1]);
    }
  }
  // Fournisseur : premier texte en haut du document qui n'est ni un titre ni une coordonnée
  for (const t of textes.slice(0, Math.max(1, debut >= 0 ? debut : 5))) {
    const n = normaliser(t);
    if (/^(facture|bon de livraison|bordereau|recu|ticket|devis|proforma)\b/.test(n)) continue;
    if (/\b(tel|fax|email|www|ninea|rccm|adresse|bp|date)\b|@|\d{6,}/.test(n)) continue;
    if (t.replace(/[^a-zA-Z\u00C0-\u017F]/g, "").length >= 3) { fournisseur = t.slice(0, 200); break; }
  }

  const lignes: LigneLue[] = [];
  for (let i = debut + 1; i < fin; i++) {
    const l = lireLigne(rs[i]);
    if (l) lignes.push(l);
  }
  const totalLignes = lignes.reduce((s, l) => s + Math.round(l.quantite * l.cout_unitaire), 0);
  return { fournisseur, reference, date, total, lignes, totalLignes };
}

// ----- Rapprochement avec le catalogue --------------------------------------

export interface ProduitRapprochable {
  id: string;
  nom: string;
  reference: string | null;
  code_barres: string | null;
  /** Références chez les fournisseurs (produit_fournisseurs) */
  references_fournisseur?: string[];
}

export interface Rapprochement {
  produit_id: string;
  /** 1 = code-barres ou référence identiques ; < 1 = ressemblance du nom */
  score: number;
  par: "code_barres" | "reference" | "nom";
}

const MOTS_VIDES = new Set(["de", "du", "la", "le", "les", "des", "et", "en", "a", "au", "x", "pcs", "pc", "unite", "u"]);

function motsDe(t: string): string[] {
  return normaliser(t).replace(/[^a-z0-9]+/g, " ").split(" ").filter((m) => m && !MOTS_VIDES.has(m));
}

function bigrammes(t: string): Set<string> {
  const s = ` ${motsDe(t).join(" ")} `;
  const b = new Set<string>();
  for (let i = 0; i < s.length - 1; i++) b.add(s.slice(i, i + 2));
  return b;
}

/** Ressemblance de deux noms entre 0 et 1 (bigrammes de lettres, mots en commun). */
export function ressemblance(a: string, b: string): number {
  const x = bigrammes(a);
  const y = bigrammes(b);
  if (!x.size || !y.size) return 0;
  let commun = 0;
  for (const g of x) if (y.has(g)) commun++;
  const dice = (2 * commun) / (x.size + y.size);
  const ma = new Set(motsDe(a));
  const mb = motsDe(b);
  const motsCommuns = mb.filter((m) => ma.has(m)).length / Math.max(1, Math.min(ma.size, mb.length));
  return Math.max(dice, 0.5 * dice + 0.5 * motsCommuns);
}

/** Seuil à partir duquel un produit est proposé d'office pour une ligne. */
export const SEUIL_RAPPROCHEMENT = 0.55;

/** Produit du catalogue qui correspond à une ligne lue (code-barres, référence, puis nom), ou null. */
export function rapprocherProduit(ligne: Pick<LigneLue, "designation" | "code">, produits: ProduitRapprochable[]): Rapprochement | null {
  const code = ligne.code?.trim().toLowerCase();
  if (code) {
    const cb = produits.find((p) => p.code_barres?.trim().toLowerCase() === code);
    if (cb) return { produit_id: cb.id, score: 1, par: "code_barres" };
    const ref = produits.find((p) => p.reference?.trim().toLowerCase() === code
      || p.references_fournisseur?.some((r) => r.trim().toLowerCase() === code));
    if (ref) return { produit_id: ref.id, score: 1, par: "reference" };
  }
  let meilleur: Rapprochement | null = null;
  for (const p of produits) {
    const s = ressemblance(ligne.designation, p.nom);
    if (s >= SEUIL_RAPPROCHEMENT && (!meilleur || s > meilleur.score)) meilleur = { produit_id: p.id, score: s, par: "nom" };
  }
  return meilleur;
}

/** Fournisseur connu dont le nom ressemble à celui lu en tête du document, ou null. */
export function rapprocherFournisseur<F extends { id: string; nom: string }>(nomLu: string | null, fournisseurs: F[]): F | null {
  if (!nomLu?.trim()) return null;
  let meilleur: { f: F; score: number } | null = null;
  for (const f of fournisseurs) {
    const score = ressemblance(nomLu, f.nom);
    if (score >= SEUIL_RAPPROCHEMENT && (!meilleur || score > meilleur.score)) meilleur = { f, score };
  }
  return meilleur?.f ?? null;
}

/** Réunit plusieurs pages lues d'un même document (en-tête de la première page, lignes à la suite). */
export function fusionnerPages(pages: DocumentLu[]): DocumentLu {
  const lignes = pages.flatMap((p) => p.lignes);
  return {
    fournisseur: pages.find((p) => p.fournisseur)?.fournisseur ?? null,
    reference: pages.find((p) => p.reference)?.reference ?? null,
    date: pages.find((p) => p.date)?.date ?? null,
    // Total : celui de la dernière page qui en porte un
    total: [...pages].reverse().find((p) => p.total != null)?.total ?? null,
    lignes,
    totalLignes: lignes.reduce((s, l) => s + Math.round(l.quantite * l.cout_unitaire), 0),
  };
}
