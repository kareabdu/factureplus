import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type Theme } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { CLAVIER_NATIF, ChargementPlein } from '@/components/ui';
import { useRetourApresConnexion } from '@/lib/apres-connexion';
import { Fournisseurs, useEquipe, useSession } from '@/lib/espace';
import { useLienRecuperation } from '@/lib/lien-recuperation';
import { useNotificationsStock } from '@/lib/notifications';
import { ThemeApp, useThemeApp } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const app = (
    <ThemeApp>
      <ThemeNavigation>
        <Fournisseurs>
          <Navigation />
        </Fournisseurs>
        <AnimatedSplashOverlay />
      </ThemeNavigation>
    </ThemeApp>
  );
  // Gestion native du clavier (champs et boutons gardés au-dessus du clavier), si présente dans ce build
  return CLAVIER_NATIF ? <KeyboardProvider>{app}</KeyboardProvider> : app;
}

function ThemeNavigation({ children }: { children: ReactNode }) {
  const { schema, couleurs } = useThemeApp();
  const base = schema === 'sombre' ? DarkTheme : DefaultTheme;
  const theme: Theme = {
    ...base,
    dark: schema === 'sombre',
    colors: {
      ...base.colors,
      primary: couleurs.primary,
      background: couleurs.background,
      card: couleurs.backgroundElement,
      text: couleurs.text,
      border: couleurs.border,
      notification: couleurs.danger,
    },
  };
  return (
    <ThemeProvider value={theme}>
      <StatusBar style={schema === 'sombre' ? 'light' : 'dark'} />
      {children}
    </ThemeProvider>
  );
}

/**
 * Quatre états :
 *  - non connecté             → connexion / inscription / mot de passe oublié
 *  - session ouverte par le lien « Mot de passe oublié » → nouveau mot de passe uniquement
 *  - connecté sans entreprise → création de l'entreprise
 *  - connecté avec entreprise → onglets et écrans de l'application
 */
