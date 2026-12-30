import { formaterNumero, MODELES_DOCUMENT } from '@factureplus/core';
import { router } from 'expo-router';

import { ChargementPlein, Ecran, LigneListe, Section } from '@/components/ui';
import { useEquipe } from '@/lib/espace';

/** Réglages › Entreprise et factures : menu des sous-écrans (chacun enregistre ses propres réglages). */
export default function Parametres() {
  const { parametres: p } = useEquipe();
  if (!p) return <ChargementPlein />;
  const coordonnees = [p.telephone, p.email].filter(Boolean).join(' · ');
  const taxe = p.taxe_type === 'aucune' ? 'Aucune taxe' : `${p.taxe_nom || 'Taxe'} ${Number(p.taxe_taux)} %${p.taxe_incluse && p.taxe_type !== 'deduction' ? ' · prix TTC' : ''}`;
  const modele = MODELES_DOCUMENT.find((m) => m.code === (p.modele_document ?? 'classique'))?.libelle;
  const numero = formaterNumero(p.format_numero ?? '{PREFIX}{YYYY}-{N:04d}', p.prefixe_facture ?? 'FAC-', new Date().getFullYear(), 1);
  return (
    <Ecran enTete>
      <Section titre="Entreprise">
        <LigneListe icone="fournisseur" titre="Identité" sousTitre={`${p.nom_entreprise}${p.devise ? ` · ${p.devise}` : ''}`}
          onPress={() => router.push('/parametres/identite')} />
        <LigneListe icone="telephone" titre="Coordonnées" sousTitre={coordonnees || 'Adresse, téléphones, e-mail, site web'}
          onPress={() => router.push('/parametres/coordonnees')} />
      </Section>
      <Section titre="Factures et documents">
        <LigneListe icone="numero" titre="Numérotation" sousTitre={`Ex. ${numero}`} onPress={() => router.push('/parametres/numerotation')} />
        <LigneListe icone="pourcentage" titre="Taxe" sousTitre={taxe} onPress={() => router.push('/parametres/taxe')} />
        <LigneListe icone="modele" titre="Modèles de documents" sousTitre={modele ? `Factures : ${modele}` : 'Facture, proforma, bon de livraison'}
          onPress={() => router.push('/parametres/modeles')} />
        <LigneListe icone="modifier" titre="Signature" onPress={() => router.push('/signature')}
          sousTitre={p.signature_url ? 'Ajoutée en bas de vos factures' : 'Dessiner ou insérer une image (cachet)'} />
        <LigneListe icone="texte" titre="Textes des factures" sousTitre="Conditions par défaut et pied de page"
          onPress={() => router.push('/parametres/textes')} />
      </Section>
    </Ecran>
  );
}
