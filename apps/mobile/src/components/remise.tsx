import { formaterMontant, formaterTaux, lireMontant, lireTaux, SANS_REMISE, type Remise, type TypeRemise } from '@factureplus/core';
import { useState } from 'react';
import { View } from 'react-native';

import { Champ, Pastilles } from '@/components/ui';
import { Spacing } from '@/constants/theme';

const OPTIONS = [
  { code: 'aucune', libelle: 'Aucune' },
  { code: 'pourcentage', libelle: 'En %' },
  { code: 'montant', libelle: 'En montant' },
] as const satisfies readonly { code: TypeRemise; libelle: string }[];

const texteDe = (r: Remise) => (r.remise_type === 'aucune' || !r.remise_valeur ? ''
  : r.remise_type === 'pourcentage' ? formaterTaux(r.remise_valeur) : formaterMontant(r.remise_valeur, null));

/**
 * Remise facultative sur une vente : aucune, en pourcentage ou en montant (sur l'ensemble, avant la taxe).
 * Saisie invalide : remise nulle et message sous le champ.
 */
export function ChampRemise({ valeur, onChange, symbole, maximum }: {
  valeur: Remise; onChange: (r: Remise) => void; symbole?: string;
  /** Montant des articles : une remise en montant ne peut pas le dépasser */
  maximum?: number;
}) {
  const [texte, setTexte] = useState(() => texteDe(valeur));
  const type = valeur.remise_type;
  const lire = (t: TypeRemise, s: string) => (t === 'pourcentage' ? lireTaux(s) : lireMontant(s));
  const invalide = type !== 'aucune' && texte.trim() !== '' && lire(type, texte) === null;
  const tropGrand = type === 'montant' && maximum !== undefined && valeur.remise_valeur > maximum;

  return (
    <View style={{ gap: Spacing.two }}>
      <Pastilles libelle="Remise" options={OPTIONS} valeur={type} onChange={(t) => {
        setTexte('');
        onChange(t === 'aucune' ? SANS_REMISE : { remise_type: t, remise_valeur: 0 });
      }} />
      {type !== 'aucune' && (
        <Champ
          libelle={type === 'pourcentage' ? 'Taux de remise (%)' : `Montant de la remise${symbole ? ` (${symbole})` : ''}`}
          value={texte}
          keyboardType={type === 'pourcentage' ? 'decimal-pad' : 'number-pad'}
          selectTextOnFocus
          autoFocus={!texte}
          placeholder="0"
          erreur={invalide ? (type === 'pourcentage' ? 'Taux entre 0 et 100, 2 décimales au plus.' : 'Montant invalide.')
            : tropGrand ? 'La remise dépasse le montant des articles.' : null}
          onChangeText={(s) => { setTexte(s); onChange({ remise_type: type, remise_valeur: lire(type, s) ?? 0 }); }}
          onBlur={() => { if (!invalide) setTexte(texteDe(valeur)); }}
        />
      )}
    </View>
  );
}
