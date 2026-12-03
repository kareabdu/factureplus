import { LIEN_APP_STORE, versionPlusRecente } from '@factureplus/core';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';

import { Icone } from '@/components/icone';
import { ThemedText } from '@/components/themed-text';
import { Rayons, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const CLE_IGNOREE = 'factureplus.maj-ignoree';
const CLE_CACHE = 'factureplus.maj-app-store';
const DELAI_CACHE = 12 * 3600 * 1000;

const lire = (cle: string) => { try { return localStorage.getItem(cle); } catch { return null; } };
const ecrire = (cle: string, v: string) => { try { localStorage.setItem(cle, v); } catch { /* stockage indisponible */ } };

/** Version publiée sur l'App Store (API publique d'Apple), relue au plus toutes les 12 heures. */
async function versionAppStore(): Promise<string | null> {
  try {
    const cache = JSON.parse(lire(CLE_CACHE) ?? 'null') as { version: string; le: number } | null;
    if (cache && Date.now() - cache.le < DELAI_CACHE) return cache.version;
  } catch { /* cache illisible */ }
  const id = LIEN_APP_STORE.split('/id').pop();
  const rep = await fetch(`https://itunes.apple.com/lookup?id=${id}&country=sn`);
  const version = ((await rep.json()) as { results?: { version?: string }[] }).results?.[0]?.version ?? null;
  if (version) ecrire(CLE_CACHE, JSON.stringify({ version, le: Date.now() }));
  return version;
}

/**
 * iPhone / iPad : nouvelle version publiée sur l'App Store → bandeau court « Mise à jour disponible » qui ouvre
 * l'App Store. Masquable (jusqu'à la version suivante). Android et navigateur : rien.
 */
export function BandeauMiseAJour() {
  const theme = useTheme();
  const [nouvelle, setNouvelle] = useState<string | null>(null);

  useEffect(() => {
    const actuelle = Constants.expoConfig?.version;
    if (Platform.OS !== 'ios' || !actuelle) return;
    let annule = false;
    versionAppStore()
      .then((v) => { if (!annule && v && versionPlusRecente(v, actuelle) && lire(CLE_IGNOREE) !== v) setNouvelle(v); })
      .catch(() => { /* hors ligne : rien */ });
    return () => { annule = true; };
  }, []);

  if (!nouvelle) return null;
  return (
    <View style={{
      flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two, paddingLeft: Spacing.three,
      paddingRight: Spacing.one, borderRadius: Rayons.moyen, borderWidth: 1, borderColor: theme.primary, backgroundColor: theme.backgroundElement,
    }}>
      <Icone nom="installer" taille={20} couleur={theme.primary} />
      <Pressable style={{ flex: 1 }} accessibilityRole="link" accessibilityLabel={`Version ${nouvelle} disponible, mettre à jour sur l'App Store`}
        onPress={() => { void Linking.openURL(LIEN_APP_STORE); }}>
        <ThemedText type="small">Version {nouvelle} disponible</ThemedText>
        <ThemedText type="smallBold" style={{ color: theme.primary }}>Mettre à jour</ThemedText>
      </Pressable>
      <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Masquer" style={{ padding: Spacing.two }}
        onPress={() => { ecrire(CLE_IGNOREE, nouvelle); setNouvelle(null); }}>
        <Icone nom="fermer" taille={16} couleur={theme.textSecondary} />
      </Pressable>
    </View>
  );
}
