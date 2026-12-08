// Tests : nombre d'emplacements selon la formule, accès d'un employé à certains emplacements.
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const P = await creerUser("patron@exemple.sn", "Awa");
const V = await creerUser("vendeur@exemple.sn", "Modou");
const e = (await en(P, "select public.creer_equipe('Boutique Awa') as id"))[0].id;
const principal = (await en(P, "select id from public.emplacements where equipe_id=$1 and principal", [e]))[0].id;
const nouvelEmplacement = (nom) => en(P, "insert into public.emplacements (equipe_id, nom, type) values ($1, $2, 'depot') returning id", [e, nom]);
const abonner = (formule) => en(null, `update public.profils set essai_fin = now() - interval '1 day', abonnement_statut='actif',
  abonnement_plan='mensuel', abonnement_fin=current_date + 20, abonnement_formule=$2 where id=$1`, [P.id, formule]);

console.log("Barème des emplacements");
const depot = (await nouvelEmplacement("Dépôt"))[0].id;
await vrai("essai : emplacements sans limite", async () => { await nouvelEmplacement("Annexe"); return true; });
await abonner("solo");
await echoue("Solo : pas de nouvel emplacement au-delà d'un", () => nouvelEmplacement("Garage"), "permet 1 emplacement");
await vrai("Solo : les emplacements existants restent utilisables", async () =>
  (await en(P, "select count(*)::int as n from public.emplacements where equipe_id=$1 and actif", [e]))[0].n === 3);
await abonner("equipe");
await echoue("Équipe : 3 emplacements au plus", () => nouvelEmplacement("Garage"), "permet 3 emplacement");
await vrai("désactiver puis réactiver dans la limite", async () => {
  const annexe = (await en(P, "select id from public.emplacements where equipe_id=$1 and nom='Annexe'", [e]))[0].id;
  await en(P, "update public.emplacements set actif=false where id=$1", [annexe]);
  await en(P, "update public.emplacements set actif=true where id=$1", [annexe]);
  return true;
});
await abonner("pro");
await vrai("Pro : illimité", async () => { await nouvelEmplacement("Garage"); await nouvelEmplacement("Kiosque"); return true; });

console.log("Accès d'un employé");
const inv = (await en(P, "select public.inviter_membre($1, 'vendeur@exemple.sn') as id", [e]))[0].id;
await en(V, "select public.accepter_invitation($1)", [inv]);
const membre = (await en(P, "select membre_id from public.membres_de_equipe($1) where user_id=$2", [e, V.id]))[0].membre_id;
const riz = (await en(P, `select public.creer_produit($1, '{"nom":"Riz","prix_vente":15000}', 10) as id`, [e]))[0].id;
await en(P, "select public.mouvementer_stock($1, 'entree', 6, null, null, $2)", [riz, depot]);
const lignes = JSON.stringify([{ produit_id: riz, designation: "Riz", prix_unitaire: 15000, quantite: 1 }]);

await vrai("sans restriction : vend dans le principal et voit tout le stock", async () => {
  await en(V, "select public.vente_comptoir($1, $2)", [e, lignes]);
  return (await en(V, "select 1 from public.stocks_emplacement where produit_id=$1", [riz])).length === 2;
});
await echoue("seul le propriétaire limite les emplacements", () =>
  en(V, "select public.definir_emplacements_membre($1, $2)", [membre, [depot]]), "Réservé au propriétaire");
await en(P, "select public.definir_emplacements_membre($1, $2)", [membre, [depot]]);
await vrai("emplacements autorisés visibles dans ses équipes", async () =>
  JSON.stringify((await en(V, "select emplacements from public.mes_equipes()"))[0].emplacements) === JSON.stringify([depot]));
await echoue("limité au dépôt : ne vend plus depuis le principal", () => en(V, "select public.vente_comptoir($1, $2)", [e, lignes]), "pas accès");
await vrai("vend depuis le dépôt", async () => {
  await en(V, "select public.vente_comptoir($1, $2, 'especes', null, null, $3)", [e, lignes, depot]);
  return true;
});
await vrai("ne voit que le stock et les mouvements du dépôt", async () => {
  const s = await en(V, "select emplacement_id from public.stocks_emplacement where produit_id=$1", [riz]);
  const m = await en(V, "select distinct emplacement_id from public.mouvements_stock where produit_id=$1", [riz]);
  return s.length === 1 && s[0].emplacement_id === depot && m.every((x) => x.emplacement_id === depot);
});
await vrai("le propriétaire voit tout", async () =>
  (await en(P, "select 1 from public.stocks_emplacement where produit_id=$1", [riz])).length === 2);
await vrai("liste vide : accès rétabli à tous", async () => {
  await en(P, "select public.definir_emplacements_membre($1, $2)", [membre, []]);
  await en(V, "select public.vente_comptoir($1, $2)", [e, lignes]);
  return (await en(P, "select emplacements from public.membres_de_equipe($1) where user_id=$2", [e, V.id]))[0].emplacements === null;
});
await echoue("emplacement d'une autre équipe refusé", async () => {
  const X = await creerUser("x@exemple.sn");
  const eX = (await en(X, "select public.creer_equipe('Autre boutique') as id"))[0].id;
  const autre = (await en(X, "select id from public.emplacements where equipe_id=$1", [eX]))[0].id;
  await en(P, "select public.definir_emplacements_membre($1, $2)", [membre, [autre]]);
}, "Emplacement introuvable");
void principal;

process.exit(bilan() ? 1 : 0);
