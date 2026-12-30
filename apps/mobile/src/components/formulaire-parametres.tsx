import { modifierParametres, type Parametres, type ParametresModifiables } from '@factureplus/core';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';

import { Alerte, Bouton, ChargementPlein, Ecran } from '@/components/ui';
import { vibrerSucces } from '@/lib/confirmer';
import { useEquipe } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

export type OutilsParametres = {
  /** Brouillon en cours (tous les paramètres, modifiés ou non) */
  s: ParametresModifiables;
  maj: (c: ParametresModifiables) => void;
  texte: (cle: keyof ParametresModifiables) => string;
  /** Paramètres enregistrés */
  parametres: Parametres;
  equipeId: string;
};

/**
 * Sous-écran de Réglages › Entreprise et factures : édite un brouillon des paramètres
 * et n'enregistre que les champs `champs` de ce sous-écran (les autres réglages restent intacts).
 */
export function EcranParametres({ champs, verifier, children }: {
  champs: readonly (keyof ParametresModifiables)[];
  verifier?: (s: ParametresModifiables) => string | null;
  children: (o: OutilsParametres) => ReactNode;
}) {
  const { parametres } = useEquipe();
  if (!parametres) return <ChargementPlein />;
  return <Formulaire p={parametres} champs={champs} verifier={verifier}>{children}</Formulaire>;
}

function Formulaire({ p, champs, verifier, children }: {
  p: Parametres;
  champs: readonly (keyof ParametresModifiables)[];
  verifier?: (s: ParametresModifiables) => string | null;
  children: (o: OutilsParametres) => ReactNode;
}) {
  const { equipeId, rafraichir } = useEquipe();
  const [s, setS] = useState<ParametresModifiables>(() => ({ ...p }));
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(false);
  const maj = (c: ParametresModifiables) => setS((v) => ({ ...v, ...c }));
  const texte = (cle: keyof ParametresModifiables) => (s[cle] as string | null | undefined) ?? '';

  async function enregistrer() {
    const probleme = verifier?.(s);
    if (probleme) return setErreur(probleme);
    setErreur(null);
    setChargement(true);
    try {
      const envoi = Object.fromEntries(champs.map((c) => [c, s[c]])) as ParametresModifiables;
      if ('taxe_taux' in envoi) envoi.taxe_taux = Number(envoi.taxe_taux) || 0;
      await modifierParametres(supabase, equipeId, envoi);
      await rafraichir();
      vibrerSucces();
      router.back();
    } catch (e) {
      setErreur((e as Error).message);
      setChargement(false);
    }
  }

  return (
    <Ecran enTete pied={<Bouton titre="Enregistrer" onPress={enregistrer} chargement={chargement} />}>
      {erreur && <Alerte>{erreur}</Alerte>}
      {children({ s, maj, texte, parametres: p, equipeId })}
    </Ecran>
  );
}
