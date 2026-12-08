"use client";

import { nomEmplacement } from "@factureplus/core";

import { Liste } from "@/components/ui";
import { useEquipe } from "@/lib/espace";

/**
 * Choix d'un emplacement actif (boutique, dépôt…). N'affiche rien tant que l'équipe n'a qu'un emplacement :
 * tout se fait alors dans l'emplacement principal.
 */
export function ChoixEmplacement({ libelle = "Emplacement", valeur, onChange, tous, className }: {
  libelle?: string; valeur: string | null; onChange: (id: string | null) => void;
  /** Ajoute « Tous les emplacements » (valeur null) */
  tous?: boolean; className?: string;
}) {
  const { emplacements, multiEmplacements, emplacementsRestreints } = useEquipe();
  if (!multiEmplacements) return null;
  // Membre limité à certains emplacements : jamais le total de tous
  tous = tous && !emplacementsRestreints;
  return (
    <Liste libelle={libelle || undefined} className={className} value={valeur ?? ""} onChange={(e) => onChange(e.target.value || null)}>
      {tous && <option value="">Tous les emplacements</option>}
      {emplacements.filter((e) => e.actif || e.id === valeur).map((e) => (
        <option key={e.id} value={e.id}>{e.nom}{e.principal ? " (principal)" : ""}</option>
      ))}
    </Liste>
  );
}

/** Nom d'un emplacement (null : le principal) */
export function useNomEmplacement() {
  const { emplacements } = useEquipe();
  return (id: string | null | undefined) => nomEmplacement(emplacements, id);
}
