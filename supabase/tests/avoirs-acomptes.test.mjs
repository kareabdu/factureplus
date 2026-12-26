// Tests des avoirs (notes de crédit sur une facture) et des acomptes clients (avances avant la facture).
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
const V = await creerUser("vendeur@exemple.sn");
const B = await creerUser("bakary@exemple.sn");
const eA = (await en(A, "select public.creer_equipe('Diop Commerce') as id"))[0].id;
await en(B, "select public.creer_equipe('Bakary Shop')");
const inv = (await en(A, "select public.inviter_membre($1, 'vendeur@exemple.sn', 'membre') as id", [eA]))[0].id;
await en(V, "select public.accepter_invitation($1)", [inv]);

const riz = (await en(A, `select public.creer_produit($1, '{"nom":"Riz","prix_vente":10000}', 20) as id`, [eA]))[0].id;
const moussa = (await en(A, "insert into public.clients (equipe_id, nom) values ($1,'Moussa') returning id", [eA]))[0].id;
const fatou = (await en(A, "insert into public.clients (equipe_id, nom) values ($1,'Fatou') returning id", [eA]))[0].id;
const caisse = (await en(A, "select id from public.comptes_tresorerie where equipe_id=$1 and type='especes'", [eA]))[0].id;

const stock = async () => Number((await en(null, "select quantite from public.produits where id=$1", [riz]))[0].quantite);
const doc = async (id) => (await en(null, "select statut, total, montant_paye, numero from public.documents where id=$1", [id]))[0];
const solde = async () => Number((await en(A, "select solde from public.soldes_tresorerie($1) where compte_id=$2", [eA, caisse]))[0].solde);
const ligne = (quantite) => ({ produit_id: riz, designation: "Riz", prix_unitaire: 10000, quantite, taxable: true });
async function facture(client, quantite) {
  const id = (await en(A, "select public.enregistrer_document($1,'facture',null,$2,$3) as id",
    [eA, JSON.stringify({ client_id: client }), JSON.stringify([ligne(quantite)])]))[0].id;
  await en(A, "select public.valider_document($1)", [id]);
  return id;
}
const credits = (client) => en(A, "select * from public.credits_client($1) order by type, numero", [client]);

console.log("Avoir sur une facture non payée");
const f1 = await facture(moussa, 5); // 50 000, stock 20 → 15
await echoue("le vendeur ne crée pas d'avoir", () => en(V, "select public.creer_avoir($1)", [f1]), "Réservé au gérant");
await echoue("pas d'avoir sur une proforma", async () => {
  const p = (await en(A, "select public.enregistrer_document($1,'proforma',null,'{\"client_nom\":\"X\"}',$2) as id", [eA, JSON.stringify([ligne(1)])]))[0].id;
  await en(A, "select public.creer_avoir($1)", [p]);
}, "facture validée");
const av1 = (await en(A, "select public.creer_avoir($1) as id", [f1]))[0].id;
await vrai("brouillon : lignes et client de la facture, rien sur le stock", async () => {
  const d = (await en(A, "select type, client_id, source_id, total from public.documents where id=$1", [av1]))[0];
  return d.type === "avoir" && d.client_id === moussa && d.source_id === f1 && Number(d.total) === 50000 && (await stock()) === 15;
});
await vrai("quantité retournée modifiée : 2 sacs", async () => {
  await en(A, "select public.enregistrer_document($1,'avoir',$2,$3,$4)", [eA, av1, JSON.stringify({ client_id: moussa }), JSON.stringify([ligne(2)])]);
  return Number((await doc(av1)).total) === 20000;
});
await echoue("un avoir ne se crée pas sans facture", () =>
  en(A, "select public.enregistrer_document($1,'avoir',null,'{}','[]')", [eA]), "depuis une facture");
await vrai("validation : numéro AV, 2 sacs rentrés, 20 000 imputés sur la facture", async () => {
  const n = (await en(A, "select public.valider_document($1) as n", [av1]))[0].n;
  const f = await doc(f1);
  const r = await en(A, "select mode, compte_id, reference from public.reglements where document_id=$1", [f1]);
  return /^AV-/.test(n) && (await stock()) === 17 && Number(f.montant_paye) === 20000 && f.statut === "emis"
    && r.length === 1 && r[0].mode === "avoir" && r[0].compte_id === null && r[0].reference === n;
});
await vrai("aucun effet sur la trésorerie", async () => (await solde()) === 0);
await vrai("avoir entièrement imputé : plus de crédit disponible", async () => {
  const c = await credits(moussa);
  return c.length === 1 && Number(c[0].disponible) === 0;
});
await echoue("avoir validé non modifiable", () =>
  en(A, "select public.enregistrer_document($1,'avoir',$2,'{}',$3)", [eA, av1, JSON.stringify([ligne(1)])]), "ne peut plus être modifié");
await echoue("deuxième avoir au-delà du total de la facture refusé", async () => {
  const av = (await en(A, "select public.creer_avoir($1) as id", [f1]))[0].id; // 50 000 > 50 000 − 20 000
  await en(A, "select public.valider_document($1)", [av]);
}, "dépasse le montant encore remboursable");
await echoue("facture avec un avoir validé non annulable", () => en(A, "select public.annuler_document($1)", [f1]), "annulez d'abord l'avoir");
await vrai("annulation de l'avoir : imputation retirée, stock ressorti", async () => {
  await en(A, "select public.annuler_document($1)", [av1]);
  const f = await doc(f1);
  return Number(f.montant_paye) === 0 && f.statut === "emis" && (await stock()) === 15;
});

