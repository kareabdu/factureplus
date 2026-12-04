import { formaterQuantite, stocksDeLEmplacement, transfererStock } from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ChoixEmplacement } from '@/components/emplacements';
import { ThemedText } from '@/components/themed-text';
import { Alerte, Bouton, BoutonIcone, Carte, Champ, ChampQuantite, Ecran, Section } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { signalerErreur, vibrerSucces } from '@/lib/confirmer';
import { useEquipe } from '@/lib/espace';
import { choisirProduit, type ProduitChoisi } from '@/lib/selection';
import { supabase } from '@/lib/supabase';

type Ligne = { produit: ProduitChoisi; quantite: number | null };

/** Nouveau transfert : emplacement de départ, d'arrivée, produits et quantités ; validé immédiatement. */
export default function NouveauTransfert() {
  const { equipeId, emplacements, multiEmplacements, emplacementCourant } = useEquipe();
  const actifs = emplacements.filter((e) => e.actif);
  const [source, setSource] = useState<string | null>(emplacementCourant?.id ?? actifs[0]?.id ?? null);
  const [destination, setDestination] = useState<string | null>(actifs.find((e) => e.id !== source)?.id ?? null);
  const [lignes, setLignes] = useState<Ligne[]>([]);
  const [notes, setNotes] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const { donnees: disponible } = useDonnees(
    () => (source ? stocksDeLEmplacement(supabase, source) : Promise.resolve(new Map<string, number>())), [source]);
  const dispo = (id: string) => disponible?.get(id) ?? 0;

  async function ajouter() {
    const p = await choisirProduit();
    if (!p) return;
    setLignes((ls) => ls.some((l) => l.produit.id === p.id)
      ? ls.map((l) => (l.produit.id === p.id ? { ...l, quantite: (l.quantite ?? 0) + 1 } : l))
      : [...ls, { produit: p, quantite: 1 }]);
  }

  async function valider() {
    if (!source || !destination || source === destination) return setErreur('Choisissez deux emplacements différents.');
    const aTransferer = lignes.filter((l) => (l.quantite ?? 0) > 0);
    if (!aTransferer.length) return setErreur('Ajoutez au moins un produit à transférer.');
    setErreur(null);
    setEnvoi(true);
    try {
      const id = await transfererStock(supabase, equipeId, source, destination,
        aTransferer.map((l) => ({ produit_id: l.produit.id, quantite: l.quantite ?? 0 })), notes);
      vibrerSucces();
      router.replace(`/transfert/${id}`);
    } catch (e) {
      signalerErreur(e);
      setEnvoi(false);
    }
  }

  if (!multiEmplacements) {
    return (
      <Ecran>
        <Alerte type="info">Créez d&apos;abord un deuxième emplacement (dépôt, autre boutique) dans Plus › Emplacements.</Alerte>
      </Ecran>
    );
  }

  return (
    <Ecran pied={<Bouton titre="Valider le transfert" onPress={valider} chargement={envoi} />}>
      {erreur && <Alerte>{erreur}</Alerte>}
      <ChoixEmplacement libelle="De" valeur={source} onChange={setSource} />
      <ChoixEmplacement libelle="Vers" valeur={destination} onChange={setDestination} />
      <Section titre={`Produits (${lignes.length})`}>
        {lignes.map((l) => (
          <Carte key={l.produit.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
              <View style={{ flex: 1 }}>
                <ThemedText type="smallBold">{l.produit.nom}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Disponible : {formaterQuantite(dispo(l.produit.id))} {l.produit.unite}
                </ThemedText>
              </View>
              <BoutonIcone icone="supprimer" libelle="Retirer" onPress={() => setLignes((ls) => ls.filter((x) => x.produit.id !== l.produit.id))} />
            </View>
            <ChampQuantite libelle="Quantité" unite={l.produit.unite} valeur={l.quantite} key={`q${l.produit.id}`}
              onChange={(q) => setLignes((ls) => ls.map((x) => (x.produit.id === l.produit.id ? { ...x, quantite: q } : x)))}
              aide={(l.quantite ?? 0) > dispo(l.produit.id) ? "Plus que le stock de l'emplacement de départ" : undefined} />
          </Carte>
        ))}
        <Bouton titre="Ajouter un produit" icone="ajouter" variante="secondaire" onPress={() => void ajouter()} />
      </Section>
      <Champ libelle="Notes" value={notes} onChangeText={setNotes} multiline maxLength={1000} />
    </Ecran>
  );
}
