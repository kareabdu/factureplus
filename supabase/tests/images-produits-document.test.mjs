// Tests de l'option « Image du produit sur les documents » (parametres.images_produits_document).
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
const B = await creerUser("bakary@exemple.sn");
const eA = (await en(A, "select public.creer_equipe('Diop Commerce') as id"))[0].id;
await en(B, "select public.creer_equipe('Bakary Shop')");
const option = async () => (await en(A, "select images_produits_document as v from public.parametres where equipe_id=$1", [eA]))[0].v;

console.log("Image du produit sur les documents");
await vrai("désactivée par défaut", async () => (await option()) === false);
await vrai("activée par le propriétaire", async () => {
  await en(A, "update public.parametres set images_produits_document = true where equipe_id=$1", [eA]);
  return (await option()) === true;
});
await vrai("une autre boutique ne la change pas", async () => {
  await en(B, "update public.parametres set images_produits_document = false where equipe_id=$1", [eA]);
  return (await option()) === true;
});
await echoue("valeur vide refusée", () =>
  en(A, "update public.parametres set images_produits_document = null where equipe_id=$1", [eA]), "null");

process.exit(bilan() ? 1 : 0);
