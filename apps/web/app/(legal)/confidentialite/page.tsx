import type { Metadata } from "next";

export const metadata: Metadata = { title: "Politique de confidentialité" };

const CONTACT = "applikare@gmail.com";

export default function Confidentialite() {
  return (
    <>
      <header>
        <h1>Politique de confidentialité</h1>
        <p className="mt-1 text-sm text-muted">FacturePlus, édité par AppliKare (Sénégal). Mise à jour : 3 décembre 2026.</p>
      </header>

      <section>
        <h2>Données collectées</h2>
        <p>FacturePlus collecte uniquement les données nécessaires au service :</p>
        <ul>
          <li>votre compte : nom, adresse e-mail, téléphone (facultatif), et l&apos;identifiant fourni par Google ou Apple si vous vous connectez avec eux ;</li>
          <li>votre entreprise : nom, coordonnées, logo, réglages de facturation ;</li>
          <li>les données que vous saisissez : produits, stock, clients, fournisseurs, factures, achats, dépenses et photos de reçus ;</li>
          <li>vos paiements d&apos;abonnement : formule, montant, moyen de paiement (Wave ou Max It) et référence de la transaction.</li>
        </ul>
        <p className="mt-2">Aucune donnée de localisation, aucun contact du téléphone sans votre action, aucun identifiant publicitaire n&apos;est collecté
          par l&apos;application.
          L&apos;appareil photo sert uniquement à scanner des codes-barres et à photographier vos produits et reçus.</p>
      </section>

      <section>
        <h2>Utilisation</h2>
        <p>Vos données servent exclusivement à fournir le service (gestion de stock, ventes, achats, documents), à gérer votre
          abonnement et à vous assister. Elles ne sont ni vendues, ni louées, ni utilisées à des fins publicitaires.</p>
      </section>

      <section>
        <h2>Partage</h2>
        <p>Vos données ne sont partagées qu&apos;avec les prestataires techniques nécessaires au service :</p>
        <ul>
          <li>Supabase (hébergement de la base de données et des fichiers, Union européenne) ;</li>
          <li>Vercel (hébergement du site web) ;</li>
          <li>Unitech Pay, Wave et Orange Money (paiement de l&apos;abonnement) ;</li>
          <li>Google et Apple, uniquement si vous choisissez de vous connecter avec eux ;</li>
          <li>Meta (Facebook, Instagram), uniquement pour la mesure de nos publicités, si vous êtes arrivé par l&apos;une d&apos;elles et l&apos;acceptez.</li>
        </ul>
        <p className="mt-2">Elles peuvent aussi être communiquées si la loi l&apos;exige.</p>
      </section>

      <section>
        <h2>Sécurité</h2>
        <p>Les données sont chiffrées en transit (HTTPS) et au repos. Chaque entreprise n&apos;accède qu&apos;à ses propres données,
          grâce à des règles d&apos;accès appliquées par la base de données elle-même.</p>
      </section>

      <section>
        <h2>Conservation et suppression</h2>
        <p>Vos données sont conservées tant que votre compte existe. Vous pouvez supprimer votre compte à tout moment depuis
          l&apos;application ou le site : <strong>Mon compte → Supprimer mon compte</strong>. Votre compte et vos fichiers sont alors
          effacés immédiatement. Une copie des données de votre entreprise est conservée 30 jours, dans un espace inaccessible
          à l&apos;application, uniquement pour pouvoir la restaurer à votre demande en cas de suppression par erreur ; elle est
          ensuite effacée définitivement.</p>
      </section>

      <section>
        <h2>Vos droits</h2>
        <p>Vous pouvez consulter, corriger, exporter (export CSV dans l&apos;application) ou supprimer vos données. Pour toute demande,
          écrivez-nous à <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
      </section>

      <section>
        <h2>Cookies</h2>
        <p>L&apos;application et l&apos;espace de gestion n&apos;utilisent que le stockage technique nécessaire à votre session : aucun cookie publicitaire ou de pistage.</p>
        <p className="mt-2" id="publicite"><strong>Mesure des publicités.</strong> Si vous arrivez sur le site par l&apos;une de nos publicités Facebook, Instagram
          ou WhatsApp, et seulement si vous l&apos;acceptez dans le bandeau prévu à cet effet, nous utilisons le pixel Meta pour savoir si
          cette publicité a été utile, pendant 28 jours au plus. Meta reçoit alors les pages publiques visitées (accueil, connexion,
          inscription), le cookie d&apos;identification du clic publicitaire et, le cas échéant, l&apos;événement « abonnement » (formule et
          montant), jamais le contenu de votre compte ni vos données de gestion. Les autres visiteurs ne voient pas ce bandeau et
          rien n&apos;est envoyé à Meta. Vous pouvez refuser sans aucune conséquence
          sur le service ; pour changer d&apos;avis, effacez les données du site dans votre navigateur.</p>
      </section>

      <section>
        <h2>Modifications</h2>
        <p>Cette politique peut évoluer ; tout changement important vous sera signalé dans l&apos;application.</p>
      </section>
    </>
  );
}