function Navigation() {
  const { session, userId, chargement: chargementSession, reinitialisation } = useSession();
  const { equipe, chargement, erreur, abonnement, peut } = useEquipe();
  const connecte = !!session;
  const accesEspace = connecte && !reinitialisation;
  const pret = accesEspace && !!equipe;
  useLienRecuperation();
  // Propriétaire dont l'accès finit bientôt ou a expiré (un employé dépend de l'abonnement du propriétaire)
  useRetourApresConnexion(pret, abonnement ? abonnement.avertir && abonnement.etat !== 'admin' && peut('abonnement') : null);
  useNotificationsStock(pret, equipe?.id ?? null, userId);

  if (chargementSession || (connecte && chargement && !erreur)) return <ChargementPlein />;

  const modal = { presentation: 'modal' as const, headerShown: true };

  return (
    <Stack screenOptions={{ headerShown: false, headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Protected guard={!connecte}>
        <Stack.Screen name="connexion" />
        <Stack.Screen name="inscription" />
        <Stack.Screen name="mot-de-passe-oublie" />
      </Stack.Protected>

      <Stack.Protected guard={connecte && reinitialisation}>
        <Stack.Screen name="nouveau-mot-de-passe" />
      </Stack.Protected>

      <Stack.Protected guard={accesEspace && !equipe}>
        <Stack.Screen name="bienvenue" />
      </Stack.Protected>

      <Stack.Protected guard={pret}>
        <Stack.Screen name="(onglets)" />
        <Stack.Screen name="produit/[id]" options={{ headerShown: true, title: 'Produit' }} />
        <Stack.Screen name="produit/editer" options={{ ...modal, title: 'Produit' }} />
        <Stack.Screen name="produit/mouvement" options={{ ...modal, title: 'Mouvement de stock' }} />
        <Stack.Screen name="document/[id]" options={{ headerShown: true, title: 'Document' }} />
        <Stack.Screen name="document/editer" options={{ headerShown: true, title: 'Document' }} />
        <Stack.Screen name="document/reglement" options={{ ...modal, title: 'Encaisser' }} />
        <Stack.Screen name="document/livraison" options={{ ...modal, title: 'Bon de livraison' }} />
        <Stack.Screen name="document/credit" options={{ ...modal, title: 'Utiliser un crédit' }} />
        <Stack.Screen name="client/acompte" options={{ ...modal, title: 'Acompte' }} />
        <Stack.Screen name="document/article" options={{ headerShown: true, title: 'Article' }} />
        <Stack.Screen name="achats" options={{ headerShown: true, title: 'Achats' }} />
        <Stack.Screen name="achat/[id]" options={{ headerShown: true, title: 'Achat' }} />
        <Stack.Screen name="achat/editer" options={{ headerShown: true, title: 'Achat' }} />
        <Stack.Screen name="achat/lire-document" options={{ headerShown: true, title: 'Lire un document' }} />
        <Stack.Screen name="mouvements" options={{ headerShown: true, title: 'Mouvements de stock' }} />
        <Stack.Screen name="inventaires" options={{ headerShown: true, title: 'Inventaires' }} />
        <Stack.Screen name="inventaire/[id]" options={{ headerShown: true, title: 'Inventaire' }} />
        <Stack.Screen name="alertes" options={{ headerShown: true, title: 'Alertes de stock' }} />
        <Stack.Screen name="emplacements" options={{ headerShown: true, title: 'Emplacements' }} />
        <Stack.Screen name="emplacement/editer" options={{ ...modal, title: 'Emplacement' }} />
        <Stack.Screen name="transferts" options={{ headerShown: true, title: 'Transferts' }} />
        <Stack.Screen name="transfert/[id]" options={{ headerShown: true, title: 'Transfert' }} />
        <Stack.Screen name="transfert/nouveau" options={{ headerShown: true, title: 'Nouveau transfert' }} />
        <Stack.Screen name="vendre" options={{ headerShown: true, title: 'Vendre' }} />
        <Stack.Screen name="equipe" options={{ headerShown: true, title: 'Équipe' }} />
        <Stack.Screen name="journal" options={{ headerShown: true, title: "Journal d'activité" }} />
        <Stack.Screen name="tresorerie/index" options={{ headerShown: true, title: 'Trésorerie' }} />
        <Stack.Screen name="tresorerie/operation" options={{ ...modal, title: 'Opération' }} />
        <Stack.Screen name="tresorerie/compte" options={{ ...modal, title: 'Compte' }} />
        <Stack.Screen name="clients" options={{ headerShown: true, title: 'Clients' }} />
        <Stack.Screen name="client/[id]" options={{ headerShown: true, title: 'Client' }} />
        <Stack.Screen name="fournisseurs" options={{ headerShown: true, title: 'Fournisseurs' }} />
        <Stack.Screen name="fournisseur/[id]" options={{ headerShown: true, title: 'Fournisseur' }} />
        <Stack.Screen name="categories" options={{ headerShown: true, title: 'Catégories' }} />
        <Stack.Screen name="import-export" options={{ headerShown: true, title: 'Import / export' }} />
        <Stack.Screen name="parametres/index" options={{ headerShown: true, title: 'Entreprise et factures' }} />
        <Stack.Screen name="parametres/identite" options={{ headerShown: true, title: 'Identité' }} />
        <Stack.Screen name="parametres/coordonnees" options={{ headerShown: true, title: 'Coordonnées' }} />
        <Stack.Screen name="parametres/numerotation" options={{ headerShown: true, title: 'Numérotation' }} />
        <Stack.Screen name="parametres/taxe" options={{ headerShown: true, title: 'Taxe' }} />
        <Stack.Screen name="parametres/modeles" options={{ headerShown: true, title: 'Modèles de documents' }} />
        <Stack.Screen name="parametres/textes" options={{ headerShown: true, title: 'Textes des factures' }} />
        {/* Pas de glissement retour : il emportait l'écran pendant la signature au doigt */}
        <Stack.Screen name="signature" options={{ headerShown: true, title: 'Signature', gestureEnabled: false, fullScreenGestureEnabled: false }} />
        <Stack.Screen name="compte" options={{ headerShown: true, title: 'Mon compte' }} />
        <Stack.Screen name="depenses" options={{ headerShown: true, title: 'Dépenses' }} />
        <Stack.Screen name="depense/editer" options={{ ...modal, title: 'Dépense' }} />
        <Stack.Screen name="abonnement" options={{ headerShown: true, title: 'Abonnement' }} />
        <Stack.Screen name="admin" options={{ headerShown: true, title: 'Administration' }} />
        <Stack.Screen name="utilisateur/[id]" options={{ headerShown: true, title: 'Compte' }} />
        <Stack.Screen name="scanner" options={{ presentation: 'fullScreenModal', headerShown: false }} />
        <Stack.Screen name="choisir/produit" options={{ ...modal, title: 'Choisir un produit' }} />
        <Stack.Screen name="choisir/client" options={{ headerShown: true, title: 'Clients' }} />
        <Stack.Screen name="choisir/fournisseur" options={{ ...modal, title: 'Choisir un fournisseur' }} />
      </Stack.Protected>
    </Stack>
  );
}
