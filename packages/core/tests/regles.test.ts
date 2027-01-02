// Tests des règles partagées (sans base). Lancer : pnpm test:core
import assert from "node:assert/strict";
import { test } from "node:test";

import { traduireErreur } from "../src/erreurs.ts";

import { formaterMontant, formaterQuantite, lireMontant, lireQuantite } from "../src/montants.ts";
import { calculerTotaux, libelleRemise, lireTaux } from "../src/taxe.ts";
import { formaterNumero } from "../src/numeros.ts";
import { numeroWhatsApp } from "../src/whatsapp.ts";
import { barresDePeriode, joursDePeriode, libellePeriode, periodePersonnalisee, periodePredefinie } from "../src/periodes.ts";

test("montants", () => {
  assert.equal(formaterMontant(1250000), "1 250 000 FCFA");
  assert.equal(formaterMontant(1500, null), "1 500");
  assert.equal(lireMontant("1 250 000"), 1250000);
  assert.equal(lireMontant("1.250.000 FCFA"), 1250000);
  assert.equal(lireMontant("12,5"), null);
  assert.equal(lireMontant("-3"), null);
});

test("quantités", () => {
  assert.equal(lireQuantite("2,5"), 2.5);
  assert.equal(lireQuantite("10"), 10);
  assert.equal(lireQuantite("1,2345"), null);
  assert.equal(formaterQuantite(2.5), "2,5");
});

// Mêmes cas que supabase/tests/ventes.test.mjs : le client et la base doivent concorder.
const lignes = [
  { prix_unitaire: 15000, quantite: 2 },
  { prix_unitaire: 7000, quantite: 1, taxable: false },
  { prix_unitaire: 2000, quantite: 1 },
];
const taxe = (t: object) => ({ taxe_type: "total" as const, taxe_nom: "TVA", taxe_taux: 18, taxe_incluse: false, ...t });

test("taxe", () => {
  assert.deepEqual(calculerTotaux(lignes, taxe({ taxe_type: "aucune" })),
    { sous_total: 39000, montant_remise: 0, base_taxable: 32000, montant_taxe: 0, total: 39000 });
  assert.equal(calculerTotaux(lignes, taxe({})).total, 44760);
  assert.deepEqual(calculerTotaux(lignes, taxe({ taxe_incluse: true })),
    { sous_total: 39000, montant_remise: 0, base_taxable: 32000, montant_taxe: 4881, total: 39000 });
  assert.equal(calculerTotaux(lignes, taxe({ taxe_type: "deduction", taxe_taux: 5 })).total, 37400);
});

// Mêmes cas que supabase/tests/remise.test.mjs : remise avant la taxe, base taxable au prorata.
test("remise", () => {
  const riz = (q: number) => ({ prix_unitaire: 10000, quantite: q });
  const aucune = taxe({ taxe_type: "aucune" });
  const pct = (v: number) => ({ remise_type: "pourcentage" as const, remise_valeur: v });
  const mt = (v: number) => ({ remise_type: "montant" as const, remise_valeur: v });
  assert.equal(calculerTotaux([riz(3)], aucune, pct(10)).total, 27000);
  assert.equal(calculerTotaux([riz(3)], aucune, mt(2500)).total, 27500);
  assert.equal(calculerTotaux([{ prix_unitaire: 999, quantite: 1 }], aucune, pct(12.5)).montant_remise, 125);
  assert.equal(calculerTotaux([riz(2)], aucune, pct(100)).total, 0);
  assert.equal(calculerTotaux([riz(1)], aucune, mt(20000)).montant_remise, 10000);
  assert.deepEqual(calculerTotaux([riz(3), { prix_unitaire: 10000, quantite: 1, taxable: false }], taxe({}), pct(10)),
    { sous_total: 40000, montant_remise: 4000, base_taxable: 27000, montant_taxe: 4860, total: 40860 });
  assert.deepEqual(calculerTotaux([riz(3)], taxe({ taxe_incluse: true }), mt(5900)),
    { sous_total: 30000, montant_remise: 5900, base_taxable: 24100, montant_taxe: 3676, total: 24100 });
  assert.equal(calculerTotaux([riz(2)], taxe({ taxe_type: "deduction", taxe_taux: 5 }), pct(20)).total, 15200);
  // Avoir : remise de la facture en pourcentage équivalent (1 000 sur 30 000)
  assert.equal(calculerTotaux([riz(3)], aucune, pct((1000 * 100) / 30000)).total, 29000);
  assert.equal(calculerTotaux([riz(1)], aucune, pct((1000 * 100) / 30000)).total, 9667);
  assert.equal(lireTaux("12,5"), 12.5);
  assert.equal(lireTaux("10 %"), 10);
  assert.equal(lireTaux("101"), null);
  assert.equal(lireTaux("1,234"), null);
  assert.equal(libelleRemise(pct(12.5)), "Remise 12,5 %");
  assert.equal(libelleRemise(pct((1000 * 100) / 30000)), "Remise 3,33 %");
});

