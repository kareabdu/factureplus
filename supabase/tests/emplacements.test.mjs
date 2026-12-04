// Tests des emplacements (boutiques, dépôts) et des transferts de stock.
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
const B = await creerUser("bakary@exemple.sn");
const eA = (await en(A, "select public.creer_equipe('Diop Commerce') as id"))[0].id;
const eB = (await en(B, "select public.creer_equipe('Bakary Shop') as id"))[0].id;
const riz = (await en(A, `select public.creer_produit($1, '{"nom":"Riz","prix_vente":15000}', 10) as id`, [eA]))[0].id;
const huile = (await en(A, `select public.creer_produit($1, '{"nom":"Huile","prix_vente":2000}', 4) as id`, [eA]))[0].id;

const principal = (await en(A, "select id from public.emplacements where equipe_id=$1 and principal", [eA]))[0]?.id;
const total = async (p) => Number((await en(null, "select quantite from public.produits where id=$1", [p]))[0].quantite);
const ici = async (p, e) => Number((await en(null,
  "select coalesce((select quantite from public.stocks_emplacement where produit_id=$1 and emplacement_id=$2), 0) as q", [p, e]))[0].q);
const coherent = async () => (await en(null, `
  select count(*)::int as n from public.produits p
  where p.quantite <> coalesce((select sum(quantite) from public.stocks_emplacement s where s.produit_id = p.id), 0)`))[0].n === 0;

console.log("Emplacement principal");
await vrai("créé avec l'équipe, unique", async () =>
  !!principal && (await en(A, "select count(*)::int as n from public.emplacements where equipe_id=$1", [eA]))[0].n === 1);
await vrai("stock initial rangé dans le principal", async () => (await ici(riz, principal)) === 10 && (await total(riz)) === 10);
await vrai("mouvement tracé avec l'emplacement", async () =>
  (await en(A, "select emplacement_id, emplacement_apres from public.mouvements_stock where produit_id=$1", [riz]))[0].emplacement_id === principal);
await echoue("le principal ne se désactive pas",
  () => en(A, "update public.emplacements set actif=false where id=$1", [principal]), "principal ne peut pas");
await vrai("le principal ne se supprime pas", async () =>
  (await en(A, "delete from public.emplacements where id=$1 returning 1", [principal])).length === 0);

console.log("Deuxième emplacement et transfert");
const depot = (await en(A, "insert into public.emplacements (equipe_id, nom, type) values ($1, 'Dépôt Thiaroye', 'depot') returning id", [eA]))[0].id;
await vrai("B ne voit pas les emplacements de A", async () =>
  (await en(B, "select 1 from public.emplacements where equipe_id=$1", [eA])).length === 0);
await echoue("B ne crée pas d'emplacement chez A",
  () => en(B, "insert into public.emplacements (equipe_id, nom) values ($1, 'Intrus')", [eA]));
const tr = (await en(A, "select public.transferer_stock($1,$2,$3,$4,'Réassort') as id",
  [eA, principal, depot, JSON.stringify([{ produit_id: riz, quantite: 3 }, { produit_id: riz, quantite: 1 }])]))[0].id;
await vrai("transfert : principal 10 → 6, dépôt 0 → 4, total inchangé", async () =>
  (await ici(riz, principal)) === 6 && (await ici(riz, depot)) === 4 && (await total(riz)) === 10);
await vrai("numéro TR-AAAA-0001, une ligne regroupée", async () => {
  const t = (await en(A, "select numero from public.transferts_stock where id=$1", [tr]))[0];
  const l = await en(A, "select quantite from public.transfert_lignes where transfert_id=$1", [tr]);
  return /^TR-\d{4}-0001$/.test(t.numero) && l.length === 1 && Number(l[0].quantite) === 4;
});
await vrai("deux mouvements liés au transfert", async () =>
  (await en(A, "select count(*)::int as n from public.mouvements_stock where transfert_id=$1", [tr]))[0].n === 2);
await echoue("transfert vers le même emplacement refusé",
  () => en(A, "select public.transferer_stock($1,$2,$2,$3)", [eA, depot, JSON.stringify([{ produit_id: riz, quantite: 1 }])]),
  "deux emplacements différents");
await echoue("B ne transfère pas le stock de A",
  () => en(B, "select public.transferer_stock($1,$2,$3,$4)", [eA, principal, depot, JSON.stringify([{ produit_id: riz, quantite: 1 }])]),
  "Accès refusé");
await echoue("emplacement d'une autre équipe refusé", async () => {
  const pB = (await en(B, "select id from public.emplacements where equipe_id=$1", [eB]))[0].id;
  await en(A, "select public.transferer_stock($1,$2,$3,$4)", [eA, principal, pB, JSON.stringify([{ produit_id: riz, quantite: 1 }])]);
}, "Emplacement introuvable");

