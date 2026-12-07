import { compteDuMode, listerComptes, type CompteTresorerie } from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { useEffect, useRef } from 'react';

import { Pastilles } from '@/components/ui';
import { useEquipe } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

/** Comptes de trésorerie de l'équipe (caisse, Wave, Orange Money, banque…) */
export function useComptes() {
  const { equipeId } = useEquipe();
  return useDonnees<CompteTresorerie[]>(() => listerComptes(supabase, equipeId), [equipeId]);
}

/**
 * Compte de trésorerie d'un paiement, en pastilles : proposé d'après le mode (espèces → caisse, Wave → Wave…),
 * modifiable. Rien pour un paiement à crédit (l'argent n'est pas encore reçu).
 */
export function ChoixCompte({ mode, valeur, onChange, libelle = 'Compte' }: {
  mode: string | null; valeur: string | null; onChange: (id: string | null) => void; libelle?: string;
}) {
  const { donnees: comptes } = useComptes();
  // Compte proposé : au départ s'il n'y en a pas encore (modification : compte enregistré gardé), puis à chaque
  // changement de mode
  const modePrecedent = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!comptes) return;
    const premier = modePrecedent.current === undefined;
    modePrecedent.current = mode;
    if (premier && valeur) return;
    onChange(mode === 'credit' ? null : compteDuMode(comptes, mode)?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seulement quand le mode ou la liste change
  }, [mode, comptes]);
  if (!comptes?.length || mode === 'credit') return null;
  const options = comptes.filter((c) => c.actif || c.id === valeur).map((c) => ({ code: c.id, libelle: c.nom }));
  return <Pastilles libelle={libelle} options={options} valeur={valeur ?? ''} onChange={(v) => onChange(v || null)} />;
}
