import {
  ajouterAuPanier, changerQuantite, formaterMontant, formaterQuantite, libelleModeCaisse, libelleRemise, ligneDepuisProduitCaisse, listerProduits,
  monnaieARendre, montantEncaisse, montantsRapides, MODES_CAISSE, nomEmplacement, produitParCodeBarres, stocksDeLEmplacement,
  SANS_REMISE, totauxPanier, vendreAuComptoir, type LargeurTicket, type LignePanier, type ModePaiement, type Produit,
  type Remise, type ResultatVenteComptoir,
} from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { BandeauAbonnement } from '@/components/bandeau-abonnement';
import { ChoixEmplacement } from '@/components/emplacements';
import { Icone } from '@/components/icone';
import { ChampRemise } from '@/components/remise';
import { ScanneurIntegre, type ResultatScan } from '@/components/scanneur-integre';
import { ThemedText } from '@/components/themed-text';
import { ChoixCompte } from '@/components/tresorerie';
import {
  Alerte, Bouton, Carte, Champ, ChampMontant, Ecran, Lien, LigneListe, Pastilles, Recherche, Section,
} from '@/components/ui';
import { Rayons, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useEquipe } from '@/lib/espace';
import { editerArticle } from '@/lib/selection';
import { noterSucces } from '@/lib/avis';
import { supabase } from '@/lib/supabase';
import { ecrireLargeurTicket, imprimerTicket, lireLargeurTicket, partagerTicket } from '@/lib/ticket';

