// Tests : recréer un produit désactivé le réactive (creer_produit, importer_produits).
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
const B = await creerUser("bakary@exemple.sn");
const eA = (await en(A, "select public.creer_equipe('Diop Commerce') as id"))[0].id;
const eB = (await en(B, "select public.creer_equipe('Bakary Shop') as id"))[0].id;

const creer = async (produit, stock = 0, u = A, equipe = eA) =>
  (await en(u, "select public.creer_produit($1, $2, $3) as id", [equipe, JSON.stringify(produit), stock]))[0].id;
const charger = async (id) => (await en(null, "select * from public.produits where id=$1", [id]))[0];
const desactiver = (id) => en(A, "update public.produits set actif=false where id=$1", [id]);
const mouvements = (id) =>
  en(null, "select type, variation, motif from public.mouvements_stock where produit_id=$1 order by id", [id]);
const nbProduits = async (equipe = eA) =>
  Number((await en(null, "select count(*)::int as n from public.produits where equipe_id=$1", [equipe]))[0].n);

console.log("Par code-barres");
const riz = await creer({ nom: "Riz 25 kg", code_barres: "6111", prix_vente: 17500, prix_achat: 15000, unite: "Sac" }, 10);
const refRiz = (await charger(riz)).reference;
await desactiver(riz);
const avant = await nbProduits();
const riz2 = await creer({ nom: "Riz parfumé 25 kg", code_barres: "6111", prix_vente: 18000, prix_achat: 15500 });
await vrai("même fiche réactivée, pas de doublon", async () => riz2 === riz && (await nbProduits()) === avant);
await vrai("nouvelles valeurs saisies, référence d'origine gardée", async () => {
  const p = await charger(riz);
  return p.actif === true && p.nom === "Riz parfumé 25 kg" && Number(p.prix_vente) === 18000
    && Number(p.prix_achat) === 15500 && p.reference === refRiz && p.unite === "Sac";
});
await vrai("sans stock saisi : stock et historique gardés", async () => {
  const m = await mouvements(riz);
  return Number((await charger(riz)).quantite) === 10 && m.length === 1 && m[0].motif === "Stock initial";
});

console.log("Stock saisi à la réactivation");
await desactiver(riz);
await creer({ nom: "Riz parfumé 25 kg", code_barres: "6111" }, 4);
await vrai("stock fixé par un ajustement « Réactivation »", async () => {
  const m = await mouvements(riz);
  return Number((await charger(riz)).quantite) === 4 && m.length === 2 && m[1].type === "ajustement"
    && Number(m[1].variation) === -6 && m[1].motif === "Réactivation";
});
await vrai("champs absents (création depuis un achat) : prix de vente gardé", async () => {
  await desactiver(riz);
  await creer({ nom: "RIZ PARFUME", prix_achat: 16000, code_barres: "6111" });
  const p = await charger(riz);
  return p.actif && Number(p.prix_vente) === 18000 && Number(p.prix_achat) === 16000;
});

console.log("Par référence");
const huile = await creer({ nom: "Huile 1 L", reference: "HUI-1", prix_vente: 1500 });
await en(A, "select public.mouvementer_stock($1, 'entree', 3, 'Achat')", [huile]);
await desactiver(huile);
await vrai("référence reprise : réactivée", async () =>
  (await creer({ nom: "Huile de palme 1 L", reference: "HUI-1", prix_vente: 1600 })) === huile
  && (await charger(huile)).actif === true && (await charger(huile)).nom === "Huile de palme 1 L");

console.log("Par nom");
const savon = await creer({ nom: "Savon Marseille", prix_vente: 500 });
const refSavon = (await charger(savon)).reference;
await desactiver(savon);
await vrai("même nom (casse, espaces) : réactivé, référence automatique non consommée", async () => {
  const id = await creer({ nom: "  savon marseille ", prix_vente: 550 });
  const p = await charger(id);
  return id === savon && p.actif && p.reference === refSavon && Number(p.prix_vente) === 550 && p.nom === "savon marseille";
});
await vrai("le produit suivant reçoit le numéro qui suit", async () => {
  const id = await creer({ nom: "Lait" });
  return Number((await charger(id)).reference.slice(2)) === Number(refSavon.slice(2)) + 1;
});

console.log("Cas où l'on crée un nouveau produit");
const sucre = await creer({ nom: "Sucre", code_barres: "7001" });
await desactiver(sucre);
await vrai("même nom mais autre code-barres : nouveau produit", async () =>
  (await creer({ nom: "Sucre", code_barres: "7002" })) !== sucre && (await charger(sucre)).actif === false);
const the1 = await creer({ nom: "Thé vert" });
await desactiver(the1);
await vrai("même nom qu'un produit actif : nouveau produit", async () => {
  const actif = await creer({ nom: "Thé vert" }); // nom libre (aucun actif) : réactive the1
  const nouveau = await creer({ nom: "Thé vert" }); // the1 actif : homonyme créé
  return actif === the1 && nouveau !== the1;
});
const cafe1 = await creer({ nom: "Café" });
const cafe2 = await creer({ nom: "Café" });
await desactiver(cafe1);
await desactiver(cafe2);
await vrai("deux produits désactivés du même nom : nouveau produit", async () => {
  const id = await creer({ nom: "Café" });
  return id !== cafe1 && id !== cafe2;
});
await echoue("code-barres d'un produit actif : erreur habituelle", () => creer({ nom: "Autre", code_barres: "6111" }),
  "duplicate key");
await vrai("autre équipe : jamais réactivé chez l'autre", async () => {
  await desactiver(riz);
  const id = await creer({ nom: "Riz", code_barres: "6111" }, 0, B, eB);
  return id !== riz && (await charger(riz)).actif === false;
});

console.log("Import");
const importer = async (lignes) =>
  (await en(A, "select public.importer_produits($1, $2) as b", [eA, JSON.stringify(lignes)]))[0].b;
const b1 = await importer([{ numero: 2, produit_id: null, nom: "Riz 25 kg", code_barres: "6111", quantite: 12 }]);
await vrai("ligne à créer retrouvée : mise à jour et réactivation", async () => {
  const p = await charger(riz);
  return b1.crees === 0 && b1.modifies === 1 && p.actif === true && p.nom === "Riz 25 kg";
});
await vrai("stock par ajustement « Import »", async () => {
  const m = await mouvements(riz);
  return Number((await charger(riz)).quantite) === 12 && m.at(-1).type === "ajustement" && m.at(-1).motif === "Import";
});
await desactiver(huile);
await importer([{ numero: 2, produit_id: null, nom: "Huile", reference: "HUI-1", actif: false }]);
await vrai("colonne Actif = non : reste désactivé", async () => (await charger(huile)).actif === false);
await importer([{ numero: 2, produit_id: huile, prix_vente: 1700 }]);
await vrai("mise à jour d'un produit désactivé sans colonne Actif : inchangé", async () =>
  (await charger(huile)).actif === false && Number((await charger(huile)).prix_vente) === 1700);

process.exit(bilan() ? 1 : 0);
