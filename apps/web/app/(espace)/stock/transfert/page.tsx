"use client";

import {
  chargerTransfert, formaterQuantite, lireQuantite, stocksDeLEmplacement, transfererStock, type Produit,
} from "@factureplus/core";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { ChoixProduit } from "@/components/choix";
import { ChoixEmplacement, useNomEmplacement } from "@/components/emplacements";
import { Icone } from "@/components/icones";
import { Alerte, Bouton, Carte, Chargement, EnTetePage, Info, Tableau, Zone } from "@/components/ui";
import { useDonnees, useEquipe } from "@/lib/espace";
import { supabase } from "@/lib/supabase";

export default function PageTransfert() {
  return <Suspense fallback={<Chargement />}><Transfert /></Suspense>;
}

function Transfert() {
  const id = useSearchParams().get("id");
  return id ? <Consultation id={id} /> : <Nouveau />;
}

// ---------------------------------------------------------------------------
// Consultation d'un transfert (inaltérable)
// ---------------------------------------------------------------------------
function Consultation({ id }: { id: string }) {
  const nomEmplacement = useNomEmplacement();
  const { donnees, chargement, erreur } = useDonnees(() => chargerTransfert(supabase, id), [id]);
  if (chargement && !donnees) return <Chargement />;
  if (erreur || !donnees) return <Alerte>{erreur ?? "Transfert introuvable"}</Alerte>;
  const { transfert: t, lignes } = donnees;
  return (
    <>
      <EnTetePage titre={`Transfert ${t.numero}`} retour="/stock/transferts"
        description={new Date(t.created_at).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Carte titre={`Produits (${lignes.length})`} sansMarge>
          <Tableau entetes={[{ libelle: "Produit" }, { libelle: "Quantité", droite: true }]}>
            {lignes.map((l) => (
              <tr key={l.produit_id}>
                <td className="px-4 py-3"><Link href={`/produits/fiche?id=${l.produit_id}`} className="hover:underline">{l.produits?.nom}</Link></td>
                <td className="montant px-4 py-3 text-right">{formaterQuantite(l.quantite)} {l.produits?.unite}</td>
              </tr>
            ))}
          </Tableau>
        </Carte>
        <Carte titre="Détails">
          <Info libelle="De" valeur={nomEmplacement(t.source_id)} />
          <Info libelle="Vers" valeur={nomEmplacement(t.destination_id)} />
          {t.notes && <p className="mt-3 whitespace-pre-line text-sm text-muted">{t.notes}</p>}
        </Carte>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Nouveau transfert : source, destination, produits et quantités
// ---------------------------------------------------------------------------
type Ligne = { produit: Produit; quantite: number };

function Nouveau() {
  const router = useRouter();
  const { equipeId, emplacements, multiEmplacements, emplacementCourant } = useEquipe();
  const actifs = emplacements.filter((e) => e.actif);
  const [source, setSource] = useState<string | null>(emplacementCourant?.id ?? actifs[0]?.id ?? null);
  const [destination, setDestination] = useState<string | null>(actifs.find((e) => e.id !== source)?.id ?? null);
  const [lignes, setLignes] = useState<Ligne[]>([]);
  const [notes, setNotes] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  // Stock disponible dans l'emplacement de départ
  const { donnees: disponible } = useDonnees(
    () => (source ? stocksDeLEmplacement(supabase, source) : Promise.resolve(new Map<string, number>())), [source]);

  if (!multiEmplacements) {
    return (
      <>
        <EnTetePage titre="Nouveau transfert" retour="/stock/transferts" />
        <Alerte type="info">Créez d&apos;abord un deuxième emplacement (dépôt, autre boutique) dans <Link href="/stock/emplacements" className="underline">Emplacements</Link>.</Alerte>
      </>
    );
  }

  const dispo = (produitId: string) => disponible?.get(produitId) ?? 0;

  async function valider() {
    if (!source || !destination || source === destination) return setErreur("Choisissez deux emplacements différents.");
    if (!lignes.some((l) => l.quantite > 0)) return setErreur("Ajoutez au moins un produit à transférer.");
    setErreur(null);
    setEnvoi(true);
    try {
      const id = await transfererStock(supabase, equipeId, source, destination,
        lignes.map((l) => ({ produit_id: l.produit.id, quantite: l.quantite })), notes);
      router.replace(`/stock/transfert?id=${id}`);
    } catch (e) {
      setErreur((e as Error).message);
      setEnvoi(false);
    }
  }

  return (
    <>
      <EnTetePage titre="Nouveau transfert" retour="/stock/transferts"
        action={<Bouton chargement={envoi} onClick={valider}>Valider le transfert</Bouton>} />
      {erreur && <div className="mb-4"><Alerte>{erreur}</Alerte></div>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Carte titre={`Produits (${lignes.length})`} sansMarge>
          <div className="border-b border-border p-4">
            <ChoixProduit onChoisir={(p) => setLignes((ls) => ls.some((l) => l.produit.id === p.id)
              ? ls.map((l) => (l.produit.id === p.id ? { ...l, quantite: l.quantite + 1 } : l))
              : [...ls, { produit: p, quantite: 1 }])} />
          </div>
          <Tableau entetes={[{ libelle: "Produit", className: "w-full" }, { libelle: "Disponible", droite: true, className: "whitespace-nowrap" }, { libelle: "Quantité", className: "w-28" }, { libelle: "" }]}
            vide={lignes.length === 0 ? <p className="p-5 text-sm text-muted">Recherchez les produits à transférer ci-dessus.</p> : undefined}>
            {lignes.map((l) => (
              <tr key={l.produit.id}>
                <td className="px-4 py-2 font-medium">
                  {l.produit.nom}
                  {l.quantite > dispo(l.produit.id) && <div className="text-xs font-normal text-warning">Plus que le stock de l&apos;emplacement de départ</div>}
                </td>
                <td className="montant px-4 py-2 text-right text-muted">{formaterQuantite(dispo(l.produit.id))} {l.produit.unite}</td>
                <td className="px-4 py-2">
                  <input defaultValue={formaterQuantite(l.quantite)} key={`q${l.quantite}`} inputMode="decimal" aria-label="Quantité"
                    onBlur={(e) => { const q = lireQuantite(e.target.value); if (q) setLignes((ls) => ls.map((x) => (x.produit.id === l.produit.id ? { ...x, quantite: q } : x))); }}
                    className="montant h-9 w-full rounded-lg border border-border bg-surface px-2 text-right text-sm" />
                </td>
                <td className="px-2 py-2">
                  <button type="button" onClick={() => setLignes((ls) => ls.filter((x) => x.produit.id !== l.produit.id))} aria-label="Retirer" className="rounded-lg p-1.5 text-muted hover:bg-danger-soft hover:text-danger">
                    <Icone nom="supprimer" taille={17} />
                  </button>
                </td>
              </tr>
            ))}
          </Tableau>
        </Carte>
        <Carte titre="Emplacements">
          <div className="flex flex-col gap-4">
            <ChoixEmplacement libelle="De" valeur={source} onChange={setSource} />
            <ChoixEmplacement libelle="Vers" valeur={destination} onChange={setDestination} />
            <Zone libelle="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
          </div>
        </Carte>
      </div>
    </>
  );
}
