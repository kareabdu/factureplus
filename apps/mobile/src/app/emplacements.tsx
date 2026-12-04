import { LIBELLES_TYPE_EMPLACEMENT } from '@factureplus/core';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Alerte, Badge, Bouton, Ecran, LigneListe } from '@/components/ui';
import { useEquipe } from '@/lib/espace';

/**
 * Emplacements de stock : boutiques, dépôts, entrepôts. Dès deux emplacements actifs, ventes, achats,
 * inventaires et transferts proposent le choix de l'emplacement.
 */
export default function Emplacements() {
  const { emplacements, multiEmplacements, rafraichirEmplacements } = useEquipe();
  useFocusEffect(useCallback(() => { void rafraichirEmplacements(); }, [rafraichirEmplacements]));

  return (
    <Ecran enTete rafraichir={rafraichirEmplacements}>
      <ThemedText type="small" themeColor="textSecondary">
        Boutiques, dépôts et entrepôts où vous gardez du stock. Avec un seul emplacement, rien ne change dans l&apos;application.
      </ThemedText>
      {!multiEmplacements && (
        <Alerte type="info">Ajoutez un deuxième emplacement (dépôt, autre boutique…) pour suivre le stock de chacun et faire des transferts.</Alerte>
      )}
      <Bouton titre="Nouvel emplacement" icone="ajouter" onPress={() => router.push('/emplacement/editer')} />
      {emplacements.map((e) => (
        <LigneListe key={e.id} icone="emplacement" titre={e.nom}
          sousTitre={[LIBELLES_TYPE_EMPLACEMENT[e.type], e.adresse].filter(Boolean).join(' · ')}
          badge={e.principal ? <Badge libelle="Principal" ton="info" /> : !e.actif ? <Badge libelle="Désactivé" /> : undefined}
          onPress={() => router.push({ pathname: '/emplacement/editer', params: { id: e.id } })} />
      ))}
    </Ecran>
  );
}
