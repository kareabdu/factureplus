// Import et produits désactivés : retrouvés seulement par une ligne « Actif = Non ». Lancer : pnpm test:core
import assert from "node:assert/strict";
import { test } from "node:test";

import { analyserImportProduits } from "../src/produits-tableur.ts";

const existants = [
  { id: "p1", nom: "Riz 25 kg", reference: "RIZ-25", code_barres: "611", actif: false },
  { id: "p2", nom: "Huile", reference: null, code_barres: null, actif: false },
  { id: "p3", nom: "Savon", reference: null, code_barres: null, actif: true },
  { id: "p4", nom: "Savon", reference: null, code_barres: null, actif: false },
];
const resume = (a: ReturnType<typeof analyserImportProduits>) =>
  a.lignes.map((l) => [l.action, l.produitId, l.erreurs.length]);

test("ligne qui reprend un produit désactivé : nouveau produit (code-barres et référence repris)", () => {
  const a = analyserImportProduits([
    ["Nom", "Référence", "Code-barres"],
    ["Riz parfumé", "RIZ-25", null],
    ["Riz", null, "611"],
    ["Huile", null, null],
  ], existants);
  assert.equal(a.erreur, null);
  assert.deepEqual(resume(a), [["creation", null, 0], ["creation", null, 0], ["creation", null, 0]]);
});

test("ligne « Actif = Non » (réimport d'un export) : le produit désactivé est mis à jour", () => {
  const a = analyserImportProduits([["Nom", "Référence", "Actif"], ["Riz", "RIZ-25", "Non"], ["Huile", null, "Non"]], existants);
  assert.deepEqual(resume(a), [["mise_a_jour", "p1", 0], ["mise_a_jour", "p2", 0]]);
});

test("même nom actif et désactivé : le produit actif est mis à jour", () => {
  const a = analyserImportProduits([["Nom", "Prix de vente"], ["Savon", 300]], existants);
  assert.deepEqual(resume(a), [["mise_a_jour", "p3", 0]]);
});

test("produit actif : retrouvé comme avant", () => {
  const a = analyserImportProduits([["Nom", "Code-barres"], ["Riz", "611"]],
    [{ id: "p1", nom: "Riz 25 kg", reference: "RIZ-25", code_barres: "611", actif: true }]);
  assert.deepEqual(resume(a), [["mise_a_jour", "p1", 0]]);
});
