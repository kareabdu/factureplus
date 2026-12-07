"use client";

import { compteDuMode, listerComptes, LIBELLES_TYPE_COMPTE } from "@factureplus/core";
import { useEffect, useRef } from "react";

import { Liste } from "@/components/ui";
import { useDonnees, useEquipe } from "@/lib/espace";
import { supabase } from "@/lib/supabase";

/** Comptes de trésorerie de l'équipe (caisse, Wave, Orange Money, banque…) */
export function useComptes() {
  const { equipeId } = useEquipe();
  return useDonnees(() => listerComptes(supabase, equipeId), [equipeId]);
}

/**
 * Compte de trésorerie d'un paiement : proposé d'après le mode (espèces → caisse, Wave → Wave…), modifiable.
 * Rien pour un paiement à crédit (l'argent n'est pas encore reçu).
 */
export function ChoixCompte({ mode, valeur, onChange, libelle = "Compte" }: {
  mode: string | null; valeur: string | null; onChange: (id: string | null) => void; libelle?: string;
}) {
  const { donnees: comptes } = useComptes();
  // Compte proposé pour le mode : au départ s'il n'y en a pas encore (modification : compte enregistré gardé),
  // puis à chaque changement de mode
  const modePrecedent = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!comptes) return;
    const premier = modePrecedent.current === undefined;
    modePrecedent.current = mode;
    if (premier && valeur) return;
    onChange(mode === "credit" ? null : compteDuMode(comptes, mode)?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seulement quand le mode ou la liste change
  }, [mode, comptes]);
  if (!comptes?.length || mode === "credit") return null;
  return (
    <Liste libelle={libelle} value={valeur ?? ""} onChange={(e) => onChange(e.target.value || null)}>
      {comptes.filter((c) => c.actif || c.id === valeur).map((c) => (
        <option key={c.id} value={c.id}>{c.nom}{c.nom !== LIBELLES_TYPE_COMPTE[c.type] ? ` · ${LIBELLES_TYPE_COMPTE[c.type]}` : ""}</option>
      ))}
    </Liste>
  );
}
