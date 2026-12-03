import { estVisiteurPub, memoriserVisitePub, paiementsASignaler, poserCookieFbc, type PaiementAbonnement } from '@factureplus/core';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Pixel Meta de la version navigateur (/app) : écrans de connexion et d'inscription seulement, après accord du
 * visiteur venu d'une publicité Meta (visite-pub.ts, 28 jours). Même pixel et même clé d'accord que le site (apps/web/components/pixel-meta.tsx) : même origine,
 * donc un accord donné sur le site vaut ici. Événements : PageView (connexion, inscription), Subscribe (abonnement payé).
 */
const PIXEL = process.env.EXPO_PUBLIC_META_PIXEL_ID?.trim() || '1727992672256096';
const CLE = 'factureplus.consentement-meta';

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue?: unknown[][]; loaded?: boolean; version?: string; push?: unknown };
type FenetreMeta = Window & { fbq?: Fbq; _fbq?: Fbq };
const fenetre = () => (typeof window === 'undefined' ? null : (window as FenetreMeta));

const lireAccord = (): 'oui' | 'non' | null => {
  try { const v = localStorage.getItem(CLE); return v === 'oui' || v === 'non' ? v : null; } catch { return null; }
};

/** Code de base du pixel (équivalent du script officiel de Meta), chargé une seule fois. */
function chargerPixel() {
  const w = fenetre();
  if (!w || w.fbq) return;
  poserCookieFbc(); // attribution du clic publicitaire, même si le visiteur a changé de page
  const fbq: Fbq = (...args: unknown[]) => { if (fbq.callMethod) fbq.callMethod(...args); else fbq.queue!.push(args); };
  fbq.push = fbq; fbq.loaded = true; fbq.version = '2.0'; fbq.queue = [];
  w.fbq = fbq; w._fbq = fbq;
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.appendChild(s);
  fbq('init', PIXEL);
}

const CLE_SIGNALES = 'factureplus.meta-abonnements';

/**
 * Événement Subscribe pour chaque paiement d'abonnement confirmé (montant en FCFA), une seule fois par paiement
 * (mémorisé sur l'appareil ; l'identifiant du paiement sert aussi d'eventID à Meta pour écarter les doublons).
 * Sans accord du visiteur, ou s'il n'est pas venu d'une publicité, rien n'est chargé ni envoyé.
 */
export function signalerAbonnementsMeta(paiements: PaiementAbonnement[]) {
  if (lireAccord() !== 'oui' || !estVisiteurPub()) return;
  let deja: string[] = [];
  try { deja = JSON.parse(localStorage.getItem(CLE_SIGNALES) ?? '[]'); } catch { /* liste illisible : repartir de zéro */ }
  const nouveaux = paiementsASignaler(paiements, new Set(deja));
  if (!nouveaux.length) return;
  chargerPixel();
  for (const p of nouveaux)
    fenetre()?.fbq?.('track', 'Subscribe', { value: p.montant, currency: 'XOF', predicted_ltv: p.montant, content_name: p.plan }, { eventID: p.id });
  try { localStorage.setItem(CLE_SIGNALES, JSON.stringify([...deja, ...nouveaux.map((p) => p.id)].slice(-50))); } catch { /* stockage indisponible */ }
}

/** Bandeau d'accord (bas de l'écran) et page vue, à placer dans les écrans publics. */
export function BandeauPixelMeta() {
  const theme = useTheme();
  const [accord, setAccord] = useState<'oui' | 'non' | null | 'lecture'>('lecture');

  useEffect(() => {
    if (typeof window !== 'undefined') memoriserVisitePub(window.location.search);
    // Visiteur sans publicité : ni bandeau ni pixel
    setAccord(estVisiteurPub() ? lireAccord() : 'non');
  }, []);
  useEffect(() => {
    if (accord !== 'oui') return;
    chargerPixel();
    fenetre()?.fbq?.('track', 'PageView');
  }, [accord]);

  if (accord !== null) return null;

  const choisir = (v: 'oui' | 'non') => {
    try { localStorage.setItem(CLE, v); } catch { /* stockage indisponible : la question reviendra */ }
    setAccord(v);
  };

  return (
    <View accessibilityRole="alert" style={[styles.bandeau, { backgroundColor: theme.backgroundElement, borderColor: theme.backgroundSelected }]}>
      <ThemedText type="small" themeColor="textSecondary">
        Nous utilisons le pixel Meta pour mesurer l&apos;efficacité de nos publicités Facebook et Instagram.{' '}
        <ThemedText type="small" style={{ color: theme.primary }} onPress={() => Linking.openURL('/confidentialite#publicite')}>En savoir plus</ThemedText>
      </ThemedText>
      <View style={styles.boutons}>
        <Pressable onPress={() => choisir('non')} accessibilityRole="button" style={styles.bouton}>
          <ThemedText type="smallBold">Refuser</ThemedText>
        </Pressable>
        <Pressable onPress={() => choisir('oui')} accessibilityRole="button" style={[styles.bouton, { backgroundColor: theme.primary }]}>
          <ThemedText type="smallBold" style={{ color: '#fff' }}>Accepter</ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // « fixed » : réservé au web (react-native-web), le bandeau reste en bas de la fenêtre pendant le défilement
  bandeau: { position: 'fixed' as ViewStyle['position'], left: 12, right: 12, bottom: 12, maxWidth: 560, marginHorizontal: 'auto', zIndex: 50,
    borderWidth: 1, borderRadius: 16, padding: Spacing.three, gap: Spacing.two, boxShadow: '0 8px 30px rgba(0,0,0,.15)' },
  boutons: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.two },
  bouton: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12 },
});
