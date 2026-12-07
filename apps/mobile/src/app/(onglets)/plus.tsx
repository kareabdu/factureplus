import { LIBELLES_ETATS_ACCES, LIBELLES_ROLE, LIBELLES_THEMES, modifierParametres, type PreferenceTheme } from '@factureplus/core';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Platform, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Ecran, Interrupteur, LigneListe, Pastilles, Section } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { confirmer, signalerErreur } from '@/lib/confirmer';
import { useEquipe, useSession } from '@/lib/espace';
import { useInstallation } from '@/lib/installation';
import { oublierAppareilPush, usePreferenceNotifications } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';
import { useThemeApp } from '@/lib/theme';

export default function Plus() {
  const { deconnecter, email } = useSession();
  const { equipeId, parametres, abonnement, estAdmin, rafraichir, emplacements, multiEmplacements, peut, equipes, equipe, changerEquipe } = useEquipe();
  const { preference, changerPreference } = useThemeApp();
  const notifications = usePreferenceNotifications();
  const installer = useInstallation();

  return (
    <Ecran onglets>
      <ThemedText type="subtitle">Plus</ThemedText>
      {equipes.length > 1 && (
        <Pastilles libelle="Boutique" options={equipes.map((x) => ({ code: x.id, libelle: `${x.nom} · ${LIBELLES_ROLE[x.role]}` }))}
          valeur={equipe?.id ?? ''} onChange={(id) => { changerEquipe(id).catch((e) => signalerErreur(e, 'Boutique')); }} />
      )}

      <Section titre="Caisse">
        <LigneListe icone="paiement" titre="Vendre (caisse)" sousTitre="Vente au comptoir et ticket de caisse" onPress={() => router.push('/vendre')} />
      </Section>

      {peut('stock') && <Section titre="Stock">
        <LigneListe icone="mouvements" titre="Mouvements de stock" sousTitre="Entrées, sorties, ajustements" onPress={() => router.push('/mouvements')} />
        <LigneListe icone="inventaire" titre="Inventaires" sousTitre="Compter le stock et corriger les écarts" onPress={() => router.push('/inventaires')} />
        {multiEmplacements && <LigneListe icone="transfert" titre="Transferts" sousTitre="Déplacer du stock entre emplacements" onPress={() => router.push('/transferts')} />}
        <LigneListe icone="emplacement" titre="Emplacements" sousTitre={multiEmplacements ? `${emplacements.filter((e) => e.actif).length} emplacements` : 'Boutiques, dépôts, entrepôts'}
          onPress={() => router.push('/emplacements')} />
        <LigneListe icone="alerte" titre="Alertes de stock" onPress={() => router.push('/alertes')} />
        <LigneListe icone="categorie" titre="Catégories" onPress={() => router.push('/categories')} />
        <LigneListe icone="tableur" titre="Importer / exporter les produits" sousTitre="Fichier Excel ou CSV" onPress={() => router.push('/import-export')} />
      </Section>}

      {peut('achats') && <Section titre="Achats, dépenses et trésorerie">
        <LigneListe icone="achats" titre="Achats fournisseurs" sousTitre="Réceptions de marchandises" onPress={() => router.push('/achats')} />
        <LigneListe icone="depense" titre="Dépenses" sousTitre="Loyer, salaires, transport…" onPress={() => router.push('/depenses')} />
        <LigneListe icone="tresorerie" titre="Trésorerie" sousTitre="Caisse, Wave, Orange Money, banque" onPress={() => router.push('/tresorerie')} />
      </Section>}

      <Section titre="Tiers">
        {peut('fournisseurs') && <LigneListe icone="fournisseur" titre="Fournisseurs" onPress={() => router.push('/fournisseurs')} />}
        <LigneListe icone="client" titre="Clients" onPress={() => router.push('/clients')} />
      </Section>

      <Section titre="Réglages">
        {peut('parametres') && <LigneListe icone="reglages" titre="Entreprise et factures" sousTitre={parametres?.nom_entreprise} onPress={() => router.push('/parametres')} />}
        {peut('equipe') && <LigneListe icone="client" titre="Équipe" sousTitre="Vendeurs, gérants, invitations" onPress={() => router.push('/equipe')} />}
        {peut('journal') && <LigneListe icone="mouvements" titre="Journal d'activité" sousTitre="Annulations, suppressions, ajustements" onPress={() => router.push('/journal')} />}
        {peut('abonnement') && <LigneListe icone="abonnement" titre="Abonnement"
          sousTitre={abonnement ? `${LIBELLES_ETATS_ACCES[abonnement.etat]}${abonnement.fin ? ` · jusqu'au ${abonnement.fin.toLocaleDateString('fr-FR')}` : ''}` : undefined}
          onPress={() => router.push('/abonnement')} />}
        <LigneListe icone="compte" titre="Mon compte" sousTitre={email} onPress={() => router.push('/compte')} />
        {estAdmin && <LigneListe icone="admin" titre="Administration" sousTitre="Comptes, abonnements, paiements" onPress={() => router.push('/admin')} />}
        {peut('parametres') && <Interrupteur libelle="Autoriser le stock négatif" aide="Vendre même quand le stock est épuisé (la quantité passe sous zéro)"
          valeur={parametres?.autoriser_stock_negatif ?? true}
          onChange={(autoriser_stock_negatif) => {
            modifierParametres(supabase, equipeId, { autoriser_stock_negatif }).then(rafraichir).catch((e) => signalerErreur(e, 'Stock négatif'));
          }} />}
        {notifications.disponible && (
          <Interrupteur libelle="Notifications de stock" aide="Stock bas et rupture, sur ce téléphone"
            valeur={notifications.actif}
            onChange={(v) => { if (!notifications.enCours) notifications.basculer(v).catch((e) => signalerErreur(e, 'Notifications')); }} />
        )}
        <Pastilles libelle="Apparence" options={(Object.keys(LIBELLES_THEMES) as PreferenceTheme[]).map((code) => ({ code, libelle: LIBELLES_THEMES[code] }))}
          valeur={preference} onChange={changerPreference} />
      </Section>

      {installer && (
        // Navigateur compatible (Android) : application sur l'écran d'accueil
        <LigneListe icone="installer" titre="Installer l'application" sousTitre="Raccourci sur l'écran d'accueil"
          onPress={() => { installer().catch((e) => signalerErreur(e, 'Installation')); }} />
      )}

      {Platform.OS === 'web' && (
        // Navigateur sur téléphone : retour au site complet (version ordinateur), mémorisé
        <LigneListe icone="ecran" titre="Version ordinateur du site" sousTitre="Tableaux, impressions, import / export"
          onPress={() => {
            try { localStorage.setItem('factureplus.version', 'ordinateur'); } catch { /* stockage indisponible */ }
            window.location.href = '/tableau-de-bord';
          }} />
      )}

      <LigneListe icone="deconnexion" titre="Se déconnecter" onPress={async () => {
        if (await confirmer('Se déconnecter', 'Voulez-vous vous déconnecter ?', 'Se déconnecter')) {
          await oublierAppareilPush();
          await deconnecter();
        }
      }} />

      <View style={{ alignItems: 'center', marginTop: Spacing.two }}>
        <ThemedText type="small" themeColor="textSecondary">FacturePlus {Constants.expoConfig?.version ?? ''}</ThemedText>
      </View>
    </Ecran>
  );
}
