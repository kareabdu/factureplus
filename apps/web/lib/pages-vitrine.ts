/** Contenu des pages vitrine ciblées (une intention de recherche chacune). */
export interface ContenuVitrine {
  chemin: string;
  titreSeo: string;
  descriptionSeo: string;
  surTitre: string;
  h1: string;
  intro: string;
  points: { titre: string; texte: string }[];
  etapes: string[];
  faq: { q: string; r: string }[];
}

export const VITRINE_FACTURATION: ContenuVitrine = {
  chemin: "/logiciel-de-facturation",
  titreSeo: "Logiciel de facturation au Sénégal : factures, proformas et devis en FCFA",
  descriptionSeo: "Faites vos factures, proformas (devis) et bons de livraison en FCFA en quelques secondes, avec votre logo, et envoyez-les par WhatsApp. Suivi des paiements Wave et Orange Money. Essai gratuit 7 jours.",
  surTitre: "Logiciel de facturation",
  h1: "Le logiciel de facturation simple pour les commerçants",
  intro: "Avec FacturePlus, vous créez une facture professionnelle en quelques secondes depuis votre téléphone ou votre ordinateur, vous l'envoyez par WhatsApp et vous savez à tout moment qui vous doit de l'argent.",
  points: [
    { titre: "Factures, proformas, devis et bons de livraison", texte: "Tous vos documents de vente, numérotés automatiquement sans trou (FAC-2026-0001), à votre nom, avec votre logo, vos couleurs, votre cachet et votre signature." },
    { titre: "En FCFA, avec ou sans TVA", texte: "Montants en francs CFA ou dans votre devise, TVA à 18 % ou taxe personnalisée, NINEA et RCCM sur vos documents." },
    { titre: "Envoyée par WhatsApp en un geste", texte: "Le client reçoit un lien court vers le PDF, qu'il ouvre sans application. Vous pouvez aussi imprimer ou partager le PDF." },
    { titre: "Paiements et impayés suivis", texte: "Encaissements en espèces, Wave, Orange Money, carte ou virement, acomptes, reste à payer et liste des factures impayées." },
    { titre: "Proforma transformée en facture", texte: "Le client accepte le devis : la proforma devient une facture en un clic, sans rien ressaisir." },
    { titre: "Le stock suit automatiquement", texte: "Chaque facture validée retire les produits du stock ; une facture annulée les remet." },
  ],
  etapes: ["Créez votre compte gratuitement", "Ajoutez votre logo et vos produits", "Faites votre première facture et envoyez-la par WhatsApp"],
  faq: [
    { q: "Quelle est la différence entre une proforma et une facture ?", r: "La proforma (ou devis) est une offre de prix envoyée avant la vente ; elle ne touche pas au stock. Quand le client accepte, FacturePlus la transforme en facture, qui est numérotée, déduit le stock et peut recevoir des paiements." },
    { q: "Puis-je mettre mon logo et ma signature sur mes factures ?", r: "Oui : logo, couleur, cachet, signature dessinée au doigt, NINEA, RCCM, coordonnées et conditions de paiement apparaissent sur chaque document. Quatre modèles de mise en page sont proposés." },
    { q: "Combien de factures puis-je faire ?", r: "Autant que vous voulez : factures, proformas et bons de livraison sont illimités dans toutes les formules (à partir de 2 900 FCFA par mois)." },
    { q: "Le logiciel de facturation fonctionne-t-il sur téléphone ?", r: "Oui, sur iPhone et iPad (App Store), sur Android dans le navigateur et sur ordinateur. Vos factures sont les mêmes partout." },
  ],
};

