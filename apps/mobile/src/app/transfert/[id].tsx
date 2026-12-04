import { chargerTransfert, formaterQuantite } from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { router, Stack, useLocalSearchParams } from 'expo-router';

import { useNomEmplacement } from '@/components/emplacements';
import { ThemedText } from '@/components/themed-text';
import { Carte, ChargementPlein, Ecran, ErreurChargement, Info, LigneListe, Section } from '@/components/ui';
import { supabase } from '@/lib/supabase';

export default function DetailTransfert() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const nomEmplacement = useNomEmplacement();
  const { donnees, erreur, recharger } = useDonnees(() => chargerTransfert(supabase, id), [id]);
  if (erreur && !donnees) return <Ecran><ErreurChargement message={erreur} reessayer={recharger} /></Ecran>;
  if (!donnees) return <ChargementPlein />;
  const { transfert: t, lignes } = donnees;
  return (
    <Ecran rafraichir={recharger}>
      <Stack.Screen options={{ title: t.numero }} />
      <Carte>
        <Info libelle="De" valeur={nomEmplacement(t.source_id)} />
        <Info libelle="Vers" valeur={nomEmplacement(t.destination_id)} />
        <Info libelle="Date" valeur={new Date(t.created_at).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })} />
        {!!t.notes && <ThemedText type="small" themeColor="textSecondary">{t.notes}</ThemedText>}
      </Carte>
      <Section titre={`Produits (${lignes.length})`}>
        {lignes.map((l) => (
          <LigneListe key={l.produit_id} titre={l.produits?.nom ?? ''} droite={`${formaterQuantite(l.quantite)} ${l.produits?.unite ?? ''}`}
            onPress={() => router.push(`/produit/${l.produit_id}`)} />
        ))}
      </Section>
    </Ecran>
  );
}
