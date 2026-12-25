// Tests : un même produit facturé depuis plusieurs emplacements (emplacement par ligne) et date des bons de livraison.
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
const V = await creerUser("vendeur@exemple.sn");
const B = await creerUser("bakary@exemple.sn");
const eA = (await en(A, "select public.creer_equipe('Diop Commerce') as id"))[0].id;
const eB = (await en(B, "select public.creer_equipe('Bakary Shop') as id"))[0].id;
const riz = (await en(A, `select public.creer_produit($1, '{"nom":"Riz","prix_vente":15000}', 10) as id`, [eA]))[0].id;
const principal = (await en(A, "select id from public.emplacements where equipe_id=$1 and principal", [eA]))[0].id;
const depot = (await en(A, "insert into public.emplacements (equipe_id, nom, type) values ($1, 'Dépôt', 'depot') returning id", [eA]))[0].id;
await en(A, "select public.transferer_stock($1,$2,$3,$4)", [eA, principal, depot, JSON.stringify([{ produit_id: riz, quantite: 6 }])]);
// Principal 4, dépôt 6

const ici = async (e) => Number((await en(null,
  "select coalesce((select quantite from public.stocks_emplacement where produit_id=$1 and emplacement_id=$2), 0) as q", [riz, e]))[0].q);
const total = async () => Number((await en(null, "select quantite from public.produits where id=$1", [riz]))[0].quantite);
const ligne = (quantite, emplacement_id = null) =>
  ({ produit_id: riz, designation: "Riz", prix_unitaire: 15000, quantite, taxable: true, emplacement_id });
const enregistrer = (u, id, lignes) => en(u, "select public.enregistrer_document($1,'facture',$2,'{\"client_nom\":\"Moussa\"}',$3) as id",
  [eA, id, JSON.stringify(lignes)]);

console.log("Même produit depuis deux emplacements");
const f = (await enregistrer(A, null, [ligne(3), ligne(5, depot)]))[0].id;
await vrai("brouillon : emplacements des lignes enregistrés, stock intact", async () => {
  const l = await en(A, "select emplacement_id from public.document_lignes where document_id=$1 order by position", [f]);
  return l[0].emplacement_id === null && l[1].emplacement_id === depot && (await total()) === 10;
});
await vrai("validation : 3 du principal, 5 du dépôt", async () => {
  await en(A, "select public.valider_document($1)", [f]);
  return (await ici(principal)) === 1 && (await ici(depot)) === 1 && (await total()) === 2;
});
await vrai("modification : la ligne du dépôt passe à 2 (réinjection de 3 dans le dépôt seulement)", async () => {
  await enregistrer(A, f, [ligne(3), ligne(2, depot)]);
  return (await ici(principal)) === 1 && (await ici(depot)) === 4 && (await total()) === 5;
});
await vrai("ligne déplacée du dépôt vers le principal : « Changement d'emplacement »", async () => {
  await enregistrer(A, f, [ligne(4)]);
  const m = await en(null, "select motif from public.mouvements_stock where document_id=$1 and emplacement_id=$2 and variation > 0", [f, depot]);
  return (await ici(principal)) === 0 && (await ici(depot)) === 6 && m.some((x) => x.motif === "Changement d'emplacement");
});
await vrai("annulation : tout est réinjecté à sa place", async () => {
  await enregistrer(A, f, [ligne(1), ligne(3, depot)]);
  await en(A, "select public.annuler_document($1)", [f]);
  return (await ici(principal)) === 4 && (await ici(depot)) === 6 && (await total()) === 10;
});
await echoue("emplacement d'une autre boutique refusé", async () => {
  const pB = (await en(B, "select id from public.emplacements where equipe_id=$1", [eB]))[0].id;
  await enregistrer(A, null, [ligne(1, pB)]);
}, "Emplacement introuvable");
await vrai("proforma : emplacement des lignes ignoré", async () => {
  const p = (await en(A, "select public.enregistrer_document($1,'proforma',null,'{\"client_nom\":\"Moussa\"}',$2) as id",
    [eA, JSON.stringify([ligne(1, depot)])]))[0].id;
  return (await en(A, "select emplacement_id from public.document_lignes where document_id=$1", [p]))[0].emplacement_id === null;
});

console.log("Vendeur limité à un emplacement");
const inv = (await en(A, "select public.inviter_membre($1, 'vendeur@exemple.sn', 'membre') as id", [eA]))[0].id;
await en(V, "select public.accepter_invitation($1)", [inv]);
await en(null, "update public.membres_equipe set emplacements = array[$2]::uuid[] where equipe_id=$1 and user_id=$3", [eA, principal, V.id]);
await echoue("sortie depuis le dépôt refusée à la validation", async () => {
  const g = (await enregistrer(V, null, [ligne(1, depot)]))[0].id;
  await en(V, "select public.valider_document($1)", [g]);
}, "accès à l'emplacement");

console.log("Date des bons de livraison");
const f2 = (await enregistrer(A, null, [ligne(1), ligne(1, depot)]))[0].id;
await en(A, "select public.valider_document($1)", [f2]);
const bl = (await en(A, "select public.creer_bl($1, 'Modou', '2026-12-20') as id", [f2]))[0].id;
await vrai("BL créé à la date choisie, lignes avec leur emplacement, stock inchangé", async () => {
  const d = (await en(A, "select date::text, statut from public.documents where id=$1", [bl]))[0];
  const l = await en(A, "select emplacement_id from public.document_lignes where document_id=$1 order by position", [bl]);
  return d.date === "2026-12-20" && d.statut !== "brouillon" && l[1].emplacement_id === depot && (await total()) === 8;
});
await vrai("BL sans date : aujourd'hui", async () => {
  const id = (await en(A, "select public.creer_bl($1) as id", [f2]))[0].id;
  return (await en(A, "select date = current_date as ok from public.documents where id=$1", [id]))[0].ok;
});
await vrai("date du BL validé modifiée par le propriétaire", async () => {
  await en(A, "select public.modifier_date_document($1, '2026-12-22')", [bl]);
  return (await en(A, "select date::text from public.documents where id=$1", [bl]))[0].date === "2026-12-22" && (await total()) === 8;
});
await echoue("vendeur : réservé au gérant", () => en(V, "select public.modifier_date_document($1, '2026-12-23')", [bl]), "réservée au gérant");
await echoue("autre boutique refusée", () => en(B, "select public.modifier_date_document($1, '2026-12-23')", [bl]), "Accès refusé");
await echoue("facture refusée", () => en(A, "select public.modifier_date_document($1, '2026-12-23')", [f2]), "bon de livraison");

process.exit(bilan() ? 1 : 0);
