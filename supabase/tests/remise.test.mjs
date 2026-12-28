// Tests de la remise facultative sur une vente : calcul avant la taxe, factures, proformas, caisse, avoirs.
// Lancer : pnpm test:db
import { creerBase } from "./outils.mjs";

const { en, vrai, echoue, creerUser, bilan } = await creerBase();

const A = await creerUser("awa@exemple.sn");
const V = await creerUser("vendeur@exemple.sn");
const eA = (await en(A, "select public.creer_equipe('Diop Commerce') as id"))[0].id;
const inv = (await en(A, "select public.inviter_membre($1, 'vendeur@exemple.sn', 'membre') as id", [eA]))[0].id;
await en(V, "select public.accepter_invitation($1)", [inv]);

const riz = (await en(A, `select public.creer_produit($1, '{"nom":"Riz","prix_vente":10000}', 50) as id`, [eA]))[0].id;
const caisse = (await en(A, "select id from public.comptes_tresorerie where equipe_id=$1 and type='especes'", [eA]))[0].id;

const ligne = (quantite, prix = 10000, taxable = true, produit = riz) =>
  ({ produit_id: produit, designation: produit ? "Riz" : "Livraison", prix_unitaire: prix, quantite, taxable });
const doc = async (id) => {
  const d = (await en(null, `select type, statut, remise_type, remise_valeur, sous_total, montant_remise, base_taxable,
    montant_taxe, total, montant_paye from public.documents where id=$1`, [id]))[0];
  for (const k of ["remise_valeur", "sous_total", "montant_remise", "base_taxable", "montant_taxe", "total", "montant_paye"]) d[k] = Number(d[k]);
  return d;
};
const enregistrer = async (u, type, id, entete, lignes) => (await en(u, "select public.enregistrer_document($1,$2,$3,$4,$5) as id",
  [eA, type, id, JSON.stringify({ client_nom: "Moussa", ...entete }), JSON.stringify(lignes)]))[0].id;
const taxe = (type, taux, incluse = false) => en(A,
  "update public.parametres set taxe_type=$2, taxe_nom='TVA', taxe_taux=$3, taxe_incluse=$4 where equipe_id=$1", [eA, type, taux, incluse]);

console.log("Sans taxe");
const f1 = await enregistrer(A, "facture", null, { remise_type: "pourcentage", remise_valeur: 10 }, [ligne(3)]);
await vrai("10 % sur 30 000 : remise 3 000, total 27 000", async () => {
  const d = await doc(f1);
  return d.sous_total === 30000 && d.montant_remise === 3000 && d.total === 27000 && d.remise_type === "pourcentage";
});
await enregistrer(A, "facture", f1, { remise_type: "montant", remise_valeur: 2500 }, [ligne(3)]);
await vrai("remise en montant : 2 500, total 27 500", async () => {
  const d = await doc(f1);
  return d.montant_remise === 2500 && d.total === 27500;
});
await enregistrer(A, "facture", f1, {}, [ligne(4)]);
await vrai("en-tête sans remise (ancienne version de l'app) : remise gardée", async () => {
  const d = await doc(f1);
  return d.remise_type === "montant" && d.montant_remise === 2500 && d.total === 37500;
});
await enregistrer(A, "facture", f1, { remise_type: "aucune", remise_valeur: 500 }, [ligne(3)]);
await vrai("remise retirée : valeur remise à zéro, total 30 000", async () => {
  const d = await doc(f1);
  return d.remise_type === "aucune" && d.remise_valeur === 0 && d.montant_remise === 0 && d.total === 30000;
});
await enregistrer(A, "facture", f1, { remise_type: "pourcentage", remise_valeur: 0 }, [ligne(3)]);
await vrai("pourcentage nul : aucune remise", async () => (await doc(f1)).remise_type === "aucune");
await enregistrer(A, "facture", f1, { remise_type: "pourcentage", remise_valeur: 12.5 }, [ligne(1, 999)]);
await vrai("12,5 % de 999 : 125 (arrondi au franc)", async () => (await doc(f1)).montant_remise === 125);
await enregistrer(A, "facture", f1, { remise_type: "montant", remise_valeur: "1500.6" }, [ligne(1)]);
await vrai("montant arrondi au franc : 1 501", async () => (await doc(f1)).remise_valeur === 1501);
await enregistrer(A, "facture", f1, { remise_type: "pourcentage", remise_valeur: 100 }, [ligne(2)]);
await vrai("100 % : total nul", async () => (await doc(f1)).total === 0);

