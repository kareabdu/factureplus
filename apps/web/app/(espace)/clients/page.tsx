"use client";

import { creerClient, formaterMontant, listerClients, listerDocuments, modifierClient, resteAPayer, statutAffiche, supprimerClient } from "@factureplus/core";
import Link from "next/link";

import { PageTiers } from "@/components/tiers";
import { Badge } from "@/components/ui";
import { useDonnees, useEquipe } from "@/lib/espace";
import { supabase } from "@/lib/supabase";

export default function Clients() {
  return (
    <PageTiers titre="Clients" singulier="client" icone="clients"
      lister={(e, r) => listerClients(supabase, e, r)}
      creer={(e, s) => creerClient(supabase, e, s)}
      modifier={(id, s) => modifierClient(supabase, id, s)}
      supprimer={(id) => supprimerClient(supabase, id)}
      fiche={(t) => <FacturesClient clientId={t.id} />} />
  );
}

/** Factures du client, annulées comprises (les listes de ventes ne montrent pas les annulées). */
function FacturesClient({ clientId }: { clientId: string }) {
  const { equipeId, parametres } = useEquipe();
  const m = (v: number) => formaterMontant(v, parametres?.symbole_devise);
  const { donnees, chargement } = useDonnees(() => listerDocuments(supabase, equipeId, "facture", { clientId, limite: 50 }), [equipeId, clientId]);
  const du = (donnees ?? []).filter((f) => f.statut === "emis").reduce((s, f) => s + resteAPayer(f), 0);

  return (
    <section className="mt-6 border-t border-border pt-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="font-semibold">Factures</h3>
        {du > 0 && <span className="text-sm text-muted">Reste à encaisser : <span className="montant font-medium text-foreground">{m(du)}</span></span>}
      </div>
      {chargement && !donnees ? <p className="text-sm text-muted">Chargement…</p>
        : !donnees?.length ? <p className="text-sm text-muted">Aucune facture pour ce client.</p>
        : (
          <ul className="flex flex-col divide-y divide-border">
            {donnees.map((f) => {
              const s = statutAffiche(f);
              return (
                <li key={f.id}>
                  <Link href={`/ventes/document?id=${f.id}`} className="flex items-center justify-between gap-3 py-2 hover:bg-surface-retrait">
                    <span>
                      <span className="font-medium">{f.numero ?? "Brouillon"}</span>
                      <span className="ml-2 text-sm text-muted">{new Date(`${f.date}T00:00:00`).toLocaleDateString("fr-FR")}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="montant text-sm">{m(f.total)}</span>
                      <Badge ton={s.ton}>{s.libelle}</Badge>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
    </section>
  );
}
