// Lecture des documents fournisseurs (texte reconnu sur le téléphone). Lancer : pnpm test:core
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  analyserDocument, lireDate, lireLigne, lireNombre, lireReference, rangees, rapprocherProduit, repartirNombres, ressemblance,
  type TexteReconnu,
} from "../src/lecture-document.ts";

/** Morceau de texte à la position (x, y) d'une image, hauteur 20 px. */
const t = (texte: string, x: number, y: number, largeur = texte.length * 9): TexteReconnu =>
  ({ texte, gauche: x, haut: y, droite: x + largeur, bas: y + 20 });

test("nombres écrits à la française", () => {
  assert.equal(lireNombre("12 500"), 12500);
  assert.equal(lireNombre("12.500"), 12500);
  assert.equal(lireNombre("1 250 000 FCFA"), 1250000);
  assert.equal(lireNombre("2 500 F"), 2500);
  assert.equal(lireNombre("2,5"), 2.5);
  assert.equal(lireNombre("x3"), 3);
  assert.equal(lireNombre("Riz"), null);
  assert.equal(lireNombre("25kg"), null);
});

test("quantité, coût et montant d'une rangée", () => {
  assert.deepEqual(repartirNombres([5, 11500, 57500]), { quantite: 5, cout_unitaire: 11500, montant: 57500, coherente: true });
  // Colonne TVA ou remise en plus : le triplet cohérent est retrouvé
  assert.deepEqual(repartirNombres([2, 1500, 18, 3000]), { quantite: 2, cout_unitaire: 1500, montant: 3000, coherente: true });
  // Ordre PU puis quantité
  assert.deepEqual(repartirNombres([1500, 4, 6000]), { quantite: 4, cout_unitaire: 1500, montant: 6000, coherente: true });
  assert.deepEqual(repartirNombres([3, 7500]), { quantite: 3, cout_unitaire: 2500, montant: 7500, coherente: false });
  assert.deepEqual(repartirNombres([2500]), { quantite: 1, cout_unitaire: 2500, montant: 2500, coherente: false });
  assert.equal(repartirNombres([]), null);
});

test("une rangée en colonnes devient une ligne d'achat", () => {
  const l = lireLigne([t("Riz parfumé 25kg", 20, 300), t("5", 320, 302), t("11 500", 400, 301), t("57 500", 520, 300)]);
  assert.equal(l?.designation, "Riz parfumé 25kg");
  assert.equal(l?.quantite, 5);
  assert.equal(l?.cout_unitaire, 11500);
  assert.equal(l?.coherente, true);
});

test("ligne d'un ticket sur un seul morceau, code-barres et référence", () => {
  const l = lireLigne([t("Huile Dinor 1L 3 x 1 600 4 800", 20, 100)]);
  assert.equal(l?.designation, "Huile Dinor 1L");
  assert.deepEqual([l?.quantite, l?.cout_unitaire, l?.montant], [3, 1600, 4800]);
  const c = lireLigne([t("6191234567890", 10, 50), t("Lait Vitalait 1L", 140, 50), t("12", 330, 50), t("650", 400, 50), t("7 800", 480, 50)]);
  assert.equal(c?.code, "6191234567890");
  assert.equal(c?.designation, "Lait Vitalait 1L");
  const r = lireLigne([t("A102 Sucre en poudre 1kg", 10, 50), t("10", 330, 50), t("700", 400, 50), t("7 000", 480, 50)]);
  assert.equal(r?.code, "A102");
  assert.equal(r?.designation, "Sucre en poudre 1kg");
});

test("rangées : morceaux à la même hauteur réunis, de gauche à droite", () => {
  const rs = rangees([t("57 500", 520, 303), t("Riz", 20, 300), t("Huile", 20, 340), t("5", 320, 298)]);
  assert.equal(rs.length, 2);
  assert.deepEqual(rs[0].map((m) => m.texte), ["Riz", "5", "57 500"]);
});

test("totaux, en-têtes et coordonnées ne sont pas des lignes", () => {
  assert.equal(lireLigne([t("TOTAL TTC", 20, 500), t("69 500", 520, 500)]), null);
  assert.equal(lireLigne([t("Tél : 77 123 45 67", 20, 40)]), null);
  assert.equal(lireLigne([t("Remise", 20, 480), t("2 000", 520, 480)]), null);
});

