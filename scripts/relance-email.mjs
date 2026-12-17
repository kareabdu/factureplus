// Relance par e-mail des comptes expirés (essai ou abonnement) sans numéro WhatsApp exploitable.
// Source : un export CSV (séparateur « ; ») produit à la main depuis la base, colonnes
//   type;fin;jours_depuis;email;nom;telephone;autres_telephones;entreprise;documents;produits;notifications
// Trois messages : abonnement expiré, essai terminé après usage, compte resté vide (aide au démarrage).
//
// Usage :
//   node scripts/relance-email.mjs exports/relances-expires-AAAA-MM-JJ.csv            → essai : liste + aperçus HTML
//   $env:RESEND_API_KEY="re_..."; node scripts/relance-email.mjs <csv> --envoyer       → envoi réel (Resend)
// Le journal exports/relance-email-journal.json garde chaque envoi réussi : relancer la commande
// n'écrit jamais deux fois à la même adresse. Les exports contiennent des données clients : jamais commités.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const [, , source, ...options] = process.argv;
if (!source) {
  console.error("Usage : node scripts/relance-email.mjs <export.csv> [--envoyer]");
  process.exit(1);
}
const ENVOYER = options.includes("--envoyer");
const SITE = "https://factureplus.kareapps.com";
const EXPEDITEUR = process.env.EXPEDITEUR_EMAILS ?? "FacturePlus <noreply@factureplus.kareapps.com>";
const dossier = dirname(source);
const fichierJournal = join(dossier, "relance-email-journal.json");
const journal = existsSync(fichierJournal) ? JSON.parse(readFileSync(fichierJournal, "utf8")) : {};

// --- Lecture du CSV ---
const [entete, ...lignes] = readFileSync(source, "utf8").replace(/^﻿/, "").trim().split(/\r?\n/);
const colonnes = entete.split(";");
const comptes = lignes.map((l) => Object.fromEntries(l.split(";").map((v, i) => [colonnes[i], v.trim()])));

/** Numéro WhatsApp exploitable (Sénégal 9 chiffres en 7, ou déjà international 221 / 212), sinon null. */
function numero(t) {
  const d = (t ?? "").replace(/\D/g, "");
  if (d.length === 9 && d[0] === "7") return `221${d}`;
  if (d.length === 12 && (d.startsWith("2217") || d.startsWith("212"))) return d;
  return null;
}
const joignableWhatsApp = (c) => [c.telephone, ...(c.autres_telephones ?? "").split("/")].some((t) => numero(t));
const emailValide = (e) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e) && !/@gmil\.com$/i.test(e);

const echapper = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/** Prénom affichable : seulement un vrai nom (deux mots, sans chiffres ni pseudo). */
function prenom(nom) {
  const n = (nom ?? "").trim();
  if (!n || /\d|_|@|\.|services|shop|business/i.test(n) || !n.includes(" ")) return "";
  const p = n.split(/\s+/)[0];
  return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
}

function modele(c) {
  if (c.type === "abonnement") return "abonnement";
  return Number(c.documents) + Number(c.produits) === 0 ? "vide" : "essai";
}

