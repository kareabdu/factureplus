import { accepterInvitation, chargerSieges, LIBELLES_ROLE, mesInvitations } from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { useState } from 'react';

import { Alerte, Bouton, Carte } from '@/components/ui';
import { ThemedText } from '@/components/themed-text';
import { useEquipe } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

/**
 * Équipe à plusieurs, à l'accueil : invitation à rejoindre une autre boutique, ou employé au-delà des sièges payés
 * par le propriétaire (lecture seule).
 */
export function BandeauEquipe() {
  const { equipeId, role, changerEquipe } = useEquipe();
  const invitations = useDonnees(() => mesInvitations(supabase), []);
  const sieges = useDonnees(async () => (role && role !== 'proprietaire' ? chargerSieges(supabase, equipeId) : null), [equipeId, role]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const i = invitations.donnees?.[0];
  const s = sieges.donnees;

  return (
    <>
      {s && !s.illimite && s.employes > s.payes && (
        <Alerte>Siège non payé : vous ne pouvez plus rien modifier. Demandez au propriétaire d&apos;ajouter un siège à son abonnement.</Alerte>
      )}
      {i && (
        <Carte titre={`Invitation : ${i.equipe_nom}`}>
          <ThemedText type="small" themeColor="textSecondary">
            {LIBELLES_ROLE[i.role]}{i.invite_par ? ` · invité par ${i.invite_par}` : ''}
          </ThemedText>
          {erreur && <Alerte>{erreur}</Alerte>}
          <Bouton titre="Rejoindre la boutique" chargement={occupe} onPress={async () => {
            setOccupe(true);
            try { await changerEquipe(await accepterInvitation(supabase, i.id)); } catch (e) { setErreur((e as Error).message); setOccupe(false); }
          }} />
        </Carte>
      )}
    </>
  );
}