test("date et numéro du document", () => {
  assert.equal(lireDate("Dakar, le 29/12/2026"), "2026-12-29");
  assert.equal(lireDate("Date : 03-01-27"), "2027-01-03");
  assert.equal(lireDate("le 1er janvier 2027"), "2027-01-01");
  assert.equal(lireDate("31/13/2026"), null);
  assert.equal(lireReference("FACTURE N° FA-2026-118"), "FA-2026-118");
  assert.equal(lireReference("Bon de livraison : 4521"), "4521");
  assert.equal(lireReference("Facture"), null);
});

test("facture fournisseur complète", () => {
  const doc = analyserDocument([
    t("GROSSISTE SANDAGA SARL", 150, 20),
    t("Avenue Lamine Gueye, Dakar - Tél 33 821 00 00", 100, 50),
    t("FACTURE N° FA-2026-118", 20, 110), t("Date : 28/12/2026", 400, 110),
    t("Désignation", 20, 170), t("Qté", 320, 170), t("P.U.", 400, 170), t("Montant", 520, 170),
    t("Riz parfumé 25kg", 20, 210), t("5", 320, 210), t("11 500", 400, 211), t("57 500", 520, 209),
    t("Huile Dinor 5L", 20, 245), t("2", 320, 245), t("6 000", 400, 246), t("12 000", 520, 244),
    t("Sucre 1kg", 20, 280), t("10", 320, 281), t("700", 400, 280), t("7 000", 520, 279),
    t("TOTAL", 400, 330), t("76 500", 520, 330),
    t("Arrêtée la présente facture à la somme de soixante-seize mille cinq cents francs", 20, 370),
  ]);
  assert.equal(doc.fournisseur, "GROSSISTE SANDAGA SARL");
  assert.equal(doc.reference, "FA-2026-118");
  assert.equal(doc.date, "2026-12-28");
  assert.equal(doc.lignes.length, 3);
  assert.deepEqual(doc.lignes.map((l) => l.designation), ["Riz parfumé 25kg", "Huile Dinor 5L", "Sucre 1kg"]);
  assert.equal(doc.total, 76500);
  assert.equal(doc.totalLignes, 76500);
});

test("ticket de caisse sans en-tête de colonnes", () => {
  const doc = analyserDocument([
    t("BOUTIQUE KEUR FATOU", 100, 10),
    t("Ticket 000452  29/12/2026", 60, 40),
    t("Savon Madar x2", 10, 90), t("1 000", 300, 90),
    t("Lait en poudre 400g", 10, 120), t("2 750", 300, 120),
    t("TOTAL", 10, 170), t("3 750", 300, 170),
    t("Merci de votre visite", 60, 210),
  ]);
  assert.equal(doc.fournisseur, "BOUTIQUE KEUR FATOU");
  assert.equal(doc.date, "2026-12-29");
  assert.equal(doc.lignes.length, 2);
  assert.deepEqual([doc.lignes[0].designation, doc.lignes[0].quantite, doc.lignes[0].cout_unitaire], ["Savon Madar", 2, 500]);
  assert.equal(doc.total, 3750);
});

test("rapprochement avec le catalogue", () => {
  const produits = [
    { id: "riz", nom: "Riz parfumé 25 kg", reference: "R25", code_barres: null },
    { id: "huile", nom: "Huile Dinor 5 litres", reference: null, code_barres: "6111111111111" },
    { id: "sucre", nom: "Sucre en poudre 1 kg", reference: null, code_barres: null, references_fournisseur: ["SP-1"] },
    { id: "savon", nom: "Savon de Marseille", reference: null, code_barres: null },
  ];
  assert.deepEqual(rapprocherProduit({ designation: "x", code: "6111111111111" }, produits), { produit_id: "huile", score: 1, par: "code_barres" });
  assert.deepEqual(rapprocherProduit({ designation: "x", code: "sp-1" }, produits), { produit_id: "sucre", score: 1, par: "reference" });
  assert.equal(rapprocherProduit({ designation: "RIZ PARFUME 25KG", code: null }, produits)?.produit_id, "riz");
  assert.equal(rapprocherProduit({ designation: "Huile Dinor 5L", code: null }, produits)?.produit_id, "huile");
  assert.equal(rapprocherProduit({ designation: "Sucre 1kg", code: null }, produits)?.produit_id, "sucre");
  assert.equal(rapprocherProduit({ designation: "Lait Vitalait", code: null }, produits), null);
  assert.ok(ressemblance("Savon Madar", "Savon de Marseille") < ressemblance("Savon Marseille", "Savon de Marseille"));
});
