// Tests de la trésorerie : comptes (caisse, Wave, Orange Money, banque), soldes, opérations, clôture de caisse.
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
const B = await creerUser("bakary@exemple.sn");
const eA = (await en(A, "select public.creer_equipe('Diop Commerce') as id"))[0].id;
await en(B, "select public.creer_equipe('Bakary Shop')");
const riz = (await en(A, `select public.creer_produit($1, '{"nom":"Riz","prix_vente":15000}', 20) as id`, [eA]))[0].id;

const comptes = Object.fromEntries((await en(A, "select type, id from public.comptes_tresorerie where equipe_id=$1", [eA])).map((c) => [c.type, c.id]));
const solde = async (id) => Number((await en(A, "select solde from public.soldes_tresorerie($1) where compte_id=$2", [eA, id]))[0].solde);
const facture = async (q) => {
  const f = (await en(A, "select public.enregistrer_document($1,'facture',null,'{\"client_nom\":\"Moussa\"}',$2) as id",
    [eA, JSON.stringify([{ produit_id: riz, designation: "Riz", prix_unitaire: 15000, quantite: q }])]))[0].id;
  await en(A, "select public.valider_document($1)", [f]);
  return f;
};

console.log("Comptes par défaut");
await vrai("Caisse, Wave, Orange Money, Banque créés avec l'équipe", async () =>
  ["especes", "wave", "orange_money", "banque"].every((t) => comptes[t]));
await vrai("B ne voit pas les comptes de A", async () =>
  (await en(B, "select 1 from public.comptes_tresorerie where equipe_id=$1", [eA])).length === 0);
await echoue("B ne lit pas les soldes de A", () => en(B, "select * from public.soldes_tresorerie($1)", [eA]), "Accès refusé");

console.log("Encaissements");
const f1 = await facture(2);
await en(A, "select public.enregistrer_reglement($1, 20000, 'especes')", [f1]);
await en(A, "select public.enregistrer_reglement($1, 10000, 'wave')", [f1]);
await vrai("espèces → Caisse, Wave → Wave", async () => (await solde(comptes.especes)) === 20000 && (await solde(comptes.wave)) === 10000);
const f2 = await facture(1);
await en(A, "select public.enregistrer_reglement($1, 15000, 'credit')", [f2]);
await vrai("crédit : aucun compte de trésorerie", async () =>
  (await en(A, "select compte_id from public.reglements where document_id=$1", [f2]))[0].compte_id === null);
const f3 = await facture(1);
await en(A, "select public.enregistrer_reglement($1, 15000, 'especes', current_date, null, $2)", [f3, comptes.banque]);
await vrai("compte choisi à l'encaissement (remplace celui du mode)", async () => (await solde(comptes.banque)) === 15000);
await en(A, "select public.annuler_document($1)", [f3]);
await vrai("facture annulée : son encaissement sort du solde", async () => (await solde(comptes.banque)) === 0);

console.log("Dépenses et achats");
await en(A, "insert into public.depenses (equipe_id, commercant, montant, moyen_paiement) values ($1, 'Loyer', 5000, 'orange_money')", [eA]);
await vrai("dépense Orange Money : −5 000", async () => (await solde(comptes.orange_money)) === -5000);
const ach = (await en(A, "select public.enregistrer_achat($1,null,$2,$3) as id", [eA,
  JSON.stringify({ fournisseur_nom: "Grossiste", mode_paiement: "virement", montant_paye: 30000 }),
  JSON.stringify([{ produit_id: riz, quantite: 3, cout_unitaire: 10000 }])]))[0].id;
await vrai("achat en brouillon : pas encore payé", async () => (await solde(comptes.banque)) === 0);
await en(A, "select public.receptionner_achat($1)", [ach]);
await vrai("achat réceptionné payé par virement : Banque −30 000", async () => (await solde(comptes.banque)) === -30000);

console.log("Opérations");
await en(A, "select public.operation_tresorerie($1, 'apport', 50000, 'Fonds de caisse')", [comptes.especes]);
await en(A, "select public.operation_tresorerie($1, 'retrait', 8000, 'Retrait du gérant')", [comptes.especes]);
await vrai("apport +50 000, retrait −8 000 : Caisse 62 000", async () => (await solde(comptes.especes)) === 62000);
await en(A, "select public.transfert_tresorerie($1, $2, 12000)", [comptes.especes, comptes.banque]);
await vrai("transfert Caisse → Banque : 50 000 / −18 000", async () =>
  (await solde(comptes.especes)) === 50000 && (await solde(comptes.banque)) === -18000);
await echoue("retrait d'un montant négatif refusé",
  () => en(A, "select public.operation_tresorerie($1, 'retrait', -5)", [comptes.especes]), "Montant invalide");
await echoue("B n'opère pas sur la caisse de A",
  () => en(B, "select public.operation_tresorerie($1, 'apport', 1000)", [comptes.especes]), "Accès refusé");

console.log("Clôture de caisse");
await vrai("écart compté − attendu = −500, solde = montant compté", async () => {
  const ecart = Number((await en(A, "select public.cloturer_caisse($1, 49500) as e", [comptes.especes]))[0].e);
  return ecart === -500 && (await solde(comptes.especes)) === 49500;
});
await vrai("clôture juste : écart 0, historisée", async () => {
  const ecart = Number((await en(A, "select public.cloturer_caisse($1, 49500) as e", [comptes.especes]))[0].e);
  const n = (await en(A, "select count(*)::int as n from public.operations_tresorerie where compte_id=$1 and type='cloture'", [comptes.especes]))[0].n;
  return ecart === 0 && n === 2;
});

console.log("Mouvements");
await vrai("mouvements de la caisse : encaissement, apport, retrait, transfert, clôture", async () => {
  const m = await en(A, "select origine from public.mouvements_tresorerie($1, $2)", [eA, comptes.especes]);
  const o = new Set(m.map((x) => x.origine));
  return ["encaissement", "apport", "retrait", "transfert", "cloture"].every((x) => o.has(x)) && m.length === 5;
});
await vrai("filtre par période", async () =>
  (await en(A, "select 1 from public.mouvements_tresorerie($1, null, current_date + 1, null)", [eA])).length === 0);

console.log("Comptes");
const coffre = (await en(A, "insert into public.comptes_tresorerie (equipe_id, nom, type, solde_initial) values ($1, 'Coffre', 'especes', 100000) returning id", [eA]))[0].id;
await vrai("nouveau compte avec solde initial", async () => (await solde(coffre)) === 100000);
await echoue("compte de A refusé pour une dépense de B", async () => {
  const eB = (await en(B, "select equipe_id from public.membres_equipe limit 1"))[0].equipe_id;
  await en(B, "insert into public.depenses (equipe_id, commercant, montant, compte_id) values ($1, 'Test', 100, $2)", [eB, coffre]);
});

console.log("Suppression de compte");
await vrai("compte de trésorerie lié à un emplacement : suppression du compte utilisateur possible", async () => {
  const empl = (await en(A, "insert into public.emplacements (equipe_id, nom, type) values ($1, 'Dépôt', 'depot') returning id", [eA]))[0].id;
  await en(A, "update public.comptes_tresorerie set emplacement_id=$1 where id=$2", [empl, coffre]);
  await en(A, "select public.supprimer_mon_compte()");
  return true;
});

process.exit(bilan() ? 1 : 0);
