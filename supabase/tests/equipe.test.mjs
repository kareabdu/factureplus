// Tests multi-utilisateurs : invitations, rôles (gérant, vendeur), sièges, journal d'activité.
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const P = await creerUser("patron@exemple.sn", "Awa Patron");
const V = await creerUser("vendeur@exemple.sn", "Modou Vendeur");
const G = await creerUser("gerant@exemple.sn", "Fatou Gérante");
const X = await creerUser("intrus@exemple.sn", "Intrus");
const e = (await en(P, "select public.creer_equipe('Boutique Awa') as id"))[0].id;
const riz = (await en(P, `select public.creer_produit($1, '{"nom":"Riz","prix_vente":15000,"prix_achat":12000}', 20) as id`, [e]))[0].id;
const sieges = async (u = P) => (await en(u, "select public.sieges_equipe($1) as s", [e]))[0].s;
const expirerEssai = () => en(null, "update public.profils set essai_fin = now() - interval '1 day' where id=$1", [P.id]);
const abonner = (formule) => en(null, `update public.profils set abonnement_statut='actif', abonnement_plan='mensuel',
  abonnement_fin=current_date + 20, abonnement_formule=$2 where id=$1`, [P.id, formule]);

console.log("Invitations");
let invV, invG;
await vrai("essai : invitations sans limite de sièges", async () => {
  invV = (await en(P, "select public.inviter_membre($1, ' Vendeur@Exemple.sn ') as id", [e]))[0].id;
  invG = (await en(P, "select public.inviter_membre($1, 'gerant@exemple.sn', 'admin') as id", [e]))[0].id;
  const s = await sieges();
  return s.illimite === true && Number(s.invitations) === 2;
});
await echoue("e-mail invalide refusé", () => en(P, "select public.inviter_membre($1, 'pas-un-email')", [e]), "Adresse e-mail invalide");
await echoue("seul le propriétaire invite", () => en(X, "select public.inviter_membre($1, 'x@exemple.sn')", [e]), "Accès refusé");
await vrai("l'invité voit son invitation (e-mail normalisé)", async () => {
  const l = await en(V, "select * from public.mes_invitations()");
  return l.length === 1 && l[0].equipe_nom === "Boutique Awa" && l[0].role === "membre";
});
await vrai("un autre utilisateur ne la voit pas", async () => (await en(X, "select * from public.mes_invitations()")).length === 0);
await echoue("acceptation avec une autre adresse refusée", () => en(X, "select public.accepter_invitation($1)", [invV]), "autre adresse");
await vrai("acceptation : membre vendeur", async () => {
  await en(V, "select public.accepter_invitation($1)", [invV]);
  await en(G, "select public.accepter_invitation($1)", [invG]);
  const r = await en(V, "select role from public.mes_equipes() where id=$1", [e]);
  return r[0]?.role === "membre";
});
await echoue("invitation déjà utilisée", () => en(V, "select public.accepter_invitation($1)", [invV]), "déjà utilisée");
await vrai("liste des membres : propriétaire, gérant, vendeur", async () => {
  const m = await en(V, "select role, nom from public.membres_de_equipe($1)", [e]);
  return m.map((x) => x.role).join(",") === "proprietaire,admin,membre" && m[0].nom === "Awa Patron";
});

console.log("Vendeur");
const lignes = JSON.stringify([{ produit_id: riz, designation: "Riz", prix_unitaire: 15000, quantite: 2 }]);
let vente;
await vrai("vend au comptoir et encaisse", async () => {
  vente = (await en(V, "select public.vente_comptoir($1, $2) as r", [e, lignes]))[0].r;
  const d = (await en(V, "select statut, user_id from public.documents where id=$1", [vente.id]))[0];
  return d.statut === "paye" && d.user_id === V.id;
});
await vrai("crée une facture brouillon, la valide et l'encaisse en partie", async () => {
  const f = (await en(V, "select public.enregistrer_document($1,'facture',null,'{\"client_nom\":\"Moussa\"}',$2) as id", [e, lignes]))[0].id;
  await en(V, "select public.valider_document($1)", [f]);
  await en(V, "select public.enregistrer_reglement($1, 10000, 'wave')", [f]);
  return (await en(V, "select montant_paye from public.documents where id=$1", [f]))[0].montant_paye == 10000;
});
await vrai("ajoute et modifie un client", async () => {
  const c = (await en(V, "insert into public.clients (equipe_id, nom) values ($1, 'Fatou') returning id", [e]))[0].id;
  await en(V, "update public.clients set telephone='770000000' where id=$1", [c]);
  return true;
});
await vrai("voit les produits", async () => (await en(V, "select id, nom, quantite from public.produits")).length === 1);
await vrai("tableau de bord : marge masquée", async () => {
  const r = (await en(V, "select public.resume_tableau_de_bord($1) as r", [e]))[0].r;
  return r.marge_periode === null && r.valeur_stock_achat === null && Number(r.ventes_periode) > 0;
});
await echoue("ne lit pas les soldes de trésorerie", () => en(V, "select * from public.soldes_tresorerie($1)", [e]), "Réservé au gérant");
await vrai("ne voit ni comptes, ni achats, ni dépenses", async () =>
  (await en(V, "select 1 from public.comptes_tresorerie")).length === 0
  && (await en(V, "select 1 from public.achats")).length === 0
  && (await en(V, "select 1 from public.depenses")).length === 0);
