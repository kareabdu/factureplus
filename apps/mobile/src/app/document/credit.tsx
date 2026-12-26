import { chargerDocument, creditsClient, formaterMontant, imputerCredit, resteAPayer } from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Alerte, Bouton, Carte, ChampMontant, ChargementPlein, Ecran, Info, Pastilles, Vide } from '@/components/ui';
import { vibrerSucces } from '@/lib/confirmer';
import { useEquipe } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

/** Imputation d'un acompte ou d'un avoir du client sur la facture (sans mouvement de caisse). */
export default function UtiliserCredit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { parametres } = useEquipe();
  const symbole = parametres?.symbole_devise ?? 'FCFA';
  const m = (v: number) => formaterMontant(v, symbole);
  const { donnees } = useDonnees(async () => {
    const doc = await chargerDocument(supabase, id);
    const credits = doc.document.client_id ? await creditsClient(supabase, doc.document.client_id) : [];
    return { doc, credits: credits.filter((c) => c.disponible > 0) };
  }, [id]);
  const [choisi, setChoisi] = useState<string | null>(null);
  const [montant, setMontant] = useState<number | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(false);

  if (!donnees) return <ChargementPlein />;
  const d = donnees.doc.document;
  const reste = resteAPayer(d);
  const credit = donnees.credits.find((c) => c.id === (choisi ?? donnees.credits[0]?.id));
  const aImputer = montant ?? (credit ? Math.min(credit.disponible, reste) : 0);

  async function valider() {
    if (!credit) return setErreur('Choisissez un crédit.');
    if (!(aImputer > 0)) return setErreur('Montant invalide.');
    setErreur(null);
    setChargement(true);
    try {
      await imputerCredit(supabase, d.id, credit, aImputer);
      vibrerSucces();
      router.back();
    } catch (e) {
      setErreur((e as Error).message);
      setChargement(false);
    }
  }

  if (!donnees.credits.length) {
    return <Ecran enTete><Vide icone="client" titre="Aucun crédit disponible" texte="Ce client n'a ni acompte ni avoir à utiliser." /></Ecran>;
  }

  return (
    <Ecran enTete pied={<Bouton titre={`Imputer ${m(aImputer)}`} onPress={valider} chargement={chargement} />}>
      <Carte>
        <Info libelle={d.numero ?? ''} valeur={d.client_nom} />
        <Info libelle="Reste à payer" valeur={m(reste)} fort />
      </Carte>
      {erreur && <Alerte>{erreur}</Alerte>}
      <Pastilles libelle="Crédit du client" valeur={credit?.id ?? ''}
        options={donnees.credits.map((c) => ({ code: c.id, libelle: `${c.type === 'acompte' ? 'Acompte' : 'Avoir'} ${c.numero} · ${m(c.disponible)}` }))}
        onChange={(v) => { setChoisi(v); setMontant(null); }} />
      <ChampMontant libelle="Montant à imputer" symbole={symbole} valeur={montant} onChange={setMontant}
        aide="Laissez vide pour imputer le maximum possible. Aucun mouvement de caisse." />
    </Ecran>
  );
}
