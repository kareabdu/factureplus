"use client";

import {
  journalEquipe, LIBELLES_ACTION_JOURNAL, libellePeriode, listerMembres, periodeParDefaut, type Periode,
} from "@factureplus/core";
import Link from "next/link";
import { useState } from "react";

import { FiltresPeriode } from "@/components/filtres-periode";
import { Alerte, Badge, EnTetePage, Liste, Tableau, Vide } from "@/components/ui";
import { useDonnees, useEquipe } from "@/lib/espace";
import { supabase } from "@/lib/supabase";

/** Lien vers l'objet concerné (facture, produit…) quand il existe encore. */
function lien(type: string | null, id: string | null): string | null {
  if (!id) return null;
  if (type === "document") return `/ventes/document?id=${id}`;
  if (type === "produit") return `/produits/fiche?id=${id}`;
  if (type === "achat") return `/achats/document?id=${id}`;
  return null;
}

/** Journal d'activité (gérant, propriétaire) : qui a annulé, supprimé, ajusté le stock ou la caisse, et quand. */
export default function PageJournal() {
  const { equipeId } = useEquipe();
  const [periode, setPeriode] = useState<Periode>(() => periodeParDefaut());
  const [utilisateur, setUtilisateur] = useState("");
  const membres = useDonnees(() => listerMembres(supabase, equipeId), [equipeId]);
  const journal = useDonnees(
    () => journalEquipe(supabase, equipeId, { utilisateurId: utilisateur || null, du: periode.debut, au: periode.fin, limite: 500 }),
    [equipeId, utilisateur, periode.debut, periode.fin],
  );

  return (
    <>
      <EnTetePage titre="Journal d'activité" description="Annulations, suppressions, ajustements de stock, opérations de caisse, prix et équipe." />
      <FiltresPeriode periode={periode} onChange={setPeriode} className="mb-3" />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Liste libelle="Utilisateur" value={utilisateur} onChange={(e) => setUtilisateur(e.target.value)}>
          <option value="">Tout le monde</option>
          {(membres.donnees ?? []).map((m) => <option key={m.user_id} value={m.user_id}>{m.nom}</option>)}
        </Liste>
      </div>
      {journal.erreur && <Alerte>{journal.erreur}</Alerte>}
      <Tableau entetes={[{ libelle: "Date" }, { libelle: "Utilisateur" }, { libelle: "Type" }, { libelle: "Action" }]}
        vide={!journal.chargement && journal.donnees?.length === 0
          ? <Vide icone="journal" titre="Rien à signaler" texte={`Aucune action sensible · ${libellePeriode(periode)}`} /> : undefined}>
        {(journal.donnees ?? []).map((j) => {
          const href = lien(j.objet_type, j.objet_id);
          return (
            <tr key={j.id}>
              <td className="whitespace-nowrap px-4 py-3 text-sm text-muted">
                {new Date(j.created_at).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
              </td>
              <td className="px-4 py-3 text-sm font-medium">{j.auteur}</td>
              <td className="px-4 py-3"><Badge>{LIBELLES_ACTION_JOURNAL[j.action] ?? j.action}</Badge></td>
              <td className="px-4 py-3 text-sm">{href ? <Link href={href} className="hover:text-primary hover:underline">{j.libelle}</Link> : j.libelle}</td>
            </tr>
          );
        })}
      </Tableau>
    </>
  );
}
