# FacturePlus — instructions pour Claude Code

Gestion de stock, ventes (factures, proformas, bons de livraison) et achats pour commerçants d'Afrique de l'Ouest.
Android et iOS (Expo), web (Next.js), backend Supabase. Réécriture native de l'ancienne app base44 (dans `legacy/`).

Tout est en **français** : code (noms de variables, fonctions, tables), interface, messages d'erreur, commits.

## Environnement

- Windows, PowerShell. Si `pnpm` est refusé (politique d'exécution), utiliser `pnpm.cmd` / `npx.cmd`.
- Variables (non versionnées) : `apps/web/.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)
  et `apps/mobile/.env` (`EXPO_PUBLIC_…`).
- Dépôt : https://github.com/kareabdu/factureplus, branche `main`.
  Toujours le compte GitHub **kareabdu** : remote `https://kareabdu@github.com/…`, identité locale
  `kareabdu <36815642+kareabdu@users.noreply.github.com>` (vérifier `git config user.name` avant de commiter).
- Supabase : projet « factureplus », id `munketogvbztfvoiryeh` (organisation AppliKare, eu-west-1).
- Site web en ligne : https://factureplus.kareapps.com (CNAME chez Namecheap), aussi https://factureplus-zeta.vercel.app ;
  URL du site Supabase = domaine kareapps ; les deux sont autorisés en redirection.
  Hébergé sur Vercel (projet `factureplus`, équipe kareabdou-3392, racine `apps/web`) : déployé à chaque push
  sur `main`. Variables `NEXT_PUBLIC_SUPABASE_*` définies dans Vercel (type Config).
- iOS se compile via EAS (`eas build -p ios`) : pas de build iOS local sous Windows.
- App Store : FacturePlus publiée (id `6836078001`), https://apps.apple.com/app/id6836078001 ; badge sur le site
  (`components/badge-app-store.tsx`, accueil et pages de connexion).

## Commandes

```
pnpm install
pnpm dev:mobile       # Expo
pnpm dev:web          # http://localhost:3000
pnpm typecheck        # tsc sur core, web et mobile
pnpm test:core        # règles métier partagées
pnpm test:db          # tests SQL (PGlite, sans Supabase) — doivent tous passer
pnpm build:web
```

Avant chaque commit : `pnpm typecheck`, `pnpm test:core`, `pnpm test:db`, et `pnpm build:web` si le web a changé.
Après chaque modification : commiter et pousser sur `main` sans demander (vérifications ci-dessus d'abord).

## Structure

- `packages/core` (`@factureplus/core`) : types, règles métier (montants, taxe, numéros, plans) et accès aux données
  partagés web/mobile ; fournisseurs React dans `@factureplus/core/react`. Toute logique réutilisable va ici.
- `apps/mobile` : Expo 58, expo-router. Onglets natifs accueil / produits / ventes / plus ; écrans de pile
  et modales déclarés dans `src/app/_layout.tsx` (`Stack.Protected`). Composants d'interface dans
  `src/components/ui.tsx`, icônes (SF Symbols / Material) dans `icone.tsx`. Les écrans de sélection (scanner,
  choix de produit / client / fournisseur) renvoient leur valeur via `src/lib/selection.ts`.
  ⚠️ Lire `apps/mobile/AGENTS.md` : vérifier les API Expo 58 dans `node_modules` avant de les utiliser.
- `apps/web` : Next.js 16 (App Router, Tailwind 4, `cacheComponents`). Pages client sous `app/(espace)/…`,
  paramètres d'URL (`?id=`) lus dans un `<Suspense>`. Les layouts `(public)` et `(espace)` sont des fichiers
  serveur (`export const instant = false`) qui enveloppent `components/cadre-*.tsx`.
  ⚠️ Next.js 16 diffère des versions connues : lire `node_modules/next/dist/docs/` avant d'utiliser une API.
- Multi-utilisateurs : voir « Équipe » dans les règles de la base.
- `supabase/migrations` : schéma SQL. `supabase/tests` : tests PGlite (`outils.mjs` imite Supabase).
- `legacy/` : ancien code base44 (référence fonctionnelle, ne pas modifier, ne pas importer).

## Règles de la base

- **RLS partout.** Lecture par `prive.est_membre(equipe_id)`. Écritures sensibles (stock, documents validés,
  numéros, règlements, achats, inventaires) uniquement via RPC `security definer set search_path = ''`.
  Les tables simples (catalogue, clients, fournisseurs) sont écrites directement, avec droits par colonne.
- Tout mouvement de stock passe par `prive.mouvementer(…)` : verrouille le produit, met à jour `produits.quantite`,
  refuse le stock négatif seulement si `parametres.autoriser_stock_negatif` est désactivé (autorisé par défaut),
  synchronise `alertes_stock`, écrit `mouvements_stock` (inaltérable).
- **Emplacements** (boutiques, dépôts, entrepôts ; repris de Facturall) : `emplacements` (un principal par équipe, créé
  d'office), `stocks_emplacement` (quantité par produit et emplacement, écrite seulement par `prive.mouvementer`).
  `produits.quantite` reste le TOTAL (listes, alertes, import, PDF). `prive.mouvementer(…, p_emplacement)` : null =
  principal ; l'ajustement fixe la quantité de l'emplacement ; refus de stock négatif évalué dans l'emplacement.
  `documents`, `achats`, `inventaires` ont un `emplacement_id` (null = principal) ; RPC `choisir_emplacement_document`,
  `transferer_stock` (TR-AAAA-NNNN), `definir_emplacement_principal`. Interface : choix d'emplacement affichés
  seulement à partir de deux emplacements actifs (`multiEmplacements` de `useEquipe`) ; emplacement courant
  mémorisé sur l'appareil. Import de produits : quantités dans le principal.
  Emplacement par ligne de facture : `document_lignes.emplacement_id` (null = celui de la facture) ; un même produit peut
  sortir de plusieurs emplacements (une ligne chacun) ; `synchroniser_stock_document` groupe par produit et emplacement de ligne.
- **Trésorerie** (repris de Facturall, sans comptabilité) : `comptes_tresorerie` (Caisse, Wave, Orange Money, Banque créés
  d'office par `prive.comptes_par_defaut`, solde initial, emplacement facultatif), `operations_tresorerie` (apports, retraits,
  transferts, clôtures de caisse ; inaltérables, RPC `operation_tresorerie`, `transfert_tresorerie`, `cloturer_caisse`).
  `reglements`, `depenses`, `achats` ont un `compte_id`, rempli d'après le mode par le déclencheur `prive.affecter_compte`
  s'il n'est pas choisi (règle recopiée dans `regles-tresorerie.ts` : `compteDuMode`) ; crédit = aucun compte.
  Soldes et mouvements calculés (`soldes_tresorerie`, `mouvements_tresorerie`) : encaissements des factures non annulées,
  dépenses, achats réceptionnés payés, opérations. Web : page Trésorerie ; mobile : Plus › Trésorerie (`app/tresorerie/`).
- **Vente au comptoir** (caisse) : RPC `vente_comptoir` (facture créée, validée et encaissée en une transaction, tout ou
  rien ; montant reçu plafonné au total, crédit = rien encaissé, emplacement facultatif). Règles pures (panier, monnaie,
  billets rapides) dans `regles-caisse.ts`, appel et totaux dans `caisse.ts`. Ticket 58/80 mm : `htmlTicket` / `texteTicket`
  (`impression.ts`). Web : page `/vendre` (douchette = saisie + Entrée, F2 encaisse) ; mobile : `app/vendre.tsx` (accueil, Plus),
  impression `lib/ticket.ts` (expo-print) / `ticket.web.ts` (cadre invisible).
- Le stock d'une facture est rapproché par `prive.synchroniser_stock_document` (idempotent :
  delta = requis − déjà déduit par produit et emplacement, d'après les mouvements liés au document). Requis = lignes si la
  facture est émise ou payée, 0 sinon (annulation = réinjection).
- Les règles de calcul dupliquées côté client (taxe : `packages/core/src/taxe.ts`, numéros : `numeros.ts`)
  doivent rester identiques au SQL ; `tests/regles.test.ts` reprend les cas de `ventes.test.mjs`.
- Montants entiers (`bigint`, devise sans décimales), quantités `numeric(14,3)`.
- Numérotation sans trou par `prive.prochain_numero(equipe, type, année)` (compteur verrouillé), attribuée à la validation.
- Une nouvelle migration s'accompagne d'un fichier `supabase/tests/<module>.test.mjs` ajouté à `test:db`.
- Rôles d'équipe (pour plus tard) : `proprietaire`, `admin`, `membre`. Paramètres : proprietaire/admin.
- **Équipe** (multi-utilisateurs) : rôles `proprietaire` (tout, équipe, abonnement), `admin` = gérant (tout sauf équipe et
  abonnement), `membre` = vendeur (ventes, caisse, clients, consultation des produits). Droits recopiés dans
  `regles-equipe.ts` (`peutRole`, `useEquipe().peut`). Écritures du vendeur limitées par le déclencheur
  `b_exiger_gestionnaire` (`prive.exiger_gestionnaire`, valable aussi dans les RPC : pas d'annulation, de suppression,
  de modification d'un document validé, de produit, de stock manuel…) ; lectures fermées par RLS `prive.est_admin`
  (achats, dépenses, trésorerie, inventaires, transferts, journal) ; marges masquées dans `resume_tableau_de_bord`.
  Le prix d'achat reste lisible (apps installées) et n'est masqué que dans l'interface. Invitations par e-mail
  (`invitations_equipe`, RPC `inviter_membre` / `mes_invitations` / `accepter_invitation`, fonction Edge
  `invitation-equipe`). Équipe active mémorisée sur l'appareil (`changerEquipe`). Journal `journal_activite`
  (déclencheurs `journal`, lecture `journal_equipe`). **Formules** (barème, propriétaire compris) : Solo 1 utilisateur
  (2 900 / 29 000), Équipe jusqu'à 3 (4 900 / 49 000), Pro jusqu'à 10 (9 900 / 99 000) ; `profils.abonnement_formule`,
  `tarifs_formules()` = `FORMULES` (`regles-abonnement.ts`), montant `montant_paiement_abonnement(formule, plan)` ;
  changement appliqué dès le paiement (jours restants ajoutés) ; essai = utilisateurs illimités ; employé au-delà de la
  formule = lecture seule (`prive.sieges_ok` dans `exiger_abonnement`). Emplacements actifs par formule : Solo 1,
  Équipe 3, Pro illimité (`prive.emplacements_max`, déclencheur `c_limiter_emplacements` ; `FORMULES.emplacements`).
  Accès par membre : `membres_equipe.emplacements` (null = tous, RPC `definir_emplacements_membre`, propriétaire) ;
  mouvements de stock hors de ses emplacements refusés (`c_emplacement_autorise` sur `mouvements_stock`), stock et
  mouvements des autres emplacements invisibles (RLS) ; `useEquipe` ne lui donne que ses emplacements
  (`emplacementsRestreints`, jamais le total).
  Toute nouvelle table métier sensible doit recevoir `b_exiger_gestionnaire` et, si besoin, une RLS `prive.est_admin`.
- **Abonnement** : `prive.etat_abonnement` (admin / actif / essai / expire, recopié dans `packages/core/src/regles-abonnement.ts`).
  Équipe dont le propriétaire est expiré = lecture seule : déclencheur `a_exiger_abonnement` sur chaque table métier
  (toute nouvelle table métier avec `equipe_id` doit le recevoir). Tarifs : `public.tarifs_abonnement()` = `PLANS_ABONNEMENT`.
- **Paiement Unitech Pay** (Wave, Orange Money Max It) : fonctions Edge `supabase/functions/unitech-*` (paiement, verifier avec JWT ;
  webhook signé HMAC et retour sans JWT). Paiements confirmés uniquement par `activer_paiement_abonnement` (rôle service).
  Secrets Supabase : `UNITECH_API_KEY`, `ORIGINES_WEB` (origines du site autorisées au retour, séparées par des virgules).
- **Suppression de compte** (exigence App Store) : `public.supprimer_mon_compte()` (supprime les équipes possédées dans l'ordre
  imposé par les clés « restrict », puis `auth.users`) ; fichiers du stockage supprimés avant, côté client (`supprimerMonCompte`).
  Toute nouvelle table liée à une équipe par une clé « on delete restrict » doit y être ajoutée.
  **Corbeille** : avant la suppression, `prive.archiver_compte` copie les boutiques possédées (une entrée JSON par table de
  `prive.tables_boutique()`, ordre de restauration) dans `prive.comptes_supprimes`, gardée 30 jours (purge pg_cron
  `purger-comptes-supprimes`). Restauration par un administrateur dans le compte recréé : `admin_restaurer_compte(archive,
  email)` (identifiants d'origine, ancien utilisateur remplacé partout, abonnement et paiements repris, déclencheurs neutralisés
  par `prive.suppression_compte`, propriétaire inséré en dernier : aucune notification) ; liste `admin_comptes_supprimes`.
  Web : Administration › Comptes supprimés. Toute nouvelle table métier avec `equipe_id` doit être ajoutée à `tables_boutique`.
- **Avoirs et acomptes clients** (migration `avoirs_acomptes`) : avoir = `documents.type 'avoir'` (préfixe `prefixe_avoir`) créé
  depuis une facture validée (`creer_avoir`, gérant), brouillon modifiable, taxe de la facture gardée ; validation : retour en
  stock si `retour_stock` (par `synchroniser_stock_document`, sens −1), total ≤ facture − autres avoirs, imputation d'office sur
  la facture (règlement mode `avoir`, sans compte) ; reste = crédit du client. Facture avec avoir validé : non annulable.
  Acompte = `acomptes_clients` (AC-…, `enregistrer_acompte`, vendeur autorisé ; `annuler_acompte` gérant, refusé si imputé),
  encaissé en trésorerie à la réception ; imputation `imputer_credit` (règlement mode `acompte`, sans compte). Disponible =
  montant − imputations sur factures non annulées (`credits_client`). Modes `avoir` / `acompte` refusés par `enregistrer_reglement`.
  Tableau de bord : ventes nettes des avoirs, encaissé = règlements en trésorerie + acomptes. Web : bouton « Créer un avoir »,
  « Utiliser un crédit », onglet Avoirs, page Ventes › Acomptes ; mobile : fiche document, `document/credit`, fiche client
  (acomptes, `client/acompte`).
- **Remise sur une vente** (facultative, migration `remise_vente`) : `documents.remise_type` (`aucune` / `pourcentage` / `montant`),
  `remise_valeur` (taux 0–100 ou montant), `montant_remise` calculé. Sur l'ensemble du document, avant la taxe : net = sous-total −
  remise, base taxable réduite au prorata, taxe et total sur le net (`prive.recalculer_document` = `calculerTotaux` de `taxe.ts`).
  Saisie dans l'en-tête d'`enregistrer_document` (clés absentes = remise inchangée ; montant > articles refusé) ; BL : jamais ;
  proforma convertie : reprise ; avoir : pourcentage équivalent de la facture, non modifiable. Caisse : `vente_comptoir(…,
  p_remise_type, p_remise_valeur)`. Vendeur : brouillons seulement (comme les prix). Marge du tableau de bord nette des remises.
  Affichage : Sous-total, Remise, Taxe, Total (PDF, tickets, écrans). Web : `components/remise.tsx` ; mobile : `components/remise.tsx`.
- **Bons de livraison** : date choisie à la création (`creer_bl(facture, livreur, date)`) et modifiable ensuite, même validés
  (`modifier_date_document`, `dateModifiable` ; vendeur : brouillon seulement) ; le reste d'un BL validé reste figé.
- **Lecture d'un document fournisseur** (mobile, sans service extérieur ni migration) : Nouvel achat › « Scanner une facture ou
  un bordereau » → écran `achat/lire-document.tsx` (photo d'une ou plusieurs pages) → module natif local
  `apps/mobile/modules/lecture-texte` (Apple Vision sur iOS, ML Kit `text-recognition` inclus sur Android ; lignes de texte avec
  positions) → `analyserDocument` (`packages/core/src/lecture-document.ts` : rangées, quantité × coût = montant, fournisseur, n°,
  date, total) → rapprochement (`rapprocherProduit` : code-barres, référence, références fournisseur, ressemblance du nom ;
  `produitsRapprochables`) → vérification ligne par ligne (choisir, créer le produit, ignorer) → lignes versées dans l'achat.
  Le module natif exige un build EAS ; sans lui (ancien build, web) l'écran l'explique. Tests : `tests/lecture-document.test.ts`.
- **Connexion** : e-mail (code à l'inscription), Google (web et mobile), Apple (iOS natif, `signInWithIdToken`).
  Pages publiques `/confidentialite` et `/assistance` (groupe `(legal)`), liées depuis l'app (exigence App Store).
- **Modèles de documents** : 8 mises en page (`MODELES_DOCUMENT`, `impression.ts`), un modèle par type
  (`parametres.modele_document` pour les factures, `modele_proforma` / `modele_bl`, null = celui des factures ;
  `modeleDuType`). Mobile : vrai aperçu par `components/apercu-html.tsx` (react-native-webview, pincer pour zoomer ;
  `.web.tsx` = cadre réduit), dans les paramètres, l'éditeur et la fiche d'un document.
  PDF : lignes d'un même produit fusionnées à l'affichage (`fusionnerLignesProduit`, prix identique). Colonne « Image » du produit
  en option (`parametres.images_produits_document`, désactivée par défaut ; `chargerDocument` ajoute `image_url` aux lignes).
- **Liens courts des PDF** (WhatsApp) : `<site>/d/<code>` (redirection dans `next.config.ts`) → fonction Edge
  `lien-pdf` (sans JWT) → lien signé de 5 min. Codes dans `liens_documents` (RPC `lien_court_document`, 30 jours).
  Table technique de partage : volontairement sans `a_exiger_abonnement` (un compte expiré peut envoyer ses documents).
- **Import / export des produits** (CSV, Excel .xlsx) : lecture/écriture dans `packages/core/src/tableur.ts` (fflate, sans
  bibliothèque de tableur), colonnes, modèle et analyse ligne par ligne dans `produits-tableur.ts`. RPC `importer_produits`
  (tout ou rien, quantités par `prive.mouvementer` : entrée « Stock initial » ou ajustement « Import »).
  Web : boutons de la page Produits ; mobile : Plus › Importer / exporter (`import-export.tsx`).
- **Notifications push stock** (mobile, expo-notifications) : jetons dans `appareils_push` (RPC `enregistrer_appareil_push` /
  `retirer_appareil_push`) ; déclencheur sur `alertes_stock` (une notification par niveau « bas » puis « rupture » tant que
  l'alerte reste active, `niveau_notifie`) → file `notifications_push` → pg_net → fonction Edge `push-stock` (sans JWT,
  vide la file via `reserver_notifications_push`, rôle service) → API push d'Expo. URL des fonctions dans `prive.configuration`.
  Mobile : `src/lib/notifications.ts` (réglage dans Plus, proposition automatique, toucher → fiche produit).
  File générique (`notifications_push.type`) : `paiement` = paiement d'abonnement confirmé (hors manuel), déclencheur
  `notifier_paiement` sur `paiements_abonnement`, envoyé aux appareils des `administrateurs_plateforme` (canal Android
  `abonnements`, toucher → Administration).
- **Annonce de version** (iPhone) : Administration › « Annoncer une version » → RPC `admin_annoncer_version` (une fois par
  version, table `annonces_version`) → file `notifications_push` type `maj` → `push-stock` → tous les jetons iOS ; toucher →
  App Store. Le bandeau `bandeau-mise-a-jour.tsx` de l'accueil lit aussi la version de l'App Store (toutes les 12 h).
- **Rappels d'abonnement par e-mail** (les apps iOS / Android n'affichent aucun paiement) : pg_cron chaque jour à 9 h →
  fonction Edge `rappels-abonnement` (sans JWT) → `reserver_rappels_abonnement` (rôle service, fin proche à 2 jours ou
  expiré depuis 2 jours, un rappel par type et échéance dans `rappels_abonnement`) → Resend. Secret `RESEND_API_KEY`.
  Désactivables par l'utilisateur (`profils.rappels_email`, Mon compte).
- **Administration de la plateforme** : table `administrateurs_plateforme` (alimentée à la main en SQL, jamais par migration),
  RPC `admin_*` contrôlées par `prive.verifier_admin_plateforme()`. Activation manuelle par formule et période
  (`admin_definir_abonnement(…, p_formule)`, null = formule inchangée ; paiement manuel enregistré avec sa formule).