console.log("Refus");
await echoue("plus de 100 %", () => enregistrer(A, "facture", f1, { remise_type: "pourcentage", remise_valeur: 101 }, [ligne(1)]), "dépasser 100 %");
await echoue("remise négative", () => enregistrer(A, "facture", f1, { remise_type: "montant", remise_valeur: -5 }, [ligne(1)]), "négative");
await echoue("montant supérieur aux articles", () => enregistrer(A, "facture", f1, { remise_type: "montant", remise_valeur: 20000 }, [ligne(1)]), "dépasse le montant des articles");
await echoue("type inconnu", () => enregistrer(A, "facture", f1, { remise_type: "gratuit", remise_valeur: 5 }, [ligne(1)]), "Type de remise inconnu");

console.log("Avec taxe : remise avant la taxe, base taxable au prorata");
await taxe("total", 18);
const f2 = await enregistrer(A, "facture", null, { remise_type: "pourcentage", remise_valeur: 10 },
  [ligne(3), ligne(1, 10000, false, null)]); // 30 000 taxables + 10 000 non taxables
await vrai("taxe en sus : net 36 000, base 27 000, TVA 4 860, total 40 860", async () => {
  const d = await doc(f2);
  return d.sous_total === 40000 && d.montant_remise === 4000 && d.base_taxable === 27000 && d.montant_taxe === 4860 && d.total === 40860;
});
await taxe("total", 18, true);
await enregistrer(A, "facture", f2, { remise_type: "montant", remise_valeur: 5900 }, [ligne(3)]);
await vrai("taxe incluse : total 24 100, TVA comprise 3 676", async () => {
  const d = await doc(f2);
  return d.total === 24100 && d.base_taxable === 24100 && d.montant_taxe === 3676;
});
await taxe("deduction", 5);
await enregistrer(A, "facture", f2, { remise_type: "pourcentage", remise_valeur: 20 }, [ligne(2)]);
await vrai("retenue : 16 000 − 800 = 15 200", async () => {
  const d = await doc(f2);
  return d.montant_remise === 4000 && d.montant_taxe === -800 && d.total === 15200;
});
await taxe("aucune", 0);

console.log("Validation, encaissement, modification");
const f3 = await enregistrer(A, "facture", null, { remise_type: "montant", remise_valeur: 5000 }, [ligne(2)]);
await en(A, "select public.valider_document($1)", [f3]);
await en(A, "select public.enregistrer_reglement($1, 15000, 'especes')", [f3]);
await vrai("facture de 15 000 entièrement payée", async () => {
  const d = await doc(f3);
  return d.total === 15000 && d.statut === "paye";
});
await echoue("encaissement au-delà du total net refusé", () => en(A, "select public.enregistrer_reglement($1, 1, 'especes')", [f3]), "");
await echoue("remise qui ferait passer le total sous l'encaissé refusée", () =>
  enregistrer(A, "facture", f3, { remise_type: "montant", remise_valeur: 6000 }, [ligne(2)]), "déjà encaissé");
await echoue("le vendeur ne change pas la remise d'une facture validée", () =>
  enregistrer(V, "facture", f3, { remise_type: "montant", remise_valeur: 4000 }, [ligne(2)]), "réservée au gérant");

