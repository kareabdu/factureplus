"use client";

import { modifierParametres, type Parametres, type ParametresModifiables } from "@factureplus/core";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";

import { Alerte, Bouton, Chargement, EnTetePage } from "@/components/ui";
import { useEquipe } from "@/lib/espace";
import { supabase } from "@/lib/supabase";

/** Sous-page de Paramètres › Entreprise et factures : en-tête, retour au menu, paramètres chargés. */
export function PageReglage({ titre, description, children }: {
  titre: string;
  description?: ReactNode;
  children: (p: Parametres) => ReactNode;
}) {
  const { parametres } = useEquipe();
  if (!parametres) return <Chargement />;
  return (
    <div className="max-w-3xl">
      <Link href="/parametres" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">← Entreprise et factures</Link>
      <EnTetePage titre={titre} description={description} />
      {children(parametres)}
    </div>
  );
}

/**
 * Formulaire d'une sous-page : n'enregistre que les champs renvoyés par `valeurs`
 * (les autres réglages restent intacts).
 */
export function FormulaireReglage({ valeurs, children }: {
  valeurs: (f: FormData) => ParametresModifiables;
  children: ReactNode;
}) {
  const { equipeId, rafraichir } = useEquipe();
  const [message, setMessage] = useState<{ type: "erreur" | "succes"; texte: string } | null>(null);
  const [chargement, setChargement] = useState(false);

  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setChargement(true);
    setMessage(null);
    try {
      await modifierParametres(supabase, equipeId, valeurs(new FormData(e.currentTarget)));
      await rafraichir();
      setMessage({ type: "succes", texte: "Paramètres enregistrés." });
    } catch (err) {
      setMessage({ type: "erreur", texte: (err as Error).message });
    } finally {
      setChargement(false);
    }
  }

  return (
    <form onSubmit={envoyer} className="flex flex-col gap-6">
      {message && <Alerte type={message.type}>{message.texte}</Alerte>}
      {children}
      <div><Bouton type="submit" chargement={chargement}>Enregistrer</Bouton></div>
    </form>
  );
}

/** Texte d'un champ de formulaire, null si vide */
export const texteOuNul = (f: FormData, k: string) => String(f.get(k) ?? "").trim() || null;
