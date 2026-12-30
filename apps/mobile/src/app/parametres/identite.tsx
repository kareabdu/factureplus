import { envoyerImageProduit, trouverDevise } from '@factureplus/core';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { View } from 'react-native';

import { EcranParametres } from '@/components/formulaire-parametres';
import { Bouton, Champ, ChoixDevise, Section } from '@/components/ui';
import { Rayons, Spacing } from '@/constants/theme';
import { signalerErreur } from '@/lib/confirmer';
import { supabase } from '@/lib/supabase';

/** Réglages › Entreprise et factures › Identité : logo, nom, NINEA, RCCM, devise. */
export default function Identite() {
  return (
    <EcranParametres champs={['logo_url', 'nom_entreprise', 'ninea', 'rccm', 'devise', 'symbole_devise']}
      verifier={(s) => (s.nom_entreprise?.trim() ? null : "Le nom de l'entreprise est obligatoire.")}>
      {({ s, maj, texte, equipeId }) => {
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
        return (
          <>
            <Section titre="Logo">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
                {s.logo_url ? <Image source={{ uri: s.logo_url }} style={{ width: 64, height: 64, borderRadius: Rayons.petit }} contentFit="contain" /> : null}
                <Bouton titre={s.logo_url ? 'Changer le logo' : 'Ajouter un logo'} icone="photo" variante="secondaire" onPress={logo} />
              </View>
            </Section>
            <Section titre="Entreprise">
              <Champ libelle="Nom *" value={texte('nom_entreprise')} onChangeText={(nom_entreprise) => maj({ nom_entreprise })} />
              <Champ libelle="NINEA" value={texte('ninea')} onChangeText={(ninea) => maj({ ninea })} autoCapitalize="characters" />
              <Champ libelle="RCCM" value={texte('rccm')} onChangeText={(rccm) => maj({ rccm })} autoCapitalize="characters" />
              <ChoixDevise valeur={texte('devise')} onChange={(code) => maj({ devise: code, symbole_devise: trouverDevise(code)?.symbole ?? code })} />
            </Section>
          </>
        );
      }}
    </EcranParametres>
  );
}
