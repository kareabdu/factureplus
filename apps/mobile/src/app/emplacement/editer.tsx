import {
  creerEmplacement, definirEmplacementPrincipal, LIBELLES_TYPE_EMPLACEMENT, modifierEmplacement, supprimerEmplacement,
  type TypeEmplacement,
} from '@factureplus/core';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Alerte, Bouton, Champ, Ecran, Pastilles } from '@/components/ui';
import { confirmer, signalerErreur, vibrerSucces } from '@/lib/confirmer';
import { useEquipe } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

const TYPES = (Object.entries(LIBELLES_TYPE_EMPLACEMENT) as [TypeEmplacement, string][]).map(([code, libelle]) => ({ code, libelle }));

/** Création (sans id) ou modification d'un emplacement : nom, type, adresse ; principal, désactivation, suppression. */
export default function EditerEmplacement() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { equipeId, emplacements, rafraichirEmplacements } = useEquipe();
  const e = id ? emplacements.find((x) => x.id === id) ?? null : null;
  const [nom, setNom] = useState(e?.nom ?? '');
  const [type, setType] = useState<TypeEmplacement>(e?.type ?? 'depot');
  const [adresse, setAdresse] = useState(e?.adresse ?? '');
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);

  async function executer(cle: string, fn: () => Promise<unknown>, fermer = true) {
    setErreur(null);
    setOccupe(cle);
    try {
      await fn();
      await rafraichirEmplacements();
      vibrerSucces();
      if (fermer) router.back();
    } catch (err) {
      setErreur((err as Error).message);
    } finally {
      setOccupe(null);
    }
  }

  function enregistrer() {
    if (!nom.trim()) return setErreur("Indiquez le nom de l'emplacement.");
    void executer('enregistrer', async () => {
      try {
        if (e) await modifierEmplacement(supabase, e.id, { nom, type, adresse });
        else await creerEmplacement(supabase, equipeId, { nom, type, adresse });
      } catch (err) {
        throw /duplicate|unique/i.test((err as Error).message) ? new Error('Un emplacement porte déjà ce nom.') : err;
      }
    });
  }

  return (
    <Ecran pied={<Bouton titre="Enregistrer" onPress={enregistrer} chargement={occupe === 'enregistrer'} />}>
      {erreur && <Alerte>{erreur}</Alerte>}
      <Champ libelle="Nom" value={nom} onChangeText={setNom} placeholder="Ex. Dépôt Thiaroye, Boutique Sandaga" maxLength={100} autoFocus={!e} />
      <Pastilles libelle="Type" options={TYPES} valeur={type} onChange={setType} />
      <Champ libelle="Adresse" value={adresse} onChangeText={setAdresse} maxLength={300} />
      {e && !e.principal && e.actif && (
        <Bouton titre="Définir comme principal" variante="secondaire" chargement={occupe === 'principal'}
          onPress={() => void executer('principal', () => definirEmplacementPrincipal(supabase, e.id), false)} />
      )}
      {e && !e.principal && (
        <Bouton titre={e.actif ? 'Désactiver' : 'Réactiver'} variante="secondaire" chargement={occupe === 'actif'}
          onPress={() => void executer('actif', () => modifierEmplacement(supabase, e.id, { actif: !e.actif }))} />
      )}
      {e && !e.principal && (
        <Bouton titre="Supprimer" variante="danger" chargement={occupe === 'supprimer'}
          onPress={async () => {
            if (!(await confirmer('Supprimer', `Supprimer « ${e.nom} » ?`, 'Supprimer', true))) return;
            void executer('supprimer', async () => {
              try { await supprimerEmplacement(supabase, e.id); }
              catch { throw new Error('Cet emplacement a déjà servi (stock, ventes ou mouvements) : désactivez-le plutôt.'); }
            }).catch(signalerErreur);
          }} />
      )}
    </Ecran>
  );
}
