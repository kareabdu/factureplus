import {
  envoyerImageProduit, formaterNumero, modifierParametres, trouverDevise, TYPES_TAXE, type ModeleDocument, type TypeDocument, type ParametresModifiables, type TypeTaxe,
} from '@factureplus/core';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ChoixModele } from '@/components/choix-modele';
import { ThemedText } from '@/components/themed-text';
import { Alerte, Ancre, Bouton, Champ, LigneListe, ChampUnite, ChargementPlein, ChoixDevise, Ecran, Interrupteur, Pastilles, Section } from '@/components/ui';
import { Rayons, Spacing } from '@/constants/theme';
import { signalerErreur, vibrerSucces } from '@/lib/confirmer';
import { useEquipe } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

/** Paramètres de l'entreprise : en-tête des factures, numérotation, taxe. */
export default function Parametres() {
  const { equipeId, parametres, rafraichir } = useEquipe();
  // ?section=taxe : ouvert depuis la ligne de taxe d'un document → défile jusqu'à la section Taxe
  const { section } = useLocalSearchParams<{ section?: string }>();
  const [s, setS] = useState<ParametresModifiables>(() => ({ ...parametres }));
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(false);
  if (!parametres) return <ChargementPlein />;
  const maj = (c: ParametresModifiables) => setS((v) => ({ ...v, ...c }));
  const [typeModele, setTypeModele] = useState<TypeDocument>('facture');
  const texte = (cle: keyof ParametresModifiables) => (s[cle] as string | null | undefined) ?? '';

  async function logo() {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 0.7 });
    if (r.canceled || !r.assets[0]) return;
    try {
      const contenu = await (await fetch(r.assets[0].uri)).arrayBuffer();
      maj({ logo_url: await envoyerImageProduit(supabase, equipeId, contenu, r.assets[0].mimeType ?? 'image/jpeg') });
    } catch (e) {
      signalerErreur(e);
    }
  }

  async function enregistrer() {
    if (!s.nom_entreprise?.trim()) return setErreur("Le nom de l'entreprise est obligatoire.");
    setErreur(null);
    setChargement(true);
    try {
      const { ...champs } = s;
      delete (champs as Record<string, unknown>).equipe_id;
      delete (champs as Record<string, unknown>).updated_at;
      // Signature : enregistrée à part (écran Signature), jamais écrasée par ce formulaire
      delete (champs as Record<string, unknown>).signature_url;
      delete (champs as Record<string, unknown>).autoriser_stock_negatif; // réglé dans Plus › Réglages
      await modifierParametres(supabase, equipeId, { ...champs, taxe_taux: Number(s.taxe_taux) || 0 });
      await rafraichir();
      vibrerSucces();
      router.back();
    } catch (e) {
      setErreur((e as Error).message);
      setChargement(false);
    }
  }

  const apercuNumero = formaterNumero(s.format_numero ?? '{PREFIX}{YYYY}-{N:04d}', s.prefixe_facture ?? 'FAC-', new Date().getFullYear(), 1);

  return (
    <Ecran enTete pied={<Bouton titre="Enregistrer" onPress={enregistrer} chargement={chargement} />}>
      {erreur && <Alerte>{erreur}</Alerte>}

      <Section titre="Entreprise">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
          {s.logo_url ? <Image source={{ uri: s.logo_url }} style={{ width: 64, height: 64, borderRadius: Rayons.petit }} contentFit="contain" /> : null}
          <Bouton titre={s.logo_url ? 'Changer le logo' : 'Ajouter un logo'} icone="photo" variante="secondaire" onPress={logo} />
        </View>
        <Champ libelle="Nom *" value={texte('nom_entreprise')} onChangeText={(nom_entreprise) => maj({ nom_entreprise })} />
        <Champ libelle="Adresse" value={texte('adresse')} onChangeText={(adresse) => maj({ adresse })} />
        <Champ libelle="Téléphone" value={texte('telephone')} onChangeText={(telephone) => maj({ telephone })} keyboardType="phone-pad" />
        <Champ libelle="Téléphone 2" value={texte('telephone2')} onChangeText={(telephone2) => maj({ telephone2 })} keyboardType="phone-pad" />
        <Champ libelle="Téléphone 3" value={texte('telephone3')} onChangeText={(telephone3) => maj({ telephone3 })} keyboardType="phone-pad" />
        <Champ libelle="Téléphone 4" value={texte('telephone4')} onChangeText={(telephone4) => maj({ telephone4 })} keyboardType="phone-pad" />
        <Champ libelle="Téléphone 5" value={texte('telephone5')} onChangeText={(telephone5) => maj({ telephone5 })} keyboardType="phone-pad" />
        <Champ libelle="E-mail" value={texte('email')} onChangeText={(email) => maj({ email })} keyboardType="email-address" autoCapitalize="none" />
        <Champ libelle="Site web" value={texte('site_web')} onChangeText={(site_web) => maj({ site_web })} placeholder="www.exemple.sn"
          keyboardType="url" autoCapitalize="none" autoCorrect={false} maxLength={200} aide="Affiché en en-tête des documents PDF." />
        <Champ libelle="NINEA" value={texte('ninea')} onChangeText={(ninea) => maj({ ninea })} autoCapitalize="characters" />
        <Champ libelle="RCCM" value={texte('rccm')} onChangeText={(rccm) => maj({ rccm })} autoCapitalize="characters" />
        <ChoixDevise valeur={texte('devise')} onChange={(code) => maj({ devise: code, symbole_devise: trouverDevise(code)?.symbole ?? code })} />
      </Section>

      <Section titre="Numérotation">
        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
          <View style={{ flex: 1 }}><Champ libelle="Factures" value={texte('prefixe_facture')} onChangeText={(prefixe_facture) => maj({ prefixe_facture })} autoCapitalize="characters" /></View>
          <View style={{ flex: 1 }}><Champ libelle="Proformas" value={texte('prefixe_proforma')} onChangeText={(prefixe_proforma) => maj({ prefixe_proforma })} autoCapitalize="characters" /></View>
          <View style={{ flex: 1 }}><Champ libelle="Livraisons" value={texte('prefixe_bl')} onChangeText={(prefixe_bl) => maj({ prefixe_bl })} autoCapitalize="characters" /></View>
        </View>
        <ThemedText type="small" themeColor="textSecondary">Exemple de numéro : {apercuNumero}</ThemedText>
        <Interrupteur libelle="Référence produit automatique" aide={`Préfixe : ${s.prefixe_ref_produit ?? 'P-'}`}
          valeur={!!s.ref_produit_auto} onChange={(ref_produit_auto) => maj({ ref_produit_auto })} />
        <ChampUnite libelle="Unité par défaut" valeur={texte('unite_defaut')} onChange={(unite_defaut) => maj({ unite_defaut })} />
      </Section>

      <Ancre actif={section === 'taxe'}>
      <Section titre="Taxe">
        <Pastilles options={TYPES_TAXE.map((t) => ({ code: t.valeur, libelle: t.libelle }))} valeur={(s.taxe_type ?? 'aucune') as TypeTaxe}
          onChange={(taxe_type) => maj({ taxe_type })} />
        {s.taxe_type !== 'aucune' && (
          <>
            <View style={{ flexDirection: 'row', gap: Spacing.two }}>
              <View style={{ flex: 1 }}><Champ libelle="Nom" value={texte('taxe_nom')} onChangeText={(taxe_nom) => maj({ taxe_nom })} /></View>
              <View style={{ flex: 1 }}>
                <Champ libelle="Taux (%)" value={String(s.taxe_taux ?? '')} keyboardType="decimal-pad"
                  onChangeText={(t) => maj({ taxe_taux: Number(t.replace(',', '.')) || 0 })} />
              </View>
            </View>
            {s.taxe_type !== 'deduction' && (
              <Interrupteur libelle="Prix TTC (taxe incluse)" aide="Les prix des produits contiennent déjà la taxe"
                valeur={!!s.taxe_incluse} onChange={(taxe_incluse) => maj({ taxe_incluse })} />
            )}
          </>
        )}
      </Section>
      </Ancre>

      <Section titre="Modèles de documents">
        <Pastilles options={[{ code: 'facture', libelle: 'Facture' }, { code: 'proforma', libelle: 'Proforma' }, { code: 'bl', libelle: 'Bon de livraison' }]}
          valeur={typeModele} onChange={setTypeModele} />
        {typeModele !== 'facture' && (
          <Interrupteur libelle="Même modèle que les factures"
            valeur={(typeModele === 'proforma' ? s.modele_proforma : s.modele_bl) == null}
            onChange={(meme) => maj(typeModele === 'proforma'
              ? { modele_proforma: meme ? null : (s.modele_document ?? 'classique') }
              : { modele_bl: meme ? null : (s.modele_document ?? 'classique') })} />
        )}
        {(typeModele === 'facture' || (typeModele === 'proforma' ? s.modele_proforma : s.modele_bl) != null) && (
          <ChoixModele key={typeModele} type={typeModele} sansCouleur={typeModele !== 'facture'}
            modele={((typeModele === 'proforma' ? s.modele_proforma : typeModele === 'bl' ? s.modele_bl : null) ?? s.modele_document ?? 'classique') as ModeleDocument}
            couleur={s.couleur_document ?? '#147A2E'} parametres={{ ...parametres, ...s } as typeof parametres}
            onChange={(c) => {
              if (c.couleur_document) maj({ couleur_document: c.couleur_document });
              if (c.modele) maj(typeModele === 'proforma' ? { modele_proforma: c.modele } : typeModele === 'bl' ? { modele_bl: c.modele } : { modele_document: c.modele });
            }} />
        )}
        <Interrupteur libelle="Image des produits sur les documents" valeur={!!s.images_produits_document}
          onChange={(images_produits_document) => maj({ images_produits_document })}
          aide="Colonne « Image » (photo du produit) sur les factures, proformas et bons de livraison. Vide pour un article sans photo." />
      </Section>

      <Section titre="Signature des factures">
        <LigneListe titre="Signature" icone="modifier" onPress={() => router.push('/signature')}
          sousTitre={parametres.signature_url ? 'Ajoutée en bas de vos factures' : 'Dessiner ou insérer une image (cachet)'} />
      </Section>

      <Section titre="Factures">
        <Champ libelle="Conditions par défaut" value={texte('conditions_defaut')} onChangeText={(conditions_defaut) => maj({ conditions_defaut })} multiline
          placeholder="Ex. Paiement à 30 jours" />
        <Champ libelle="Pied de page" value={texte('pied_facture')} onChangeText={(pied_facture) => maj({ pied_facture })} multiline
          placeholder="Ex. Merci pour votre confiance" />
      </Section>
    </Ecran>
  );
}