console.log("Vendeur, proforma, bon de livraison");
const fv = await enregistrer(V, "facture", null, { remise_type: "pourcentage", remise_valeur: 5 }, [ligne(2)]);
await vrai("le vendeur met une remise sur son brouillon", async () => (await doc(fv)).total === 19000);
const p1 = await enregistrer(A, "proforma", null, { remise_type: "pourcentage", remise_valeur: 15 }, [ligne(2)]);
await en(A, "select public.valider_document($1)", [p1]);
const fp = (await en(A, "select public.convertir_proforma($1) as id", [p1]))[0].id;
await vrai("proforma convertie : remise de 15 % reprise sur la facture", async () => {
  const d = await doc(fp);
  return d.type === "facture" && d.remise_type === "pourcentage" && d.remise_valeur === 15 && d.total === 17000;
});
const bl = (await en(A, "select public.creer_bl($1) as id", [f3]))[0].id;
await vrai("bon de livraison : sans remise", async () => (await doc(bl)).montant_remise === 0);

console.log("Caisse");
const vente = (args) => en(A, "select public.vente_comptoir(p_equipe => $1, p_lignes => $2, p_remise_type => $3, p_remise_valeur => $4, p_compte => $5) as r",
  [eA, JSON.stringify([ligne(2)]), args.type, args.valeur, caisse]);
const v1 = (await vente({ type: "pourcentage", valeur: 10 }))[0].r;
await vrai("vente au comptoir avec 10 % : 18 000 encaissés", async () =>
  Number(v1.total) === 18000 && Number(v1.encaisse) === 18000 && (await doc(v1.id)).statut === "paye");
const v2 = (await en(A, "select public.vente_comptoir($1, $2) as r", [eA, JSON.stringify([ligne(1)])]))[0].r;
await vrai("appel sans remise (ancienne version) : total plein", async () => Number(v2.total) === 10000);
await echoue("remise au comptoir supérieure au panier : rien n'est créé", () => vente({ type: "montant", valeur: 50000 }), "dépasse");

console.log("Avoir");
const f4 = await enregistrer(A, "facture", null, { remise_type: "montant", remise_valeur: 1000 }, [ligne(3)]); // 29 000
await en(A, "select public.valider_document($1)", [f4]);
const av = (await en(A, "select public.creer_avoir($1) as id", [f4]))[0].id;
await vrai("avoir complet : même remise, même total (29 000)", async () => {
  const d = await doc(av);
  return d.remise_type === "pourcentage" && d.montant_remise === 1000 && d.total === 29000;
});
await enregistrer(A, "avoir", av, { remise_type: "aucune" }, [ligne(1)]);
await vrai("retour partiel : remise au prorata, gardée malgré l'en-tête (9 667)", async () => {
  const d = await doc(av);
  return d.remise_type === "pourcentage" && d.montant_remise === 333 && d.total === 9667;
});
await vrai("l'avoir complet se valide sans dépasser la facture", async () => {
  await enregistrer(A, "avoir", av, {}, [ligne(3)]);
  await en(A, "select public.valider_document($1)", [av]);
  return (await doc(av)).statut === "emis";
});

console.log("Tableau de bord");
await vrai("marge nette des remises", async () => {
  const r = (await en(A, "select public.resume_tableau_de_bord($1, current_date - 1) as r", [eA]))[0].r;
  const brut = Number((await en(null, `select coalesce(sum(l.total),0) as t from public.document_lignes l join public.documents d on d.id=l.document_id
    where d.equipe_id=$1 and d.type='facture' and d.statut in ('emis','paye')`, [eA]))[0].t);
  const remises = Number((await en(null, `select coalesce(sum(montant_remise),0) as t from public.documents
    where equipe_id=$1 and type='facture' and statut in ('emis','paye')`, [eA]))[0].t);
  return remises > 0 && Number(r.remises_periode) === remises && Number(r.marge_periode) === brut - remises;
});

process.exit(bilan() ? 1 : 0);
