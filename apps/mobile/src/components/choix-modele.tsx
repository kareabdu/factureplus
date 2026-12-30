import {
  COULEURS_DOCUMENT, documentExemple, estCouleurValide, htmlDocument, MODELES_DOCUMENT, type ModeleDocument, type Parametres,
  type TypeDocument,
} from '@factureplus/core';
import { useMemo, useRef, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ApercuHtml } from '@/components/apercu-html';
import { Icone } from '@/components/icone';
import { SelecteurCouleur } from '@/components/selecteur-couleur';
import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Rayons, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Choix du modèle d'un type de document (8 mises en page) et de sa couleur, avec un vrai aperçu en direct
 * (document d'exemple rendu avec le même gabarit que le PDF). Les miniatures schématisent chaque en-tête :
 * une seule rangée qui défile, cartes de la même taille qu'une grille de 2 colonnes.
 */
export function ChoixModele({ modele, couleur, parametres, onChange, type = 'facture', sansCouleur = false }: {
  modele: ModeleDocument;
  couleur: string;
  parametres: Parametres;
  onChange: (c: { modele?: ModeleDocument; couleur_document?: string }) => void;
  type?: TypeDocument;
  /** Couleur réglée dans l'onglet Facture */
  sansCouleur?: boolean;
}) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  // Même largeur qu'une colonne sur deux (marges de l'écran déduites)
  const largeurCarte = Math.max(130, (Math.min(width, MaxContentWidth) - 2 * MARGE_ECRAN - ECART) / 2);
  const defileur = useRef<ComponentRef<typeof ScrollView>>(null);
  const place = useRef(false);
  const accent = estCouleurValide(couleur) ? couleur : '#147A2E';
  const html = useMemo(() => {
    const { document, lignes } = documentExemple(parametres, type);
    return htmlDocument({ document, lignes, parametres, modele, couleur: accent });
  }, [parametres, type, modele, accent]);

  return (
    <View style={{ gap: Spacing.three }}>
      <ScrollView ref={defileur} horizontal showsHorizontalScrollIndicator
        style={{ marginHorizontal: -MARGE_ECRAN }} contentContainerStyle={styles.rangeeModeles}
        onLayout={() => {
          // Ouvre la rangée sur le modèle choisi s'il est plus loin que les deux premiers
          if (place.current) return;
          place.current = true;
          const i = MODELES_DOCUMENT.findIndex((mo) => mo.code === modele);
          if (i > 1) defileur.current?.scrollTo({ x: (i - 1) * (largeurCarte + ECART), animated: false });
        }}>
        {MODELES_DOCUMENT.map((mo) => {
          const choisi = mo.code === modele;
          return (
            <Pressable key={mo.code} onPress={() => onChange({ modele: mo.code })}
              accessibilityRole="radio" accessibilityState={{ selected: choisi }} accessibilityLabel={`Modèle ${mo.libelle} : ${mo.description}`}
              style={[styles.carte, { width: largeurCarte, borderColor: choisi ? accent : theme.border, borderWidth: choisi ? 2 : 1, backgroundColor: theme.backgroundElement }]}>
              <Miniature modele={mo.code} couleur={accent} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.one }}>
                {choisi && <Icone nom="valider" taille={16} couleur={accent} />}
                <ThemedText type="smallBold" numberOfLines={1} style={{ flexShrink: 1 }}>{mo.libelle}</ThemedText>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      {!sansCouleur && (
        <View style={{ gap: Spacing.two }}>
          <ThemedText type="smallBold">Couleur</ThemedText>
          <View style={styles.couleurs}>
            {COULEURS_DOCUMENT.map((c) => {
              const choisie = c.toLowerCase() === accent.toLowerCase();
              return (
                <Pressable key={c} onPress={() => onChange({ couleur_document: c })}
                  accessibilityRole="radio" accessibilityState={{ selected: choisie }} accessibilityLabel={`Couleur ${c}`}
                  style={[styles.pastille, { backgroundColor: c, borderColor: choisie ? theme.text : 'transparent' }]}>
                  {choisie && <Icone nom="valider" taille={16} couleur="#FFFFFF" />}
                </Pressable>
              );
            })}
          </View>
          {/* Couleur libre : palette native (iOS) ou grille de couleurs (Android) */}
          <SelecteurCouleur couleur={accent} onChange={(c) => { if (estCouleurValide(c)) onChange({ couleur_document: c }); }}
            libelle="Autre couleur" />
        </View>
      )}

      <View style={{ gap: Spacing.two }}>
        <ThemedText type="smallBold">Aperçu (pincez pour zoomer)</ThemedText>
        <View style={{ borderRadius: Rayons.moyen, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border, padding: Spacing.two, backgroundColor: theme.backgroundElement }}>
          <ApercuHtml html={html} zoomable />
        </View>
      </View>
    </View>
  );
}

/** Schéma simplifié de l'en-tête de chaque modèle (proportions d'une page A4). */
function Miniature({ modele, couleur }: { modele: ModeleDocument; couleur: string }) {
  const trait = (largeur: number | `${number}%`, epaisseur = 3, fond = '#C9D0D6') =>
    <View style={{ width: largeur, height: epaisseur, borderRadius: 1, backgroundColor: fond }} />;
  const carre = <View style={{ width: 14, height: 14, borderRadius: 2, backgroundColor: couleur }} />;
  const textes = (alignement: 'flex-start' | 'flex-end' = 'flex-start') => (
    <View style={{ gap: 2, alignItems: alignement }}>{trait(22, 3, '#6B7680')}{trait(16)}{trait(18)}</View>
  );
  const tableau = (
    <View style={{ gap: 3, marginTop: 6 }}>
      {trait('100%', 5, couleur)}{trait('100%', 2)}{trait('100%', 2)}
      <View style={{ alignItems: 'flex-end', gap: 2, marginTop: 2 }}>{trait(28, 2)}{trait(28, 2, couleur)}</View>
    </View>
  );

  let entete;
  switch (modele) {
    case 'bandeau':
      entete = (
        <>
          <View style={styles.rangee}><View style={styles.rangee}>{carre}{textes()}</View>{textes('flex-end')}</View>
          <View style={[styles.rangee, { marginTop: 6 }]}>{trait(14)}{trait(14)}{trait(14)}{trait(14, 3, couleur)}</View>
        </>
      );
      break;
    case 'client':
      entete = (
        <>
          <View style={styles.rangee}>{textes()}{carre}</View>
          <View style={[styles.rangee, { marginTop: 6 }]}>{textes()}<View style={{ gap: 2, alignItems: 'flex-end' }}>{trait(16)}{trait(20)}{trait(16, 3, couleur)}</View></View>
        </>
      );
      break;
    case 'moderne':
      entete = (
        <>
          <View style={[styles.rangee, { backgroundColor: '#EEF1F3', margin: -6, marginBottom: 0, padding: 6 }]}>
            <View style={styles.rangee}>{carre}{textes()}</View>
            <View style={{ gap: 2, alignItems: 'flex-end' }}>{trait(20, 4, couleur)}{trait(16)}{trait(14, 3, couleur)}</View>
          </View>
          <View style={{ marginTop: 6 }}>{textes()}</View>
        </>
      );
      break;
    case 'elegant':
      entete = (
        <>
          <View style={styles.rangee}>{trait(30, 4, '#6B7680')}{carre}</View>
          <View style={{ marginTop: 4 }}>{trait('80%', 2)}</View>
          <View style={[styles.rangee, { marginTop: 5 }]}>{textes()}<View style={{ gap: 2, alignItems: 'flex-end' }}>{trait(18)}{trait(16)}</View></View>
        </>
      );
      break;
    case 'colore':
      entete = (
        <>
          <View style={{ flexDirection: 'row', gap: 2, margin: -6, marginBottom: 4 }}>
            <View style={{ width: '50%', height: 4, backgroundColor: couleur }} />
            <View style={{ width: 6, height: 4, backgroundColor: couleur, opacity: 0.6 }} />
            <View style={{ width: 6, height: 4, backgroundColor: couleur, opacity: 0.4 }} />
          </View>
          <View style={styles.rangee}><View style={styles.rangee}>{carre}{textes()}</View><View style={{ gap: 2, alignItems: 'flex-end' }}>{trait(12)}{trait(14)}{trait(14, 3, couleur)}</View></View>
        </>
      );
      break;
    case 'sobre':
      entete = (
        <>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>{trait(26, 4, '#6B7680')}{trait(20)}{trait(16)}</View>
          <View style={[styles.rangee, { marginTop: 5 }]}>{textes()}<View style={{ gap: 2, alignItems: 'flex-end' }}>{trait(18)}{trait(16)}</View></View>
        </>
      );
      break;
    case 'compact':
      entete = (
        <View style={[styles.rangee, { borderBottomWidth: 1, borderColor: '#E3E7EA', paddingBottom: 3 }]}>
          <View style={styles.rangee}><View style={{ width: 9, height: 9, borderRadius: 2, backgroundColor: couleur }} />{trait(18, 2, '#6B7680')}</View>
          {trait(22, 2, couleur)}
        </View>
      );
      break;
    default:
      entete = (
        <>
          <View style={styles.rangee}><View style={styles.rangee}>{carre}{textes()}</View>
            <View style={{ gap: 2, alignItems: 'flex-end' }}>{trait(10, 2, couleur)}{trait(22, 4, '#6B7680')}{trait(14)}{trait(16, 3, couleur)}</View>
          </View>
          <View style={{ marginTop: 6 }}>{textes()}</View>
        </>
      );
  }

  return (
    <View style={[styles.page, { borderTopColor: couleur }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {entete}
      {tableau}
    </View>
  );
}

/** Marge horizontale de l'écran (styles.contenu de ui.tsx) : la rangée défile jusqu'aux bords */
const MARGE_ECRAN = Spacing.three + Spacing.one;
const ECART = Spacing.two + Spacing.one;

const styles = StyleSheet.create({
  rangeeModeles: { flexDirection: 'row', gap: ECART, paddingHorizontal: MARGE_ECRAN, paddingBottom: Spacing.one },
  carte: { borderRadius: Rayons.moyen, padding: Spacing.two, gap: Spacing.two, alignItems: 'stretch' },
  page: { aspectRatio: 0.72, backgroundColor: '#FFFFFF', borderTopWidth: 3, borderRadius: 3, padding: 6, overflow: 'hidden',
    boxShadow: '0 1px 4px rgba(0,0,0,0.15)' },
  rangee: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 4 },
  couleurs: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  pastille: { width: 38, height: 38, borderRadius: 19, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
});