export const VITRINE_STOCK: ContenuVitrine = {
  chemin: "/gestion-de-stock",
  titreSeo: "Application de gestion de stock pour boutique, magasin et dépôt",
  descriptionSeo: "Gérez votre stock en temps réel : entrées, sorties, alertes de rupture, inventaires, scan des codes-barres, plusieurs boutiques et dépôts. Application de gestion de stock sur téléphone et ordinateur. Essai gratuit.",
  surTitre: "Gestion de stock",
  h1: "Une gestion de stock juste, sans cahier ni Excel",
  intro: "FacturePlus met votre stock à jour à chaque vente et à chaque achat. Vous savez ce qui reste en boutique, ce qui va manquer et combien vaut votre marchandise, depuis votre téléphone.",
  points: [
    { titre: "Stock en temps réel", texte: "Chaque facture, vente au comptoir ou réception d'achat modifie le stock automatiquement, avec l'historique de tous les mouvements." },
    { titre: "Alertes de stock bas et de rupture", texte: "Fixez un seuil par produit : vous êtes prévenu (notification sur le téléphone) avant d'être en rupture." },
    { titre: "Scan des codes-barres", texte: "Retrouvez un produit en le scannant avec l'appareil photo du téléphone ou avec une douchette sur ordinateur." },
    { titre: "Inventaires", texte: "Comptez votre marchandise, FacturePlus calcule les écarts et corrige le stock en une fois." },
    { titre: "Plusieurs boutiques et dépôts", texte: "Stock par emplacement (boutique, dépôt, entrepôt) et transferts de marchandise entre eux." },
    { titre: "Import Excel et coûts d'achat", texte: "Importez votre catalogue existant depuis Excel ; les achats fournisseurs mettent à jour les coûts et vos marges." },
  ],
  etapes: ["Créez votre compte", "Importez vos produits depuis Excel ou scannez-les", "Vendez : le stock se met à jour tout seul"],
  faq: [
    { q: "Comment suivre mon stock sur téléphone ?", r: "Installez l'application FacturePlus (iPhone, iPad) ou ouvrez-la dans le navigateur (Android). La liste des produits affiche le stock de chacun, les alertes et l'historique des mouvements." },
    { q: "Puis-je gérer le stock de plusieurs boutiques ?", r: "Oui : créez vos boutiques et dépôts, choisissez d'où part chaque vente et transférez la marchandise de l'un à l'autre. Le stock total et le stock par emplacement sont toujours justes." },
    { q: "Comment faire un inventaire ?", r: "Ouvrez un inventaire, saisissez les quantités comptées (ou scannez), puis clôturez : FacturePlus affiche les écarts et ajuste le stock." },
    { q: "Puis-je importer mes produits depuis Excel ?", r: "Oui, un modèle Excel est fourni : nom, référence, code-barres, prix de vente et d'achat, quantité. L'import vérifie chaque ligne avant d'enregistrer." },
  ],
};

export const VITRINE_CAISSE: ContenuVitrine = {
  chemin: "/logiciel-de-caisse",
  titreSeo: "Logiciel de caisse et ticket de caisse pour boutique au Sénégal",
  descriptionSeo: "Vendez au comptoir en quelques touches : panier, scan, monnaie à rendre, paiement Wave, Orange Money ou espèces, ticket de caisse 58 ou 80 mm et clôture de caisse. Plusieurs vendeurs. Essai gratuit.",
  surTitre: "Logiciel de caisse",
  h1: "Votre caisse sur téléphone ou ordinateur",
  intro: "La vente au comptoir de FacturePlus enregistre la vente, déduit le stock et encaisse le paiement en un seul geste, puis imprime ou envoie le ticket de caisse. Vos vendeurs vendent avec leur propre compte.",
  points: [
    { titre: "Vente en quelques touches", texte: "Touchez les produits ou scannez leur code-barres, ajustez les quantités : le total s'affiche aussitôt." },
    { titre: "Monnaie à rendre calculée", texte: "Saisissez le montant reçu ou choisissez un billet : FacturePlus indique la monnaie à rendre." },
    { titre: "Espèces, Wave, Orange Money, carte, crédit", texte: "Chaque paiement va dans le bon compte de trésorerie ; une vente à crédit reste à encaisser." },
    { titre: "Ticket de caisse 58 ou 80 mm", texte: "Imprimé sur votre imprimante thermique ou envoyé au client par WhatsApp." },
    { titre: "Clôture de caisse", texte: "En fin de journée, comptez la caisse : FacturePlus calcule l'écart avec le montant attendu." },
    { titre: "Plusieurs vendeurs, sans risque", texte: "Chaque employé a son compte : il vend et encaisse, mais ne voit ni vos prix d'achat ni vos marges, et ne peut rien annuler. Un journal garde la trace de tout." },
  ],
  etapes: ["Créez votre compte et ajoutez vos produits", "Ouvrez « Vendre » sur le téléphone ou l'ordinateur", "Encaissez et donnez le ticket"],
  faq: [
    { q: "Faut-il un matériel spécial ?", r: "Non : un téléphone ou un ordinateur suffit. Une douchette de codes-barres et une imprimante de tickets (58 ou 80 mm) sont facultatives." },
    { q: "Mes vendeurs peuvent-ils utiliser la caisse ?", r: "Oui : invitez-les par e-mail. Chaque vendeur a son compte (formule Équipe jusqu'à 3 utilisateurs, Pro jusqu'à 10) et ne voit pas vos coûts ni votre trésorerie. Le propriétaire voit qui a vendu quoi." },
    { q: "La vente au comptoir crée-t-elle une facture ?", r: "Oui : chaque vente est une facture numérotée et payée, que vous retrouvez dans vos ventes et que vous pouvez envoyer au client." },
    { q: "Comment suivre l'argent de la caisse, de Wave et d'Orange Money ?", r: "La trésorerie affiche le solde de chaque compte, les encaissements, dépenses, apports et retraits, et la clôture de caisse quotidienne." },
  ],
};

export const VITRINES = [VITRINE_FACTURATION, VITRINE_STOCK, VITRINE_CAISSE];