test("numéros", () => {
  assert.equal(formaterNumero("{PREFIX}{YYYY}-{N:04d}", "FAC-", 2026, 7), "FAC-2026-0007");
  assert.equal(formaterNumero("{PREFIX}{N}", "BL", 2026, 12), "BL12");
});

test("périodes prédéfinies (12 novembre 2026)", () => {
  const ref = new Date(2026, 10, 12);
  assert.deepEqual(periodePredefinie("aujourdhui", ref), { code: "aujourdhui", debut: "2026-11-12", fin: "2026-11-12" });
  assert.deepEqual(periodePredefinie("7_jours", ref), { code: "7_jours", debut: "2026-11-06", fin: "2026-11-12" });
  assert.equal(periodePredefinie("30_jours", ref).debut, "2026-10-14");
  assert.deepEqual(periodePredefinie("ce_mois", ref), { code: "ce_mois", debut: "2026-11-01", fin: "2026-11-30" });
  assert.deepEqual(periodePredefinie("mois_dernier", ref), { code: "mois_dernier", debut: "2026-10-01", fin: "2026-10-31" });
  assert.deepEqual(periodePredefinie("mois_dernier", new Date(2026, 0, 15)), { code: "mois_dernier", debut: "2025-12-01", fin: "2025-12-31" });
  assert.deepEqual(periodePredefinie("cette_annee", ref), { code: "cette_annee", debut: "2026-01-01", fin: "2026-12-31" });
  assert.equal(periodePredefinie("annee_derniere", ref).fin, "2025-12-31");
});

