import { FORMULES } from "@factureplus/core";

/**
 * Référencement : adresse officielle du site (les autres domaines, comme *.vercel.app, pointent vers elle par la
 * balise canonique), pages vitrine indexées et données structurées (schema.org).
 */
export const URL_SITE = "https://factureplus.kareapps.com";
export const LIEN_APP_STORE = "https://apps.apple.com/app/id6836078001";

export const DESCRIPTION_SITE =
  "Logiciel de facturation, de gestion de stock et de caisse pour les commerçants du Sénégal et d'Afrique de l'Ouest : "
  + "factures, proformas et devis en FCFA envoyés par WhatsApp, stock en temps réel, ticket de caisse, Wave et Orange Money. "
  + "Sur iPhone, Android et ordinateur. 7 jours d'essai gratuit.";

/** Pages vitrine ciblées (une intention de recherche chacune), reliées entre elles et depuis l'accueil. */
export const PAGES_VITRINE = [
  { href: "/logiciel-de-facturation", libelle: "Logiciel de facturation" },
  { href: "/gestion-de-stock", libelle: "Gestion de stock" },
  { href: "/logiciel-de-caisse", libelle: "Logiciel de caisse" },
] as const;

/** Questions fréquentes : affichées sur l'accueil et décrites aux moteurs de recherche (FAQPage). */
export const FAQ_ACCUEIL = [
  { q: "FacturePlus fonctionne-t-il au Sénégal et en Afrique de l'Ouest ?",
    r: "Oui. FacturePlus est conçu pour les commerçants du Sénégal et d'Afrique de l'Ouest : montants en FCFA (ou votre devise), paiements Wave et Orange Money, envoi des factures par WhatsApp, assistance en français et en wolof." },
  { q: "Combien coûte FacturePlus ?",
    r: "7 jours d'essai gratuit, puis selon la taille de votre commerce : Solo (vous seul, 1 boutique) 2 900 FCFA par mois, Équipe (3 utilisateurs, 3 boutiques ou dépôts) 4 900 FCFA, Pro (10 utilisateurs, boutiques illimitées) 9 900 FCFA. À l'année, deux mois sont offerts. Toutes les fonctionnalités sont comprises ; paiement par Wave ou Orange Money (Max It)." },
  { q: "Puis-je l'utiliser sur mon téléphone ?",
    r: "Oui : application iPhone et iPad sur l'App Store, version Android dans le navigateur (installable sur l'écran d'accueil) et site complet sur ordinateur. Vos données sont les mêmes partout." },
  { q: "Comment envoyer une facture par WhatsApp ?",
    r: "Après avoir validé la facture, touchez « Envoyer sur WhatsApp » : le client reçoit un message avec un lien court vers le PDF, qu'il ouvre sans installer d'application." },
  { q: "FacturePlus gère-t-il le stock et les inventaires ?",
    r: "Oui. Chaque vente et chaque achat met le stock à jour, avec alertes de stock bas, inventaires, plusieurs boutiques ou dépôts et transferts entre eux." },
  { q: "Mes données sont-elles en sécurité ?",
    r: "Vos données sont hébergées en Europe, sauvegardées et chaque entreprise n'accède qu'à ses propres données. Vous pouvez exporter vos produits en Excel à tout moment." },
] as const;

/** Données structurées de l'application (logiciel web et app iPhone), avec le prix. */
export function schemaApplication() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "FacturePlus",
    alternateName: "FacturePlus - Facture & Stock",
    applicationCategory: "BusinessApplication",
    applicationSubCategory: "Facturation et gestion de stock",
    operatingSystem: "iOS, Android, Web",
    url: URL_SITE,
    downloadUrl: LIEN_APP_STORE,
    installUrl: LIEN_APP_STORE,
    image: `${URL_SITE}/logo.png`,
    description: DESCRIPTION_SITE,
    inLanguage: "fr",
    areaServed: ["SN", "CI", "ML", "BF", "GN", "BJ", "TG", "NE", "CM"],
    offers: [
      { "@type": "Offer", name: "Essai gratuit", price: 0, priceCurrency: "XOF" },
      ...Object.values(FORMULES).flatMap((f) => [
        { "@type": "Offer", name: `${f.libelle} mensuel (${f.description.toLowerCase()})`, price: f.prix.mensuel, priceCurrency: "XOF" },
        { "@type": "Offer", name: `${f.libelle} annuel (${f.description.toLowerCase()})`, price: f.prix.annuel, priceCurrency: "XOF" },
      ]),
    ],
    publisher: { "@type": "Organization", name: "AppliKare", url: URL_SITE, logo: `${URL_SITE}/logo.png` },
  };
}

export function schemaFaq(questions: readonly { q: string; r: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: questions.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.r } })),
  };
}

/** Balise <script> JSON-LD (caractère « < » échappé, recommandation de Next.js). */
export function jsonLd(donnees: unknown) {
  return { __html: JSON.stringify(donnees).replace(/</g, "\u003c") };
}
