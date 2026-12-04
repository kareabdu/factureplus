import { listerTransferts } from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { useNomEmplacement } from '@/components/emplacements';
import { ThemedText } from '@/components/themed-text';
import { Bouton, Ecran, ErreurChargement, LigneListe, Vide } from '@/components/ui';
import { useEquipe } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

export default function Transferts() {
  const { equipeId } = useEquipe();
  const nomEmplacement = useNomEmplacement();
  const { donnees, chargement, erreur, recharger } = useDonnees(() => listerTransferts(supabase, equipeId), [equipeId]);
  useFocusEffect(useCallback(() => { void recharger(); }, [recharger]));

  return (
    <Ecran enTete rafraichir={recharger}>
      <ThemedText type="small" themeColor="textSecondary">
        Déplacez de la marchandise d&apos;un emplacement à un autre (dépôt → boutique…).
      </ThemedText>
      <Bouton titre="Nouveau transfert" icone="transfert" onPress={() => router.push('/transfert/nouveau')} />
      {erreur && <ErreurChargement message={erreur} reessayer={recharger} />}
      {!chargement && donnees?.length === 0 && <Vide icone="transfert" titre="Aucun transfert" />}
      {donnees?.map((t) => (
        <LigneListe key={t.id} titre={t.numero}
          sousTitre={`${nomEmplacement(t.source_id)} → ${nomEmplacement(t.destination_id)}`}
          droite={new Date(t.created_at).toLocaleDateString('fr-FR')}
          onPress={() => router.push(`/transfert/${t.id}`)} />
      ))}
    </Ecran>
  );
}
