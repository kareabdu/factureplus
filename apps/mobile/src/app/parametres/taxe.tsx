import { TYPES_TAXE, type TypeTaxe } from '@factureplus/core';
import { View } from 'react-native';

import { EcranParametres } from '@/components/formulaire-parametres';
import { Champ, Interrupteur, Pastilles, Section } from '@/components/ui';
import { Spacing } from '@/constants/theme';

/** Réglages › Entreprise et factures › Taxe (ouvert aussi depuis la ligne de taxe d'un document). */
export default function Taxe() {
  return (
    <EcranParametres champs={['taxe_type', 'taxe_nom', 'taxe_taux', 'taxe_incluse']}>
      {({ s, maj, texte }) => (
        <Section titre="Taxe">
          <Pastilles options={TYPES_TAXE.map((t) => ({ code: t.valeur, libelle: t.libelle }))} valeur={(s.taxe_type ?? 'aucune') as TypeTaxe}
            onChange={(taxe_type) => maj({ taxe_type })} />
          {s.taxe_type !== 'aucune' && (
            <>
              <View style={{ flexDirection: 'row', gap: Spacing.two }}>
                <View style={{ flex: 1 }}><Champ libelle="Nom" value={texte('taxe_nom')} onChangeText={(taxe_nom) => maj({ taxe_nom })} /></View>
                <View style={{ flex: 1 }}>
                  <Champ libelle="Taux (%)" value={String(s.taxe_taux ?? '')} keyboardType="decimal-pad"
                    onChangeText={(t) => maj({ taxe_taux: Number(t.replace(',', '.')) || 0 })} />
                </View>
              </View>
              {s.taxe_type !== 'deduction' && (
                <Interrupteur libelle="Prix TTC (taxe incluse)" aide="Les prix des produits contiennent déjà la taxe"
                  valeur={!!s.taxe_incluse} onChange={(taxe_incluse) => maj({ taxe_incluse })} />
              )}
            </>
          )}
        </Section>
      )}
    </EcranParametres>
  );
}
