import {
  cloturerCaisse, formaterMontant, listerComptes, operationTresorerie, soldesTresorerie, transfertTresorerie,
} from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Alerte, Bouton, Carte, Champ, ChampMontant, ChargementPlein, Ecran, Info, Pastilles } from '@/components/ui';
import { informer, vibrerSucces } from '@/lib/confirmer';
import { useEquipe } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

type TypeEcran = 'operation' | 'transfert' | 'cloture';
const TITRES: Record<TypeEcran, string> = { operation: 'Apport ou retrait', transfert: 'Transfert', cloture: 'Clôture de caisse' };

/** Apport / retrait, transfert entre comptes ou clôture de caisse (paramètre type). */
export default function OperationTresorerie() {
  const params = useLocalSearchParams<{ type?: TypeEcran; compte?: string }>();
  const type: TypeEcran = params.type === 'transfert' || params.type === 'cloture' ? params.type : 'operation';
  const { equipeId, parametres } = useEquipe();
  const symbole = parametres?.symbole_devise ?? 'FCFA';
  const { donnees } = useDonnees(async () => {
    const [liste, soldes] = await Promise.all([listerComptes(supabase, equipeId), soldesTresorerie(supabase, equipeId)]);
    return liste.filter((c) => c.actif).map((c) => ({ ...c, solde: soldes.get(c.id) ?? 0 }));
  }, [equipeId]);
  if (!donnees) return <ChargementPlein />;
  return <Formulaire type={type} comptes={donnees} compteInitial={params.compte} symbole={symbole} />;
}

function Formulaire({ type, comptes, compteInitial, symbole }: {
  type: TypeEcran; comptes: { id: string; nom: string; type: string; solde: number }[]; compteInitial?: string; symbole: string;
}) {
  const choix = type === 'cloture' && comptes.some((c) => c.type === 'especes') ? comptes.filter((c) => c.type === 'especes') : comptes;
  const [sens, setSens] = useState<'apport' | 'retrait'>('apport');
  const [compte, setCompte] = useState(choix.some((c) => c.id === compteInitial) ? compteInitial! : choix[0]?.id ?? '');
  const [destination, setDestination] = useState(comptes.find((c) => c.id !== compte)?.id ?? '');
  const [montant, setMontant] = useState<number | null>(null);
  const [libelle, setLibelle] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(false);
  const options = (l: typeof comptes) => l.map((c) => ({ code: c.id, libelle: c.nom }));
  const attendu = comptes.find((c) => c.id === compte)?.solde ?? 0;
  const m = (v: number) => formaterMontant(v, symbole);

  async function valider() {
    if (montant === null || (type !== 'cloture' && montant <= 0)) return setErreur('Indiquez un montant.');
    if (type === 'transfert' && compte === destination) return setErreur('Choisissez deux comptes différents.');
    setErreur(null);
    setChargement(true);
    try {
      if (type === 'operation') await operationTresorerie(supabase, compte, sens, montant, libelle);
      else if (type === 'transfert') await transfertTresorerie(supabase, compte, destination, montant, libelle);
      else {
        const ecart = await cloturerCaisse(supabase, compte, montant, libelle);
        informer('Caisse clôturée', ecart === 0 ? 'Caisse juste : aucun écart.'
          : `Écart de ${ecart > 0 ? '+' : ''}${m(ecart)} ${ecart > 0 ? '(excédent)' : '(manquant)'}. Le solde est maintenant le montant compté.`);
      }
      vibrerSucces();
      router.back();
    } catch (e) {
      setErreur((e as Error).message);
      setChargement(false);
    }
  }

  return (
    <Ecran pied={<Bouton titre={type === 'cloture' ? 'Clôturer' : type === 'transfert' ? 'Transférer' : 'Enregistrer'} onPress={valider} chargement={chargement} />}>
      <Stack.Screen options={{ title: TITRES[type] }} />
      {erreur && <Alerte>{erreur}</Alerte>}
      {type === 'operation' && (
        <Pastilles libelle="Type" options={[{ code: 'apport', libelle: 'Apport (entrée)' }, { code: 'retrait', libelle: 'Retrait (sortie)' }] as const}
          valeur={sens} onChange={setSens} />
      )}
      <Pastilles libelle={type === 'transfert' ? 'De' : 'Compte'} options={options(choix)} valeur={compte} onChange={setCompte} />
      {type === 'transfert' && <Pastilles libelle="Vers" options={options(comptes.filter((c) => c.id !== compte))} valeur={destination} onChange={setDestination} />}
      {type === 'cloture' && (
        <Carte>
          <Info libelle="Solde attendu" valeur={m(attendu)} fort />
          {montant !== null && <Info libelle="Écart" valeur={`${montant - attendu > 0 ? '+' : ''}${m(montant - attendu)}`} />}
        </Carte>
      )}
      <ChampMontant libelle={type === 'cloture' ? 'Montant compté' : 'Montant'} symbole={symbole} valeur={montant} onChange={setMontant}
        aide={type === 'cloture' ? 'Comptez l’argent présent : il devient le solde du compte' : undefined} />
      <Champ libelle={type === 'cloture' ? 'Note' : 'Libellé'} value={libelle} onChangeText={setLibelle} maxLength={200}
        placeholder={type === 'transfert' ? 'Ex. dépôt des espèces en banque' : type === 'cloture' ? 'Ex. clôture du soir' : 'Ex. fonds de caisse, retrait du gérant'} />
    </Ecran>
  );
}
