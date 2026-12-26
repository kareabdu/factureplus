import { chargerClient, enregistrerAcompte, formaterMontant, LIBELLES_MODE_PAIEMENT, MODES_ACOMPTE, type ModePaiement } from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ChoixCompte } from '@/components/tresorerie';
import { Alerte, Bouton, Carte, Champ, ChampMontant, ChargementPlein, Ecran, Info, Pastilles } from '@/components/ui';
import { vibrerSucces } from '@/lib/confirmer';
import { useEquipe } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

/** Acompte d'un client : avance encaissée tout de suite, imputée ensuite sur ses factures. */
export default function NouvelAcompte() {
  const { client } = useLocalSearchParams<{ client: string }>();
  const { equipeId, parametres } = useEquipe();
  const symbole = parametres?.symbole_devise ?? 'FCFA';
  const { donnees } = useDonnees(() => chargerClient(supabase, client), [client]);
  const [montant, setMontant] = useState<number | null>(null);
  const [mode, setMode] = useState<ModePaiement>('especes');
  const [compte, setCompte] = useState<string | null>(null);
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(false);

  if (!donnees) return <ChargementPlein />;

  async function valider() {
    if (!montant || montant <= 0) return setErreur('Saisissez le montant reçu.');
    setErreur(null);
    setChargement(true);
    try {
      await enregistrerAcompte(supabase, equipeId, { clientId: client, montant, mode, compteId: compte, reference, notes });
      vibrerSucces();
      router.back();
    } catch (e) {
      setErreur((e as Error).message);
      setChargement(false);
    }
  }

  return (
    <Ecran enTete pied={<Bouton titre={montant ? `Encaisser ${formaterMontant(montant, symbole)}` : "Enregistrer l'acompte"} onPress={valider} chargement={chargement} />}>
      <Carte><Info libelle="Client" valeur={donnees.nom} /></Carte>
      {erreur && <Alerte>{erreur}</Alerte>}
      <ChampMontant libelle="Montant reçu" symbole={symbole} valeur={montant} onChange={setMontant} />
      <Pastilles libelle="Mode de paiement" options={MODES_ACOMPTE.map((c) => ({ code: c, libelle: LIBELLES_MODE_PAIEMENT[c] }))} valeur={mode} onChange={setMode} />
      <ChoixCompte mode={mode} valeur={compte} onChange={setCompte} libelle="Compte crédité" />
      {mode !== 'especes' && <Champ libelle="Référence de transaction" value={reference} onChangeText={setReference} autoCapitalize="characters" />}
      <Champ libelle="Note" value={notes} onChangeText={setNotes} placeholder="Ex. avance sur commande" maxLength={500} />
    </Ecran>
  );
}
