import { nomEmplacement } from '@factureplus/core';

import { Pastilles } from '@/components/ui';
import { useEquipe } from '@/lib/espace';

/**
 * Choix d'un emplacement actif (boutique, dépôt…), en pastilles. N'affiche rien tant que l'équipe n'a qu'un
 * emplacement : tout se fait alors dans l'emplacement principal.
 */
export function ChoixEmplacement({ libelle = 'Emplacement', valeur, onChange, tous }: {
  libelle?: string; valeur: string | null; onChange: (id: string | null) => void;
  /** Ajoute « Tous » (valeur null) */
  tous?: boolean;
}) {
  const { emplacements, multiEmplacements, emplacementsRestreints } = useEquipe();
  if (!multiEmplacements) return null;
  // Membre limité à certains emplacements : jamais le total de tous
  tous = tous && !emplacementsRestreints;
  const options = [
    ...(tous ? [{ code: '', libelle: 'Tous' }] : []),
    ...emplacements.filter((e) => e.actif || e.id === valeur).map((e) => ({ code: e.id, libelle: e.nom })),
  ];
  return <Pastilles libelle={libelle || undefined} options={options} valeur={valeur ?? ''} onChange={(v) => onChange(v || null)} />;
}

/** Nom d'un emplacement (null : le principal) */
export function useNomEmplacement() {
  const { emplacements } = useEquipe();
  return (id: string | null | undefined) => nomEmplacement(emplacements, id);
}
