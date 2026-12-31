import {
  calculerTotaux, chargerClient, choisirEmplacementDocument, CLIENT_DE_PASSAGE, chargerDocument, enregistrerDocument, envoyerImageProduit, formaterMontant, formaterQuantite, LIBELLES_TYPE_DOCUMENT,
  documentExemple, htmlDocument, libelleRemise, remiseDuDocument, statutAffiche, supprimerBrouillon, totalLigne, validerDocument,
  type Document, type EnteteDocument, type ReglageTaxe, type TypeDocument,
} from '@factureplus/core';
import { libelleEnregistrementAuto, useEnregistrementAuto } from '@factureplus/core/react';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AccesExpire } from '@/components/bandeau-abonnement';
import { ApercuHtml } from '@/components/apercu-html';
import { ChampDate, versIso } from '@/components/champ-date';
import { ChoixEmplacement, useNomEmplacement } from '@/components/emplacements';
import { Icone } from '@/components/icone';
import { ChampRemise } from '@/components/remise';
import { ThemedText } from '@/components/themed-text';
import { Alerte, Badge, Bouton, BoutonIcone, ChargementPlein, Ecran, Interrupteur, useReveler, useRevelerAuFocus } from '@/components/ui';
import { Rayons, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { confirmer, signalerErreur, vibrerSucces } from '@/lib/confirmer';
import { useEquipe } from '@/lib/espace';
import { choisirClient, editerArticle, type LigneEditee } from '@/lib/selection';
import { noterSucces } from '@/lib/avis';
import { supabase } from '@/lib/supabase';

type Ligne = LigneEditee & { cle: number };
let compteur = 0;
const aujourdhui = () => versIso(new Date());
const dansJours = (iso: string, n: number) => {
  const [a, m, j] = iso.split('-').map(Number);
  return versIso(new Date(a, m - 1, j + n));
};

/**
 * Création et modification d'une facture ou d'une proforma, quel que soit le statut.
 * Brouillon : « Brouillon » ou « Valider ». Document validé : « Enregistrer » (numéro conservé,
 * stock rapproché par la base).
 */
export default function EditerDocument() {
  const params = useLocalSearchParams<{ id?: string; type?: TypeDocument; client_id?: string }>();
  const { equipeId, parametres, multiEmplacements, emplacementCourant, peut } = useEquipe();
  const nomEmplacement = useNomEmplacement();
  const theme = useTheme();
  // Emplacement d'où sort le stock de la facture (choix proposé à partir de deux emplacements)
  const [emplacement, setEmplacement] = useState<string | null>(params.id ? null : emplacementCourant?.id ?? null);
  const revelerEnBas = useRevelerAuFocus(true);
  // Dernière ligne et « + Ajouter un article » gardées à l'écran (ouverture, ajout d'un article)
  const reveler = useReveler();
  const finArticles = useRef<ComponentRef<typeof View>>(null);
  const symbole = parametres?.symbole_devise ?? 'FCFA';
  const m = (v: number) => formaterMontant(v, symbole);

  const [id, setId] = useState<string | null>(params.id ?? null);
  const [type, setType] = useState<TypeDocument>(params.type ?? 'facture');
  const [existant, setExistant] = useState<Document | null>(null);
  const [entete, setEntete] = useState<EnteteDocument>(() => {
    const date = aujourdhui();
    return { client_nom: '', date, echeance: (params.type ?? 'facture') === 'facture' ? dansJours(date, 7) : null,
      remise_type: 'aucune', remise_valeur: 0 };
  });
  const [lignes, setLignes] = useState<Ligne[]>([]);
  const [pret, setPret] = useState(!params.id);
  const [erreur, setErreur] = useState<string | null>(null);
  const [action, setAction] = useState<'brouillon' | 'valider' | 'enregistrer' | null>(null);
  // Identifiant à jour même entre deux rendus (enregistrement automatique puis action manuelle)
  const idRef = useRef<string | null>(params.id ?? null);

  const brouillon = !existant || existant.statut === 'brouillon';
  // Remise en montant supérieure aux articles : pas d'enregistrement (refusé par la base)
  const remiseTropGrande = entete.remise_type === 'montant'
    && Number(entete.remise_valeur) > lignes.reduce((s, l) => s + totalLigne(l), 0);

  // Brouillon enregistré automatiquement après chaque modification (dès qu'il a un article valide)
  const auto = useEnregistrementAuto({
    actif: pret && brouillon && !action && !remiseTropGrande && lignes.length > 0 && lignes.every((l) => l.designation.trim() && l.quantite > 0),
    signature: signatureDocument(entete, lignes),
    enregistrer: async () => {
      const nouvelId = await enregistrerDocument(supabase, equipeId, type, idRef.current, entete, lignes);
      idRef.current = nouvelId;
      setId(nouvelId);
    },
  });
  const { marquer: marquerEnregistre } = auto;

  // Nouvelle facture depuis la fiche d'un client : client pré-rempli
  useEffect(() => {
    if (params.id || !params.client_id) return;
    let actif = true;
    chargerClient(supabase, params.client_id).then((c) => {
      if (actif) setEntete((e) => ({ ...e, client_id: c.id, client_nom: c.nom, client_telephone: c.telephone, client_adresse: c.adresse }));
    }).catch(() => { /* client introuvable : saisie libre */ });
    return () => { actif = false; };
  }, [params.id, params.client_id]);

  useEffect(() => {
    if (!params.id) return;
    let actif = true;
    chargerDocument(supabase, params.id).then(({ document: d, lignes: l }) => {
      if (!actif) return;
      setExistant(d);
      setType(d.type);
      setEmplacement(d.emplacement_id ?? null);
      const charge = { client_id: d.client_id, client_nom: d.client_nom, client_telephone: d.client_telephone, client_adresse: d.client_adresse,
        date: d.date, echeance: d.echeance, conditions: d.conditions, notes: d.notes, images_notes: d.images_notes ?? [],
        ...(d.type === 'avoir' ? { retour_stock: d.retour_stock ?? true } : {}),
        ...(d.type !== 'bl' ? remiseDuDocument(d) : {}) };
      setEntete(charge);
      const lignesChargees = l.map((x) => ({
        produit_id: x.produit_id, designation: x.designation, unite: x.unite ?? null, prix_unitaire: x.prix_unitaire,
        quantite: x.quantite, taxable: x.taxable, emplacement_id: x.emplacement_id ?? null, cle: ++compteur,
      }));
      setLignes(lignesChargees);
      // État chargé = déjà enregistré : pas d'enregistrement automatique sans modification
      marquerEnregistre(signatureDocument(charge, lignesChargees));
      setPret(true);
    }).catch((e: Error) => actif && setErreur(e.message));
    return () => { actif = false; };
  }, [params.id, marquerEnregistre]);

  // Un brouillon suit les paramètres actuels ; un document validé garde sa taxe d'origine
  // Avoir : taxe de la facture d'origine, même en brouillon
  const taxe: ReglageTaxe = existant && (!brouillon || existant.type === 'avoir')
    ? { taxe_type: existant.taxe_type, taxe_nom: existant.taxe_nom, taxe_taux: existant.taxe_taux, taxe_incluse: existant.taxe_incluse }
    : { taxe_type: parametres?.taxe_type ?? 'aucune', taxe_nom: parametres?.taxe_nom ?? 'TVA', taxe_taux: parametres?.taxe_taux ?? 0,
        taxe_incluse: parametres?.taxe_incluse ?? false };
  // Remise facultative (factures et proformas) ; un avoir garde celle de sa facture, au prorata des articles rendus
  const remise = remiseDuDocument(entete);
  const totaux = calculerTotaux(lignes, taxe, remise);
  const dejaPaye = existant?.montant_paye ?? 0;
  const libelle = LIBELLES_TYPE_DOCUMENT[type];

  // Aperçu du document tel qu'il sera imprimé (pincer pour zoomer), d'après la saisie en cours
  const [apercu, setApercu] = useState(false);
  const htmlApercu = useMemo(() => {
    if (!apercu || !parametres) return '';
    const base = existant ?? documentExemple(parametres, type).document;
    const document = {
      ...base, type, statut: existant?.statut ?? 'brouillon', numero: existant?.numero ?? null,
      date: entete.date ?? aujourdhui(), echeance: entete.echeance ?? null,
      client_nom: entete.client_nom?.trim() || CLIENT_DE_PASSAGE, client_telephone: entete.client_telephone ?? null,
      client_adresse: entete.client_adresse ?? null, conditions: entete.conditions ?? parametres.conditions_defaut,
      notes: entete.notes ?? null, images_notes: entete.images_notes ?? [],
      taxe_type: taxe.taxe_type, taxe_nom: taxe.taxe_nom, taxe_taux: taxe.taxe_taux, taxe_incluse: taxe.taxe_incluse,
      sous_total: totaux.sous_total, base_taxable: totaux.base_taxable, montant_taxe: totaux.montant_taxe, total: totaux.total,
      ...remise, montant_remise: totaux.montant_remise,
      montant_paye: dejaPaye,
    };
    return htmlDocument({ document, lignes: lignes.map((l) => ({ ...l, total: totalLigne(l) })), parametres });
  }, [apercu, parametres, existant, type, entete, taxe, remise, totaux, dejaPaye, lignes]);

  async function article(ligne?: Ligne) {
    const r = await editerArticle(ligne ?? null, type === 'facture', emplacement);
    if (!r) return;
    if (r.action === 'supprimer') {
      if (ligne) setLignes((ls) => ls.filter((l) => l.cle !== ligne.cle));
      return;
    }
    if (ligne) setLignes((ls) => ls.map((l) => (l.cle === ligne.cle ? { ...r.ligne, cle: l.cle } : l)));
    else setLignes((ls) => [...ls, { ...r.ligne, cle: ++compteur }]);
  }

  async function client() {
    const c = await choisirClient();
    if (c) setEntete((e) => ({ ...e, client_id: c.id, client_nom: c.nom, client_telephone: c.telephone, client_adresse: c.adresse }));
  }

  async function enregistrer(mode: 'brouillon' | 'valider' | 'enregistrer') {
    if (mode !== 'brouillon' && !lignes.length) return setErreur('Ajoutez au moins un article.');
    if (remiseTropGrande) return setErreur('La remise dépasse le montant des articles.');
    // Facture sans client : « Client de passage » (même règle que valider_document)
    const sansClient = !entete.client_nom?.trim();
    if (mode !== 'brouillon' && sansClient && type !== 'facture') return setErreur('Indiquez le client.');
    const enteteFinale = mode !== 'brouillon' && sansClient ? { ...entete, client_id: null, client_nom: CLIENT_DE_PASSAGE } : entete;
    if (mode === 'enregistrer' && type === 'facture' && totaux.total < dejaPaye) {
      return setErreur(`Le total ne peut pas être inférieur au montant déjà encaissé (${m(dejaPaye)}).`);
    }
    setErreur(null);
    setAction(mode);
    try {
      await auto.attendre(); // un enregistrement automatique en cours a pu créer le brouillon
      if (enteteFinale !== entete) setEntete(enteteFinale);
      const nouvelId = await enregistrerDocument(supabase, equipeId, type, idRef.current, enteteFinale, lignes);
      idRef.current = nouvelId;
      setId(nouvelId);
      auto.marquer(signatureDocument(enteteFinale, lignes));
      if (type === 'facture' && multiEmplacements && emplacement && emplacement !== existant?.emplacement_id) {
        await choisirEmplacementDocument(supabase, nouvelId, emplacement);
      }
      if (mode === 'valider') {
        await validerDocument(supabase, nouvelId);
        if (type === 'facture') void noterSucces();
      }
      vibrerSucces();
      if (mode === 'brouillon') router.back();
      else if (existant && !brouillon) router.back();
      else router.replace(`/document/${nouvelId}`);
    } catch (e) {
      setErreur((e as Error).message);
      setAction(null);
    }
  }

  async function supprimer() {
    if (!id || !(await confirmer('Supprimer le brouillon', 'Ce brouillon sera définitivement supprimé.', 'Supprimer', true))) return;
    try {
      await supprimerBrouillon(supabase, id);
      router.back();
    } catch (e) {
      signalerErreur(e);
    }
  }

  useEffect(() => {
    if (pret && lignes.length > 0) reveler(finArticles.current);
  }, [pret, lignes.length, reveler]);

  if (!pret) return erreur ? <Ecran enTete><Alerte>{erreur}</Alerte></Ecran> : <ChargementPlein />;
  const statut = existant && !brouillon ? statutAffiche(existant) : null;

  return (
    <>
      <Stack.Screen options={{
        title: libelle,
        headerRight: id && brouillon && peut('supprimer') ? () => <BoutonIcone icone="supprimer" libelle="Supprimer le brouillon" couleur={theme.danger} onPress={supprimer} /> : undefined,
      }} />
      <Ecran enTete pied={brouillon ? (
        <>
          <Bouton titre="Brouillon" variante="secondaire" onPress={() => enregistrer('brouillon')} chargement={action === 'brouillon'} desactive={!!action} />
          <Bouton titre="Valider" icone="valider" onPress={() => enregistrer('valider')} chargement={action === 'valider'} desactive={!!action} style={{ flexGrow: 2 }} />
        </>
      ) : (
        <Bouton titre="Enregistrer les modifications" onPress={() => enregistrer('enregistrer')} chargement={action === 'enregistrer'} />
      )}>
        {/* Accès expiré : dit dès l'ouverture, avant de saisir le document */}
        <AccesExpire />
        {erreur && <Alerte>{erreur}</Alerte>}
        <Bouton titre={apercu ? "Masquer l'aperçu" : 'Aperçu du document'} icone="document" variante="secondaire"
          onPress={() => setApercu((v) => !v)} />
        {apercu && !!htmlApercu && <ApercuHtml html={htmlApercu} zoomable />}
        {brouillon && libelleEnregistrementAuto(auto.etat, auto.heure) && (
          <ThemedText type="small" themeColor={auto.etat === 'erreur' ? 'danger' : 'textSecondary'} style={{ textAlign: 'center' }}>
            {libelleEnregistrementAuto(auto.etat, auto.heure)}
          </ThemedText>
        )}
        {!brouillon && type === 'facture' && (
          <Alerte type="info">Les quantités modifiées sont reportées sur le stock à l&apos;enregistrement.</Alerte>
        )}

        {/* En-tête : numéro et date */}
        <Bloc>
          <View style={styles.entete}>
            <View style={{ flex: 1, gap: 4 }}>
              <ThemedText style={styles.numero} numberOfLines={2}>
                {existant?.numero ?? (type === 'avoir' ? 'Avoir (brouillon)' : `Nouvelle ${libelle.toLowerCase()}`)}
              </ThemedText>
              {statut ? <Badge libelle={statut.libelle} ton={statut.ton} />
                : <ThemedText type="small" themeColor="textSecondary">{existant ? 'Brouillon' : parametres?.nom_entreprise}</ThemedText>}
            </View>
            <ChampDate libelle="Date du document" discret valeur={entete.date ?? aujourdhui()}
              onChange={(date) => setEntete((e) => ({ ...e, date }))} />
          </View>
        </Bloc>

        {/* Client */}
        <Bloc>
          <LigneAction onPress={client} libelle={entete.client_nom?.trim() ? `À ${entete.client_nom}` : 'Client'}
            icone={entete.client_nom?.trim() ? undefined : 'ajouter'} chevron />
          {!!entete.client_nom?.trim() && (
            <View style={[styles.sousBloc, { borderTopColor: theme.border }]}>
              <Pilule valeur={entete.client_telephone ?? ''} placeholder="Téléphone" clavier="phone-pad"
                onChange={(client_telephone) => setEntete((e) => ({ ...e, client_telephone }))} />
              <Pilule valeur={entete.client_adresse ?? ''} placeholder="Adresse"
                onChange={(client_adresse) => setEntete((e) => ({ ...e, client_adresse }))} />
            </View>
          )}
        </Bloc>

        {/* Articles */}
        <Bloc>
          {lignes.map((l) => (
            <Pressable key={l.cle} onPress={() => article(l)} accessibilityRole="button" accessibilityLabel={`Modifier ${l.designation}`}
              style={({ pressed }) => [styles.ligne, { borderBottomColor: theme.border, backgroundColor: pressed ? theme.backgroundSelected : 'transparent' }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText type="smallBold" style={{ fontSize: 16 }} numberOfLines={2}>{l.designation}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {formaterQuantite(l.quantite)} {l.unite ?? ''} × {m(l.prix_unitaire)}
                  {type === 'facture' && multiEmplacements && l.emplacement_id ? ` · ${nomEmplacement(l.emplacement_id)}` : ''}
                </ThemedText>
                {type === 'facture' && l.stock !== undefined && l.quantite > l.stock && (
                  <ThemedText type="small" style={{ color: theme.warning }}>Stock disponible : {formaterQuantite(l.stock)}</ThemedText>
                )}
              </View>
              <ThemedText type="smallBold" style={{ fontSize: 16 }}>{m(totalLigne(l))}</ThemedText>
            </Pressable>
          ))}
          <View ref={finArticles} collapsable={false}>
            <LigneAction onPress={() => article()} libelle="Ajouter un article" icone="ajouter" />
          </View>
        </Bloc>

        {/* Remise facultative sur la vente */}
        {(type === 'facture' || type === 'proforma') && (
          <ChampRemise valeur={remise} symbole={symbole} maximum={totaux.sous_total}
            onChange={(r) => setEntete((e) => ({ ...e, ...r }))} />
        )}

        {/* Totaux */}
        <Bloc>
          <View style={styles.totaux}>
            <LigneTotal libelle="Sous-total" valeur={m(totaux.sous_total)} fort />
            {totaux.montant_remise > 0 && <LigneTotal libelle={libelleRemise(remise)} valeur={`- ${m(totaux.montant_remise)}`} discret />}
            {/* Ligne de taxe toujours visible ; sur un brouillon, un appui ouvre le réglage de la taxe */}
            <LigneTotal
              libelle={taxe.taxe_type === 'aucune' || !(Number(taxe.taxe_taux) > 0)
                ? `${taxe.taxe_nom || 'TVA'} (non appliquée)`
                : `${taxe.taxe_nom} ${String(taxe.taxe_taux).replace('.', ',')} %${taxe.taxe_incluse ? ' (incluse)' : ''}${taxe.taxe_type === 'deduction' ? ' (retenue)' : ''}`}
              valeur={m(totaux.montant_taxe)}
              discret
              onPress={brouillon ? () => router.push('/parametres/taxe') : undefined}
            />
            <LigneTotal libelle="Total" valeur={m(totaux.total)} discret />
            {type === 'facture' && dejaPaye > 0 && <LigneTotal libelle="Déjà encaissé" valeur={m(dejaPaye)} discret />}
            <View style={[styles.separateur, { backgroundColor: theme.border }]} />
            <LigneTotal libelle={type === 'facture' ? 'Solde dû' : 'Total à payer'} valeur={m(Math.max(0, totaux.total - dejaPaye))} fort accent />
          </View>
        </Bloc>

        {type === 'facture' && <ChoixEmplacement libelle="Emplacement par défaut" valeur={emplacement} onChange={setEmplacement} />}
        {type === 'avoir' && (
          <Interrupteur libelle="Remettre les produits en stock" valeur={entete.retour_stock !== false}
            onChange={(retour_stock) => setEntete((x) => ({ ...x, retour_stock }))}
            aide="Retour de marchandises. Désactivez pour une simple remise (geste commercial) sans effet sur le stock." />
        )}

        {/* Échéance (factures) */}
        {type === 'facture' && (
          <View style={styles.echeance}>
            <ThemedText type="small" themeColor="textSecondary">Date d&apos;échéance</ThemedText>
            {entete.echeance ? (
              <>
                <ChampDate libelle="Date d'échéance" pleineLargeur valeur={entete.echeance}
                  onChange={(echeance) => setEntete((e) => ({ ...e, echeance }))} />
                <Pressable onPress={() => setEntete((e) => ({ ...e, echeance: null }))} hitSlop={8} accessibilityRole="button">
                  <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>Sans échéance</ThemedText>
                </Pressable>
              </>
            ) : (
              <Bouton titre="Ajouter une échéance" variante="secondaire"
                onPress={() => setEntete((e) => ({ ...e, echeance: dansJours(e.date ?? aujourdhui(), 7) }))} />
            )}
          </View>
        )}

        <Bloc>
          <TextInput value={entete.notes ?? ''} onChangeText={(notes) => setEntete((e) => ({ ...e, notes }))} multiline
            placeholder="Notes (visibles sur le document)" placeholderTextColor={theme.textSecondary} accessibilityLabel="Notes"
            onFocus={revelerEnBas} style={[styles.notes, { color: theme.text }]} />
          <ImagesNotes images={entete.images_notes ?? []} equipeId={equipeId}
            onChange={(images_notes) => setEntete((e) => ({ ...e, images_notes }))} />
        </Bloc>
      </Ecran>
    </>
  );
}

// ---------------------------------------------------------------------------
// Éléments du modèle
// ---------------------------------------------------------------------------

const MAX_IMAGES_NOTES = 4;

/** Images insérées dans les notes (imprimées sous le texte) : galerie ou appareil photo, 4 au plus. */
function ImagesNotes({ images, equipeId, onChange }: { images: string[]; equipeId: string; onChange: (images: string[]) => void }) {
  const theme = useTheme();
  const [envoi, setEnvoi] = useState(false);

  async function ajouter(source: 'galerie' | 'camera') {
    try {
      if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return;
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: 'images', quality: 0.6 };
      const r = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (r.canceled || !r.assets[0]) return;
      setEnvoi(true);
      const contenu = await (await fetch(r.assets[0].uri)).arrayBuffer();
      const url = await envoyerImageProduit(supabase, equipeId, contenu, r.assets[0].mimeType ?? 'image/jpeg');
      onChange([...images, url].slice(0, MAX_IMAGES_NOTES));
    } catch (e) {
      signalerErreur(e);
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <View style={styles.imagesNotes}>
      {images.map((u) => (
        <View key={u}>
          <Image source={{ uri: u }} style={[styles.imageNote, { backgroundColor: theme.backgroundSelected }]} contentFit="cover" />
          <Pressable onPress={() => onChange(images.filter((x) => x !== u))} hitSlop={8} accessibilityRole="button" accessibilityLabel="Retirer l'image"
            style={[styles.retirerImage, { backgroundColor: theme.text }]}>
            <Icone nom="fermer" taille={12} couleur={theme.background} />
          </Pressable>
        </View>
      ))}
      {envoi && <View style={[styles.imageNote, styles.ajoutImage, { borderColor: theme.border }]}><ActivityIndicator color={theme.primary} /></View>}
      {!envoi && images.length < MAX_IMAGES_NOTES && (
        <>
          <Pressable onPress={() => ajouter('galerie')} accessibilityRole="button" accessibilityLabel="Insérer une image depuis la galerie"
            style={({ pressed }) => [styles.imageNote, styles.ajoutImage, { borderColor: theme.border, opacity: pressed ? 0.6 : 1 }]}>
            <Icone nom="recu" taille={22} couleur={theme.primary} />
            <ThemedText type="small" themeColor="primary">Image</ThemedText>
          </Pressable>
          <Pressable onPress={() => ajouter('camera')} accessibilityRole="button" accessibilityLabel="Prendre une photo"
            style={({ pressed }) => [styles.imageNote, styles.ajoutImage, { borderColor: theme.border, opacity: pressed ? 0.6 : 1 }]}>
            <Icone nom="photo" taille={22} couleur={theme.primary} />
            <ThemedText type="small" themeColor="primary">Photo</ThemedText>
          </Pressable>
        </>
      )}
    </View>
  );
}

function Bloc({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={[styles.bloc, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>{children}</View>;
}

/** Ligne cliquable verte (« + Client », « À Abdou », « + Ajouter un article »). */
function LigneAction({ libelle, onPress, icone, chevron, droite }: {
  libelle: string; onPress: () => void; icone?: 'ajouter'; chevron?: boolean; droite?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => [styles.action, { backgroundColor: pressed ? theme.backgroundSelected : 'transparent' }]}>
      {icone && <Icone nom={icone} taille={22} couleur={theme.primary} />}
      {/* Sur petit écran, le libellé passe à la ligne plutôt que d'être coupé ; le montant reste entier */}
      <ThemedText style={[styles.actionTexte, { color: theme.primary }]} numberOfLines={2}>{libelle}</ThemedText>
      {droite && <ThemedText style={[styles.actionMontant, { color: theme.primary }]} numberOfLines={1}>{droite}</ThemedText>}
      {chevron && <Icone nom="suivant" taille={18} couleur={theme.primary} />}
    </Pressable>
  );
}

function Pilule({ valeur, onChange, placeholder, clavier }: {
  valeur: string; onChange: (v: string) => void; placeholder: string; clavier?: 'phone-pad';
}) {
  const theme = useTheme();
  const reveler = useRevelerAuFocus();
  return (
    <TextInput value={valeur} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={theme.textSecondary}
      keyboardType={clavier} accessibilityLabel={placeholder} onFocus={reveler}
      style={[styles.pilule, { color: theme.text, backgroundColor: theme.backgroundSelected }]} />
  );
}

function LigneTotal({ libelle, valeur, fort, discret, accent, onPress }: {
  libelle: string; valeur: string; fort?: boolean; discret?: boolean; accent?: boolean; onPress?: () => void;
}) {
  const theme = useTheme();
  const style = { fontSize: 18, fontWeight: fort ? ('700' as const) : ('500' as const) };
  const contenu = (
    <>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.one }}>
        <ThemedText style={[style, { flexShrink: 1, color: discret ? theme.textSecondary : theme.text }]}>{libelle}</ThemedText>
        {onPress && <Icone nom="suivant" taille={14} couleur={theme.textSecondary} />}
      </View>
      <ThemedText style={[style, { color: accent ? theme.primary : theme.text }]}>{valeur}</ThemedText>
    </>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${libelle} : régler la taxe`}
      style={({ pressed }) => [styles.total, { opacity: pressed ? 0.6 : 1 }]}>{contenu}</Pressable>
  ) : <View style={styles.total}>{contenu}</View>;
}

const styles = StyleSheet.create({
  bloc: { borderRadius: Rayons.grand + 4, borderWidth: 1, overflow: 'hidden' },
  entete: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three, padding: Spacing.three + Spacing.one },
  numero: { fontSize: 24, lineHeight: 30, fontWeight: '700' },
  action: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two + Spacing.one, paddingHorizontal: Spacing.three + Spacing.one,
    paddingVertical: Spacing.two, minHeight: 64 },
  actionTexte: { flex: 1, flexShrink: 1, fontSize: 18, lineHeight: 24, fontWeight: '500' },
  actionMontant: { flexShrink: 0, fontSize: 16, lineHeight: 22 },
  sousBloc: { borderTopWidth: StyleSheet.hairlineWidth, padding: Spacing.three, gap: Spacing.two },
  pilule: { minHeight: 48, borderRadius: Rayons.grand + 4, paddingHorizontal: Spacing.three, fontSize: 16 },
  ligne: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingHorizontal: Spacing.three + Spacing.one,
    paddingVertical: Spacing.three, borderBottomWidth: StyleSheet.hairlineWidth },
  totaux: { padding: Spacing.three + Spacing.one, gap: Spacing.three },
  total: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.three },
  separateur: { height: StyleSheet.hairlineWidth },
  echeance: { gap: Spacing.two, paddingHorizontal: Spacing.one },
  imagesNotes: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, paddingHorizontal: Spacing.three + Spacing.one, paddingBottom: Spacing.three },
  imageNote: { width: 72, height: 72, borderRadius: Rayons.moyen },
  ajoutImage: { borderWidth: 1, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 2 },
  retirerImage: { position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  notes: { minHeight: 72, padding: Spacing.three + Spacing.one, fontSize: 16, textAlignVertical: 'top' },
});

/** État d'un document sérialisé (sans les clés d'affichage) pour repérer les modifications. */
function signatureDocument(entete: EnteteDocument, lignes: Ligne[]): string {
  return JSON.stringify([entete, lignes.map(({ produit_id, designation, unite, prix_unitaire, quantite, taxable, emplacement_id }) =>
    [produit_id, designation, unite, prix_unitaire, quantite, taxable, emplacement_id ?? null])]);
}
