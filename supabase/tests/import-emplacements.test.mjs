// Tests de l'import des produits par emplacement (colonnes « Stock · <emplacement> » ou colonne « Emplacement »).
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
const B = await creerUser("bakary@exemple.sn");
const eA = (await en(A, "select public.creer_equipe('Diop Commerce') as id"))[0].id;
const eB = (await en(B, "select public.creer_equipe('Bakary Shop') as id"))[0].id;
const principal = (await en(A, "select id from public.emplacements where equipe_id=$1 and principal", [eA]))[0].id;
const depot = (await en(A, "insert into public.emplacements (equipe_id, nom, type) values ($1, 'Dépôt', 'depot') returning id", [eA]))[0].id;
const depotB = (await en(B, "insert into public.emplacements (equipe_id, nom, type) values ($1, 'Dépôt B', 'depot') returning id", [eB]))[0].id;

const importer = (lignes) => en(A, "select public.importer_produits($1, $2) as r", [eA, JSON.stringify(lignes)]);
const stock = async (nom, emp) => Number((await en(A, `select coalesce((select s.quantite from public.stocks_emplacement s
  join public.produits p on p.id = s.produit_id where p.nom = $1 and s.emplacement_id = $2), 0) as q`, [nom, emp]))[0].q);
const total = async (nom) => Number((await en(A, "select quantite from public.produits where nom=$1", [nom]))[0].quantite);
const idDe = async (nom) => (await en(A, "select id from public.produits where nom=$1", [nom]))[0].id;

console.log("Création");
await vrai("colonnes par emplacement : stock réparti, total = somme", async () => {
  await importer([{ numero: 2, produit_id: null, nom: "Riz", prix_vente: 15000,
    stocks: [{ emplacement_id: principal, quantite: 30 }, { emplacement_id: depot, quantite: 10 }] }]);
  return (await stock("Riz", principal)) === 30 && (await stock("Riz", depot)) === 10 && (await total("Riz")) === 40;
});
await vrai("colonne Emplacement : quantité dans le dépôt", async () => {
  await importer([{ numero: 2, produit_id: null, nom: "Sucre", quantite: 8, emplacement_id: depot }]);
  return (await stock("Sucre", depot)) === 8 && (await stock("Sucre", principal)) === 0 && (await total("Sucre")) === 8;
});
await vrai("quantité seule : emplacement principal (comme avant)", async () => {
  await importer([{ numero: 2, produit_id: null, nom: "Huile", quantite: 5 }]);
  return (await stock("Huile", principal)) === 5;
});

console.log("Mise à jour");
await vrai("quantité seule comparée au stock du principal (pas au total)", async () => {
  const r = (await importer([{ numero: 2, produit_id: await idDe("Riz"), quantite: 30 }]))[0].r;
  return Number(r.stocks_ajustes) === 0 && (await total("Riz")) === 40;
});
await vrai("colonnes par emplacement : chaque emplacement ajusté", async () => {
  await importer([{ numero: 2, produit_id: await idDe("Riz"),
    stocks: [{ emplacement_id: principal, quantite: 25 }, { emplacement_id: depot, quantite: 12 }] }]);
  return (await stock("Riz", principal)) === 25 && (await stock("Riz", depot)) === 12 && (await total("Riz")) === 37;
});
await vrai("motifs : « Stock initial » à la création, « Import » ensuite", async () => {
  const m = await en(A, "select motif from public.mouvements_stock where produit_id=$1 order by id", [await idDe("Riz")]);
  return m[0].motif === "Stock initial" && m.at(-1).motif === "Import";
});

console.log("Refus");
await echoue("emplacement d'une autre équipe refusé (tout ou rien)", () => importer([
  { numero: 2, produit_id: null, nom: "Lait", quantite: 1 },
  { numero: 3, produit_id: null, nom: "Thé", quantite: 4, emplacement_id: depotB },
]), "Ligne 3");
await vrai("rien n'est créé après le refus", async () => (await en(A, "select 1 from public.produits where nom in ('Lait','Thé')")).length === 0);
await echoue("quantité négative dans un emplacement", () => importer([
  { numero: 2, produit_id: null, nom: "Lait", stocks: [{ emplacement_id: depot, quantite: -1 }] },
]), "Quantité négative");

process.exit(bilan() ? 1 : 0);
