"use client";

import { formaterNumero, MODELES_DOCUMENT, modifierParametres, type Parametres } from "@factureplus/core";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { Icone, type NomIcone } from "@/components/icones";
import { Alerte, Carte, Case, Chargement, EnTetePage } from "@/components/ui";
import { useEquipe } from "@/lib/espace";
import { supabase } from "@/lib/supabase";

/** Entreprise et factures : menu des sous-pages (chacune enregistre ses propres réglages) et réglage du stock. */
export default function PageParametres() {
  const { parametres } = useEquipe();
  if (!parametres) return <Chargement />;
  return <Menu p={parametres} />;
}

function Menu({ p }: { p: Parametres }) {
  const { equipeId, rafraichir } = useEquipe();
  const [erreur, setErreur] = useState<string | null>(null);
  const coordonnees = [p.telephone, p.email].filter(Boolean).join(" · ");
  const taxe = p.taxe_type === "aucune" ? "Aucune taxe"
    : `${p.taxe_nom || "Taxe"} ${Number(p.taxe_taux)} %${p.taxe_incluse && p.taxe_type !== "deduction" ? " · prix TTC" : ""}`;
  const modele = MODELES_DOCUMENT.find((m) => m.code === (p.modele_document ?? "classique"))?.libelle;
  const numero = formaterNumero(p.format_numero, p.prefixe_facture, new Date().getFullYear(), 1);

  async function stockNegatif(autoriser_stock_negatif: boolean) {
    setErreur(null);
    try {
      await modifierParametres(supabase, equipeId, { autoriser_stock_negatif });
      await rafraichir();
    } catch (e) {
      setErreur((e as Error).message);
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <EnTetePage titre="Entreprise et factures" description="Ces informations apparaissent sur vos factures, proformas et bons de livraison." />
      <Groupe titre="Entreprise">
        <Ligne href="/parametres/identite" icone="fournisseurs" libelle="Identité" detail={`${p.nom_entreprise}${p.devise ? ` · ${p.devise}` : ""}`} premier />
        <Ligne href="/parametres/coordonnees" icone="clients" libelle="Coordonnées" detail={coordonnees || "Adresse, téléphones, e-mail, site web"} />
      </Groupe>
      <Groupe titre="Factures et documents">
        <Ligne href="/parametres/numerotation" icone="recu" libelle="Numérotation" detail={`Ex. ${numero}`} premier />
        <Ligne href="/parametres/taxe" icone="caisse" libelle="Taxe" detail={taxe} />
        <Ligne href="/parametres/modeles" icone="imprimer" libelle="Modèles de documents" detail={modele ? `Factures : ${modele}` : "Facture, proforma, bon de livraison"} />
        <Ligne href="/parametres/signature" icone="modifier" libelle="Signature" detail={p.signature_url ? "Ajoutée en bas de vos factures" : "Dessiner ou insérer une image (cachet)"} />
        <Ligne href="/parametres/textes" icone="journal" libelle="Textes des factures" detail="Conditions par défaut et pied de page" />
      </Groupe>
      <Carte titre="Stock">
        <div className="flex flex-col gap-3">
          {erreur && <Alerte type="erreur">{erreur}</Alerte>}
          <Case libelle="Autoriser le stock négatif" checked={p.autoriser_stock_negatif ?? true} onChange={(e) => void stockNegatif(e.target.checked)}
            aide="Vendre même quand le stock est épuisé (la quantité passe sous zéro). Désactivé : « Stock insuffisant »." />
        </div>
      </Carte>
    </div>
  );
}

function Groupe({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 px-1 text-xs font-medium uppercase tracking-wider text-muted">{titre}</h2>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface">{children}</div>
    </section>
  );
}

function Ligne({ href, icone, libelle, detail, premier = false }: { href: string; icone: NomIcone; libelle: string; detail?: string | null; premier?: boolean }) {
  return (
    <Link href={href} className={`flex items-center gap-3 px-4 py-3.5 hover:bg-surface-retrait ${premier ? "" : "border-t border-border"}`}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"><Icone nom={icone} taille={18} /></span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{libelle}</span>
        {detail && <span className="block truncate text-xs text-muted">{detail}</span>}
      </span>
      <Icone nom="fleche" taille={16} className="text-muted" />
    </Link>
  );
}
