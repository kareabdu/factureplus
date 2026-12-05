// Tests de la vente au comptoir : facture créée, validée et encaissée en une transaction.
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
const B = await creerUser("bakary@exemple.sn");
const eA = (await en(A, "select public.creer_equipe('Diop Commerce') as id"))[0].id;
await en(B, "select public.creer_equipe('Bakary Shop')");
const riz = (await en(A, `select public.creer_produit($1, '{"nom":"Riz","prix_vente":15000}', 20) as id`, [eA]))[0].id;
const huile = (await en(A, `select public.creer_produit($1, '{"nom":"Huile","prix_vente":2500}', 10) as id`, [eA]))[0].id;
const comptes = Object.fromEntries((await en(A, "select type, id from public.comptes_tresorerie where equipe_id=$1", [eA])).map((c) => [c.type, c.id]));

const lignes = (...l) => JSON.stringify(l.map(([produit_id, designation, prix_unitaire, quantite]) =>
  ({ produit_id, designation, prix_unitaire, quantite })));
const vendre = async (u, args) => (await en(u,
  "select public.vente_comptoir($1, $2, $3, $4, $5, $6, $7, $8) as r",
  [args.equipe ?? eA, args.lignes, args.mode ?? "especes", args.montant ?? null, args.compte ?? null,
    args.emplacement ?? null, null, args.client ?? null]))[0].r;
const quantite = async (p) => Number((await en(A, "select quantite from public.produits where id=$1", [p]))[0].quantite);
const solde = async (id) => Number((await en(A, "select solde from public.soldes_tresorerie($1) where compte_id=$2", [eA, id]))[0].solde);

console.log("Vente payée comptant");
const v1 = await vendre(A, { lignes: lignes([riz, "Riz", 15000, 2], [huile, "Huile", 2500, 3]) });
await vrai("facture numérotée, total 37 500, entièrement encaissée", async () =>
  v1.numero && Number(v1.total) === 37500 && Number(v1.encaisse) === 37500);
await vrai("statut payé, client de passage", async () => {
  const d = (await en(A, "select statut, client_nom from public.documents where id=$1", [v1.id]))[0];
  return d.statut === "paye" && d.client_nom === "Client de passage";
});
await vrai("stock déduit : riz 18, huile 7", async () => (await quantite(riz)) === 18 && (await quantite(huile)) === 7);
await vrai("encaissement en caisse", async () => (await solde(comptes.especes)) === 37500);

console.log("Montant reçu, crédit, compte choisi");
const v2 = await vendre(A, { lignes: lignes([riz, "Riz", 15000, 1]), montant: 20000, mode: "wave" });
await vrai("montant reçu supérieur au total : encaissé plafonné au total", async () =>
  Number(v2.encaisse) === 15000 && (await solde(comptes.wave)) === 15000);
const v3 = await vendre(A, { lignes: lignes([riz, "Riz", 15000, 1]), montant: 5000, client: "Moussa" });
await vrai("acompte : facture émise, reste 10 000", async () => {
  const d = (await en(A, "select statut, montant_paye, client_nom from public.documents where id=$1", [v3.id]))[0];
  return d.statut === "emis" && Number(d.montant_paye) === 5000 && d.client_nom === "Moussa";
});
const v4 = await vendre(A, { lignes: lignes([riz, "Riz", 15000, 1]), mode: "credit" });
await vrai("vente à crédit : aucun règlement", async () =>
  Number(v4.encaisse) === 0 && (await en(A, "select 1 from public.reglements where document_id=$1", [v4.id])).length === 0);
const v5 = await vendre(A, { lignes: lignes([null, "Sachet", 100, 2]), compte: comptes.banque });
await vrai("article libre, compte choisi : Banque +200", async () => (await solde(comptes.banque)) === 200);

console.log("Emplacement");
const depot = (await en(A, "insert into public.emplacements (equipe_id, nom, type) values ($1, 'Dépôt', 'depot') returning id", [eA]))[0].id;
await en(A, "select public.mouvementer_stock($1, 'entree', 5, null, null, $2)", [riz, depot]);
await vendre(A, { lignes: lignes([riz, "Riz", 15000, 2]), emplacement: depot });
await vrai("stock déduit dans l'emplacement choisi", async () =>
  Number((await en(A, "select quantite from public.stocks_emplacement where produit_id=$1 and emplacement_id=$2", [riz, depot]))[0].quantite) === 3);

console.log("Refus");
await echoue("panier vide", () => vendre(A, { lignes: "[]" }), "Le panier est vide");
await echoue("B ne vend pas pour A", () => vendre(B, { lignes: lignes([riz, "Riz", 15000, 1]) }), "Accès refusé");
await vrai("stock négatif interdit : rien n'est créé", async () => {
  await en(A, "update public.parametres set autoriser_stock_negatif=false where equipe_id=$1", [eA]);
  const avant = (await en(A, "select count(*)::int as n from public.documents where equipe_id=$1", [eA]))[0].n;
  let refuse = false;
  try { await vendre(A, { lignes: lignes([huile, "Huile", 2500, 50]) }); } catch { refuse = true; }
  const apres = (await en(A, "select count(*)::int as n from public.documents where equipe_id=$1", [eA]))[0].n;
  return refuse && avant === apres && (await quantite(huile)) === 7;
});

process.exit(bilan() ? 1 : 0);