test("périodes personnalisées", () => {
  assert.deepEqual(periodePersonnalisee("2026-11-20", "2026-11-01"), { code: "personnalisee", debut: "2026-11-01", fin: "2026-11-20" });
  assert.deepEqual(joursDePeriode({ debut: "2026-02-27", fin: "2026-03-02" }), ["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
  assert.equal(joursDePeriode(periodePredefinie("cette_annee", new Date(2024, 5, 1))).length, 366);
  assert.match(libellePeriode(periodePersonnalisee("2026-11-01", "2026-11-30")), /^1 nov\.? – 30 nov\.? 2026$/);
});

test("barres du graphique des ventes", () => {
  const ventes = [{ jour: "2026-11-02", total: 500 }, { jour: "2026-11-02", total: 100 }, { jour: "2026-12-05", total: 70 }];
  const semaine = barresDePeriode({ debut: "2026-11-01", fin: "2026-11-07" }, ventes);
  assert.equal(semaine.parMois, false);
  assert.equal(semaine.barres.length, 7);
  assert.deepEqual(semaine.barres[1], { cle: "2026-11-02", total: 600 });
  const annee = barresDePeriode({ debut: "2026-01-01", fin: "2026-12-31" }, ventes);
  assert.equal(annee.parMois, true);
  assert.equal(annee.barres.length, 12);
  assert.deepEqual(annee.barres.slice(10), [{ cle: "2026-11", total: 600 }, { cle: "2026-12", total: 70 }]);
});

test("numéro WhatsApp international", () => {
  assert.equal(numeroWhatsApp("77 833 97 71", "+221 33 800 00 00"), "221778339771");
  assert.equal(numeroWhatsApp("+221 77 833 97 71", "+225 07 00 00 00"), "221778339771");
  assert.equal(numeroWhatsApp("00221778339771"), "221778339771");
  assert.equal(numeroWhatsApp("0707070707", "+225 27 22 00 00"), "225707070707");
  assert.equal(numeroWhatsApp("221778339771", "+221 33 800 00 00"), "221778339771");
  assert.equal(numeroWhatsApp("778339771"), "778339771");
});

// Mêmes règles que prive.etat_abonnement (supabase/tests/abonnement.test.mjs).
test("état d'abonnement", async () => {
  const { etatAbonnement, messageAbonnement } = await import("../src/regles-abonnement.ts");
  const maintenant = new Date("2026-11-13T10:00:00");
  const base = { abonnement_statut: "essai", abonnement_fin: null, abonnement_plan: null, essai_fin: "2026-11-18T10:00:00" } as const;
  const essai = etatAbonnement(base, false, maintenant);
  assert.equal(essai.etat, "essai");
  assert.equal(essai.joursRestants, 5);
  assert.equal(essai.avertir, true);
  assert.equal(etatAbonnement({ ...base, essai_fin: "2026-11-13T09:00:00" }, false, maintenant).etat, "expire");
  assert.equal(etatAbonnement({ ...base, essai_fin: "2026-11-13T09:00:00" }, true, maintenant).etat, "admin");
  const actif = etatAbonnement({ ...base, abonnement_statut: "actif", abonnement_fin: "2026-11-13", abonnement_plan: "mensuel" }, false, maintenant);
  assert.equal(actif.etat, "actif");
  assert.equal(etatAbonnement({ ...base, essai_fin: "2026-11-01T00:00:00", abonnement_statut: "actif", abonnement_fin: "2026-11-12" }, false, maintenant).etat, "expire");
  assert.equal(etatAbonnement({ ...base, essai_fin: "2026-12-30T00:00:00" }, false, maintenant).avertir, false);
  assert.match(messageAbonnement(etatAbonnement({ ...base, essai_fin: "2026-11-01T00:00:00" }, false, maintenant)) ?? "", /lecture seule/);
});

test("résumé des dépenses", async () => {
  const { resumerDepenses, csvDepenses } = await import("../src/regles-depenses.ts");
  const r = resumerDepenses([
    { montant: 50000, categorie: "loyer" }, { montant: 10000, categorie: "transport" }, { montant: 40000, categorie: "loyer" },
  ]);
  assert.equal(r.total, 100000);
  assert.equal(r.parCategorie[0].categorie, "loyer");
  assert.equal(r.parCategorie[0].part, 0.9);
  const csv = csvDepenses([{ id: "1", equipe_id: "e", commercant: "Boutique; Ndiaye", montant: 1500, date_depense: "2026-11-01",
    categorie: "fournitures", moyen_paiement: "wave", description: null, recu_chemin: null, created_at: "" }]);
  assert.equal(csv.split("\n")[1], '2026-11-01;"Boutique; Ndiaye";Fournitures;1500;Wave;');
});

test("ouverture du paiement : Max It en premier pour Orange Money", async () => {
  const { liensOuverturePaiement } = await import("../src/regles-abonnement.ts");
  const reponse = { url_paiement: "https://pay.exemple/123", liens: { OM: "orange://pay/1", MAXIT: "sameaosmaxit://pay/1" } };
  assert.deepEqual(liensOuverturePaiement("orange_maxit", reponse), ["sameaosmaxit://pay/1", "orange://pay/1", "https://pay.exemple/123"]);
  assert.deepEqual(liensOuverturePaiement("orange_maxit", { url_paiement: "https://pay.exemple/1", liens: null }), ["https://pay.exemple/1"]);
  assert.deepEqual(liensOuverturePaiement("wave", reponse), ["https://pay.exemple/123"]);
});

test("période par défaut : aujourd'hui", async () => {
  const { periodeParDefaut } = await import("../src/periodes.ts");
  const p = periodeParDefaut(new Date(2026, 10, 13, 15, 30));
  assert.deepEqual(p, { code: "aujourdhui", debut: "2026-11-13", fin: "2026-11-13" });
});

test("devises et unités", async () => {
  const { DEVISES, filtrerUnites, trouverDevise, UNITES } = await import("../src/listes.ts");
  assert.equal(new Set(DEVISES.map((d) => d.code)).size, DEVISES.length);
  assert.ok(DEVISES.every((d) => d.code.length === 3 && d.symbole.length <= 10)); // contraintes de la table parametres
  assert.equal(trouverDevise("eur")?.symbole, "€");
  assert.equal(trouverDevise("XOF")?.symbole, "FCFA");
  assert.deepEqual(filtrerUnites("bo"), ["Boîte", "Bouteille", "Botte"]);
  assert.deepEqual(filtrerUnites("boit"), ["Boîte"]); // sans accent
  assert.equal(filtrerUnites("kg").length, UNITES.length); // unité exacte : liste complète
  assert.equal(filtrerUnites("").length, UNITES.length);
});

test("signature dessinée", async () => {
  const { signatureVide, svgSignature } = await import("../src/signature.ts");
  assert.equal(signatureVide([]), true);
  assert.equal(signatureVide([[]]), true);
  assert.equal(svgSignature([]), null);
  const svg = svgSignature([[{ x: 100, y: 50 }, { x: 140, y: 70 }], [{ x: 120, y: 60 }]])!;
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="52" height="32"/); // recadrée, marge de 6
  assert.match(svg, /d="M6 6L46 26M26 16L26.1 16"/); // point isolé → petit trait
});

test("inscription : compte existant", async () => {
  const { inscriptionCompteExistant } = await import("../src/inscription.ts");
  assert.equal(inscriptionCompteExistant({ user: { identities: [] } }), true); // e-mail déjà confirmé
  assert.equal(inscriptionCompteExistant({ user: { identities: [{ id: "x" }] } }), false); // nouveau ou non confirmé
  assert.equal(inscriptionCompteExistant({ user: null }), false);
  assert.equal(inscriptionCompteExistant({ user: {} }), false);
});

test("erreur d'abonnement expiré : message neutre, sans invitation à payer", () => {
  const m = traduireErreur({ message: "Abonnement expiré : abonnez-vous pour continuer à modifier vos données." });
  assert.equal(m, "Votre accès a expiré : vos données sont en lecture seule.");
  assert.doesNotMatch(m, /abonn/i);
});

test("pixel Meta : seuls les abonnements payés récemment et pas encore signalés", async () => {
  const { paiementsASignaler } = await import("../src/regles-abonnement.ts");
  const maintenant = new Date("2026-12-01T12:00:00Z");
  const p = (id: string, statut: "paye" | "en_attente", payeLe: string) =>
    ({ id, plan: "mensuel" as const, montant: 2900, moyen: "wave" as const, statut, reference: null, created_at: payeLe, paye_le: statut === "paye" ? payeLe : null });
  const liste = [
    p("a", "paye", "2026-12-01T10:00:00Z"),
    p("b", "en_attente", "2026-12-01T10:00:00Z"),
    p("c", "paye", "2026-11-20T10:00:00Z"),
    p("d", "paye", "2026-11-30T10:00:00Z"),
  ];
  assert.deepEqual(paiementsASignaler(liste, new Set(["d"]), maintenant).map((x) => x.id), ["a"]);
});

test("pixel Meta : visiteurs venus d'une publicité seulement, pendant 28 jours", async () => {
  const { analyserVisitePub, visitePubValide, valeurFbc } = await import("../src/visite-pub.ts");
  const t = Date.parse("2026-12-03T10:00:00Z");
  assert.equal(analyserVisitePub("", t), null);
  assert.equal(analyserVisitePub("?utm_source=google", t), null);
  assert.deepEqual(analyserVisitePub("?utm_source=Facebook&utm_medium=paid", t), { fbclid: null, source: "facebook", le: t });
  const v = analyserVisitePub("?fbclid=IwAR1_ab-C;x", t)!;
  assert.equal(v.fbclid, "IwAR1_ab-Cx");
  assert.equal(valeurFbc(v), `fb.1.${t}.IwAR1_ab-Cx`);
  assert.equal(visitePubValide(v, t + 27 * 86_400_000), true);
  assert.equal(visitePubValide(v, t + 28 * 86_400_000), false);
  assert.equal(visitePubValide(null, t), false);
});

test("mise à jour de l'app : comparaison des numéros de version", async () => {
  const { versionPlusRecente } = await import("../src/versions.ts");
  assert.equal(versionPlusRecente("1.0.2", "1.0.1"), true);
  assert.equal(versionPlusRecente("1.0.10", "1.0.9"), true);
  assert.equal(versionPlusRecente("1.1", "1.0.9"), true);
  assert.equal(versionPlusRecente("1.0.1", "1.0.1"), false);
  assert.equal(versionPlusRecente("1.0.0", "1.0.1"), false);
});

test("trésorerie : compte proposé pour un mode de paiement (même règle que le SQL)", async () => {
  const { compteDuMode, typeCompteDuMode } = await import("../src/regles-tresorerie.ts");
  const c = (id: string, type: string, created_at: string, actif = true) =>
    ({ id, equipe_id: "e", nom: id, type, emplacement_id: null, solde_initial: 0, actif, created_at }) as never;
  const comptes = [c("caisse", "especes", "2026-01-01"), c("wave", "wave", "2026-01-01"), c("banque", "banque", "2026-01-01"),
    c("caisse2", "especes", "2026-02-01")];
  assert.equal(typeCompteDuMode("cheque"), "banque");
  assert.equal(typeCompteDuMode("credit"), null);
  assert.equal(compteDuMode(comptes, "especes")?.id, "caisse");
  assert.equal(compteDuMode(comptes, "virement")?.id, "banque");
  assert.equal(compteDuMode(comptes, "orange_money")?.id, "caisse"); // pas de compte Orange Money : la caisse
  assert.equal(compteDuMode(comptes, "credit"), null);
});

test("caisse : panier, totaux, monnaie", async () => {
  const c = await import("../src/regles-caisse.ts");
  const { calculerTotaux } = await import("../src/taxe.ts");
  const riz = c.ligneDepuisProduitCaisse({ id: "riz", nom: "Riz", unite: "Sac", prix_vente: 15000 });
  const huile = c.ligneDepuisProduitCaisse({ id: "huile", nom: "Huile", unite: "L", prix_vente: 2500 });
  let p = c.ajouterAuPanier([], riz);
  p = c.ajouterAuPanier(p, huile);
  p = c.ajouterAuPanier(p, riz);
  assert.deepEqual(p.map((l) => [l.produit_id, l.quantite]), [["riz", 2], ["huile", 1]]);
  p = c.changerQuantite(p, 1, -1);
  assert.equal(p.length, 1);
  p = c.fixerQuantite(p, 0, 1.5);
  const sans = { taxe_type: "aucune", taxe_nom: "TVA", taxe_taux: 18, taxe_incluse: false } as const;
  assert.equal(calculerTotaux(p, sans).total, 22500);
  assert.equal(calculerTotaux(p, { ...sans, taxe_type: "total" }).total, 26550);
  assert.equal(c.monnaieARendre(22500, 25000), 2500);
  assert.equal(c.monnaieARendre(22500, null), 0);
  assert.equal(c.montantEncaisse(22500, 25000, "especes"), 22500);
  assert.equal(c.montantEncaisse(22500, 10000, "especes"), 10000);
  assert.equal(c.montantEncaisse(22500, null, "wave"), 22500);
  assert.equal(c.montantEncaisse(22500, 25000, "credit"), 0);
  assert.deepEqual(c.montantsRapides(22500), [22500, 23000, 24000, 25000]);
  assert.deepEqual(c.montantsRapides(10000), [10000]);
});

test("équipe : droits par rôle (mêmes règles que la base)", async () => {
  const { peutRole } = await import("../src/regles-equipe.ts");
  assert.equal(peutRole("proprietaire", "equipe"), true);
  assert.equal(peutRole("admin", "tresorerie"), true);
  assert.equal(peutRole("admin", "equipe"), false);
  assert.equal(peutRole("admin", "abonnement"), false);
  assert.equal(peutRole("membre", "caisse"), true);
  assert.equal(peutRole("membre", "clients"), true);
  for (const m of ["prix_achat", "marges", "tresorerie", "achats", "depenses", "annuler", "supprimer", "parametres", "journal"] as const) {
    assert.equal(peutRole("membre", m), false, m);
  }
  assert.equal(peutRole(null, "ventes"), false);
});

test("abonnement par formule (même barème que le SQL)", async () => {
  const { FORMULES, employesMax, formulePour } = await import("../src/regles-abonnement.ts");
  assert.equal(FORMULES.solo.prix.mensuel, 2900);
  assert.equal(FORMULES.equipe.prix.annuel, 49000);
  assert.equal(FORMULES.pro.prix.mensuel, 9900);
  assert.equal(employesMax("solo"), 0);
  assert.equal(employesMax("equipe"), 2);
  assert.equal(employesMax(null), 0);
  assert.equal(formulePour(0), "solo");
  assert.equal(formulePour(2), "equipe");
  assert.equal(formulePour(3), "pro");
  const { emplacementsMax } = await import("../src/regles-abonnement.ts");
  assert.equal(emplacementsMax("solo"), 1);
  assert.equal(emplacementsMax("equipe"), 3);
  assert.equal(emplacementsMax("pro"), null);
});

test("PDF : lignes d'un même produit fusionnées", async () => {
  const { fusionnerLignesProduit } = await import("../src/fusion-lignes.ts");
  const riz = { produit_id: "p1", designation: "Riz", unite: "sac", prix_unitaire: 15000, taxable: true };
  const lignes = [
    { ...riz, quantite: 3, total: 45000, emplacement_id: null },
    { produit_id: null, designation: "Livraison", prix_unitaire: 2000, quantite: 1, taxable: true, total: 2000 },
    { ...riz, quantite: 5, total: 75000, emplacement_id: "depot" },
    { ...riz, prix_unitaire: 14000, quantite: 1, total: 14000 },
    { produit_id: null, designation: "Livraison", prix_unitaire: 2000, quantite: 1, taxable: true, total: 2000 },
  ];
  const f = fusionnerLignesProduit(lignes);
  assert.equal(f.length, 4);
  assert.deepEqual([f[0].designation, f[0].quantite, f[0].total, f[0].emplacement_id], ["Riz", 8, 120000, null]);
  assert.equal(f[1].designation, "Livraison"); // lignes libres jamais fusionnées
  assert.equal(f[2].prix_unitaire, 14000); // prix différent : ligne gardée
  assert.equal(f.reduce((s, l) => s + (l.total ?? 0), 0), lignes.reduce((s, l) => s + l.total, 0));
  assert.equal(fusionnerLignesProduit([{ ...riz, quantite: 0.1 }, { ...riz, quantite: 0.2 }])[0].quantite, 0.3);
});

test("période proposée d'office sur la page Abonnement", async () => {
  const { planParDefaut } = await import("../src/regles-abonnement.ts");
  assert.equal(planParDefaut([]), "mensuel");
  assert.equal(planParDefaut([{ statut: "echoue", plan: "annuel", created_at: "2026-12-01T10:00:00Z", paye_le: null }]), "mensuel");
  assert.equal(planParDefaut([
    { statut: "paye", plan: "mensuel", created_at: "2026-10-01T10:00:00Z", paye_le: "2026-10-01T10:00:10Z" },
    { statut: "paye", plan: "annuel", created_at: "2026-12-01T10:00:00Z", paye_le: "2026-12-01T10:00:10Z" },
    { statut: "en_attente", plan: "mensuel", created_at: "2026-12-20T10:00:00Z", paye_le: null },
  ]), "annuel");
});
