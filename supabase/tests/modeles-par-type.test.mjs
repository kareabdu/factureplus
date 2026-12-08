// Tests des modèles par type de document (nouveaux modèles, modèle propre aux proformas et bons de livraison).
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
const eA = (await en(A, "select public.creer_equipe('Diop Commerce') as id"))[0].id;
const params = async () => (await en(A, "select * from public.parametres where equipe_id=$1", [eA]))[0];

console.log("Modèles par type");
await vrai("par défaut : pas de modèle propre aux proformas ni aux bons de livraison", async () => {
  const p = await params(); return p.modele_proforma === null && p.modele_bl === null;
});
await vrai("nouveaux modèles : élégant pour les factures, coloré pour les proformas, sobre pour les bons", async () => {
  await en(A, "update public.parametres set modele_document='elegant', modele_proforma='colore', modele_bl='sobre' where equipe_id=$1", [eA]);
  const p = await params();
  return p.modele_document === "elegant" && p.modele_proforma === "colore" && p.modele_bl === "sobre";
});
await vrai("retour au modèle des factures (null)", async () => {
  await en(A, "update public.parametres set modele_bl=null where equipe_id=$1", [eA]);
  return (await params()).modele_bl === null;
});
await echoue("modèle inconnu refusé", () =>
  en(A, "update public.parametres set modele_proforma='baroque' where equipe_id=$1", [eA]), "check constraint");

process.exit(bilan() ? 1 : 0);