/** Vente au comptoir : produits touchés ou scannés, encaissement, monnaie et ticket de caisse en une étape. */
export default function Vendre() {
  const { equipeId, parametres, emplacements, multiEmplacements, emplacementCourant, choisirEmplacementCourant, abonnement, peut } = useEquipe();
  const theme = useTheme();
  const symbole = parametres?.symbole_devise ?? 'FCFA';
  const m = (v: number) => formaterMontant(v, symbole);
  const [emplacement, setEmplacement] = useState<string | null>(emplacementCourant?.id ?? null);
  const produits = useDonnees(() => listerProduits(supabase, equipeId), [equipeId]);
  const stocks = useDonnees(
    async () => (multiEmplacements && emplacement ? stocksDeLEmplacement(supabase, emplacement) : null),
    [multiEmplacements, emplacement],
  );

  const [recherche, setRecherche] = useState('');
  const [panier, setPanier] = useState<LignePanier[]>([]);
  const [mode, setMode] = useState<ModePaiement>('especes');
  const [recu, setRecu] = useState<number | null>(null);
  const [cleRecu, setCleRecu] = useState(0);
  const [compte, setCompte] = useState<string | null>(null);
  const [client, setClient] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [vente, setVente] = useState<(ResultatVenteComptoir & { recu: number | null }) | null>(null);
  const [largeur, setLargeur] = useState<LargeurTicket>(lireLargeurTicket);
  // Remise facultative sur la vente : champ affiché à la demande
  const [remise, setRemise] = useState<Remise>(SANS_REMISE);
  const [avecRemise, setAvecRemise] = useState(false);
  // Scanner intégré à l'écran, juste avant le panier (pas d'écran à part)
  const [scanOuvert, setScanOuvert] = useState(false);
  // Dernier produit ajouté : sa ligne du panier est mise en évidence quelques instants
  const [misEnAvant, setMisEnAvant] = useState<{ produitId: string; fois: number } | null>(null);
  const bandeau = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (!misEnAvant) return;
    const t = setTimeout(() => setMisEnAvant(null), 2200);
    return () => clearTimeout(t);
  }, [misEnAvant]);

  const taxe = parametres ?? { taxe_type: 'aucune' as const, taxe_nom: '', taxe_taux: 0, taxe_incluse: false };
  const totaux = totauxPanier(panier, taxe, remise);
  const remiseTropGrande = remise.remise_type === 'montant' && remise.remise_valeur > totaux.sous_total;
  const rendu = mode === 'especes' ? monnaieARendre(totaux.total, recu) : 0;
  const encaisse = montantEncaisse(totaux.total, recu, mode);
  /** Quantité de chaque produit déjà dans le panier, pour mettre sa tuile en évidence. */
  const dansPanier = useMemo(() => {
    const q = new Map<string, number>();
    for (const l of panier) if (l.produit_id) q.set(l.produit_id, (q.get(l.produit_id) ?? 0) + l.quantite);
    return q;
  }, [panier]);

  const liste = useMemo(() => {
    const tous = produits.donnees ?? [];
    const r = recherche.trim().toLowerCase();
    const trouves = r ? tous.filter((p) => p.nom.toLowerCase().includes(r) || p.reference?.toLowerCase().includes(r)
      || p.code_barres?.toLowerCase() === r) : tous;
    const affiches = trouves.slice(0, r ? 40 : 20);
    if (r) return affiches;
    // Sans recherche : les produits du panier hors des premiers affichés (scannés, par exemple) passent devant
    const vus = new Set(affiches.map((p) => p.id));
    const enPlus = [...dansPanier.keys()].filter((id) => !vus.has(id))
      .map((id) => tous.find((p) => p.id === id)).filter((p): p is Produit => !!p);
    return [...enPlus.reverse(), ...affiches];
  }, [produits.donnees, recherche, dansPanier]);
  /** Bandeau de produits sur deux rangées, défilant de côté : le panier reste visible sous lui. */
  const colonnes = useMemo(() => {
    const c: Produit[][] = [];
    for (let i = 0; i < liste.length; i += 2) c.push(liste.slice(i, i + 2));
    return c;
  }, [liste]);

  const quantiteDispo = (p: Produit) => stocks.donnees?.get(p.id) ?? (stocks.donnees ? 0 : p.quantite);
  /** Stock négatif refusé : produits du panier demandés au-delà du stock, signalés sur leur ligne avant l'encaissement. */
  const manques = useMemo(() => {
    const r = new Map<string, { dispo: number; unite: string }>();
    if (parametres?.autoriser_stock_negatif !== false) return r;
    for (const [id, q] of dansPanier) {
      const p = (produits.donnees ?? []).find((x) => x.id === id);
      if (!p) continue;
      const dispo = quantiteDispo(p);
      if (q > dispo) r.set(id, { dispo, unite: p.unite });
    }
    return r;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parametres?.autoriser_stock_negatif, dansPanier, produits.donnees, stocks.donnees]);
  const accesExpire = abonnement?.etat === 'expire';

  function ajouter(p: Produit) {
    setPanier((pa) => ajouterAuPanier(pa, ligneDepuisProduitCaisse(p)));
    setMisEnAvant((prec) => ({ produitId: p.id, fois: (prec?.fois ?? 0) + 1 }));
    setErreur(null);
  }

  /** Code lu par le scanner intégré : le produit est ajouté, mis en évidence et ramené en tête du bandeau. */
  async function lireCode(code: string): Promise<ResultatScan> {
    try {
      const p = (produits.donnees ?? []).find((x) => x.code_barres === code) ?? await produitParCodeBarres(supabase, equipeId, code);
      if (!p) return { ok: false, texte: `Aucun produit avec le code ${code}` };
      ajouter(p);
      bandeau.current?.scrollTo({ x: 0, animated: true });
      return { ok: true, texte: `${p.nom} ajouté` };
    } catch (e) {
      setErreur((e as Error).message);
      return { ok: false, texte: 'Lecture impossible' };
    }
  }

  async function articleLibre() {
    const r = await editerArticle(null);
    if (r?.action === 'enregistrer') {
      const { produit_id, designation, unite, prix_unitaire, quantite, taxable } = r.ligne;
      setPanier((pa) => ajouterAuPanier(pa, { produit_id, designation, unite, prix_unitaire, quantite, taxable }));
    }
  }

  async function modifierLigne(i: number) {
    const l = panier[i];
    const r = await editerArticle({ ...l });
    if (!r) return;
    setPanier((pa) => r.action === 'supprimer' ? pa.filter((_, j) => j !== i) : pa.map((x, j) => (j === i ? {
      produit_id: r.ligne.produit_id, designation: r.ligne.designation, unite: r.ligne.unite,
      prix_unitaire: r.ligne.prix_unitaire, quantite: r.ligne.quantite, taxable: r.ligne.taxable,
    } : x)));
  }

  function changerEmplacement(id: string | null) {
    setEmplacement(id);
    if (id) choisirEmplacementCourant(id);
  }

  function reinitialiser() {
    setPanier([]);
    setRecu(null);
    setCleRecu((k) => k + 1);
    setClient('');
    setMode('especes');
    setRemise(SANS_REMISE);
    setAvecRemise(false);
    setErreur(null);
    setRecherche('');
    setMisEnAvant(null);
    setVente(null);
  }

  async function encaisser() {
    if (!panier.length) return;
    if (remiseTropGrande) {
      setErreur('La remise dépasse le montant des articles.');
      return;
    }
    if (mode === 'especes' && recu !== null && recu < totaux.total) {
      setErreur(`Montant reçu inférieur au total : il manque ${m(totaux.total - recu)}. Choisissez « Crédit » pour une vente à régler plus tard.`);
      return;
    }
    setOccupe('encaisser');
    setErreur(null);
    try {
      const r = await vendreAuComptoir(supabase, {
        equipeId, panier, mode, recu: mode === 'especes' ? recu : null, compteId: compte,
        emplacementId: multiEmplacements ? emplacement : null, clientNom: client, remise,
      });
      setVente({ ...r, recu: mode === 'especes' ? recu : null });
      void noterSucces();
      void produits.recharger();
      void stocks.recharger();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setOccupe(null);
    }
  }

  async function ticket(action: 'imprimer' | 'partager') {
    if (!vente || !parametres) return;
    const options = { recu: vente.recu, boutique: multiEmplacements ? nomEmplacement(emplacements, emplacement) : null };
    setOccupe(action);
    try {
      if (action === 'imprimer') await imprimerTicket(vente.id, parametres, largeur, options);
      else await partagerTicket(vente.id, parametres, options);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setOccupe(null);
    }
  }

  // Vente terminée : récapitulatif et ticket
  if (vente) {
    return (
      <Ecran enTete pied={<Bouton titre="Nouvelle vente" icone="ajouter" onPress={reinitialiser} />}>
        <Carte style={{ alignItems: 'center' }}>
          <Icone nom="valider" taille={44} couleur={theme.primary} />
          <ThemedText type="small" themeColor="textSecondary">Facture {vente.numero}</ThemedText>
          <ThemedText type="title" style={{ fontSize: 34, lineHeight: 40 }}>{m(vente.total)}</ThemedText>
          {vente.recu !== null && vente.recu > vente.total && (
            <ThemedText type="smallBold" style={{ color: theme.primary, fontSize: 18 }}>Rendre {m(vente.recu - vente.total)}</ThemedText>
          )}
          {vente.encaisse < vente.total && (
            <ThemedText type="smallBold" style={{ color: theme.danger }}>Reste à payer : {m(vente.total - vente.encaisse)}</ThemedText>
          )}
        </Carte>
        {erreur && <Alerte>{erreur}</Alerte>}
        <Section titre="Ticket de caisse">
          <Pastilles libelle="Largeur du rouleau" options={[{ code: '58', libelle: '58 mm' }, { code: '80', libelle: '80 mm' }]}
            valeur={String(largeur) as '58' | '80'} onChange={(v) => { const l = Number(v) as LargeurTicket; setLargeur(l); ecrireLargeurTicket(l); }} />
          <Bouton titre="Imprimer le ticket" icone="imprimer" chargement={occupe === 'imprimer'} onPress={() => void ticket('imprimer')} />
          <Bouton titre="Envoyer le ticket" icone="partager" variante="secondaire" chargement={occupe === 'partager'}
            onPress={() => void ticket('partager')} />
          <Bouton titre="Voir la facture" icone="ventes" variante="secondaire" onPress={() => router.push(`/document/${vente.id}`)} />
        </Section>
      </Ecran>
    );
  }

  return (
    <Ecran enTete pied={
      // Avertissement (stock insuffisant, accès expiré, montant reçu…) collé au-dessus du bouton, toujours visible
      <View style={styles.pied}>
        {erreur && <Avertissement texte={erreur} onFermer={() => setErreur(null)} />}
        <Bouton titre={panier.length ? (mode === 'credit' ? `Valider à crédit · ${m(totaux.total)}` : `Encaisser ${m(encaisse)}`) : 'Panier vide'}
          icone="paiement" chargement={occupe === 'encaisser'} desactive={!panier.length} onPress={() => void encaisser()} />
      </View>
    }>
      {/* Accès expiré : dit dès l'ouverture de l'écran, avant de remplir le panier */}
      {accesExpire && (peut('abonnement') ? <BandeauAbonnement /> : <Alerte>Votre accès a expiré : vos données sont en lecture seule.</Alerte>)}
      <ChoixEmplacement libelle="Vendre depuis" valeur={emplacement} onChange={changerEmplacement} />
      <Recherche valeur={recherche} onChange={setRecherche} placeholder="Rechercher un produit"
        onScanner={() => { setScanOuvert((o) => !o); setErreur(null); }} />
      {produits.erreur && <Alerte>{produits.erreur}</Alerte>}

      <Section titre={recherche.trim() ? `Produits trouvés · ${liste.length}` : 'Produits'}
        action={<Pressable onPress={() => void articleLibre()} hitSlop={8} accessibilityRole="button">
          <ThemedText type="smallBold" style={{ color: theme.primary }}>+ Article libre</ThemedText>
        </Pressable>}>
        {liste.length > 0 ? (
          <ScrollView ref={bandeau} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.bandeau}>
            {colonnes.map((col) => (
              <View key={col[0].id} style={styles.colonne}>
                {col.map((p) => {
                  const q = quantiteDispo(p);
                  const auPanier = dansPanier.get(p.id) ?? 0;
                  return (
                    <Pressable key={p.id} onPress={() => ajouter(p)} accessibilityRole="button"
                      accessibilityLabel={auPanier ? `Ajouter ${p.nom}, ${formaterQuantite(auPanier)} dans le panier` : `Ajouter ${p.nom}`}
                      accessibilityState={{ selected: auPanier > 0 }}
                      style={({ pressed }) => [styles.tuile, auPanier > 0 ? {
                        backgroundColor: theme.primarySoft, borderColor: theme.primary, borderWidth: 2, opacity: pressed ? 0.8 : 1,
                      } : { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement, borderColor: theme.border }]}>
                      {auPanier > 0 && (
                        <View style={[styles.pastillePanier, { backgroundColor: theme.primary }]}>
                          <ThemedText type="smallBold" style={{ color: theme.onPrimary, fontSize: 12 }}>×{formaterQuantite(auPanier)}</ThemedText>
                        </View>
                      )}
                      <ThemedText type="smallBold" numberOfLines={1} style={{ fontSize: 14, paddingRight: auPanier > 0 ? 34 : 0 }}>{p.nom}</ThemedText>
                      <ThemedText type="smallBold" style={{ color: theme.primary }}>{m(p.prix_vente)}</ThemedText>
                      <ThemedText type="small" numberOfLines={1} style={{ color: q <= 0 ? theme.danger : theme.textSecondary, fontSize: 12 }}>
                        Stock : {formaterQuantite(q)} {p.unite}
                      </ThemedText>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        ) : !produits.chargement && (
          <ThemedText type="small" themeColor="textSecondary">
            {recherche ? 'Aucun produit trouvé. Essayez un autre nom, ou ajoutez un article libre.' : 'Aucun produit. Ajoutez vos produits pour les vendre ici.'}
          </ThemedText>
        )}
      </Section>

      {scanOuvert && <ScanneurIntegre onCode={lireCode} onFermer={() => setScanOuvert(false)} />}

      <Section titre={`Panier${totaux.articles ? ` · ${formaterQuantite(totaux.articles)}` : ''}`}
        action={panier.length ? <Pressable onPress={() => setPanier([])} hitSlop={8}><ThemedText type="small" style={{ color: theme.danger }}>Vider</ThemedText></Pressable> : undefined}>
        {panier.length === 0 && <ThemedText type="small" themeColor="textSecondary">Touchez un produit ou scannez son code-barres.</ThemedText>}
        {panier.map((l, i) => {
          const enAvant = !!l.produit_id && l.produit_id === misEnAvant?.produitId;
          const manque = l.produit_id ? manques.get(l.produit_id) : undefined;
          return (
            <View key={`${l.produit_id ?? l.designation}-${i}`} style={[styles.ligne, enAvant
              ? { backgroundColor: theme.primarySoft, borderColor: theme.primary, borderWidth: 2 }
              : manque ? { backgroundColor: theme.dangerSoft, borderColor: theme.danger, borderWidth: 1 }
              : { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
              <Pressable style={{ flex: 1, gap: 2 }} onPress={() => void modifierLigne(i)} accessibilityRole="button">
                <ThemedText type="smallBold" numberOfLines={1}>{l.designation}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">{m(l.prix_unitaire)} · {m(Math.round(l.prix_unitaire * l.quantite))}</ThemedText>
                {manque && (
                  <ThemedText type="smallBold" style={{ color: theme.danger, fontSize: 13 }}>
                    Stock insuffisant : {formaterQuantite(manque.dispo)} {manque.unite} disponible{manque.dispo > 1 ? 's' : ''}
                  </ThemedText>
                )}
              </Pressable>
              <BoutonQuantite icone="retirer" libelle="Retirer un" onPress={() => setPanier((pa) => changerQuantite(pa, i, -1))} />
              <ThemedText type="smallBold" style={{ minWidth: 32, textAlign: 'center', color: enAvant ? theme.primary : undefined }}>
                {formaterQuantite(l.quantite)}
              </ThemedText>
              <BoutonQuantite icone="ajouter" libelle="Ajouter un" onPress={() => setPanier((pa) => changerQuantite(pa, i, 1))} />
            </View>
          );
        })}
      </Section>

      {panier.length > 0 && (
        <>
          {avecRemise ? (
            <ChampRemise valeur={remise} symbole={symbole} maximum={totaux.sous_total}
              onChange={(r) => { setRemise(r); setErreur(null); }} />
          ) : (
            <Lien titre="Ajouter une remise" onPress={() => { setAvecRemise(true); setRemise({ remise_type: 'pourcentage', remise_valeur: 0 }); }} />
          )}
          <Carte>
            {(totaux.montant_taxe !== 0 || totaux.montant_remise !== 0) && (
              <LigneTotal libelle="Sous-total" valeur={m(totaux.sous_total)} />
            )}
            {totaux.montant_remise !== 0 && (
              <LigneTotal libelle={libelleRemise(remise)} valeur={`- ${m(totaux.montant_remise)}`} />
            )}
            {totaux.montant_taxe !== 0 && (
              <LigneTotal libelle={`${parametres?.taxe_nom || 'Taxe'} ${Number(parametres?.taxe_taux)} %`} valeur={m(totaux.montant_taxe)} />
            )}
            <LigneTotal libelle="Total" valeur={m(totaux.total)} fort />
          </Carte>
          <Pastilles libelle="Paiement" options={MODES_CAISSE.map((v) => ({ code: v, libelle: libelleModeCaisse(v) }))} valeur={mode}
            onChange={(v) => { setMode(v); setErreur(null); }} />
          {mode === 'especes' && (
            <>
              <ChampMontant key={cleRecu} libelle="Montant reçu" symbole={symbole} valeur={recu} onChange={setRecu}
                aide="Laisser vide si le client paie le montant exact." />
              <Pastilles options={montantsRapides(totaux.total).map((v) => ({ code: String(v), libelle: formaterMontant(v, null) }))}
                valeur={recu === null ? '' : String(recu)} onChange={(v) => { setRecu(Number(v)); setCleRecu((k) => k + 1); }} />
              {rendu > 0 && (
                <View style={[styles.rendu, { backgroundColor: theme.primarySoft }]}>
                  <ThemedText type="smallBold" style={{ color: theme.primary, fontSize: 17 }}>À rendre</ThemedText>
                  <ThemedText type="smallBold" style={{ color: theme.primary, fontSize: 20 }}>{m(rendu)}</ThemedText>
                </View>
              )}
            </>
          )}
          <ChoixCompte mode={mode} valeur={compte} onChange={setCompte} libelle="Compte encaissé" />
          <Champ libelle={mode === 'credit' ? 'Client (recommandé pour un crédit)' : 'Client (facultatif)'} value={client}
            onChangeText={setClient} placeholder="Client de passage" />
        </>
      )}
      {panier.length === 0 && produits.donnees?.length === 0 && (
        <LigneListe icone="produits" titre="Ajouter des produits" onPress={() => router.push('/produit/editer')} />
      )}
    </Ecran>
  );
}

/** Message d'avertissement bien en vue, juste au-dessus du bouton d'encaissement. */
function Avertissement({ texte, onFermer }: { texte: string; onFermer: () => void }) {
  const theme = useTheme();
  return (
    <View accessibilityRole="alert" style={[styles.avertissement, { backgroundColor: theme.dangerSoft, borderColor: theme.danger }]}>
      <Icone nom="alerte" taille={20} couleur={theme.danger} />
      <ThemedText type="smallBold" style={{ flex: 1, color: theme.danger }}>{texte}</ThemedText>
      <Pressable onPress={onFermer} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fermer le message">
        <Icone nom="fermer" taille={16} couleur={theme.danger} />
      </Pressable>
    </View>
  );
}

function BoutonQuantite({ icone, libelle, onPress }: { icone: 'ajouter' | 'retirer'; libelle: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={libelle}
      style={({ pressed }) => [styles.quantite, { borderColor: theme.border, backgroundColor: pressed ? theme.backgroundSelected : 'transparent' }]}>
      <Icone nom={icone} taille={18} couleur={theme.primary} />
    </Pressable>
  );
}

function LigneTotal({ libelle, valeur, fort = false }: { libelle: string; valeur: string; fort?: boolean }) {
  return (
    <View style={styles.total}>
      <ThemedText type={fort ? 'smallBold' : 'small'} style={fort ? { fontSize: 18 } : undefined}>{libelle}</ThemedText>
      <ThemedText type="smallBold" style={{ fontSize: fort ? 22 : 15 }}>{valeur}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  pied: { flex: 1, gap: Spacing.two },
  avertissement: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + Spacing.one, borderRadius: Rayons.moyen, borderWidth: 1 },
  bandeau: { gap: Spacing.two, paddingRight: Spacing.two },
  colonne: { gap: Spacing.two },
  tuile: { width: 150, gap: 1, paddingHorizontal: Spacing.two + Spacing.one, paddingVertical: Spacing.two, borderRadius: Rayons.grand, borderWidth: StyleSheet.hairlineWidth },
  pastillePanier: { position: 'absolute', top: 6, right: 6, minWidth: 26, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 999, alignItems: 'center' },
  ligne: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.two + Spacing.one, borderRadius: Rayons.moyen, borderWidth: StyleSheet.hairlineWidth },
  quantite: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  total: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  rendu: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: Spacing.three, borderRadius: Rayons.moyen },
});
