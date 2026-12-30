"use client";

import { formaterNumero, type Parametres } from "@factureplus/core";
import { useState } from "react";

import { FormulaireReglage, PageReglage } from "@/components/reglage-entreprise";
import { Carte, Case, Champ, ChampUnite } from "@/components/ui";

export default function PageNumerotation() {
  return (
    <PageReglage titre="Numérotation" description="Numéros des factures, proformas et bons de livraison, références des produits.">
      {(p) => <Formulaire p={p} />}
    </PageReglage>
  );
}

function Formulaire({ p }: { p: Parametres }) {
  const [prefixe, setPrefixe] = useState(p.prefixe_facture);
  const [format, setFormat] = useState(p.format_numero);
  return (
    <FormulaireReglage valeurs={(f) => ({
      prefixe_facture: prefixe, prefixe_proforma: String(f.get("prefixe_proforma")), prefixe_bl: String(f.get("prefixe_bl")), format_numero: format,
      prefixe_ref_produit: String(f.get("prefixe_ref_produit")), ref_produit_auto: f.get("ref_produit_auto") === "on", unite_defaut: String(f.get("unite_defaut")),
    })}>
      <Carte titre="Documents">
        <div className="grid gap-4 sm:grid-cols-3">
          <Champ libelle="Préfixe factures" value={prefixe} onChange={(e) => setPrefixe(e.target.value)} />
          <Champ libelle="Préfixe proformas" name="prefixe_proforma" defaultValue={p.prefixe_proforma} />
          <Champ libelle="Préfixe livraisons" name="prefixe_bl" defaultValue={p.prefixe_bl} />
          <Champ libelle="Format" value={format} onChange={(e) => setFormat(e.target.value)} className="sm:col-span-3"
            aide={`{PREFIX}, {YYYY}, {N:04d} — exemple : ${formaterNumero(format, prefixe, new Date().getFullYear(), 1)}`} />
        </div>
      </Carte>
      <Carte titre="Produits">
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ libelle="Préfixe réf. produit" name="prefixe_ref_produit" defaultValue={p.prefixe_ref_produit} />
          <ChampUnite libelle="Unité par défaut" name="unite_defaut" defaultValue={p.unite_defaut} />
          <div className="sm:col-span-2"><Case libelle="Référence produit automatique" name="ref_produit_auto" defaultChecked={p.ref_produit_auto} /></div>
        </div>
      </Carte>
    </FormulaireReglage>
  );
}