/** Objet et HTML (même mise en page que les rappels automatiques). */
function message(c) {
  const p = prenom(c.nom);
  const bonjour = p ? `Bonjour ${echapper(p)},` : "Bonjour,";
  const boutique = c.entreprise ? ` pour <strong>${echapper(c.entreprise)}</strong>` : "";
  const m = modele(c);
  let objet, corps, bouton, lien;
  if (m === "abonnement") {
    objet = "Vos factures et votre stock vous attendent sur FacturePlus";
    corps = `<p>Votre abonnement FacturePlus est arrivé à échéance. Rassurez-vous : vos produits, vos clients et vos factures sont toujours là, rien n'est perdu.</p>
  <p>Pour reprendre là où vous en étiez, renouvelez en quelques secondes avec Wave ou Orange Money : l'accès est rétabli immédiatement, sur le site comme dans l'application.</p>
  <p style="margin: 0;"><strong>Solo 2 900 F par mois</strong> · à l'année, 2 mois offerts.</p>`;
    bouton = "Renouveler mon abonnement";
    lien = `${SITE}/abonnement`;
  } else if (m === "essai") {
    objet = "Continuez avec FacturePlus, dès 2 900 F par mois";
    corps = `<p>Merci d'avoir essayé FacturePlus${boutique} ! Vos 7 jours d'essai gratuit sont terminés, et tout ce que vous avez saisi est conservé.</p>
  <p>Pour continuer à faire vos factures, proformas et bons de livraison et à suivre votre stock, choisissez votre formule :</p>
  <ul style="padding-left: 20px; margin: 0;">
    <li><strong>Solo</strong> : 2 900 F par mois (vous seul, 1 boutique)</li>
    <li><strong>Équipe</strong> : 4 900 F par mois (jusqu'à 3 utilisateurs)</li>
    <li><strong>Pro</strong> : 9 900 F par mois (jusqu'à 10 utilisateurs)</li>
  </ul>
  <p>À l'année, 2 mois sont offerts. Paiement par Wave ou Orange Money (Max It).</p>`;
    bouton = "Choisir ma formule";
    lien = `${SITE}/abonnement`;
  } else {
    objet = "Besoin d'aide pour démarrer avec FacturePlus ?";
    corps = `<p>Vous vous êtes inscrit sur FacturePlus${boutique}, mais vous n'avez pas encore créé de facture ni ajouté de produit.</p>
  <p>Faire votre première facture prend moins de 2 minutes : ajoutez un client, un article, et envoyez le PDF sur WhatsApp. Si vous le souhaitez, nous pouvons aussi vous montrer en 5 minutes, par appel ou message WhatsApp.</p>`;
    bouton = "Ouvrir FacturePlus";
    lien = SITE;
  }
  const html = `<div style="font-family: Arial, Helvetica, sans-serif; max-width: 480px; margin: 0 auto; color: #1f2933;">
  <div style="padding: 24px 0; text-align: center;">
    <img src="${SITE}/logo.png" width="48" height="48" alt="FacturePlus" style="display: inline-block; width: 48px; height: 48px; border-radius: 12px; border: 0;">
    <div style="margin-top: 8px; font-size: 20px; font-weight: bold;">Facture<span style="color: #147A2E;">Plus</span></div>
  </div>
  <p>${bonjour}</p>
  ${corps}
  <p style="text-align: center; margin: 28px 0;">
    <a href="${lien}" style="display: inline-block; background: #147A2E; color: #fff; text-decoration: none; font-weight: bold; padding: 14px 28px; border-radius: 12px;">${bouton}</a>
  </p>
  <p>Une question ? Écrivez-nous sur WhatsApp au <a href="https://wa.me/221778339771" style="color: #147A2E;">+221 77 833 97 71</a> (français, wolof, anglais).</p>
  <p style="color: #8a949e; font-size: 12px; margin-top: 28px;">Vous recevez ce message car vous avez un compte FacturePlus. Pour ne plus recevoir nos e-mails : Mon compte › Rappels par e-mail.</p>
</div>`;
  return { objet, html, modele: m };
}

// --- Destinataires : sans WhatsApp, adresse valide, pas encore relancés ---
const cibles = comptes.filter((c) => !joignableWhatsApp(c) && emailValide(c.email) && !journal[c.email.toLowerCase()]);
const ecartes = comptes.filter((c) => !joignableWhatsApp(c) && !emailValide(c.email)).map((c) => c.email);
const parModele = cibles.reduce((a, c) => ({ ...a, [modele(c)]: (a[modele(c)] ?? 0) + 1 }), {});
console.log(`${cibles.length} destinataires :`, parModele);
if (ecartes.length) console.log("Adresses écartées (invalides) :", ecartes.join(", "));

if (!ENVOYER) {
  // Un aperçu HTML par modèle, à ouvrir dans le navigateur
  for (const m of ["abonnement", "essai", "vide"]) {
    const c = cibles.find((x) => modele(x) === m);
    if (!c) continue;
    const { objet, html } = message(c);
    writeFileSync(join(dossier, `apercu-relance-${m}.html`), `<!doctype html><meta charset="utf-8"><title>${echapper(objet)}</title><p style="font-family:Arial;color:#555">Objet : <strong>${echapper(objet)}</strong></p>${html}`);
  }
  console.log(`Essai seulement (aucun envoi). Aperçus : ${join(dossier, "apercu-relance-*.html")}. Ajouter --envoyer pour envoyer.`);
  process.exit(0);
}

const cle = process.env.RESEND_API_KEY;
if (!cle) {
  console.error("RESEND_API_KEY manquante : $env:RESEND_API_KEY=\"re_...\" avant la commande.");
  process.exit(1);
}
let envoyes = 0;
for (const c of cibles) {
  const { objet, html, modele: m } = message(c);
  const rep = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: EXPEDITEUR, to: [c.email], subject: objet, html }),
  });
  if (rep.ok) {
    envoyes++;
    journal[c.email.toLowerCase()] = { le: new Date().toISOString(), modele: m, id: (await rep.json()).id };
    writeFileSync(fichierJournal, JSON.stringify(journal, null, 2));
  } else {
    console.error(`Échec ${c.email} : ${rep.status} ${await rep.text()}`);
  }
  await new Promise((r) => setTimeout(r, 600)); // Resend : 2 requêtes par seconde au plus
}
console.log(`${envoyes} / ${cibles.length} e-mails envoyés. Journal : ${fichierJournal}`);
