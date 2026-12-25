import {
  filtrerUnites, formaterMontant, formaterQuantite, lireMontant, lireQuantite, listerArticlesLibres, listerProduits, totalLigne, type ArticleLibre, type Produit,
} from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { Stack } from 'expo-router';
import { useDeferredValue, useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ChoixEmplacement } from '@/components/emplacements';
import { Icone } from '@/components/icone';
import { ThemedText } from '@/components/themed-text';
import { Alerte, Bouton, Ecran, ListeOptions } from '@/components/ui';
import { Rayons, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useEquipe } from '@/lib/espace';
import { abandonner, lireLigneInitiale, repondre, repondreSansNaviguer, scannerCode, type LigneEditee } from '@/lib/selection';
import { supabase } from '@/lib/supabase';

/** Saisie d'une ligne : produit du catalogue ou désignation libre, prix, quantité, unité. */
export default function Article() {
  const { equipeId, parametres, emplacements } = useEquipe();
  const theme = useTheme();
  const symbole = parametres?.symbole_devise ?? 'FCFA';
  const [{ ligne: initiale, controleStock, emplacementDocument }] = useState(lireLigneInitiale);
  // Emplacement de la facture (sinon principal) : valeur par défaut des lignes
  const emplacementDefaut = emplacementDocument ?? emplacements.find((e) => e.principal)?.id ?? null;
  const [emplacement, setEmplacement] = useState<string | null>(initiale?.emplacement_id ?? emplacementDefaut);

  const [designation, setDesignation] = useState(initiale?.designation ?? '');
  const [produitId, setProduitId] = useState<string | null>(initiale?.produit_id ?? null);
  const [stock, setStock] = useState<number | undefined>(initiale?.stock);
  const [prix, setPrix] = useState(initiale ? String(initiale.prix_unitaire) : '');
  const [quantite, setQuantite] = useState(initiale ? formaterQuantite(initiale.quantite) : '');
  const [unite, setUnite] = useState(initiale?.unite ?? parametres?.unite_defaut ?? 'Pcs');
  const [taxable, setTaxable] = useState(initiale?.taxable ?? true);
  const [ouvert, setOuvert] = useState(!initiale);
  const [erreur, setErreur] = useState<string | null>(null);
  const [unitesOuvertes, setUnitesOuvertes] = useState(false);
  const repondu = useRef(false);
  const champPrix = useRef<ComponentRef<typeof TextInput>>(null);
  const champQuantite = useRef<ComponentRef<typeof TextInput>>(null);
  const champUnite = useRef<ComponentRef<typeof TextInput>>(null);

  const recherche = useDeferredValue(produitId ? '' : designation);
  const { donnees: suggestions } = useDonnees(
    () => (ouvert
      ? Promise.all([listerProduits(supabase, equipeId, { recherche }), listerArticlesLibres(supabase, equipeId, recherche, 20)])
      : Promise.resolve([[], []] as [Produit[], ArticleLibre[]])),
    [equipeId, recherche, ouvert],
  );
  const [produits, articlesLibres] = suggestions ?? [[], []];
  // Un article libre identique à la saisie n'est pas reproposé
  const articles = articlesLibres.filter((a) => a.designation.toLowerCase() !== designation.trim().toLowerCase());

  const prixUnitaire = lireMontant(prix) ?? 0;
  const qte = lireQuantite(quantite) ?? 0;
  const total = totalLigne({ prix_unitaire: prixUnitaire, quantite: qte });

  // Ligne complète (désignation, quantité, prix lisible) : enregistrée aussi à la fermeture par geste ou retour
  const ligneValide: LigneEditee | null = designation.trim() && qte > 0 && !(lireMontant(prix) == null && prix.trim())
    ? { produit_id: produitId, designation: designation.trim(), unite: unite.trim() || null, prix_unitaire: prixUnitaire,
        quantite: qte, taxable, stock,
        // Même emplacement que la facture : la ligne suit la facture (null)
        emplacement_id: controleStock && produitId && emplacement && emplacement !== emplacementDefaut ? emplacement : null }
    : null;
  const derniereLigne = useRef<LigneEditee | null>(null);
  useEffect(() => { derniereLigne.current = ligneValide; });

  // Fermeture par geste ou retour : la ligne complète est ajoutée (ou modifiée), sinon l'éditeur ne reçoit rien
  useEffect(() => () => {
    if (repondu.current) return;
    if (derniereLigne.current) repondreSansNaviguer('article', { action: 'enregistrer', ligne: derniereLigne.current });
    else abandonner('article');
  }, []);

  function choisir(p: Produit) {
    setProduitId(p.id);
    setDesignation(p.nom);
    setPrix(String(p.prix_vente));
    setUnite(p.unite);
    setStock(p.quantite);
    setTaxable(true);
    if (!quantite) setQuantite('1');
    setOuvert(false);
  }

  /** Article déjà saisi librement : désignation, dernier prix, unité et taxe repris. */
  function reprendre(a: ArticleLibre) {
    setProduitId(null);
    setDesignation(a.designation);
    setPrix(String(a.prix_unitaire));
    if (a.unite) setUnite(a.unite);
    setTaxable(a.taxable);
    setStock(undefined);
    if (!quantite) setQuantite('1');
    setOuvert(false);
  }

  async function scanner() {
    const code = await scannerCode('Scanner le produit');
    if (!code) return;
    const p = (await listerProduits(supabase, equipeId, { recherche: code })).find((x) => x.code_barres === code);
    if (p) choisir(p);
    else setErreur(`Aucun produit avec le code ${code}.`);
  }

  function valider() {
    if (!designation.trim()) return setErreur('Choisissez un produit ou saisissez une désignation.');
    if (!(qte > 0)) return setErreur('Saisissez une quantité.');
    if (lireMontant(prix) == null && prix.trim()) return setErreur('Prix invalide.');
    repondu.current = true;
    repondre('article', { action: 'enregistrer', ligne: ligneValide });
  }

  function supprimer() {
    repondu.current = true;
    repondre('article', { action: 'supprimer' });
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Article' }} />
      <Ecran enTete>
        {erreur && <Alerte>{erreur}</Alerte>}
        <Bloc>
          <View style={styles.zoneRecherche}>
            <View style={[styles.combo, { borderColor: ouvert ? theme.text : theme.border, backgroundColor: theme.backgroundElement }]}>
              <TextInput
                value={designation}
                onChangeText={(t) => { setDesignation(t); setProduitId(null); setStock(undefined); setOuvert(true); }}
                onFocus={() => setOuvert(true)}
                placeholder="Article, produit, service…"
                placeholderTextColor={theme.textSecondary}
                accessibilityLabel="Article"
                style={[styles.comboTexte, { color: theme.text }]}
              />
              {!!designation && (
                <Pressable hitSlop={10} accessibilityLabel="Effacer" onPress={() => { setDesignation(''); setProduitId(null); setStock(undefined); setOuvert(true); }}>
                  <Icone nom="fermer" taille={18} couleur={theme.textSecondary} />
                </Pressable>
              )}
              <Pressable hitSlop={10} accessibilityLabel="Scanner un code-barres" onPress={scanner}>
                <Icone nom="scanner" taille={20} couleur={theme.textSecondary} />
              </Pressable>
              <Pressable hitSlop={10} accessibilityLabel={ouvert ? 'Fermer la liste' : 'Afficher les produits'} onPress={() => setOuvert((o) => !o)}>
                <Icone nom={ouvert ? 'haut' : 'bas'} taille={18} couleur={theme.textSecondary} />
              </Pressable>
            </View>
            {ouvert && produits.length + articles.length > 0 && (
              <View style={[styles.liste, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
                <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled style={{ maxHeight: 320 }}>
                  {produits.slice(0, 30).map((p) => (
                    <Pressable key={p.id} onPress={() => choisir(p)} accessibilityRole="button"
                      style={({ pressed }) => [styles.suggestion, { backgroundColor: pressed ? theme.backgroundSelected : 'transparent' }]}>
                      <ThemedText style={{ fontSize: 17 }} numberOfLines={1}>{p.nom}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {formaterMontant(p.prix_vente, symbole)} · Stock total : {formaterQuantite(p.quantite)}
                      </ThemedText>
                    </Pressable>
                  ))}
                  {articles.length > 0 && (
                    <ThemedText type="smallBold" themeColor="textSecondary" style={styles.entete}>Articles déjà saisis</ThemedText>
                  )}
                  {articles.map((a) => (
                    <Pressable key={a.designation} onPress={() => reprendre(a)} accessibilityRole="button"
                      style={({ pressed }) => [styles.suggestion, { backgroundColor: pressed ? theme.backgroundSelected : 'transparent' }]}>
                      <ThemedText style={{ fontSize: 17 }} numberOfLines={1}>{a.designation}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {formaterMontant(a.prix_unitaire, symbole)}{a.unite ? ` / ${a.unite}` : ''} · hors catalogue
                      </ThemedText>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}
          </View>

          <Champ libelle="Prix unitaire" entree={champPrix}>
            <TextInput ref={champPrix} value={prix} onChangeText={setPrix} keyboardType="number-pad" placeholder="" selectTextOnFocus
              accessibilityLabel="Prix unitaire" style={[styles.valeur, { color: theme.text }]} />
            <ThemedText themeColor="textSecondary" style={{ fontSize: 16 }}>{symbole}</ThemedText>
          </Champ>
          <Champ libelle="Quantité" entree={champQuantite}>
            <TextInput ref={champQuantite} value={quantite} onChangeText={setQuantite} keyboardType="decimal-pad" placeholder="0" selectTextOnFocus
              placeholderTextColor={theme.textSecondary} accessibilityLabel="Quantité" style={[styles.valeur, { color: theme.text }]} />
          </Champ>
          <Champ libelle="Unité" dernier={!unitesOuvertes} entree={champUnite}>
            <TextInput ref={champUnite} value={unite} onChangeText={(t) => { setUnite(t); setUnitesOuvertes(true); }} accessibilityLabel="Unité"
              autoCorrect={false} style={[styles.valeur, { color: theme.text, fontWeight: '400' }]} />
            <Pressable hitSlop={12} onPress={() => setUnitesOuvertes((o) => !o)} accessibilityRole="button"
              accessibilityLabel={unitesOuvertes ? 'Fermer la liste des unités' : 'Afficher les unités usuelles'}>
              <Icone nom={unitesOuvertes ? 'haut' : 'bas'} taille={18} couleur={theme.textSecondary} />
            </Pressable>
          </Champ>
          {unitesOuvertes && (
            <View style={styles.unites}>
              <ListeOptions options={filtrerUnites(unite).map((u) => ({ cle: u, libelle: u }))} valeur={unite}
                onChoisir={(u) => { setUnite(u); setUnitesOuvertes(false); champUnite.current?.blur(); }} />
            </View>
          )}
        </Bloc>

        {controleStock && produitId && (
          <ChoixEmplacement libelle="Sortie du stock depuis" valeur={emplacement} onChange={(e) => setEmplacement(e ?? emplacementDefaut)} />
        )}

        {controleStock && stock !== undefined && qte > stock && (
          <Alerte type="attention">
            Stock disponible : {formaterQuantite(stock)} {unite}.{' '}
            {parametres?.autoriser_stock_negatif === false ? 'La validation de la facture sera refusée au-delà.' : 'Le stock passera en négatif.'}
          </Alerte>
        )}

        <Bloc>
          <View style={styles.total}>
            <ThemedText style={styles.totalTexte}>Total</ThemedText>
            <ThemedText style={styles.totalTexte}>{formaterMontant(total, symbole)}</ThemedText>
          </View>
        </Bloc>

        <Bouton titre={initiale ? 'Enregistrer' : 'Ajouter'} onPress={valider} />
        {initiale && <Bouton titre="Supprimer l'article" icone="supprimer" variante="danger" onPress={supprimer} />}
      </Ecran>
    </>
  );
}

function Bloc({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={[styles.bloc, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>{children}</View>;
}

/** Ligne libellé + saisie : toute la ligne (libellé compris) place le curseur dans la saisie. */
function Champ({ libelle, children, dernier, entree }: {
  libelle: string; children: ReactNode; dernier?: boolean; entree: RefObject<ComponentRef<typeof TextInput> | null>;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={() => entree.current?.focus()} accessible={false}
      style={[styles.champ, !dernier && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
        { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }]}>
      <ThemedText style={{ fontSize: 18, flex: 1 }}>{libelle}</ThemedText>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bloc: { borderRadius: Rayons.grand + 4, borderWidth: 1, overflow: 'visible' },
  zoneRecherche: { padding: Spacing.three, zIndex: 10 },
  combo: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderWidth: 1.5, borderRadius: Rayons.grand + 4,
    paddingHorizontal: Spacing.three, minHeight: 52 },
  comboTexte: { flex: 1, fontSize: 18, paddingVertical: Spacing.two },
  liste: { marginTop: Spacing.one, borderRadius: Rayons.moyen + 2, borderWidth: 1, overflow: 'hidden',
    boxShadow: '0 8px 24px rgba(0,0,0,0.12)' },
  suggestion: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + Spacing.one, gap: 2 },
  entete: { paddingHorizontal: Spacing.three, paddingTop: Spacing.three, paddingBottom: Spacing.one, textTransform: 'uppercase', fontSize: 12 },
  champ: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three + Spacing.one, minHeight: 64 },
  valeur: { minWidth: 80, textAlign: 'right', fontSize: 20, fontWeight: '600', paddingVertical: Spacing.two },
  unites: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
  total: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: Spacing.three + Spacing.one },
  totalTexte: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
});
