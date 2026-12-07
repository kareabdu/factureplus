import { journalEquipe, LIBELLES_ACTION_JOURNAL, listerMembres } from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';

import { Alerte, Ecran, LigneListe, Pastilles, Vide } from '@/components/ui';
import { useEquipe } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

/** Journal d'activité (gérant, propriétaire) : annulations, suppressions, ajustements de stock et de caisse, équipe. */
export default function Journal() {
  const { equipeId } = useEquipe();
  const [utilisateur, setUtilisateur] = useState('');
  const membres = useDonnees(() => listerMembres(supabase, equipeId), [equipeId]);
  const journal = useDonnees(() => journalEquipe(supabase, equipeId, { utilisateurId: utilisateur || null, limite: 200 }), [equipeId, utilisateur]);
  const { recharger } = journal;
  const rafraichir = useCallback(() => recharger(), [recharger]);

  return (
    <Ecran enTete rafraichir={rafraichir}>
      {(membres.donnees?.length ?? 0) > 1 && (
        <Pastilles options={[{ code: '', libelle: 'Tout le monde' }, ...(membres.donnees ?? []).map((m) => ({ code: m.user_id, libelle: m.nom }))]}
          valeur={utilisateur} onChange={setUtilisateur} />
      )}
      {journal.erreur && <Alerte>{journal.erreur}</Alerte>}
      {journal.donnees?.length === 0 && <Vide icone="mouvements" titre="Rien à signaler" texte="Les actions sensibles de l'équipe apparaissent ici." />}
      {(journal.donnees ?? []).map((j) => (
        <LigneListe key={j.id} titre={j.libelle}
          sousTitre={`${new Date(j.created_at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · ${j.auteur} · ${LIBELLES_ACTION_JOURNAL[j.action] ?? j.action}`}
          onPress={j.objet_type === 'document' && j.objet_id ? () => router.push(`/document/${j.objet_id}`)
            : j.objet_type === 'produit' && j.objet_id ? () => router.push(`/produit/${j.objet_id}`) : undefined} />
      ))}
    </Ecran>
  );
}