await echoue("n'annule pas une facture", () => en(V, "select public.annuler_document($1)", [vente.id]), "réservée au gérant");
await echoue("ne modifie pas une facture validée", () => en(V,
  "select public.enregistrer_document($1,'facture',$2,'{\"client_nom\":\"X\"}',$3)", [e, vente.id, lignes]), "réservée au gérant");
await echoue("ne supprime pas un règlement", async () => {
  const r = (await en(V, "select id from public.reglements where document_id=$1", [vente.id]))[0].id;
  await en(V, "select public.supprimer_reglement($1)", [r]);
}, "réservée au gérant");
await echoue("ne modifie pas un produit", () => en(V, "update public.produits set prix_vente=1 where id=$1", [riz]), "réservée au gérant");
await echoue("ne crée pas de produit", () => en(V, `select public.creer_produit($1, '{"nom":"Sucre","prix_vente":800}', 0)`, [e]), "réservée au gérant");
await echoue("ne fait pas de mouvement de stock manuel", () => en(V, "select public.mouvementer_stock($1, 'entree', 5)", [riz]), "réservée au gérant");
await vrai("ne modifie pas les paramètres (aucune ligne modifiée)", async () => {
  await en(V, "update public.parametres set nom_entreprise='X' where equipe_id=$1", [e]);
  return (await en(P, "select nom_entreprise from public.parametres where equipe_id=$1", [e]))[0].nom_entreprise !== "X";
});
await echoue("n'enregistre pas de dépense", () => en(V,
  "insert into public.depenses (equipe_id, commercant, montant) values ($1, 'Loyer', 1000)", [e]));
await echoue("n'invite pas", () => en(V, "select public.inviter_membre($1, 'z@exemple.sn')", [e]), "Réservé au propriétaire");
await echoue("ne lit pas le journal", () => en(V, "select * from public.journal_equipe($1)", [e]), "Réservé au gérant");

console.log("Gérant");
await vrai("gérant : annule, ajuste le stock, voit les marges et la trésorerie", async () => {
  await en(G, "select public.annuler_document($1)", [vente.id]);
  await en(G, "select public.mouvementer_stock($1, 'ajustement', 30, 'Recomptage')", [riz]);
  await en(G, "update public.produits set prix_vente=16000 where id=$1", [riz]);
  const s = await en(G, "select * from public.soldes_tresorerie($1)", [e]);
  const r = (await en(G, "select public.resume_tableau_de_bord($1) as r", [e]))[0].r;
  return s.length > 0 && r.marge_periode !== null;
});
await echoue("gérant : n'invite pas", () => en(G, "select public.inviter_membre($1, 'z@exemple.sn')", [e]), "Réservé au propriétaire");

console.log("Journal");
await vrai("annulation, ajustement, prix, arrivées de membres journalisés avec l'auteur", async () => {
  const j = await en(P, "select action, auteur from public.journal_equipe($1)", [e]);
  const a = new Set(j.map((x) => x.action));
  const annule = j.find((x) => x.action === "document_annule");
  return ["document_annule", "mouvement_stock", "prix_modifie", "membre_ajoute", "invitation"].every((x) => a.has(x))
    && annule.auteur === "Fatou Gérante";
});
await vrai("filtre par utilisateur", async () => {
  const j = await en(P, "select user_id from public.journal_equipe($1, $2)", [e, G.id]);
  return j.length >= 3 && j.every((x) => x.user_id === G.id);
});
await echoue("journal inaltérable", () => en(P, "delete from public.journal_activite where equipe_id=$1", [e]));
await vrai("journal invisible hors de l'équipe", async () => (await en(X, "select 1 from public.journal_activite")).length === 0);

