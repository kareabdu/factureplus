// Tests des notifications push de paiement d'abonnement aux administrateurs de la plateforme.
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
const C = await creerUser("admin@exemple.sn");
const eA = (await en(A, "select public.creer_equipe('Diop Commerce') as id"))[0].id;
await en(C, "select public.creer_equipe('Plateforme')");
await en(null, "insert into public.administrateurs_plateforme (utilisateur_id) values ($1)", [C.id]);
const jetonA = "ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]";
const jetonC = "ExponentPushToken[cccccccccccccccccccccc]";

const file = () => en(null, "select type, titre, corps, paiement_id from public.notifications_push where type='paiement' order by id");
const paiement = async (formule = "equipe", moyen = "wave", montant = 4900) =>
  (await en(null, `insert into public.paiements_abonnement (utilisateur_id, plan, formule, montant, moyen)
                   values ($1, 'mensuel', $2, $3, $4) returning id`, [A.id, formule, montant, moyen]))[0].id;
const confirmer = (id, montant = 4900) =>
  en(null, "select public.activer_paiement_abonnement($1, $2, 'TX-1')", [id, montant]);

console.log("Paiements d'abonnement → administrateurs");
await vrai("aucun appareil d'administrateur : rien dans la file", async () => {
  await confirmer(await paiement());
  return (await file()).length === 0;
});
await en(A, "select public.enregistrer_appareil_push($1, 'ios')", [jetonA]);
await en(C, "select public.enregistrer_appareil_push($1, 'ios')", [jetonC]);
const p1 = await paiement("pro", "orange_maxit", 9900);
await vrai("paiement en attente : pas de notification", async () => (await file()).length === 0);
await vrai("paiement confirmé : une notification avec montant, boutique, formule et moyen", async () => {
  await confirmer(p1, 9900);
  const f = await file();
  return f.length === 1 && f[0].paiement_id === p1 && f[0].titre === "Paiement reçu : 9 900 FCFA"
    && f[0].corps === "Diop Commerce · Pro mensuel · Max It";
});
await vrai("confirmation répétée : pas de doublon", async () => {
  await confirmer(p1, 9900);
  await en(null, "update public.paiements_abonnement set statut='paye' where id=$1", [p1]);
  return (await file()).length === 1;
});
await vrai("paiement manuel de l'administrateur : pas de notification", async () => {
  await en(C, "select public.admin_definir_abonnement($1, 'annuel', current_date + 365, 49000, 'equipe')", [A.id]);
  return (await file()).length === 1;
});
await vrai("réservation : jeton de l'administrateur seulement", async () => {
  const r = (await en(null, "select * from public.reserver_notifications_push(10)")).filter((x) => x.type === "paiement");
  return r.length === 1 && r[0].paiement_id === p1 && r[0].jetons.length === 1 && r[0].jetons[0] === jetonC;
});

console.log("Stock (inchangé)");
await vrai("alerte de stock : type stock, envoyée à l'équipe", async () => {
  await en(A, `select public.creer_produit($1, '{"nom":"Sel","seuil_alerte":5}', 3)`, [eA]);
  const r = await en(null, "select * from public.reserver_notifications_push(10)");
  return r.length === 1 && r[0].type === "stock" && r[0].jetons.length === 1 && r[0].jetons[0] === jetonA;
});

process.exit(bilan() ? 1 : 0);
