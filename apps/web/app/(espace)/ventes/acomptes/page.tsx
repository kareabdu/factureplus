"use client";

import {
  annulerAcompte, creditsClient, enregistrerAcompte, formaterMontant, LIBELLES_MODE_PAIEMENT, listerAcomptes, listerClients,
  MODES_ACOMPTE, type ModePaiement,
} from "@factureplus/core";
import { useState, type FormEvent } from "react";

import { ChoixTiers } from "@/components/choix";
import { ChoixCompte } from "@/components/tresorerie";
import { Alerte, Badge, Bouton, Carte, Champ, ChampMontant, EnTetePage, Liste, Modale, Tableau, Vide } from "@/components/ui";
import { useDonnees, useEquipe } from "@/lib/espace";
import { supabase } from "@/lib/supabase";

/** Acomptes clients : sommes versées avant la facture, encaissées tout de suite, imputées ensuite sur les factures. */
export default function Acomptes() {
  const { equipeId, parametres, peut } = useEquipe();
  const m = (v: number) => formaterMontant(v, parametres?.symbole_devise);
  const [nouveau, setNouveau] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const acomptes = useDonnees(() => listerAcomptes(supabase, equipeId), [equipeId]);
  const clients = useDonnees(() => listerClients(supabase, equipeId), [equipeId]);
  // Reste disponible de chaque acompte (par client présent dans la liste)
  const disponibles = useDonnees(async () => {
    const ids = [...new Set((acomptes.donnees ?? []).map((a) => a.client_id))];
    const listes = await Promise.all(ids.map((id) => creditsClient(supabase, id)));
    return new Map(listes.flat().filter((c) => c.type === "acompte").map((c) => [c.id, c.disponible]));
  }, [acomptes.donnees]);
  const nomClient = (id: string) => clients.donnees?.find((c) => c.id === id)?.nom ?? "—";

  async function annuler(id: string) {
    if (!window.confirm("Annuler cet acompte ? Il sort de la trésorerie.")) return;
    setErreur(null);
    try {
      await annulerAcompte(supabase, id);
      await acomptes.recharger();
    } catch (e) {
      setErreur((e as Error).message);
    }
  }

  return (
    <>
      <EnTetePage titre="Acomptes clients" retour="/ventes"
        description="Avances versées par un client avant sa facture : encaissées tout de suite, puis imputées sur ses factures (« Utiliser un crédit »)."
        action={<Bouton icone="plus" onClick={() => setNouveau(true)}>Nouvel acompte</Bouton>} />
      {erreur && <div className="mb-4"><Alerte>{erreur}</Alerte></div>}
      <Carte sansMarge>
        <Tableau entetes={[{ libelle: "Numéro" }, { libelle: "Date" }, { libelle: "Client" }, { libelle: "Mode" }, { libelle: "Statut" },
          { libelle: "Montant", droite: true }, { libelle: "Disponible", droite: true }, { libelle: "" }]}
          vide={acomptes.donnees?.length === 0 ? <Vide icone="tresorerie" titre="Aucun acompte" texte="Enregistrez une avance reçue d'un client." /> : undefined}>
          {(acomptes.donnees ?? []).map((a) => {
            const dispo = disponibles.donnees?.get(a.id);
            return (
              <tr key={a.id}>
                <td className="px-4 py-3 font-medium">{a.numero}</td>
                <td className="px-4 py-3 text-muted">{new Date(`${a.date}T00:00:00`).toLocaleDateString("fr-FR")}</td>
                <td className="px-4 py-3">{nomClient(a.client_id)}</td>
                <td className="px-4 py-3 text-muted">{LIBELLES_MODE_PAIEMENT[a.mode]}</td>
                <td className="px-4 py-3">{a.statut === "annule" ? <Badge ton="danger">Annulé</Badge> : <Badge ton="info">Valide</Badge>}</td>
                <td className="montant px-4 py-3 text-right">{m(a.montant)}</td>
                <td className="montant px-4 py-3 text-right font-medium">{a.statut === "annule" ? "" : dispo === undefined ? "…" : m(dispo)}</td>
                <td className="px-2 py-3 text-right">
                  {a.statut === "valide" && peut("annuler") && dispo === a.montant && (
                    <Bouton variante="discret" onClick={() => void annuler(a.id)}>Annuler</Bouton>
                  )}
                </td>
              </tr>
            );
          })}
        </Tableau>
      </Carte>

      <Modale ouverte={nouveau} titre="Nouvel acompte" onFermer={() => setNouveau(false)}>
        <FormAcompte onFait={async () => { setNouveau(false); await acomptes.recharger(); }} />
      </Modale>
    </>
  );
}

function FormAcompte({ onFait }: { onFait: () => Promise<void> }) {
  const { equipeId, parametres } = useEquipe();
  const [client, setClient] = useState<string | null>(null);
  const [montant, setMontant] = useState<number | null>(null);
  const [mode, setMode] = useState<ModePaiement>("especes");
  const [compte, setCompte] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(false);

  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!client) return setErreur("Choisissez le client (un acompte est rattaché à un client enregistré).");
    if (!montant || montant <= 0) return setErreur("Montant invalide.");
    setChargement(true);
    try {
      await enregistrerAcompte(supabase, equipeId, {
        clientId: client, montant, mode, compteId: compte, date: String(f.get("date") || "") || null,
        reference: String(f.get("reference") || ""), notes: String(f.get("notes") || ""),
      });
      await onFait();
    } catch (err) {
      setErreur((err as Error).message);
      setChargement(false);
    }
  }

  return (
    <form onSubmit={envoyer} className="flex flex-col gap-4">
      {erreur && <Alerte>{erreur}</Alerte>}
      <ChoixTiers type="clients" libelle="Client" valeur={client} onChange={(c) => setClient(c?.id ?? null)} />
      <ChampMontant libelle="Montant reçu" symbole={parametres?.symbole_devise} valeur={montant} onChange={setMontant} requis />
      <Liste libelle="Mode de paiement" value={mode} onChange={(e) => setMode(e.target.value as ModePaiement)}>
        {MODES_ACOMPTE.map((c) => <option key={c} value={c}>{LIBELLES_MODE_PAIEMENT[c]}</option>)}
      </Liste>
      <ChoixCompte mode={mode} valeur={compte} onChange={setCompte} libelle="Compte crédité" />
      <Champ libelle="Date" name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} />
      <Champ libelle="Référence de transaction" name="reference" />
      <Champ libelle="Note" name="notes" placeholder="Ex. avance sur commande de ciment" />
      <Bouton type="submit" chargement={chargement}>Enregistrer l&apos;acompte</Bouton>
    </form>
  );
}
