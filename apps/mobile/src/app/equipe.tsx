import {
  annulerInvitation, changerRoleMembre, chargerSieges, definirEmplacementsMembre, DESCRIPTIONS_ROLE, formaterMontant, inviterMembre, LIBELLES_ROLE,
  FORMULES, listerInvitations, listerMembres, retirerMembre, type RoleEquipe,
} from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { useCallback, useState } from 'react';
import { Platform, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Alerte, Badge, Bouton, Carte, Champ, Ecran, LigneListe, Pastilles, Section } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { confirmer } from '@/lib/confirmer';
import { useEquipe, useSession } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

type RoleInvite = Exclude<RoleEquipe, 'proprietaire'>;
const ROLES: { code: RoleInvite; libelle: string }[] = [
  { code: 'membre', libelle: LIBELLES_ROLE.membre },
  { code: 'admin', libelle: LIBELLES_ROLE.admin },
];

/** Équipe (propriétaire) : membres, rôles, invitations par e-mail, formule. Changement de formule : sur le site. */
export default function Equipe() {
  const { equipeId, emplacements } = useEquipe();
  const actifs = emplacements.filter((x) => x.actif);
  const { userId } = useSession();
  const theme = useTheme();
  const membres = useDonnees(() => listerMembres(supabase, equipeId), [equipeId]);
  const invitations = useDonnees(() => listerInvitations(supabase, equipeId), [equipeId]);
  const sieges = useDonnees(() => chargerSieges(supabase, equipeId), [equipeId]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<RoleInvite>('membre');
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const { recharger: rm } = membres;
  const { recharger: ri } = invitations;
  const { recharger: rs } = sieges;
  const rafraichir = useCallback(() => Promise.all([rm(), ri(), rs()]), [rm, ri, rs]);

  async function action(fn: () => Promise<unknown>, succes?: string) {
    setErreur(null);
    setMessage(null);
    setOccupe(true);
    try {
      await fn();
      if (succes) setMessage(succes);
      await rafraichir();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setOccupe(false);
    }
  }

  const s = sieges.donnees;
  const complet = !!s && !s.illimite && s.payes - s.employes - s.invitations <= 0;

  return (
    <Ecran enTete rafraichir={rafraichir}>
      {erreur && <Alerte>{erreur}</Alerte>}
      {message && <Alerte type="succes">{message}</Alerte>}

      {s && (
        <Carte titre={s.illimite ? 'Essai gratuit' : `Formule ${FORMULES[s.formule].libelle}`}>
          <ThemedText type="small" themeColor="textSecondary">
            {s.illimite
              ? `Invitez autant d'employés que vous voulez. Ensuite : Solo (vous seul), Équipe (jusqu'à 3 utilisateurs) ou Pro (jusqu'à 10).`
              : `${FORMULES[s.formule].utilisateurs} utilisateur(s), vous compris : ${s.employes} employé(s)${s.invitations ? ` + ${s.invitations} invitation(s)` : ''} sur ${s.payes} place(s).`}
          </ThemedText>
          {!s.illimite && s.employes > s.payes && (
            <ThemedText type="small" style={{ color: theme.danger }}>Vos employés sont en lecture seule : passez à la formule supérieure.</ThemedText>
          )}
          {!s.illimite && s.formule !== 'pro' && Platform.OS === 'web' && (
            <Bouton titre="Changer de formule" variante="secondaire" onPress={() => { window.location.href = '/abonnement'; }} />
          )}
          {!s.illimite && s.formule !== 'pro' && Platform.OS !== 'web' && (
            <ThemedText type="small" themeColor="textSecondary">La formule se change depuis votre espace sur le site FacturePlus.</ThemedText>
          )}
        </Carte>
      )}

      <Section titre="Inviter un membre">
        <Champ libelle="E-mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
          placeholder="vendeur@exemple.sn" aide="L'invité crée son compte (ou se connecte) avec cette adresse." />
        <Pastilles libelle="Rôle" options={ROLES} valeur={role} onChange={setRole} />
        <ThemedText type="small" themeColor="textSecondary">{DESCRIPTIONS_ROLE[role]}</ThemedText>
        <Bouton titre="Envoyer l'invitation" icone="ajouter" chargement={occupe} desactive={!email.trim() || complet}
          onPress={() => void action(async () => { await inviterMembre(supabase, equipeId, email, role); setEmail(''); }, `Invitation envoyée à ${email.trim()}.`)} />
        {complet && <ThemedText type="small" themeColor="textSecondary">Votre formule est complète.</ThemedText>}
      </Section>

      <Section titre="Membres">
        {(membres.donnees ?? []).map((m) => (
          <View key={m.membre_id} style={{ gap: Spacing.one }}>
            <LigneListe icone="client" titre={`${m.nom}${m.user_id === userId ? ' (vous)' : ''}`} sousTitre={m.email}
              badge={<Badge libelle={LIBELLES_ROLE[m.role]} ton={m.role === 'proprietaire' ? 'info' : 'neutre'} />} />
            {m.role !== 'proprietaire' && actifs.length > 1 && (
              <Pastilles libelle="Emplacements" valeur={m.emplacements?.length === 1 ? m.emplacements[0] : m.emplacements?.length ? 'plusieurs' : ''}
                options={[{ code: '', libelle: 'Tous' }, ...actifs.map((x) => ({ code: x.id, libelle: x.nom })),
                  ...(m.emplacements && m.emplacements.length > 1 ? [{ code: 'plusieurs', libelle: `${m.emplacements.length} choisis` }] : [])]}
                onChange={(v) => { if (v !== 'plusieurs') void action(() => definirEmplacementsMembre(supabase, m.membre_id, v ? [v] : []), 'Emplacements modifiés.'); }} />
            )}
            {m.role !== 'proprietaire' && (
              <View style={{ flexDirection: 'row', gap: Spacing.two }}>
                <View style={{ flex: 1 }}>
                  <Bouton titre={m.role === 'membre' ? 'Passer gérant' : 'Passer vendeur'} variante="secondaire"
                    onPress={() => void action(() => changerRoleMembre(supabase, m.membre_id, m.role === 'membre' ? 'admin' : 'membre'), 'Rôle modifié.')} />
                </View>
                <View style={{ flex: 1 }}>
                  <Bouton titre="Retirer" variante="danger" onPress={async () => {
                    if (await confirmer('Retirer', `Retirer ${m.nom} de la boutique ? Il n'aura plus accès à vos données.`, 'Retirer')) {
                      await action(() => retirerMembre(supabase, m.membre_id), `${m.nom} a été retiré.`);
                    }
                  }} />
                </View>
              </View>
            )}
          </View>
        ))}
      </Section>

      {(invitations.donnees?.length ?? 0) > 0 && (
        <Section titre="Invitations en attente">
          {(invitations.donnees ?? []).map((i) => (
            <LigneListe key={i.id} icone="notification" titre={i.email}
              sousTitre={`${LIBELLES_ROLE[i.role]} · expire le ${new Date(i.expire_le).toLocaleDateString('fr-FR')}`}
              onPress={async () => {
                if (await confirmer('Invitation', `Annuler l'invitation de ${i.email} ?`, 'Annuler l’invitation')) {
                  await action(() => annulerInvitation(supabase, i.id), 'Invitation annulée.');
                }
              }} />
          ))}
        </Section>
      )}
    </Ecran>
  );
}
