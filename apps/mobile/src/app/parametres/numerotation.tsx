import { formaterNumero } from '@factureplus/core';
import { View } from 'react-native';

import { EcranParametres } from '@/components/formulaire-parametres';
import { ThemedText } from '@/components/themed-text';
import { Champ, ChampUnite, Interrupteur, Section } from '@/components/ui';
import { Spacing } from '@/constants/theme';

/** Réglages › Entreprise et factures › Numérotation : préfixes des documents, référence et unité des produits. */
export default function Numerotation() {
  return (
    <EcranParametres champs={['prefixe_facture', 'prefixe_proforma', 'prefixe_bl', 'ref_produit_auto', 'unite_defaut']}>
      {({ s, maj, texte }) => (
        <>
          <Section titre="Préfixes des documents">
            <View style={{ flexDirection: 'row', gap: Spacing.two }}>
              <View style={{ flex: 1 }}><Champ libelle="Factures" value={texte('prefixe_facture')} onChangeText={(prefixe_facture) => maj({ prefixe_facture })} autoCapitalize="characters" /></View>
              <View style={{ flex: 1 }}><Champ libelle="Proformas" value={texte('prefixe_proforma')} onChangeText={(prefixe_proforma) => maj({ prefixe_proforma })} autoCapitalize="characters" /></View>
              <View style={{ flex: 1 }}><Champ libelle="Livraisons" value={texte('prefixe_bl')} onChangeText={(prefixe_bl) => maj({ prefixe_bl })} autoCapitalize="characters" /></View>
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              Exemple de numéro : {formaterNumero(s.format_numero ?? '{PREFIX}{YYYY}-{N:04d}', s.prefixe_facture ?? 'FAC-', new Date().getFullYear(), 1)}
            </ThemedText>
          </Section>
          <Section titre="Produits">
            <Interrupteur libelle="Référence produit automatique" aide={`Préfixe : ${s.prefixe_ref_produit ?? 'P-'}`}
              valeur={!!s.ref_produit_auto} onChange={(ref_produit_auto) => maj({ ref_produit_auto })} />
            <ChampUnite libelle="Unité par défaut" valeur={texte('unite_defaut')} onChange={(unite_defaut) => maj({ unite_defaut })} />
          </Section>
        </>
      )}
    </EcranParametres>
  );
}
