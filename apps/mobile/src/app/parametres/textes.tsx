import { EcranParametres } from '@/components/formulaire-parametres';
import { Champ, Section } from '@/components/ui';

/** Réglages › Entreprise et factures › Textes des factures : conditions et pied de page. */
export default function Textes() {
  return (
    <EcranParametres champs={['conditions_defaut', 'pied_facture']}>
      {({ maj, texte }) => (
        <Section titre="Textes des factures">
          <Champ libelle="Conditions par défaut" value={texte('conditions_defaut')} onChangeText={(conditions_defaut) => maj({ conditions_defaut })} multiline
            placeholder="Ex. Paiement à 30 jours" />
          <Champ libelle="Pied de page" value={texte('pied_facture')} onChangeText={(pied_facture) => maj({ pied_facture })} multiline
            placeholder="Ex. Merci pour votre confiance" />
        </Section>
      )}
    </EcranParametres>
  );
}
