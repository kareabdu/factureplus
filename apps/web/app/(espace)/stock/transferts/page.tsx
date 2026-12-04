"use client";

import { listerTransferts } from "@factureplus/core";
import { useRouter } from "next/navigation";

import { useNomEmplacement } from "@/components/emplacements";
import { Alerte, Carte, EnTetePage, LienBouton, Tableau, Vide } from "@/components/ui";
import { useDonnees, useEquipe } from "@/lib/espace";
import { supabase } from "@/lib/supabase";

export default function Transferts() {
  const { equipeId } = useEquipe();
  const router = useRouter();
  const nomEmplacement = useNomEmplacement();
  const { donnees, chargement, erreur } = useDonnees(() => listerTransferts(supabase, equipeId), [equipeId]);

  return (
    <>
      <EnTetePage titre="Transferts de stock" description="Déplacez de la marchandise d'un emplacement à un autre (dépôt → boutique…)."
        action={<LienBouton href="/stock/transfert" icone="plus">Nouveau transfert</LienBouton>} />
      {erreur && <div className="mb-4"><Alerte>{erreur}</Alerte></div>}
      <Carte sansMarge>
        <Tableau entetes={[{ libelle: "Numéro" }, { libelle: "Date" }, { libelle: "De" }, { libelle: "Vers" }, { libelle: "Notes" }]}
          vide={!chargement && donnees?.length === 0 ? <Vide icone="transfert" titre="Aucun transfert" texte="Un transfert sort le stock d'un emplacement et l'entre dans un autre." /> : undefined}>
          {(donnees ?? []).map((t) => (
            <tr key={t.id} onClick={() => router.push(`/stock/transfert?id=${t.id}`)} className="cursor-pointer hover:bg-surface-retrait">
              <td className="px-4 py-3 font-medium">{t.numero}</td>
              <td className="px-4 py-3 text-muted">{new Date(t.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</td>
              <td className="px-4 py-3">{nomEmplacement(t.source_id)}</td>
              <td className="px-4 py-3">{nomEmplacement(t.destination_id)}</td>
              <td className="px-4 py-3 text-muted">{t.notes ?? "—"}</td>
            </tr>
          ))}
        </Tableau>
      </Carte>
    </>
  );
}
