// Tests : les paiements d'abonnement restent après la suppression du compte.
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
await en(A, "select public.creer_equipe('Boutique Awa')");
const paiement = async () => (await en(null, `insert into public.paiements_abonnement (utilisateur_id, plan, montant, moyen)
  values ($1, 'mensuel', 2900, 'wave') returning id`, [A.id]))[0].id;

console.log("Historique des paiements");
const p1 = await paiement();
await vrai("e-mail du payeur recopié à la création", async () =>
  (await en(null, "select email from public.paiements_abonnement where id=$1", [p1]))[0].email === "awa@exemple.sn");
await en(null, "select public.activer_paiement_abonnement($1, 2900)", [p1]);
const p2 = await paiement();
await en(A, "select public.supprimer_mon_compte()");
await vrai("compte supprimé : paiements conservés, sans utilisateur", async () => {
  const l = await en(null, "select utilisateur_id, email, statut from public.paiements_abonnement order by created_at");
  return l.length === 2 && l.every((x) => x.utilisateur_id === null && x.email === "awa@exemple.sn") && l[0].statut === "paye";
});
await vrai("paiement confirmé après la suppression du compte : marqué payé", async () => {
  const r = (await en(null, "select public.activer_paiement_abonnement($1, 2900) as r", [p2]))[0].r;
  return r === true && (await en(null, "select statut from public.paiements_abonnement where id=$1", [p2]))[0].statut === "paye";
});

process.exit(bilan() ? 1 : 0);
