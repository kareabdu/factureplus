import { messageAbonnement } from '@factureplus/core';
import { router } from 'expo-router';
import { Platform, Pressable, View } from 'react-native';

import { Icone } from '@/components/icone';
import { ThemedText } from '@/components/themed-text';
import { Alerte } from '@/components/ui';
import { Rayons, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useEquipe } from '@/lib/espace';

/** Fin d'essai ou d'abonnement proche, ou accès expiré : bandeau qui mène à l'abonnement. */
export function BandeauAbonnement() {
  const { abonnement, peut } = useEquipe();
  const theme = useTheme();
  // Apps iOS / Android : message neutre, sans invitation à payer (paiement sur le site uniquement)
  const web = Platform.OS === 'web';
  const message = abonnement ? messageAbonnement(abonnement, { neutre: !web }) : null;
  // Employé : l'accès dépend du propriétaire, pas de son propre essai
  if (!abonnement || !message || !peut('abonnement')) return null;
  const expire = abonnement.etat === 'expire';
  const couleur = expire ? theme.danger : theme.warning;

  return (
    <Pressable onPress={() => router.push('/abonnement')} accessibilityRole="button"
      accessibilityLabel={`${message} ${!web ? 'Voir mon accès' : expire ? "S'abonner" : 'Voir les offres'}`}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.three,
        borderRadius: Rayons.moyen, borderWidth: 1, borderColor: couleur, backgroundColor: theme.backgroundElement,
        opacity: pressed ? 0.8 : 1,
      })}>
      <Icone nom={expire ? 'alerte' : 'abonnement'} taille={20} couleur={couleur} />
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText type="small">{message}</ThemedText>
        <ThemedText type="smallBold" style={{ color: couleur }}>{!web ? 'Voir mon accès' : expire ? "S'abonner" : 'Voir les offres'}</ThemedText>
      </View>
      <Icone nom="suivant" taille={16} couleur={theme.textSecondary} />
    </Pressable>
  );
}

/** Accès expiré : dit dès l'ouverture d'un écran de saisie (vente, facture, proforma), avant de remplir quoi que ce soit.
 * Propriétaire : bandeau vers l'accès ; employé : message simple (l'accès dépend du propriétaire). */
export function AccesExpire() {
  const { abonnement, peut } = useEquipe();
  if (abonnement?.etat !== 'expire') return null;
  return peut('abonnement') ? <BandeauAbonnement /> : <Alerte>Votre accès a expiré : vos données sont en lecture seule.</Alerte>;
}
