import { accepterInvitation, creerEquipe, LIBELLES_ROLE, mesInvitations, trouverDevise } from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Alerte, Bouton, Carte, ChargementPlein, Champ, ChoixDevise, Ecran, Lien, Logo } from '@/components/ui';
import { useEquipe, useSession } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

/** Première connexion : invitations reçues (rejoindre une boutique), sinon création de l'entreprise (équipe). */
export default function Bienvenue() {
  const { rafraichir, changerEquipe } = useEquipe();
  const invitations = useDonnees(() => mesInvitations(supabase), []);
  const [nouvelle, setNouvelle] = useState(false);
  const { deconnecter } = useSession();
  const [nom, setNom] = useState('');
  const [devise, setDevise] = useState('XOF');
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(false);

  async function creer() {
    if (nom.trim().length < 2) return setErreur("Indiquez le nom de votre commerce.");
    setErreur(null);
    setChargement(true);
    try {
      await creerEquipe(supabase, nom.trim(), devise, trouverDevise(devise)?.symbole ?? devise);
      await rafraichir();
    } catch (e) {
      setErreur((e as Error).message);
      setChargement(false);
    }
  }

  async function rejoindre(id: string) {
    setErreur(null);
    setChargement(true);
    try {
      await changerEquipe(await accepterInvitation(supabase, id));
    } catch (e) {
      setErreur((e as Error).message);
      setChargement(false);
    }
  }

  if (invitations.chargement) return <ChargementPlein />;
  const liste = invitations.donnees ?? [];
  if (liste.length && !nouvelle) {
    return (
      <Ecran>
        <Logo />
        <ThemedText type="subtitle">Vous êtes invité</ThemedText>
        {erreur && <Alerte>{erreur}</Alerte>}
        {liste.map((i) => (
          <Carte key={i.id} titre={i.equipe_nom}>
            <ThemedText type="small" themeColor="textSecondary">
              {LIBELLES_ROLE[i.role]}{i.invite_par ? ` · invité par ${i.invite_par}` : ''}
            </ThemedText>
            <Bouton titre="Rejoindre la boutique" onPress={() => void rejoindre(i.id)} chargement={chargement} />
          </Carte>
        ))}
        <Lien titre="Créer plutôt ma propre boutique" onPress={() => setNouvelle(true)} />
        <Lien titre="Se déconnecter" onPress={deconnecter} />
      </Ecran>
    );
  }

  return (
    <Ecran>
      <Logo />
      <ThemedText type="subtitle">Bienvenue !</ThemedText>
      <ThemedText themeColor="textSecondary">
        Comment s&apos;appelle votre commerce ? Ce nom apparaîtra sur vos factures (modifiable plus tard).
      </ThemedText>
      {erreur && <Alerte>{erreur}</Alerte>}
      <Champ libelle="Nom du commerce" value={nom} onChangeText={setNom} placeholder="Ex. Quincaillerie Diallo" autoCapitalize="words" />
      <ChoixDevise valeur={devise} onChange={setDevise} />
      <Bouton titre="Commencer" onPress={creer} chargement={chargement} />
      <Lien titre="Se déconnecter" onPress={deconnecter} />
    </Ecran>
  );
}
