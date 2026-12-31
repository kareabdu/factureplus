// Tests de l'annonce d'une nouvelle version de l'app iPhone (notification push « maj »).
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
const B = await creerUser("bakary@exemple.sn");
const C = await creerUser("admin@exemple.sn");
await en(A, "select public.creer_equipe('Diop Commerce')");
await en(B, "select public.creer_equipe('Ndiaye Shop')");
await en(C, "select public.creer_equipe('Plateforme')");
await en(null, "insert into public.administrateurs_plateforme (utilisateur_id) values ($1)", [C.id]);
const jetonA1 = "ExponentPushToken[aaaaaaaaaaaaaaaaaaaaa1]";
const jetonA2 = "ExponentPushToken[aaaaaaaaaaaaaaaaaaaaa2]";
const jetonB = "ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]";

const annoncer = (user, version = "1.0.4", titre = "FacturePlus 1.0.4 est disponible", corps = "Touchez pour mettre à jour.") =>
  en(user, "select public.admin_annoncer_version($1, $2, $3) as n", [version, titre, corps]);

console.log("Annonce d'une nouvelle version");
await echoue("réservée aux administrateurs", () => annoncer(A), "Réservé aux administrateurs");
await echoue("aperçu réservé aux administrateurs", () => en(A, "select * from public.admin_apercu_annonce_version()"),
  "Réservé aux administrateurs");
await echoue("aucun iPhone enregistré : refusée", () => annoncer(C), "Aucun iPhone");

await en(A, "select public.enregistrer_appareil_push($1, 'ios')", [jetonA1]);
await en(A, "select public.enregistrer_appareil_push($1, 'ios')", [jetonA2]);
await en(B, "select public.enregistrer_appareil_push($1, 'android')", [jetonB]);

await vrai("aperçu : appareils et comptes iOS seulement", async () => {
  const [r] = await en(C, "select * from public.admin_apercu_annonce_version()");
  return r.appareils === 2 && r.comptes === 1;
});
await echoue("numéro de version invalide", () => annoncer(C, "1.0.4 beta"), "Numéro de version invalide");
await echoue("titre vide", () => annoncer(C, "1.0.4", "  "), "titre");
await vrai("annonce : une notification maj dans la file, nombre d'appareils renvoyé", async () => {
  const [r] = await annoncer(C);
  const f = await en(null, "select type, version, titre, corps from public.notifications_push where type = 'maj'");
  return r.n === 2 && f.length === 1 && f[0].version === "1.0.4" && f[0].titre === "FacturePlus 1.0.4 est disponible";
});
await echoue("même version annoncée deux fois : refusée", () => annoncer(C), "déjà été annoncée");
await vrai("réservation : jetons iOS seulement, avec la version", async () => {
  const r = (await en(null, "select * from public.reserver_notifications_push(10)")).filter((x) => x.type === "maj");
  return r.length === 1 && r[0].version === "1.0.4" && r[0].jetons.length === 2
    && r[0].jetons.includes(jetonA1) && r[0].jetons.includes(jetonA2) && !r[0].jetons.includes(jetonB);
});
await vrai("historique des annonces", async () => {
  const r = await en(C, "select * from public.admin_annonces_version()");
  return r.length === 1 && r[0].version === "1.0.4" && r[0].appareils === 2;
});
await echoue("historique fermé aux autres comptes", () => en(A, "select * from public.annonces_version"), "permission");

process.exit(bilan() ? 1 : 0);
