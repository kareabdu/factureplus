// Tests : recréer un produit désactivé (son code-barres et sa référence passent au nouveau produit,
// l'ancien garde son historique). Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
const B = await creerUser("bakary@exemple.sn");
const eA = (await en(A, "select public.creer_equipe('Diop Commerce') as id"))[0].id;
const eB = (await en(B, "select public.creer_equipe('Bakary Shop') as id"))[0].id;

const creer = async (produit, stock = 0, u = A, equipe = eA) =>
  (await en(u, "select public.creer_produit($1, $2, $3) as id", [equipe, JSON.stringify(produit), stock]))[0].id;
const charger = async (id) => (await en(null, "select * from public.produits where id=$1", [id]))[0];
const desactiver = (id) => en(A, "update public.produits set actif=false where id=$1", [id]);
const mouvements = (id) => en(null, "select type, motif from public.mouvements_stock where produit_id=$1 order by id", [id]);
const vendre = (produit) => en(A,
  "select public.vente_comptoir($1, $2, 'especes', null, null, null, null, null) as r",
  [eA, JSON.stringify([{ produit_id: produit, designation: "Riz", prix_unitaire: 17500, quantite: 2 }])]);

console.log("Produit vendu puis désactivé, recréé avec le même code-barres et la même référence");
const ancien = await creer({ nom: "Riz 25 kg", reference: "RIZ-25", code_barres: "6111", prix_vente: 17500 }, 10);
const vente = (await vendre(ancien))[0].r;
await desactiver(ancien);
const nouveau = await creer({ nom: "Riz parfumé 25 kg", reference: "RIZ-25", code_barres: "6111", prix_vente: 18000 }, 5);
await vrai("nouvelle fiche, active, avec le code-barres et la référence", async () => {
  const p = await charger(nouveau);
  return nouveau !== ancien && p.actif && p.code_barres === "6111" && p.reference === "RIZ-25"
    && Number(p.prix_vente) === 18000 && p.nom === "Riz parfumé 25 kg";
});
await vrai("nouvelle fiche sans historique : seulement son stock initial", async () => {
  const m = await mouvements(nouveau);
  return Number((await charger(nouveau)).quantite) === 5 && m.length === 1 && m[0].motif === "Stock initial";
});
await vrai("ancienne fiche : désactivée, sans code, historique et stock gardés", async () => {
  const p = await charger(ancien);
  return p.actif === false && p.code_barres === null && p.reference === null && p.nom === "Riz 25 kg"
    && Number(p.quantite) === 8 && (await mouvements(ancien)).length === 2;
});
await vrai("l'ancienne facture reste liée à l'ancienne fiche", async () => {
  const l = await en(null, "select produit_id from public.document_lignes where document_id=$1", [vente.id]);
  return l.length === 1 && l[0].produit_id === ancien;
});
await vrai("le scan du code-barres trouve la nouvelle fiche", async () =>
  (await en(null, "select id from public.produits where equipe_id=$1 and code_barres='6111'", [eA]))[0].id === nouveau);

console.log("Autres cas");
const huile = await creer({ nom: "Huile", code_barres: "7001", reference: "HUI-1" });
await desactiver(huile);
await vrai("seul le code ressaisi est repris", async () => {
  await creer({ nom: "Huile 1 L", code_barres: "7001" });
  const p = await charger(huile);
  return p.code_barres === null && p.reference === "HUI-1";
});
await echoue("code-barres d'un produit actif : toujours refusé", () => creer({ nom: "Autre", code_barres: "6111" }),
  "duplicate key");
await vrai("refus : rien n'a changé", async () => (await charger(nouveau)).code_barres === "6111");
const savon = await creer({ nom: "Savon" });
await desactiver(savon);
await vrai("même nom sans code : nouvelle fiche, l'ancienne reste désactivée", async () => {
  const id = await creer({ nom: "Savon" });
  return id !== savon && (await charger(savon)).actif === false && (await charger(id)).actif;
});
await vrai("autre équipe : ses produits désactivés ne sont pas touchés", async () => {
  const b = await creer({ nom: "Sucre", code_barres: "8001" }, 0, B, eB);
  await en(B, "update public.produits set actif=false where id=$1", [b]);
  await creer({ nom: "Sucre", code_barres: "8001" });
  return (await charger(b)).code_barres === "8001";
});
await vrai("ligne à créer d'un import : code repris aussi", async () => {
  const cafe = await creer({ nom: "Café", code_barres: "9001" });
  await desactiver(cafe);
  const r = (await en(A, "select public.importer_produits($1, $2) as b",
    [eA, JSON.stringify([{ numero: 2, produit_id: null, nom: "Café moulu", code_barres: "9001" }])]))[0].b;
  return r.crees === 1 && (await charger(cafe)).code_barres === null;
});

process.exit(bilan() ? 1 : 0);
