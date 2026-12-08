import { chargerSieges, emplacementsMax, FORMULES, LIBELLES_TYPE_EMPLACEMENT } from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Alerte, Badge, Bouton, Ecran, LigneListe } from '@/components/ui';
import { useEquipe } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

/**
 * Emplacements de stock : boutiques, dépôts, entrepôts. Dès deux emplacements actifs, ventes, achats,
 * inventaires et transferts proposent le choix de l'emplacement.
 */
export default function Emplacements() {
  const { equipeId, emplacements, multiEmplacements, rafraichirEmplacements } = useEquipe();
  // Barème de la formule : nombre d'emplacements actifs (essai : illimité)
  const formule = useDonnees(() => chargerSieges(supabase, equipeId), [equipeId]);
  const max = formule.donnees && !formule.donnees.illimite ? emplacementsMax(formule.donnees.formule) : null;
  const complet = max !== null && emplacements.filter((x) => x.actif).length >= max;
  useFocusEffect(useCallback(() => { void rafraichirEmplacements(); }, [rafraichirEmplacements]));

  return (
    <Ecran enTete rafraichir={rafraichirEmplacements}>
      <ThemedText type="small" themeColor="textSecondary">
        Boutiques, dépôts et entrepôts où vous gardez du stock. Avec un seul emplacement, rien ne change dans l&apos;application.
      </ThemedText>
      {!multiEmplacements && (
        <Alerte type="info">Ajoutez un deuxième emplacement (dépôt, autre boutique…) pour suivre le stock de chacun et faire des transferts.</Alerte>
      )}
      {max !== null && formule.donnees && (
        <Alerte type={complet ? 'attention' : 'info'}>
          {`Formule ${FORMULES[formule.donnees.formule].libelle} : ${max} emplacement(s) actif(s) au plus.${complet ? ' Passez à la formule supérieure pour en ajouter.' : ''}`}
        </Alerte>
      )}
      <Bouton titre="Nouvel emplacement" icone="ajouter" desactive={complet} onPress={() => router.push('/emplacement/editer')} />
      {emplacements.map((e) => (
        <LigneListe key={e.id} icone="emplacement" titre={e.nom}
          sousTitre={[LIBELLES_TYPE_EMPLACEMENT[e.type], e.adresse].filter(Boolean).join(' · ')}
          badge={e.principal ? <Badge libelle="Principal" ton="info" /> : !e.actif ? <Badge libelle="Désactivé" /> : undefined}
          onPress={() => router.push({ pathname: '/emplacement/editer', params: { id: e.id } })} />
      ))}
    </Ecran>
  );
}
