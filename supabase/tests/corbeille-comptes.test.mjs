// Tests de la corbeille des comptes supprimés : archive à la suppression, restauration par un administrateur.
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
const B = await creerUser("bakary@exemple.sn");
const ADMIN = await creerUser("admin@exemple.sn");
await en(null, "insert into public.administrateurs_plateforme (utilisateur_id) values ($1)", [ADMIN.id]);

const eA = (await en(A, "select public.creer_equipe('Mercerie Awa') as id"))[0].id;
await en(null, "insert into public.membres_equipe (equipe_id, user_id, role) values ($1, $2, 'membre')", [eA, B.id]);
const riz = (await en(A, `select public.creer_produit($1, '{"nom":"Riz","prix_vente":15000,"seuil_alerte":5}', 20) as id`, [eA]))[0].id;
await en(A, `select public.creer_produit($1, '{"nom":"Huile","prix_vente":2500}', 10)`, [eA]);
await en(A, "insert into public.clients (equipe_id, nom) values ($1, 'Moussa')", [eA]);
const lignes = JSON.stringify([{ produit_id: riz, designation: "Riz", prix_unitaire: 15000, quantite: 17 }]);
const vente = async (u) => (await en(u, "select public.vente_comptoir($1, $2, 'especes', null, null, null, null, null) as r",
  [eA, lignes]))[0].r;
const v1 = await vente(A);
await en(null, `update public.profils set abonnement_statut = 'actif', abonnement_plan = 'mensuel',
  abonnement_fin = current_date + 20, abonnement_formule = 'equipe' where id = $1`, [A.id]);
await en(null, `insert into public.paiements_abonnement (utilisateur_id, plan, montant, moyen, statut)
  values ($1, 'mensuel', 4900, 'wave', 'paye')`, [A.id]);

const compter = async (t) => Number((await en(null, `select count(*) n from ${t} where equipe_id = $1`, [eA]))[0].n);
const avant = {};
for (const t of ["public.produits", "public.documents", "public.document_lignes", "public.reglements", "public.mouvements_stock",
  "public.stocks_emplacement", "public.clients", "public.comptes_tresorerie", "public.emplacements", "prive.compteurs"]) {
  avant[t] = await compter(t);
}
const mouvementsAvant = (await en(null, "select id from public.mouvements_stock where equipe_id=$1 order by id", [eA])).map((m) => m.id);

console.log("Suppression : archive");
await en(A, "select public.supprimer_mon_compte()");
await vrai("boutique supprimée", async () => (await compter("public.produits")) === 0
  && (await en(null, "select count(*) n from public.equipes where id=$1", [eA]))[0].n == 0);
const archive = (await en(null, "select * from prive.comptes_supprimes where email = 'awa@exemple.sn'"))[0];
await vrai("archive créée : 2 produits, 1 document, expire dans 30 jours", async () =>
  archive && archive.produits === 2 && archive.documents === 1 && archive.nom_complet !== undefined
  && Math.round((new Date(archive.expire_le) - new Date(archive.supprime_le)) / 86400000) === 30);
await vrai("table d'archive inaccessible aux utilisateurs", async () => {
  try { await en(B, "select * from prive.comptes_supprimes"); return false; } catch { return true; }
});

console.log("Liste des comptes supprimés");
await echoue("réservée aux administrateurs", () => en(B, "select * from public.admin_comptes_supprimes()"), "Réservé aux administrateurs");
await vrai("visible par l'administrateur, recherche par e-mail", async () => {
  const l = await en(ADMIN, "select * from public.admin_comptes_supprimes('awa@')");
  return l.length === 1 && l[0].boutiques === "Mercerie Awa" && l[0].produits === 2 && l[0].restaure_le === null;
});

console.log("Restauration");
await echoue("réservée aux administrateurs", () => en(B, "select public.admin_restaurer_compte($1, 'awa@exemple.sn')", [archive.id]),
  "Réservé aux administrateurs");
await echoue("compte cible inexistant refusé", () =>
  en(ADMIN, "select public.admin_restaurer_compte($1, 'awa@exemple.sn')", [archive.id]), "Aucun compte");
