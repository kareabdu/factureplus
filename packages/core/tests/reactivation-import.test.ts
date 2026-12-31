// Import d'un produit désactivé : retrouvé et réactivé. Lancer : pnpm test:core
import assert from "node:assert/strict";
import { test } from "node:test";

import { analyserImportProduits, lignesAEnvoyer } from "../src/produits-tableur.ts";

const existants = [
  { id: "p1", nom: "Riz 25 kg", reference: "RIZ-25", code_barres: "611", actif: false },
  { id: "p2", nom: "Huile", reference: null, code_barres: null, actif: false },
  { id: "p3", nom: "Savon", reference: null, code_barres: null, actif: true },
  { id: "p4", nom: "Savon", reference: null, code_barres: null, actif: false },
];

test("produit désactivé retrouvé par référence, code-barres ou nom : réactivé", () => {
  const a = analyserImportProduits([
    ["Nom", "Référence", "Code-barres", "Prix de vente"],
    ["Riz parfumé", "RIZ-25", null, 18000],
    ["Riz", null, "611", null],
    ["huile ", null, null, 1500],
  ], existants);
  assert.equal(a.erreur, null);
  assert.deepEqual(a.lignes.map((l) => [l.action, l.produitId, l.reactivation, l.erreurs.length]),
    [["mise_a_jour", "p1", true, 0], ["mise_a_jour", "p1", true, 1], ["mise_a_jour", "p2", true, 0]]);
  assert.equal(lignesAEnvoyer(a)[0].actif, true);
});

test("colonne Actif = Non : le produit reste désactivé", () => {
  const a = analyserImportProduits([["Nom", "Actif"], ["Huile", "Non"]], existants);
  assert.deepEqual(a.lignes.map((l) => [l.produitId, l.reactivation, l.valeurs.actif]), [["p2", undefined, false]]);
});

test("même nom actif et désactivé : le produit actif est mis à jour", () => {
  const a = analyserImportProduits([["Nom", "Prix de vente"], ["Savon", 300]], existants);
  assert.deepEqual(a.lignes.map((l) => [l.produitId, l.reactivation, l.erreurs.length]), [["p3", undefined, 0]]);
  assert.equal(a.lignes[0].valeurs.actif, undefined);
});

test("produit actif : rien ne change", () => {
  const a = analyserImportProduits([["Nom", "Référence"], ["Riz", "RIZ-25"]],
    [{ id: "p1", nom: "Riz 25 kg", reference: "RIZ-25", code_barres: "611", actif: true }]);
  assert.deepEqual(a.lignes.map((l) => [l.produitId, l.reactivation, l.valeurs.actif]), [["p1", undefined, undefined]]);
});
