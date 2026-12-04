import { chargerProduit, formaterQuantite, mouvementerStock, stocksDuProduit, type TypeMouvement } from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { ChoixEmplacement } from '@/components/emplacements';
import { Alerte, Bouton, Carte, Champ, ChampQuantite, ChargementPlein, Ecran, Info, Pastilles } from '@/components/ui';
import { vibrerSucces } from '@/lib/confirmer';
import { useEquipe } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

const MOTIFS: Record<TypeMouvement, string[]> = {
  entree: ['Réapprovisionnement', 'Retour client', 'Don reçu', 'Autre'],
  sortie: ['Casse', 'Perte', 'Usage interne', 'Échantillon', 'Autre'],
  ajustement: ['Comptage', 'Correction', 'Autre'],
};

/** Mouvement manuel : entrée, sortie ou ajustement (nouvelle quantité). */
export default function Mouvement() {
  const params = useLocalSearchParams<{ id: string; type?: TypeMouvement }>();
  const [type, setType] = useState<TypeMouvement>(params.type ?? 'entree');
  const [quantite, setQuantite] = useState<number | null>(null);
  const [motif, setMotif] = useState(MOTIFS[params.type ?? 'entree'][0]);
  const [reference, setReference] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(false);
  const { parametres, multiEmplacements, emplacementCourant } = useEquipe();
  const [emplacement, setEmplacement] = useState<string | null>(emplacementCourant?.id ?? null);
  const { donnees } = useDonnees(
    () => Promise.all([chargerProduit(supabase, params.id), stocksDuProduit(supabase, params.id)]), [params.id]);

  if (!donnees) return <ChargementPlein />;
  const [p, parEmplacement] = donnees;
  // Plusieurs emplacements : stock de l'emplacement choisi (l'ajustement fixe sa quantité)
  const stock = multiEmplacements && emplacement ? parEmplacement.get(emplacement) ?? 0 : p.quantite;

  const apres = quantite == null ? null
    : type === 'entree' ? stock + quantite : type === 'sortie' ? stock - quantite : quantite;

  async function valider() {
    if (quantite == null || (type !== 'ajustement' && quantite <= 0)) return setErreur('Saisissez une quantité valide.');
    if (apres != null && apres < 0 && (type === 'ajustement' || parametres?.autoriser_stock_negatif === false)) return setErreur(`Stock insuffisant : ${formaterQuantite(stock)} ${p.unite} disponibles.`);
    setErreur(null);
    setChargement(true);
    try {
      await mouvementerStock(supabase, p.id, type, quantite, motif, reference.trim() || undefined,
        multiEmplacements ? emplacement : null);
      vibrerSucces();
      router.back();
    } catch (e) {
      setErreur((e as Error).message);
      setChargement(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: p.nom }} />
      <Ecran enTete pied={<Bouton titre="Enregistrer le mouvement" onPress={valider} chargement={chargement} />}>
        <Pastilles options={[{ code: 'entree', libelle: 'Entrée' }, { code: 'sortie', libelle: 'Sortie' }, { code: 'ajustement', libelle: 'Ajustement' }]}
          valeur={type} onChange={(t) => { setType(t); setMotif(MOTIFS[t][0]); }} />
        {erreur && <Alerte>{erreur}</Alerte>}
        <ChoixEmplacement valeur={emplacement} onChange={setEmplacement} />
        <ChampQuantite key={type} libelle={type === 'ajustement' ? 'Quantité réelle en stock' : 'Quantité'} unite={p.unite}
          valeur={quantite} onChange={setQuantite} />
        <Carte>
          <Info libelle="Stock actuel" valeur={`${formaterQuantite(stock)} ${p.unite}`} />
          <Info libelle="Après le mouvement" fort valeur={apres == null ? '—' : `${formaterQuantite(apres)} ${p.unite}`} />
        </Carte>
        <Pastilles libelle="Motif" options={MOTIFS[type].map((m) => ({ code: m, libelle: m }))} valeur={motif} onChange={setMotif} />
        <Champ libelle="Référence (facultatif)" value={reference} onChangeText={setReference} placeholder="N° de bon, de lot…" />
        {type === 'entree' && (
          <ThemedText type="small" themeColor="textSecondary">
            Pour une livraison fournisseur, préférez Plus → Achats : le coût d&apos;achat sera mis à jour.
          </ThemedText>
        )}
      </Ecran>
    </>
  );
}