const A2 = await creerUser("awa@exemple.sn");
// Le nouveau compte reçoit les notifications : la restauration ne doit pas en déclencher
await en(null, "insert into public.appareils_push (jeton, user_id, plateforme) values ('ExponentPushToken[test]', $1, 'ios')", [A2.id]);
const r = (await en(ADMIN, "select public.admin_restaurer_compte($1, ' AWA@exemple.sn ') as r", [archive.id]))[0].r;
await vrai("bilan : 1 boutique, 2 produits, 1 document", async () => r.boutiques === 1 && r.produits === 2 && r.documents === 1);
await vrai("toutes les lignes revenues", async () => {
  for (const [t, n] of Object.entries(avant)) if ((await compter(t)) !== n) return false;
  return true;
});
await vrai("identifiants d'origine gardés (mouvements de stock)", async () =>
  JSON.stringify((await en(null, "select id from public.mouvements_stock where equipe_id=$1 order by id", [eA])).map((m) => m.id))
  === JSON.stringify(mouvementsAvant));
await vrai("nouveau compte propriétaire, employé toujours membre", async () => {
  const m = await en(null, "select user_id, role from public.membres_equipe where equipe_id=$1 order by role", [eA]);
  return m.length === 2 && m.some((x) => x.user_id === A2.id && x.role === "proprietaire") && m.some((x) => x.user_id === B.id);
});
await vrai("vente attribuée au nouveau compte", async () =>
  (await en(null, "select user_id from public.documents where id=$1", [v1.id]))[0].user_id === A2.id);
await vrai("stock du riz : 3, alerte de stock bas recalculée", async () =>
  Number((await en(A2, "select quantite from public.produits where id=$1", [riz]))[0].quantite) === 3
  && (await en(null, "select count(*) n from public.alertes_stock where produit_id=$1 and statut='active'", [riz]))[0].n == 1);
await vrai("aucune notification envoyée pendant la restauration", async () =>
  (await en(null, "select count(*) n from public.notifications_push"))[0].n == 0);
await vrai("abonnement repris (formule Équipe) et paiement rattaché", async () => {
  const p = (await en(null, "select abonnement_statut, abonnement_formule from public.profils where id=$1", [A2.id]))[0];
  const n = (await en(null, "select count(*) n from public.paiements_abonnement where utilisateur_id=$1", [A2.id]))[0].n;
  return p.abonnement_statut === "actif" && p.abonnement_formule === "equipe" && n == 1;
});
await vrai("numérotation reprise après la dernière facture", async () => {
  await en(null, `update public.produits set quantite = 20 where id = $1`, [riz]);
  const v2 = await vente(A2);
  const n = (x) => Number(x.numero.match(/(\d+)$/)[1]);
  return n(v2) === n(v1) + 1;
});
await vrai("le nouveau compte écrit dans la boutique restaurée", async () => {
  await en(A2, "insert into public.clients (equipe_id, nom) values ($1, 'Fatou')", [eA]);
  return true;
});
await echoue("restauration en double refusée", () =>
  en(ADMIN, "select public.admin_restaurer_compte($1, 'awa@exemple.sn')", [archive.id]), "déjà été restauré");
await vrai("archive marquée restaurée vers le nouveau compte", async () => {
  const l = (await en(ADMIN, "select * from public.admin_comptes_supprimes('awa')"))[0];
  return l.restaure_le !== null && l.restaure_vers_email === "awa@exemple.sn";
});

console.log("Expiration");
await en(null, "update prive.comptes_supprimes set expire_le = now() - interval '1 day', restaure_le = null where id = $1", [archive.id]);
await vrai("archive expirée absente de la liste", async () =>
  (await en(ADMIN, "select * from public.admin_comptes_supprimes()")).length === 0);
await echoue("archive expirée non restaurable", () =>
  en(ADMIN, "select public.admin_restaurer_compte($1, 'awa@exemple.sn')", [archive.id]), "introuvable ou expirée");

process.exit(bilan() ? 1 : 0);