console.log("Avoir sur une facture payée : crédit du client");
const f2 = await facture(moussa, 3); // 30 000, stock 15 → 12
await en(A, "select public.enregistrer_reglement($1, 30000, 'especes')", [f2]);
const av2 = (await en(A, "select public.creer_avoir($1) as id", [f2]))[0].id;
await en(A, "select public.enregistrer_document($1,'avoir',$2,$3,$4)", [eA, av2,
  JSON.stringify({ client_id: moussa, retour_stock: false }), JSON.stringify([ligne(1)])]);
await en(A, "select public.valider_document($1)", [av2]);
await vrai("sans retour en stock : stock inchangé, 10 000 de crédit disponible", async () => {
  const c = (await credits(moussa)).find((x) => x.id === av2);
  return (await stock()) === 12 && Number(c.disponible) === 10000;
});
const f3 = await facture(moussa, 2); // 20 000
await echoue("crédit d'un autre client refusé", async () => {
  const ff = await facture(fatou, 1);
  await en(A, "select public.imputer_credit($1, 5000, null, $2)", [ff, av2]);
}, "autre client");
await echoue("imputation au-delà du crédit refusée", () => en(A, "select public.imputer_credit($1, 15000, null, $2)", [f3, av2]), "reste de l'avoir");
await vrai("crédit imputé sur une autre facture du client (vendeur autorisé)", async () => {
  await en(V, "select public.imputer_credit($1, 10000, null, $2)", [f3, av2]);
  const c = (await credits(moussa)).find((x) => x.id === av2);
  return Number((await doc(f3)).montant_paye) === 10000 && Number(c.disponible) === 0;
});

console.log("Acomptes");
const ac = (await en(V, "select public.enregistrer_acompte($1,$2,25000,'especes') as id", [eA, moussa]))[0].id;
await vrai("acompte enregistré par le vendeur : numéro AC, encaissé en caisse", async () => {
  const a = (await en(A, "select numero, compte_id from public.acomptes_clients where id=$1", [ac]))[0];
  return /^AC-/.test(a.numero) && a.compte_id === caisse && (await solde()) === 30000 + 25000;
});
await vrai("trésorerie : mouvement « acompte »", async () =>
  (await en(A, "select origine from public.mouvements_tresorerie($1)", [eA])).some((m) => m.origine === "acompte"));
await echoue("mode crédit refusé pour un acompte", () => en(A, "select public.enregistrer_acompte($1,$2,1000,'credit')", [eA, moussa]), "invalide");
await echoue("client d'une autre boutique refusé", () => en(B, "select public.enregistrer_acompte($1,$2,1000,'especes')", [eA, moussa]), "Accès refusé");
await echoue("mode acompte refusé pour un encaissement direct", () =>
  en(A, "select public.enregistrer_reglement($1, 1000, 'acompte')", [f3]), "réservé aux avoirs et acomptes");
await vrai("imputation de 10 000 : facture soldée, trésorerie inchangée", async () => {
  await en(A, "select public.imputer_credit($1, 10000, $2)", [f3, ac]);
  const c = (await credits(moussa)).find((x) => x.id === ac);
  return (await doc(f3)).statut === "paye" && Number(c.disponible) === 15000 && (await solde()) === 55000;
});
await echoue("le vendeur n'annule pas un acompte", () => en(V, "select public.annuler_acompte($1)", [ac]), "Réservé au gérant");
await echoue("acompte imputé non annulable", () => en(A, "select public.annuler_acompte($1)", [ac]), "déjà imputé");
await vrai("facture annulée : l'acompte redevient disponible", async () => {
  const f4 = await facture(moussa, 1);
  await en(A, "select public.imputer_credit($1, 10000, $2)", [f4, ac]);
  const avant = Number((await credits(moussa)).find((x) => x.id === ac).disponible);
  await en(A, "select public.annuler_document($1)", [f4]);
  return avant === 5000 && Number((await credits(moussa)).find((x) => x.id === ac).disponible) === 15000;
});
await vrai("acompte non imputé annulé : sorti de la trésorerie", async () => {
  const a2 = (await en(A, "select public.enregistrer_acompte($1,$2,7000,'especes') as id", [eA, fatou]))[0].id;
  await en(A, "select public.annuler_acompte($1)", [a2]);
  return (await solde()) === 55000;
});

console.log("Tableau de bord");
await vrai("ventes nettes des avoirs, encaissé = trésorerie + acomptes", async () => {
  const r = (await en(A, "select public.resume_tableau_de_bord($1, current_date - 1, current_date + 1) as r", [eA]))[0].r;
  // Factures validées non annulées : 50 000 + 30 000 + 20 000 + 10 000 (Fatou) ; avoir validé : 10 000
  return Number(r.ventes_periode) === 100000 && Number(r.avoirs_periode) === 10000 && Number(r.encaisse_periode) === 55000;
});

process.exit(bilan() ? 1 : 0);
