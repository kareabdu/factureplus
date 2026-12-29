import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Icone } from '@/components/icone';
import { ThemedText } from '@/components/themed-text';
import { Bouton } from '@/components/ui';
import { Rayons, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Résultat d'un code lu, affiché quelques instants dans le cadre. */
export type ResultatScan = { ok: boolean; texte: string };

const TYPES_CODES = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'code93', 'itf14', 'codabar', 'qr', 'datamatrix'] as const;
/** Même code ignoré pendant ce délai (la caméra le relit plusieurs fois par seconde). */
const DELAI_MEME_CODE = 2000;
/** Délai minimal entre deux lectures, quel que soit le code. */
const DELAI_ENTRE_CODES = 700;

/**
 * Lecteur de codes-barres intégré à un écran (pas d'écran à part) : la caméra reste ouverte
 * et lit les codes à la suite, comme une douchette. `onCode` renvoie le message à afficher.
 */
export function ScanneurIntegre({ onCode, onFermer }: {
  onCode: (code: string) => Promise<ResultatScan>;
  onFermer: () => void;
}) {
  const theme = useTheme();
  const [permission, demander] = useCameraPermissions();
  const [visible, setVisible] = useState(true);
  const [resultat, setResultat] = useState<ResultatScan | null>(null);
  const dernier = useRef<{ code: string; quand: number }>({ code: '', quand: 0 });
  const enCours = useRef(false);
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Caméra coupée quand l'écran n'est plus affiché (article ouvert, autre écran)
  useFocusEffect(useCallback(() => {
    setVisible(true);
    return () => setVisible(false);
  }, []));
  useEffect(() => () => { if (minuterie.current) clearTimeout(minuterie.current); }, []);

  async function lu(r: BarcodeScanningResult) {
    const code = r.data?.trim();
    if (!code || enCours.current) return;
    const maintenant = Date.now();
    const precedent = dernier.current;
    if (maintenant - precedent.quand < DELAI_ENTRE_CODES) return;
    if (code === precedent.code && maintenant - precedent.quand < DELAI_MEME_CODE) return;
    dernier.current = { code, quand: maintenant };
    enCours.current = true;
    try {
      const res = await onCode(code);
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(res.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
      }
      setResultat(res);
      if (minuterie.current) clearTimeout(minuterie.current);
      minuterie.current = setTimeout(() => setResultat(null), 1800);
    } finally {
      dernier.current = { code, quand: Date.now() };
      enCours.current = false;
    }
  }

  if (!permission) return <View style={[styles.cadre, { backgroundColor: '#000' }]} />;

  if (!permission.granted) {
    return (
      <View style={[styles.autorisation, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
        <ThemedText type="small" themeColor="textSecondary">
          FacturePlus a besoin de la caméra pour lire les codes-barres. Les images ne sont ni enregistrées ni envoyées.
        </ThemedText>
        {permission.canAskAgain
          ? <Bouton titre="Autoriser la caméra" icone="photo" onPress={demander} />
          : <Bouton titre="Ouvrir les réglages" onPress={() => Linking.openSettings()} />}
        <Bouton titre="Fermer" variante="secondaire" onPress={onFermer} />
      </View>
    );
  }

  return (
    <View style={styles.cadre} accessibilityLabel="Caméra : visez un code-barres">
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        autofocus="on"
        active={visible}
        barcodeScannerSettings={{ barcodeTypes: [...TYPES_CODES] }}
        onBarcodeScanned={(r) => void lu(r)}
      />
      <View pointerEvents="none" style={styles.calque}>
        <View style={[styles.viseur, resultat && { borderColor: resultat.ok ? theme.primary : theme.danger }]} />
      </View>
      <Pressable onPress={onFermer} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fermer le scanner" style={styles.fermer}>
        <Icone nom="fermer" taille={18} couleur="#FFFFFF" />
      </Pressable>
      <View pointerEvents="none" style={styles.bas}>
        <View style={[styles.message, resultat && { backgroundColor: resultat.ok ? theme.primary : theme.danger }]}>
          <ThemedText type="smallBold" numberOfLines={1} style={{ color: '#FFFFFF' }}>
            {resultat ? resultat.texte : 'Visez le code-barres'}
          </ThemedText>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cadre: { height: 170, borderRadius: Rayons.grand, overflow: 'hidden', backgroundColor: '#000' },
  calque: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  viseur: { width: '72%', height: '58%', borderWidth: 3, borderColor: '#FFFFFF', borderRadius: Rayons.moyen },
  fermer: {
    position: 'absolute', top: Spacing.two, right: Spacing.two, width: 34, height: 34, borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center',
  },
  bas: { position: 'absolute', left: 0, right: 0, bottom: Spacing.two, alignItems: 'center' },
  message: { maxWidth: '90%', paddingHorizontal: Spacing.three, paddingVertical: 4, borderRadius: Rayons.plein, backgroundColor: 'rgba(0,0,0,0.5)' },
  autorisation: { gap: Spacing.two, padding: Spacing.three, borderRadius: Rayons.grand, borderWidth: 1 },
});
