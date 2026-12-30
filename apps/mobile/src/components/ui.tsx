import { DEVISES, filtrerUnites, formaterMontant, lireMontant, lireQuantite, trouverDevise, type Ton } from '@factureplus/core';
import { Image } from 'expo-image';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  TurboModuleRegistry,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import { SafeAreaView, useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';

import { Icone, type NomIcone } from '@/components/icone';
import { ContexteOngletsBas } from '@/components/onglets-contexte';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Rayons, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

// ---------------------------------------------------------------------------
// Écrans
// ---------------------------------------------------------------------------

/** Fourni par Ecran : fait défiler l'écran pour garder le champ touché visible au-dessus du clavier. */
/**
 * Gestion native du clavier (react-native-keyboard-controller) présente dans ce build ? Les builds
 * antérieurs à son ajout gardent la gestion de secours ci-dessous.
 */
export const CLAVIER_NATIF = Platform.OS !== 'web' && TurboModuleRegistry?.get?.('KeyboardController') != null;

type Mesurable = { measureInWindow: (rappel: (x: number, y: number, largeur: number, hauteur: number) => void) => void };
const ContexteEcran = createContext<{
  reveler: (champ: Mesurable | null, enBas?: boolean) => void;
  amenerEnHaut: (element: Mesurable | null) => void;
} | null>(null);

/**
 * Pour un TextInput posé directement dans un écran (hors Champ) : à passer en onFocus pour que le champ
 * reste visible au-dessus du clavier.
 */
/** Fait défiler l'écran pour rendre un élément visible (au-dessus du clavier et de la barre d'actions). */
export function useReveler(): (element: Mesurable | null) => void {
  const ecran = useContext(ContexteEcran);
  return useCallback((element) => ecran?.reveler(element), [ecran]);
}

/**
 * Bloc d'un écran (Ecran) vers lequel on défile à l'ouverture quand `actif` (lien direct vers une
 * section, par exemple « Taxe » depuis l'éditeur de document) : placé en haut de la partie visible.
 */
export function Ancre({ actif, children }: { actif: boolean; children: ReactNode }) {
  const ecran = useContext(ContexteEcran);
  const vue = useRef<ComponentRef<typeof View>>(null);
  const fait = useRef(false);
  return (
    <View ref={vue} onLayout={() => {
      if (!actif || fait.current) return;
      fait.current = true;
      ecran?.amenerEnHaut(vue.current);
    }}>
      {children}
    </View>
  );
}

export function useRevelerAuFocus(enBas = false): (e: { currentTarget: unknown }) => void {
  const ecran = useContext(ContexteEcran);
  return useCallback((e) => ecran?.reveler(e.currentTarget as Mesurable, enBas), [ecran, enBas]);
}

/**
 * Écran défilant, sûr vis-à-vis du clavier et des encoches.
 * `enTete` : l'écran est sous un en-tête natif (pile) → pas de marge haute.
 *
 * Clavier : la zone utile (défilement + barre d'actions du bas) est raccourcie de la partie
 * réellement recouverte par le clavier, mesurée à l'écran (juste aussi dans les modales et sur
 * Android bord à bord), et le champ touché est amené au-dessus du clavier.
 */
export function Ecran({
  children,
  enTete = false,
  onglets = false,
  rafraichir,
  pied,
  defilement = true,
}: {
  children: ReactNode;
  enTete?: boolean;
  onglets?: boolean;
  /** Tirer pour rafraîchir */
  rafraichir?: () => Promise<unknown>;
  /** Barre d'actions fixe en bas */
  pied?: ReactNode;
  /** false : défilement bloqué (pendant un dessin au doigt, par exemple) */
  defilement?: boolean;
}) {
  const [enCours, setEnCours] = useState(false);
  const zone = useRef<ComponentRef<typeof View>>(null);
  const defileur = useRef<ComponentRef<typeof ScrollView>>(null);
  const position = useRef(0);
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Dernier champ de l'écran (notes) : on défile jusqu'en bas plutôt que de calculer sa position
  const champEnBas = useRef<Mesurable | null>(null);
  const [recouvert, setRecouvert] = useState(0);
  // Côtés toujours protégés : sur iPhone Duo, l'heure et les indicateurs occupent le bord droit
  const bords: Edge[] = ['left', 'right'];
  if (!enTete) bords.push('top');
  if (!onglets && !pied) bords.push('bottom');

  /** Amène le champ dans la partie visible de la zone de défilement (au-dessus du clavier). */
  const reveler = useCallback((champ: Mesurable | null, enBas = false) => {
    if (enBas) champEnBas.current = champ;
    // Après l'animation du clavier et la mise en page raccourcie ; une seule demande à la fois
    // (plusieurs événements clavier de suite cumulaient les défilements)
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = setTimeout(() => {
      minuterie.current = null;
      const vue = defileur.current;
      if (!champ || !vue) return;
      if (champ === champEnBas.current) return vue.scrollToEnd({ animated: true });
      vue.measureInWindow((_x: number, hautVue: number, _l: number, hauteurVue: number) => {
        champ.measureInWindow((_cx: number, hautChamp: number, _cl: number, hauteurChamp: number) => {
          const marge = 24;
          const bas = hautChamp + hauteurChamp + marge - (hautVue + hauteurVue);
          const haut = hautVue + marge - hautChamp;
          // Défilement seulement si le champ sort de la partie visible
          if (bas > 0) vue.scrollTo({ y: position.current + bas, animated: true });
          else if (haut > 0) vue.scrollTo({ y: Math.max(0, position.current - haut), animated: true });
        });
      });
    }, Platform.OS === 'ios' ? 320 : 180);
  }, []);

  useEffect(() => {
    if (CLAVIER_NATIF) return; // la bibliothèque gère elle-même le clavier
    const apparition = Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow';
    const disparition = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const a = Keyboard.addListener(apparition, (e) => {
      const hautClavier = e.endCoordinates.screenY;
      const mesurer = () => zone.current?.measureInWindow((_x: number, y: number, _l: number, h: number) => {
        setRecouvert(Math.max(0, Math.round(y + h - hautClavier)));
        reveler(TextInput.State.currentlyFocusedInput() as Mesurable | null);
      });
      // Android : laisse la fenêtre se redimensionner d'abord (si elle le fait), pour ne pas compter deux fois
      if (Platform.OS === 'android') setTimeout(mesurer, 120); else mesurer();
    });
    const b = Keyboard.addListener(disparition, () => setRecouvert(0));
    return () => { a.remove(); b.remove(); if (minuterie.current) clearTimeout(minuterie.current); };
  }, [reveler]);

  /** Place l'élément en haut de la partie visible (après la mise en page et l'animation d'ouverture). */
  const amenerEnHaut = useCallback((element: Mesurable | null) => {
    setTimeout(() => {
      const vue = defileur.current;
      if (!element || !vue) return;
      vue.measureInWindow((_x: number, hautVue: number) => {
        element.measureInWindow((_ex: number, hautElement: number) => {
          vue.scrollTo({ y: Math.max(0, position.current + hautElement - hautVue - Spacing.three), animated: true });
        });
      });
    }, Platform.OS === 'ios' ? 450 : 300);
  }, []);

  const contexte = useMemo(() => ({ reveler, amenerEnHaut }), [reveler, amenerEnHaut]);
  const [hauteurPied, setHauteurPied] = useState(0);
  // Écran fixe sous un en-tête transparent (iOS 26) : sans défilement, aucun retrait automatique →
  // le contenu est décalé de la partie de l'en-tête qui le recouvre
  const hauteurEnTete = useContext(HeaderHeightContext) ?? 0;
  const [decalage, setDecalage] = useState(0);

  if (!defilement) {
    return (
      <ContexteEcran.Provider value={contexte}>
        <ThemedView style={styles.flex}>
          <SafeAreaView style={styles.flex} edges={bords}>
            <View ref={zone} style={styles.flex} onLayout={() => zone.current?.measureInWindow((_x: number, y: number) => {
              setDecalage(Math.max(0, Math.round(hauteurEnTete - y)));
            })}>
              <View style={[styles.contenu, { paddingTop: Spacing.three + Spacing.one + decalage }]}>{children}</View>
            </View>
            {pied && <PiedActions>{pied}</PiedActions>}
          </SafeAreaView>
        </ThemedView>
      </ContexteEcran.Provider>
    );
  }

  const actualisation = rafraichir ? (
    <RefreshControl refreshing={enCours} onRefresh={() => {
      setEnCours(true);
      rafraichir().finally(() => setEnCours(false));
    }} />
  ) : undefined;

  if (CLAVIER_NATIF) {
    // Le champ touché (quel qu'il soit) est placé au-dessus du clavier et de la barre d'actions,
    // qui reste collée au clavier ; mesures faites par le système (justes aussi dans les modales).
    return (
      <ContexteEcran.Provider value={contexte}>
      <ThemedView style={styles.flex}>
        <SafeAreaView style={styles.flex} edges={bords}>
          <KeyboardAwareScrollView
            ref={(vue) => { defileur.current = vue as unknown as ComponentRef<typeof ScrollView> | null; }}
            scrollEventThrottle={16}
            onScroll={(e) => { position.current = e.nativeEvent.contentOffset.y; }}
            style={styles.flex}
            contentContainerStyle={styles.contenu}
            keyboardShouldPersistTaps="handled"
            scrollEnabled={defilement}
            bottomOffset={24 + hauteurPied}
            extraKeyboardSpace={hauteurPied}
            contentInsetAdjustmentBehavior="automatic"
            refreshControl={actualisation}>
            {children}
          </KeyboardAwareScrollView>
          {pied && (
            <KeyboardStickyView onLayout={(e) => setHauteurPied(Math.round(e.nativeEvent.layout.height))}>
              <PiedActions>{pied}</PiedActions>
            </KeyboardStickyView>
          )}
        </SafeAreaView>
      </ThemedView>
      </ContexteEcran.Provider>
    );
  }

  return (
    <ContexteEcran.Provider value={contexte}>
      <ThemedView style={styles.flex}>
        <SafeAreaView style={styles.flex} edges={bords}>
          <View ref={zone} style={styles.flex}>
            <View style={[styles.flex, { paddingBottom: recouvert }]}>
              <ScrollView
                ref={defileur}
                contentContainerStyle={styles.contenu}
                keyboardShouldPersistTaps="handled"
                scrollEnabled={defilement}
                scrollEventThrottle={16}
                onScroll={(e) => { position.current = e.nativeEvent.contentOffset.y; }}
                contentInsetAdjustmentBehavior="automatic"
                refreshControl={actualisation}>
                {children}
              </ScrollView>
              {pied && <PiedActions>{pied}</PiedActions>}
            </View>
          </View>
        </SafeAreaView>
      </ThemedView>
    </ContexteEcran.Provider>
  );
}

/** Vrai quand le clavier est affiché (iOS : dès le début de l'animation). */
export function useClavierVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const apparition = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const disparition = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const a = Keyboard.addListener(apparition, () => setVisible(true));
    const b = Keyboard.addListener(disparition, () => setVisible(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  return visible;
}

function PiedActions({ children }: { children: ReactNode }) {
  const theme = useTheme();
  // Clavier ouvert : la barre se colle au clavier, sans la marge de la barre d'accueil de l'iPhone
  const clavier = useClavierVisible();
  return (
    <SafeAreaView edges={clavier ? [] : ['bottom']} style={[styles.pied, { backgroundColor: theme.backgroundElement, borderTopColor: theme.border }]}>
      <View style={styles.piedContenu}>{children}</View>
    </SafeAreaView>
  );
}

export function ChargementPlein() {
  const theme = useTheme();
  return (
    <ThemedView style={[styles.flex, styles.centre]}>
      <ActivityIndicator color={theme.primary} size="large" />
    </ThemedView>
  );
}

/** Erreur de chargement avec bouton « Réessayer ». */
export function ErreurChargement({ message, reessayer }: { message: string; reessayer: () => void }) {
  return (
    <View style={{ gap: Spacing.three }}>
      <Alerte>{message}</Alerte>
      <Bouton titre="Réessayer" variante="secondaire" onPress={reessayer} />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Marque
// ---------------------------------------------------------------------------

/** Logo FacturePlus « F+ » (même image que l'icône et l'écran de démarrage). */
export function Monogramme({ taille = 36 }: { taille?: number }) {
  return (
    <Image source={require('@/assets/images/splash-icon.png')} style={{ width: taille, height: taille }} contentFit="contain"
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
  );
}

export function Logo({ taille = 36 }: { taille?: number }) {
  const theme = useTheme();
  const t = { fontSize: taille * 0.6, lineHeight: taille, fontWeight: 700 as const };
  return (
    <View style={styles.logo} accessibilityRole="header" accessibilityLabel="FacturePlus">
      <Monogramme taille={taille} />
      <ThemedText style={[t, { color: theme.text }]}>
        Facture<ThemedText style={[t, { color: theme.primary }]}>Plus</ThemedText>
      </ThemedText>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Textes et blocs
// ---------------------------------------------------------------------------

export function Titre({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <View style={styles.titreLigne}>
      <ThemedText type="subtitle" style={styles.flex}>{children}</ThemedText>
      {action}
    </View>
  );
}

export function Section({ titre, action, children }: { titre: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: Spacing.two }}>
      <View style={styles.titreLigne}>
        <ThemedText type="smallBold" themeColor="textSecondary" style={[styles.flex, { textTransform: 'uppercase', letterSpacing: 0.5 }]}>
          {titre}
        </ThemedText>
        {action}
      </View>
      {children}
    </View>
  );
}

export function Carte({ titre, children, style, onPress }: {
  titre?: string; children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void;
}) {
  const theme = useTheme();
  const contenu = (
    <>
      {titre && <ThemedText type="smallBold">{titre}</ThemedText>}
      {children}
    </>
  );
  const s = [styles.carte, { borderColor: theme.border, backgroundColor: theme.backgroundElement }, style];
  return onPress ? (
    <Pressable onPress={onPress} style={({ pressed }) => [s, { opacity: pressed ? 0.85 : 1 }]}>{contenu}</Pressable>
  ) : <View style={s}>{contenu}</View>;
}

export function Alerte({ children, type = 'erreur' }: { children: ReactNode; type?: 'erreur' | 'succes' | 'attention' | 'info' }) {
  const theme = useTheme();
  const c = {
    erreur: [theme.dangerSoft, theme.danger],
    succes: [theme.primarySoft, theme.primary],
    attention: [theme.warningSoft, theme.warning],
    info: [theme.infoSoft, theme.info],
  }[type];
  return (
    <View style={[styles.alerte, { backgroundColor: c[0] }]} accessibilityRole="alert">
      <ThemedText type="small" style={{ color: c[1] }}>{children}</ThemedText>
    </View>
  );
}

export function Badge({ libelle, ton = 'neutre' }: { libelle: string; ton?: Ton }) {
  const theme = useTheme();
  const c = {
    neutre: [theme.backgroundSelected, theme.textSecondary],
    info: [theme.infoSoft, theme.info],
    succes: [theme.primarySoft, theme.primary],
    attention: [theme.warningSoft, theme.warning],
    danger: [theme.dangerSoft, theme.danger],
  }[ton];
  return (
    <View style={[styles.badge, { backgroundColor: c[0] }]}>
      <ThemedText style={{ color: c[1], fontSize: 12, lineHeight: 16, fontWeight: 700 }}>{libelle}</ThemedText>
    </View>
  );
}

/** Ligne libellé / valeur (fiches, totaux) */
export function Info({ libelle, valeur, fort = false }: { libelle: string; valeur: ReactNode; fort?: boolean }) {
  return (
    <View style={styles.info}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>{libelle}</ThemedText>
      {typeof valeur === 'string' || typeof valeur === 'number'
        ? <ThemedText type={fort ? 'smallBold' : 'small'} style={fort ? { fontSize: 16 } : undefined}>{valeur}</ThemedText>
        : valeur}
    </View>
  );
}

export function Vide({ icone, titre, texte, action }: { icone: NomIcone; titre: string; texte?: string; action?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.vide}>
      <View style={[styles.videIcone, { backgroundColor: theme.primarySoft }]}>
        <Icone nom={icone} taille={30} couleur={theme.primary} />
      </View>
      <ThemedText type="smallBold" style={{ fontSize: 17, textAlign: 'center' }}>{titre}</ThemedText>
      {texte && <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>{texte}</ThemedText>}
      {action}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Listes
// ---------------------------------------------------------------------------

/** Ligne de liste cliquable : titre, sous-titre, valeur à droite. */
export function LigneListe({
  titre, sousTitre, droite, sousDroite, icone, onPress, badge,
}: {
  titre: string;
  sousTitre?: string | null;
  droite?: string;
  sousDroite?: ReactNode;
  icone?: NomIcone;
  onPress?: () => void;
  badge?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [styles.ligne, { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement, borderColor: theme.border }]}>
      {icone && (
        <View style={[styles.ligneIcone, { backgroundColor: theme.primarySoft }]}>
          <Icone nom={icone} taille={18} couleur={theme.primary} />
        </View>
      )}
      <View style={[styles.flex, { gap: 2 }]}>
        <ThemedText type="smallBold" numberOfLines={1} style={{ fontSize: 15 }}>{titre}</ThemedText>
        {!!sousTitre && <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{sousTitre}</ThemedText>}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        {droite !== undefined && <ThemedText type="smallBold" style={{ fontSize: 15 }}>{droite}</ThemedText>}
        {sousDroite}
        {badge}
      </View>
      {onPress && !droite && !badge && !sousDroite && <Icone nom="suivant" taille={16} couleur={theme.textSecondary} />}
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Formulaires
// ---------------------------------------------------------------------------

export function Champ({ libelle, aide, erreur, ...props }: TextInputProps & { libelle: string; aide?: string; erreur?: string | null }) {
  const theme = useTheme();
  const [focus, setFocus] = useState(false);
  const entree = useRef<ComponentRef<typeof TextInput>>(null);
  const ecran = useContext(ContexteEcran);
  return (
    <View style={styles.champ}>
      {/* Toucher le libellé place le curseur dans le champ */}
      <Pressable onPress={() => entree.current?.focus()} accessible={false}>
        <ThemedText type="smallBold">{libelle}</ThemedText>
      </Pressable>
      <TextInput
        ref={entree}
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel={libelle}
        {...props}
        onFocus={(e) => { setFocus(true); ecran?.reveler(entree.current); props.onFocus?.(e); }}
        onBlur={(e) => { setFocus(false); props.onBlur?.(e); }}
        style={[
          styles.input,
          props.multiline && styles.inputMulti,
          { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: erreur ? theme.danger : focus ? theme.primary : theme.border },
          props.style,
        ]}
      />
      {!!erreur && <ThemedText type="small" style={{ color: theme.danger }}>{erreur}</ThemedText>}
      {!!aide && !erreur && <ThemedText type="small" themeColor="textSecondary">{aide}</ThemedText>}
    </View>
  );
}

/** Champ montant : saisie libre (« 15 000 »), valeur entière ou null. */
export function ChampMontant({ libelle, valeur, onChange, symbole, aide }: {
  libelle: string; valeur: number | null; onChange: (v: number | null) => void; symbole?: string; aide?: string;
}) {
  const [texte, setTexte] = useState(valeur == null ? '' : formaterMontant(valeur, null));
  return (
    <Champ
      libelle={symbole ? `${libelle} (${symbole})` : libelle}
      aide={aide}
      value={texte}
      keyboardType="number-pad"
      selectTextOnFocus
      placeholder="0"
      onChangeText={(t) => { setTexte(t); onChange(t.trim() ? lireMontant(t) : null); }}
      onBlur={() => { const v = lireMontant(texte); if (v != null) setTexte(formaterMontant(v, null)); }}
    />
  );
}

export function ChampQuantite({ libelle, valeur, onChange, unite, aide }: {
  libelle: string; valeur: number | null; onChange: (v: number | null) => void; unite?: string; aide?: string;
}) {
  const [texte, setTexte] = useState(valeur == null ? '' : String(valeur).replace('.', ','));
  return (
    <Champ
      libelle={unite ? `${libelle} (${unite})` : libelle}
      aide={aide}
      value={texte}
      keyboardType="decimal-pad"
      selectTextOnFocus
      placeholder="0"
      onChangeText={(t) => { setTexte(t); onChange(t.trim() ? lireQuantite(t) : null); }}
    />
  );
}

/** Choix parmi quelques options sous forme de pastilles. */
export function Pastilles<T extends string>({ libelle, options, valeur, onChange }: {
  libelle?: string; options: readonly { code: T; libelle: string }[]; valeur: T; onChange: (v: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.champ}>
      {libelle && <ThemedText type="smallBold">{libelle}</ThemedText>}
      <View style={styles.pastilles}>
        {options.map((o) => {
          const choisi = o.code === valeur;
          return (
            <Pressable key={o.code} onPress={() => onChange(o.code)} accessibilityRole="radio" accessibilityState={{ selected: choisi }}
              style={[styles.pastille, { backgroundColor: choisi ? theme.primary : theme.backgroundElement, borderColor: choisi ? theme.primary : theme.border }]}>
              <ThemedText type="small" style={{ color: choisi ? theme.onPrimary : theme.text }}>{o.libelle}</ThemedText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Liste déroulante en ligne (sous un champ) : options à toucher, l'option choisie est cochée. */
export function ListeOptions({ options, valeur, onChoisir }: {
  options: readonly { cle: string; libelle: string; detail?: string }[]; valeur?: string | null; onChoisir: (cle: string) => void;
}) {
  const theme = useTheme();
  if (!options.length) return null;
  return (
    <View style={[styles.listeOptions, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled style={{ maxHeight: 264 }}>
        {options.map((o) => {
          const choisi = o.cle === valeur;
          return (
            <Pressable key={o.cle} onPress={() => onChoisir(o.cle)} accessibilityRole="button" accessibilityState={{ selected: choisi }}
              style={({ pressed }) => [styles.option, { backgroundColor: pressed ? theme.backgroundSelected : 'transparent' }]}>
              <ThemedText style={[styles.flex, choisi && { color: theme.primary, fontWeight: '600' }]} numberOfLines={1}>{o.libelle}</ThemedText>
              {!!o.detail && <ThemedText type="small" themeColor="textSecondary">{o.detail}</ThemedText>}
              {choisi && <Icone nom="valider" taille={18} couleur={theme.primary} />}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Unité : saisie libre, avec la liste des unités usuelles (filtrée par la saisie). */
export function ChampUnite({ libelle = 'Unité', valeur, onChange }: { libelle?: string; valeur: string; onChange: (v: string) => void }) {
  const theme = useTheme();
  const ecran = useContext(ContexteEcran);
  const [ouvert, setOuvert] = useState(false);
  const [focus, setFocus] = useState(false);
  const entree = useRef<ComponentRef<typeof TextInput>>(null);
  return (
    <View style={styles.champ}>
      <Pressable onPress={() => entree.current?.focus()} accessible={false}>
        <ThemedText type="smallBold">{libelle}</ThemedText>
      </Pressable>
      <View style={[styles.input, styles.combo, { backgroundColor: theme.backgroundElement, borderColor: focus || ouvert ? theme.primary : theme.border }]}>
        <TextInput ref={entree} value={valeur} onChangeText={(t) => { onChange(t); setOuvert(true); }} accessibilityLabel={libelle}
          placeholder="Pcs, kg, carton…" placeholderTextColor={theme.textSecondary} autoCorrect={false}
          onFocus={() => { setFocus(true); ecran?.reveler(entree.current); }} onBlur={() => setFocus(false)}
          style={[styles.flex, { color: theme.text, fontSize: 16, minHeight: 48 }]} />
        <Pressable hitSlop={12} onPress={() => setOuvert((o) => !o)} accessibilityRole="button"
          accessibilityLabel={ouvert ? 'Fermer la liste des unités' : 'Afficher les unités usuelles'}>
          <Icone nom={ouvert ? 'haut' : 'bas'} taille={18} couleur={theme.textSecondary} />
        </Pressable>
      </View>
      {ouvert && (
        <ListeOptions options={filtrerUnites(valeur).map((u) => ({ cle: u, libelle: u }))} valeur={valeur}
          onChoisir={(u) => { onChange(u); setOuvert(false); entree.current?.blur(); }} />
      )}
    </View>
  );
}

/** Choix de la devise dans une liste déroulante. */
export function ChoixDevise({ valeur, onChange }: { valeur: string; onChange: (code: string) => void }) {
  const theme = useTheme();
  const [ouvert, setOuvert] = useState(false);
  const d = trouverDevise(valeur);
  return (
    <View style={styles.champ}>
      <ThemedText type="smallBold">Devise</ThemedText>
      <Pressable onPress={() => setOuvert((o) => !o)} accessibilityRole="button" accessibilityLabel={`Devise : ${d?.libelle ?? valeur}`}
        style={[styles.input, styles.combo, { backgroundColor: theme.backgroundElement, borderColor: ouvert ? theme.primary : theme.border }]}>
        <ThemedText style={styles.flex} numberOfLines={1}>{d ? `${d.libelle} (${d.code})` : valeur}</ThemedText>
        <Icone nom={ouvert ? 'haut' : 'bas'} taille={18} couleur={theme.textSecondary} />
      </Pressable>
      {ouvert && (
        <ListeOptions options={DEVISES.map((x) => ({ cle: x.code, libelle: x.libelle, detail: x.symbole === x.code ? x.code : `${x.code} · ${x.symbole}` }))}
          valeur={d?.code} onChoisir={(code) => { onChange(code); setOuvert(false); }} />
      )}
    </View>
  );
}

/** Champ de recherche avec bouton de scan optionnel. */
export function Recherche({ valeur, onChange, placeholder = 'Rechercher…', onScanner }: {
  valeur: string; onChange: (v: string) => void; placeholder?: string; onScanner?: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.recherche, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <Icone nom="chercher" taille={18} couleur={theme.textSecondary} />
      <TextInput value={valeur} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={theme.textSecondary}
        style={[styles.flex, { color: theme.text, fontSize: 16, height: 44 }]} returnKeyType="search" clearButtonMode="while-editing"
        autoCorrect={false} accessibilityLabel={placeholder} />
      {onScanner && (
        <Pressable onPress={onScanner} hitSlop={10} accessibilityRole="button" accessibilityLabel="Scanner un code-barres">
          <Icone nom="scanner" taille={24} couleur={theme.primary} />
        </Pressable>
      )}
    </View>
  );
}

export function Interrupteur({ libelle, valeur, onChange, aide }: { libelle: string; valeur: boolean; onChange: (v: boolean) => void; aide?: string }) {
  const theme = useTheme();
  return (
    <Pressable onPress={() => onChange(!valeur)} accessibilityRole="switch" accessibilityState={{ checked: valeur }} style={styles.interrupteur}>
      <View style={[styles.flex, { gap: 2 }]}>
        <ThemedText type="smallBold">{libelle}</ThemedText>
        {aide && <ThemedText type="small" themeColor="textSecondary">{aide}</ThemedText>}
      </View>
      <View style={[styles.piste, { backgroundColor: valeur ? theme.primary : theme.border }]}>
        <View style={[styles.pouce, { alignSelf: valeur ? 'flex-end' : 'flex-start' }]} />
      </View>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Boutons
// ---------------------------------------------------------------------------

export function Bouton({ titre, onPress, chargement = false, variante = 'primaire', icone, desactive = false, style }: {
  titre: string;
  onPress: () => void;
  chargement?: boolean;
  variante?: 'primaire' | 'secondaire' | 'danger';
  icone?: NomIcone;
  desactive?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const fond = variante === 'primaire' ? theme.primary : theme.backgroundElement;
  const texte = variante === 'primaire' ? theme.onPrimary : variante === 'danger' ? theme.danger : theme.text;
  const bordure = variante === 'primaire' ? theme.primary : variante === 'danger' ? theme.dangerSoft : theme.border;
  const inactif = chargement || desactive;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: inactif, busy: chargement }} onPress={onPress} disabled={inactif}
      style={({ pressed }) => [styles.bouton, { backgroundColor: fond, borderColor: bordure, opacity: inactif ? 0.6 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }, style]}>
      {chargement ? <ActivityIndicator color={texte} /> : (
        <>
          {icone && <Icone nom={icone} taille={18} couleur={texte} />}
          <ThemedText type="smallBold" style={{ color: texte, fontSize: 16 }}>{titre}</ThemedText>
        </>
      )}
    </Pressable>
  );
}

/** Bouton icône rond (en-têtes, lignes). */
export function BoutonIcone({ icone, onPress, libelle, couleur }: { icone: NomIcone; onPress: () => void; libelle: string; couleur?: string }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={libelle}
      style={({ pressed }) => [styles.boutonIcone, { backgroundColor: pressed ? theme.backgroundSelected : 'transparent' }]}>
      <Icone nom={icone} taille={22} couleur={couleur ?? theme.primary} />
    </Pressable>
  );
}

/**
 * Hauteur masquée par la barre d'onglets native. Sur iOS elle se superpose au contenu (effet translucide) :
 * barre (BottomTabInset) + zone sûre basse. Sur Android, le contenu s'arrête au-dessus de la barre.
 */
export function useMargeOnglets(): number {
  const { bottom } = useSafeAreaInsets();
  // Barre d'onglets JavaScript (iPad, Duo, navigateur) : le contenu s'arrête déjà au-dessus d'elle
  const ongletsBas = useContext(ContexteOngletsBas);
  return Platform.OS === 'ios' && !ongletsBas ? bottom + BottomTabInset : 0;
}

/** Bouton d'action flottant (ajout), placé au-dessus de la barre d'onglets. */
export function BoutonFlottant({ onPress, libelle, icone = 'ajouter' }: { onPress: () => void; libelle: string; icone?: NomIcone }) {
  const theme = useTheme();
  const marge = useMargeOnglets();
  const { right } = useSafeAreaInsets();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={libelle}
      style={({ pressed }) => [styles.flottant, { bottom: marge + Spacing.four, right: right + Spacing.four, backgroundColor: theme.primary, transform: [{ scale: pressed ? 0.95 : 1 }] }]}>
      <Icone nom={icone} taille={26} couleur={theme.onPrimary} />
    </Pressable>
  );
}

export type ChoixFlottant = { libelle: string; icone: NomIcone; onPress: () => void };

/**
 * Bouton flottant qui ouvre un petit menu de choix (pilules empilées au-dessus du bouton, fond assombri).
 * Le + devient une croix tant que le menu est ouvert ; toucher le fond ou la croix le referme.
 * À placer en dernier dans l'écran, comme BoutonFlottant.
 */
export function MenuFlottant({ libelle, choix }: { libelle: string; choix: ChoixFlottant[] }) {
  const theme = useTheme();
  const marge = useMargeOnglets();
  const { right } = useSafeAreaInsets();
  const [ouvert, setOuvert] = useState(false);
  const bas = marge + Spacing.four;
  return (
    <>
      {ouvert && (
        <>
          <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.35)' }]}
            onPress={() => setOuvert(false)} accessibilityLabel="Fermer le menu" />
          <View style={[styles.menuFlottant, { bottom: bas + 60 + Spacing.three, right: right + Spacing.four }]}>
            {choix.map((c) => (
              <Pressable key={c.libelle} accessibilityRole="button" accessibilityLabel={c.libelle}
                onPress={() => { setOuvert(false); c.onPress(); }}
                style={({ pressed }) => [styles.choixFlottant, { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.8 : 1 }]}>
                <Icone nom={c.icone} taille={22} couleur={theme.primary} />
                <ThemedText type="smallBold" style={{ fontSize: 17 }}>{c.libelle}</ThemedText>
              </Pressable>
            ))}
          </View>
        </>
      )}
      <Pressable onPress={() => setOuvert((o) => !o)} accessibilityRole="button"
        accessibilityLabel={ouvert ? 'Fermer le menu' : libelle} accessibilityState={{ expanded: ouvert }}
        style={({ pressed }) => [styles.flottant, { bottom: bas, right: right + Spacing.four, backgroundColor: theme.primary, transform: [{ scale: pressed ? 0.95 : 1 }] }]}>
        <Icone nom={ouvert ? 'fermer' : 'ajouter'} taille={26} couleur={theme.onPrimary} />
      </Pressable>
    </>
  );
}

export function Lien({ titre, onPress }: { titre: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="link" hitSlop={8}>
      <ThemedText type="smallBold" style={{ color: theme.primary, textAlign: 'center' }}>{titre}</ThemedText>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  flex: { flex: 1 },
  centre: { alignItems: 'center', justifyContent: 'center' },
  contenu: {
    padding: Spacing.three + Spacing.one,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingBottom: Spacing.six * 2,
  },
  pied: { borderTopWidth: StyleSheet.hairlineWidth },
  piedContenu: { flexDirection: 'row', gap: Spacing.two, padding: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  logo: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two + Spacing.half },
  titreLigne: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  carte: { borderRadius: Rayons.grand, borderWidth: 1, padding: Spacing.three, gap: Spacing.two },
  alerte: { borderRadius: Rayons.moyen, padding: Spacing.three },
  badge: { borderRadius: Rayons.plein, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' },
  info: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 28 },
  vide: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.five, paddingHorizontal: Spacing.three },
  videIcone: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.one },
  ligne: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Rayons.moyen, borderWidth: 1, minHeight: 64 },
  ligneIcone: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  champ: { gap: Spacing.one + Spacing.half },
  input: { minHeight: 50, borderRadius: Rayons.moyen, borderWidth: 1, paddingHorizontal: Spacing.three, fontSize: 16 },
  inputMulti: { minHeight: 96, paddingTop: Spacing.three, textAlignVertical: 'top' },
  combo: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  listeOptions: { borderRadius: Rayons.moyen, borderWidth: 1, overflow: 'hidden' },
  option: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three, minHeight: 46 },
  pastilles: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  pastille: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, borderRadius: Rayons.plein, borderWidth: 1, minHeight: 40, justifyContent: 'center' },
  recherche: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderRadius: Rayons.moyen, borderWidth: 1, paddingHorizontal: Spacing.three },
  interrupteur: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 48 },
  piste: { width: 50, height: 30, borderRadius: 15, padding: 3 },
  pouce: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFFFFF' },
  bouton: { minHeight: 52, borderRadius: Rayons.moyen + 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.three, flexDirection: 'row', gap: Spacing.two, flexGrow: 1 },
  boutonIcone: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  flottant: {
    position: 'absolute', right: Spacing.four, bottom: Spacing.four, width: 60, height: 60, borderRadius: 30,
    alignItems: 'center', justifyContent: 'center',
    boxShadow: '0 6px 16px rgba(0,0,0,0.22)',
  },
  menuFlottant: { position: 'absolute', alignItems: 'flex-end', gap: Spacing.three },
  choixFlottant: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 56,
    paddingHorizontal: Spacing.four, borderRadius: Rayons.plein,
    boxShadow: '0 4px 12px rgba(0,0,0,0.18)',
  },
});