console.log("Formules");
await expirerEssai();
await abonner("solo");
await vrai("hors essai, formule Solo : 2 employés pour 0 place", async () => {
  const s = await sieges();
  return s.illimite === false && s.formule === "solo" && Number(s.employes) === 2 && Number(s.payes) === 0;
});
await echoue("employé bloqué au-delà de la formule", () => en(V, "select public.vente_comptoir($1, $2)", [e, lignes]), "Formule complète");
await vrai("propriétaire jamais bloqué par la formule", async () => {
  await en(P, "select public.vente_comptoir($1, $2)", [e, lignes]);
  return true;
});
await abonner("equipe");
await vrai("formule Équipe (3 utilisateurs) : les deux employés retrouvent l'accès", async () => {
  await en(V, "select public.vente_comptoir($1, $2)", [e, lignes]);
  return Number((await sieges()).payes) === 2;
});
await echoue("invitation refusée : formule complète", () => en(P, "select public.inviter_membre($1, 'z@exemple.sn')", [e]), "formule est complète");
await vrai("retrait d'un employé : une place se libère", async () => {
  const m = (await en(P, "select membre_id from public.membres_de_equipe($1) where role='admin'", [e]))[0].membre_id;
  await en(P, "select public.retirer_membre($1)", [m]);
  const inv = (await en(P, "select public.inviter_membre($1, 'z@exemple.sn') as id", [e]))[0].id;
  await en(P, "select public.annuler_invitation($1)", [inv]);
  return (await en(G, "select 1 from public.mes_equipes()")).length === 0;
});
await echoue("le propriétaire ne peut pas être retiré", async () => {
  const m = (await en(P, "select membre_id from public.membres_de_equipe($1) where role='proprietaire'", [e]))[0].membre_id;
  await en(P, "select public.retirer_membre($1)", [m]);
}, "propriétaire");
await vrai("changement de rôle : vendeur → gérant", async () => {
  const m = (await en(P, "select membre_id from public.membres_de_equipe($1) where role='membre'", [e]))[0].membre_id;
  await en(P, "select public.changer_role_membre($1, 'admin')", [m]);
  return (await en(V, "select * from public.soldes_tresorerie($1)", [e])).length > 0;
});

console.log("Paiement des formules");
await vrai("barème : Solo 2 900, Équipe 4 900, Pro 9 900 par mois ; Équipe 49 000 par an", async () => {
  const m = async (f, p) => Number((await en(P, "select public.montant_paiement_abonnement($1, $2) as m", [f, p]))[0].m);
  return (await m("solo", "mensuel")) === 2900 && (await m("equipe", "mensuel")) === 4900
    && (await m("pro", "mensuel")) === 9900 && (await m("equipe", "annuel")) === 49000;
});
await vrai("passage à Pro : formule appliquée tout de suite, jours restants ajoutés", async () => {
  const id = (await en(null, `insert into public.paiements_abonnement (utilisateur_id, plan, montant, moyen, formule)
    values ($1, 'mensuel', 9900, 'wave', 'pro') returning id`, [P.id]))[0].id;
  await en(null, "select public.activer_paiement_abonnement($1, 9900)", [id]);
  const p = (await en(null, "select abonnement_formule, abonnement_fin - current_date as jours from public.profils where id=$1", [P.id]))[0];
  return p.abonnement_formule === "pro" && Number(p.jours) === 50 && Number((await sieges()).payes) === 9;
});
await echoue("formule non modifiable par l'utilisateur", () => en(P, "update public.profils set abonnement_formule='pro' where id=$1", [P.id]));

console.log("Départ et suppression");
await vrai("un employé peut quitter la boutique", async () => {
  const m = (await en(V, "select membre_id from public.membres_de_equipe($1) where user_id=$2", [e, V.id]))[0].membre_id;
  await en(V, "select public.retirer_membre($1)", [m]);
  return (await en(V, "select 1 from public.mes_equipes()")).length === 0;
});
await vrai("suppression du compte du propriétaire avec membres, invitations et journal", async () => {
  await en(null, "insert into public.membres_equipe (equipe_id, user_id, role) values ($1, $2, 'membre')", [e, X.id]);
  await en(P, "select public.inviter_membre($1, 'nouveau@exemple.sn')", [e]).catch(() => undefined);
  await en(P, "select public.supprimer_mon_compte()");
  return (await en(null, "select 1 from public.equipes where id=$1", [e])).length === 0;
});

process.exit(bilan() ? 1 : 0);
