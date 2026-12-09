// Tests : téléphones supplémentaires de l'entreprise.
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
const B = await creerUser("bakary@exemple.sn");
const eA = (await en(A, "select public.creer_equipe('Diop Commerce') as id"))[0].id;
await en(B, "select public.creer_equipe('Bakary Shop')");

console.log("Téléphones de l'entreprise");
await vrai("le propriétaire enregistre trois téléphones de plus", async () => {
  await en(A, "update public.parametres set telephone3='77 111 11 11', telephone4='78 222 22 22', telephone5='33 800 00 00' where equipe_id=$1", [eA]);
  const p = (await en(A, "select telephone3, telephone4, telephone5 from public.parametres where equipe_id=$1", [eA]))[0];
  return p.telephone3 === "77 111 11 11" && p.telephone4 === "78 222 22 22" && p.telephone5 === "33 800 00 00";
});
await echoue("numéro trop long refusé", () =>
  en(A, "update public.parametres set telephone5=$2 where equipe_id=$1", [eA, "1".repeat(31)]), "check constraint");
await vrai("B ne modifie pas les téléphones de A", async () =>
  (await en(B, "update public.parametres set telephone3='0' where equipe_id=$1 returning 1", [eA])).length === 0);

process.exit(bilan() ? 1 : 0);