console.log("Factures");
const lignes = (q) => JSON.stringify([{ produit_id: riz, designation: "Riz", prix_unitaire: 15000, quantite: q }]);
const f = (await en(A, "select public.enregistrer_document($1,'facture',null,'{\"client_nom\":\"Moussa\"}',$2) as id", [eA, lignes(2)]))[0].id;
await en(A, "select public.choisir_emplacement_document($1,$2)", [f, depot]);
await vrai("brouillon : aucun mouvement", async () => (await ici(riz, depot)) === 4);
await en(A, "select public.valider_document($1)", [f]);
await vrai("facture validée : sortie du dépôt (4 → 2), principal intact", async () =>
  (await ici(riz, depot)) === 2 && (await ici(riz, principal)) === 6 && (await total(riz)) === 8);
await en(A, "select public.choisir_emplacement_document($1,$2)", [f, principal]);
await vrai("changement d'emplacement : réinjecté au dépôt, sorti du principal", async () =>
  (await ici(riz, depot)) === 4 && (await ici(riz, principal)) === 4 && (await total(riz)) === 8);
await vrai("idempotent", async () => {
  await en(A, "select public.choisir_emplacement_document($1,$2)", [f, principal]);
  return (await ici(riz, principal)) === 4;
});
await en(A, "select public.annuler_document($1)", [f]);
await vrai("annulation : réinjecté dans l'emplacement de la facture", async () =>
  (await ici(riz, principal)) === 6 && (await total(riz)) === 10);

console.log("Achats");
const ach = (await en(A, "select public.enregistrer_achat($1,null,$2,$3) as id", [eA,
  JSON.stringify({ fournisseur_nom: "Grossiste", emplacement_id: depot }),
  JSON.stringify([{ produit_id: huile, quantite: 6, cout_unitaire: 1500 }])]))[0].id;
await en(A, "select public.receptionner_achat($1)", [ach]);
await vrai("achat reçu au dépôt", async () => (await ici(huile, depot)) === 6 && (await total(huile)) === 10);
await en(A, "select public.annuler_achat($1)", [ach]);
await vrai("annulation de l'achat : sortie du dépôt", async () => (await ici(huile, depot)) === 0 && (await total(huile)) === 4);

console.log("Inventaire d'un emplacement");
const inv = (await en(A, "select public.creer_inventaire($1,null,$2) as id", [eA, depot]))[0].id;
await vrai("quantité théorique = stock du dépôt", async () =>
  Number((await en(A, "select quantite_theorique from public.inventaire_lignes where inventaire_id=$1 and produit_id=$2", [inv, riz]))[0].quantite_theorique) === 4);
await en(A, "update public.inventaire_lignes set quantite_comptee=3 where inventaire_id=$1 and produit_id=$2", [inv, riz]);
await en(A, "select public.cloturer_inventaire($1)", [inv]);
await vrai("clôture : dépôt ajusté à 3, principal intact", async () =>
  (await ici(riz, depot)) === 3 && (await ici(riz, principal)) === 6 && (await total(riz)) === 9);

console.log("Mouvement manuel et stock négatif");
await en(A, "select public.mouvementer_stock($1,'entree',2,'Réassort',null,$2)", [huile, depot]);
await vrai("entrée manuelle au dépôt", async () => (await ici(huile, depot)) === 2);
await en(A, "update public.parametres set autoriser_stock_negatif=false where equipe_id=$1", [eA]);
await echoue("sortie au-delà du stock de l'emplacement refusée (total suffisant)",
  () => en(A, "select public.mouvementer_stock($1,'sortie',3,null,null,$2)", [huile, depot]), "Dépôt Thiaroye");
await en(A, "update public.parametres set autoriser_stock_negatif=true where equipe_id=$1", [eA]);

console.log("Désactivation et principal");
await echoue("dépôt avec du stock : désactivation refusée",
  () => en(A, "update public.emplacements set actif=false where id=$1", [depot]), "encore du stock");
await en(A, "select public.definir_emplacement_principal($1)", [depot]);
await vrai("nouveau principal unique", async () =>
  (await en(A, "select id from public.emplacements where equipe_id=$1 and principal", [eA])).map((r) => r.id).join() === depot);
await vrai("mouvement sans emplacement : va au nouveau principal", async () => {
  await en(A, "select public.mouvementer_stock($1,'entree',1)", [riz]);
  return (await ici(riz, depot)) === 4;
});

console.log("Cohérence");
await vrai("pour chaque produit, total = somme des emplacements", coherent);

process.exit(bilan() ? 1 : 0);
