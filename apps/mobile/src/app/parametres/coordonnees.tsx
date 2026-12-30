import { EcranParametres } from '@/components/formulaire-parametres';
import { Champ, Section } from '@/components/ui';

/** Réglages › Entreprise et factures › Coordonnées : adresse, téléphones, e-mail, site web. */
export default function Coordonnees() {
  return (
    <EcranParametres champs={['adresse', 'telephone', 'telephone2', 'telephone3', 'telephone4', 'telephone5', 'email', 'site_web']}>
      {({ maj, texte }) => (
        <>
          <Section titre="Adresse">
            <Champ libelle="Adresse" value={texte('adresse')} onChangeText={(adresse) => maj({ adresse })} />
          </Section>
          <Section titre="Téléphones">
            <Champ libelle="Téléphone" value={texte('telephone')} onChangeText={(telephone) => maj({ telephone })} keyboardType="phone-pad" />
            <Champ libelle="Téléphone 2" value={texte('telephone2')} onChangeText={(telephone2) => maj({ telephone2 })} keyboardType="phone-pad" />
            <Champ libelle="Téléphone 3" value={texte('telephone3')} onChangeText={(telephone3) => maj({ telephone3 })} keyboardType="phone-pad" />
            <Champ libelle="Téléphone 4" value={texte('telephone4')} onChangeText={(telephone4) => maj({ telephone4 })} keyboardType="phone-pad" />
            <Champ libelle="Téléphone 5" value={texte('telephone5')} onChangeText={(telephone5) => maj({ telephone5 })} keyboardType="phone-pad" />
          </Section>
          <Section titre="En ligne">
            <Champ libelle="E-mail" value={texte('email')} onChangeText={(email) => maj({ email })} keyboardType="email-address" autoCapitalize="none" />
            <Champ libelle="Site web" value={texte('site_web')} onChangeText={(site_web) => maj({ site_web })} placeholder="www.exemple.sn"
              keyboardType="url" autoCapitalize="none" autoCorrect={false} maxLength={200} aide="Affiché en en-tête des documents PDF." />
          </Section>
        </>
      )}
    </EcranParametres>
  );
}
