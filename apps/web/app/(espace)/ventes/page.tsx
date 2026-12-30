"use client";

import { formaterMontant, listerDocuments, listerMembres, resteAPayer, statutAffiche, type StatutDocument, type TypeDocument } from "@factureplus/core";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useDeferredValue, useState } from "react";

import { Alerte, Badge, Carte, Chargement, EnTetePage, LienBouton, Liste, Recherche, Segments, Tableau, Vide } from "@/components/ui";
import { useDonnees, useEquipe } from "@/lib/espace";
import { supabase } from "@/lib/supabase";

type Vue = "tout" | "impayes" | "brouillons";

export default function PageVentes() {
  return <Suspense fallback={<Chargement />}><Ventes /></Suspense>;
}

function Ventes() {
  const { equipeId, parametres } = useEquipe();
  const [vendeur, setVendeur] = useState("");
  // Équipe à plusieurs : colonne et filtre « Vendeur »
  const membres = useDonnees(() => listerMembres(supabase, equipeId), [equipeId]);
  const plusieurs = (membres.donnees?.length ?? 0) > 1;
  const nomVendeur = (id: string | null | undefined) => membres.donnees?.find((x) => x.user_id === id)?.nom ?? "";
  const router = useRouter();
  const params = useSearchParams();
  const [type, setType] = useState<TypeDocument>((params.get("type") as TypeDocument) || "facture");
  const [vue, setVue] = useState<Vue>(params.get("vue") === "impayes" ? "impayes" : "tout");
  const [recherche, setRecherche] = useState("");
  const r = useDeferredValue(recherche);
  const m = (v: number) => formaterMontant(v, parametres?.symbole_devise);

  const statuts: StatutDocument[] | undefined = vue === "impayes" ? ["emis"] : vue === "brouillons" ? ["brouillon"] : undefined;
  const { donnees, chargement, erreur } = useDonnees(() => listerDocuments(supabase, equipeId, type, {
    recherche: r, statuts, utilisateurId: vendeur || undefined,
    // Factures annulées : seulement dans la fiche du client
    sansAnnules: type === "facture",
  }), [equipeId, type, vue, r, vendeur]);
  const reste = (donnees ?? []).filter((d) => d.type === "facture" && d.statut === "emis").reduce((s, d) => s + resteAPayer(d), 0);

  return (
    <>
      <EnTetePage titre="Ventes" description={reste > 0 ? `Reste à encaisser : ${m(reste)}` : undefined}
        action={<>
          <LienBouton href="/vendre" icone="caisse">Vendre</LienBouton>
          <LienBouton href="/ventes/document?type=facture" variante="secondaire" icone="plus">Facture</LienBouton>
          <LienBouton href="/ventes/document?type=proforma" variante="secondaire" icone="plus">Proforma</LienBouton>
          <LienBouton href="/ventes/acomptes" variante="secondaire">Acomptes</LienBouton>
        </>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segments options={[{ valeur: "facture", libelle: "Factures" }, { valeur: "proforma", libelle: "Proformas" }, { valeur: "bl", libelle: "Bons de livraison" }, { valeur: "avoir", libelle: "Avoirs" }]}
          valeur={type} onChange={(t) => { setType(t); setVue("tout"); }} libelle="Type de document" />
        <Segments options={type === "facture"
          ? [{ valeur: "tout", libelle: "Toutes" }, { valeur: "impayes", libelle: "Impayées" }, { valeur: "brouillons", libelle: "Brouillons" }]
          : [{ valeur: "tout", libelle: "Tous" }, { valeur: "brouillons", libelle: "Brouillons" }]} valeur={vue} onChange={setVue} libelle="Filtre" />
        <Recherche valeur={recherche} onChange={setRecherche} placeholder="Numéro ou client…" className="min-w-56 flex-1" />
        {plusieurs && (
          <Liste value={vendeur} onChange={(e) => setVendeur(e.target.value)} className="w-auto" aria-label="Vendeur">
            <option value="">Tous les vendeurs</option>
            {membres.donnees?.map((x) => <option key={x.user_id} value={x.user_id}>{x.nom}</option>)}
          </Liste>
        )}
      </div>
      {erreur && <Alerte>{erreur}</Alerte>}
      <Carte sansMarge>
        <Tableau entetes={[{ libelle: "Numéro" }, { libelle: "Date" }, { libelle: "Client" }, ...(plusieurs ? [{ libelle: "Vendeur" }] : []), { libelle: "Statut" }, ...(type === "bl" ? [] : [{ libelle: "Total", droite: true }, { libelle: "Reste", droite: true }])]}
          vide={!chargement && donnees?.length === 0 ? <Vide icone="ventes" titre="Aucun document" texte={type === "bl" ? "Les bons de livraison se créent depuis une facture validée."
            : type === "avoir" ? "Un avoir se crée depuis une facture validée (bouton « Créer un avoir »)." : undefined} /> : undefined}>
          {(donnees ?? []).map((d) => {
            const s = statutAffiche(d);
            return (
              <tr key={d.id} onClick={() => router.push(`/ventes/document?id=${d.id}`)} className="cursor-pointer hover:bg-surface-retrait">
                <td className="px-4 py-3 font-medium">{d.numero ?? <span className="text-muted">Brouillon</span>}</td>
                <td className="px-4 py-3 text-muted">{new Date(`${d.date}T00:00:00`).toLocaleDateString("fr-FR")}</td>
                <td className="px-4 py-3">{d.client_nom}</td>
                {plusieurs && <td className="px-4 py-3 text-sm text-muted">{nomVendeur(d.user_id)}</td>}
                <td className="px-4 py-3"><Badge ton={s.ton}>{s.libelle}</Badge></td>
                {type !== "bl" && <>
                  <td className="montant px-4 py-3 text-right">{m(d.total)}</td>
                  <td className="montant px-4 py-3 text-right text-muted">{d.type === "facture" && d.statut === "emis" ? m(resteAPayer(d)) : ""}</td>
                </>}
              </tr>
            );
          })}
        </Tableau>
      </Carte>
    </>
  );
}
