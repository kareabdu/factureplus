// Tests de l'activation manuelle par formule (Solo, Équipe, Pro) depuis l'administration de la plateforme.
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
const C = await creerUser("admin@exemple.sn");
await en(A, "select public.creer_equipe('Diop Commerce')");
await en(null, "insert into public.administrateurs_plateforme (utilisateur_id) values ($1)", [C.id]);

const profil = async () => (await en(null, "select * from public.profils where id=$1", [A.id]))[0];
const fiche = async () => (await en(C, "select * from public.admin_utilisateurs()")).find((u) => u.id === A.id);

console.log("Activation manuelle par formule");
await vrai("la liste des comptes donne la formule (Solo par défaut)", async () => (await fiche()).abonnement_formule === "solo");
await vrai("formule Équipe mensuelle encaissée : formule et paiement enregistrés", async () => {
  await en(C, "select public.admin_definir_abonnement($1, 'mensuel', current_date + 30, 4900, 'equipe')", [A.id]);
  const p = await profil();
  const paiements = await en(C, "select * from public.admin_paiements() where utilisateur_id=$1", [A.id]);
  return p.abonnement_statut === "actif" && p.abonnement_plan === "mensuel" && p.abonnement_formule === "equipe"
    && paiements.length === 1 && paiements[0].formule === "equipe" && Number(paiements[0].montant) === 4900
    && (await fiche()).abonnement_formule === "equipe";
});
await vrai("Équipe : deux employés permis", async () =>
  (await en(null, "select prive.employes_max(abonnement_formule) as n from public.profils where id=$1", [A.id]))[0].n === 2);
await vrai("sans formule indiquée : formule du compte conservée", async () => {
  await en(C, "select public.admin_definir_abonnement($1, 'annuel', current_date + 365)", [A.id]);
  return (await profil()).abonnement_formule === "equipe";
});
await vrai("passage en Pro annuel", async () => {
  await en(C, "select public.admin_definir_abonnement($1, 'annuel', current_date + 365, 0, 'pro')", [A.id]);
  const p = await profil();
  return p.abonnement_formule === "pro" && p.abonnement_plan === "annuel";
});
await echoue("formule inconnue refusée", () =>
  en(C, "select public.admin_definir_abonnement($1, 'mensuel', current_date + 30, 0, 'gold')", [A.id]), "Formule inconnue");
await echoue("réservé aux administrateurs", () =>
  en(A, "select public.admin_definir_abonnement($1, 'annuel', current_date + 365, 0, 'pro')", [A.id]), "Réservé aux administrateurs");
await vrai("arrêt de l'accès toujours possible", async () => {
  await en(C, "select public.admin_definir_abonnement($1, null)", [A.id]);
  return (await en(null, "select prive.etat_abonnement($1) as e", [A.id]))[0].e === "expire";
});

process.exit(bilan() ? 1 : 0);
