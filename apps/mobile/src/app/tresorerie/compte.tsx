import { creerCompte, LIBELLES_TYPE_COMPTE, listerComptes, modifierCompte, supprimerCompte, type TypeCompte } from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ChoixEmplacement } from '@/components/emplacements';
import { Alerte, Bouton, Champ, ChampMontant, ChargementPlein, Ecran, Interrupteur, Pastilles } from '@/components/ui';
import { confirmer, vibrerSucces } from '@/lib/confirmer';
import { useEquipe } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

const TYPES = (Object.entries(LIBELLES_TYPE_COMPTE) as [TypeCompte, string][]).map(([code, libelle]) => ({ code, libelle }));

/** Création (sans id) ou modification d'un compte de trésorerie. */
export default function EditerCompte() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { equipeId } = useEquipe();
  const { donnees } = useDonnees(() => (id ? listerComptes(supabase, equipeId) : Promise.resolve([])), [equipeId, id]);
  if (!donnees) return <ChargementPlein />;
  return <Formulaire compte={id ? donnees.find((c) => c.id === id) ?? null : null} />;
}

function Formulaire({ compte: c }: { compte: Awaited<ReturnType<typeof listerComptes>>[number] | null }) {
  const { equipeId, parametres } = useEquipe();
  const [nom, setNom] = useState(c?.nom ?? '');
  const [type, setType] = useState<TypeCompte>(c?.type ?? 'especes');
  const [soldeInitial, setSoldeInitial] = useState<number | null>(c?.solde_initial ?? null);
  const [emplacement, setEmplacement] = useState<string | null>(c?.emplacement_id ?? null);
  const [actif, setActif] = useState(c?.actif ?? true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(false);

  async function enregistrer() {
    if (!nom.trim()) return setErreur('Indiquez le nom du compte.');
    setErreur(null);
    setChargement(true);
    try {
      const saisie = { nom, type, solde_initial: soldeInitial ?? 0, emplacement_id: emplacement };
      if (c) await modifierCompte(supabase, c.id, { ...saisie, actif });
      else await creerCompte(supabase, equipeId, saisie);
      vibrerSucces();
      router.back();
    } catch (e) {
      setErreur(/duplicate|unique/i.test((e as Error).message) ? 'Un compte porte déjà ce nom.' : (e as Error).message);
      setChargement(false);
    }
  }

  async function effacer() {
    if (!c || !(await confirmer('Supprimer le compte', `Supprimer « ${c.nom} » ?`, 'Supprimer', true))) return;
    try {
      await supprimerCompte(supabase, c.id);
      router.back();
    } catch {
      setErreur('Ce compte a déjà des mouvements : désactivez-le plutôt.');
    }
  }

  return (
    <Ecran pied={<Bouton titre="Enregistrer" onPress={enregistrer} chargement={chargement} />}>
      {erreur && <Alerte>{erreur}</Alerte>}
      <Champ libelle="Nom" value={nom} onChangeText={setNom} placeholder="Ex. Caisse boutique, Wave pro" maxLength={100} autoFocus={!c} />
      <Pastilles libelle="Type" options={TYPES} valeur={type} onChange={setType} />
      <ChampMontant libelle="Solde initial" symbole={parametres?.symbole_devise ?? 'FCFA'} valeur={soldeInitial} onChange={setSoldeInitial}
        aide="Argent présent avant de commencer le suivi" />
      <ChoixEmplacement libelle="Emplacement (facultatif)" valeur={emplacement} onChange={setEmplacement} />
      {c && <Interrupteur libelle="Compte actif" aide="Un compte désactivé n’est plus proposé" valeur={actif} onChange={setActif} />}
      {c && <Bouton titre="Supprimer" variante="danger" onPress={effacer} />}
    </Ecran>
  );
}
