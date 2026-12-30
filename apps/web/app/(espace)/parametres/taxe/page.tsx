"use client";

import { TYPES_TAXE, type Parametres, type TypeTaxe } from "@factureplus/core";
import { useState } from "react";

import { FormulaireReglage, PageReglage } from "@/components/reglage-entreprise";
import { Carte, Case, Champ, Liste } from "@/components/ui";

export default function PageTaxe() {
  return (
    <PageReglage titre="Taxe" description="Taxe appliquée aux ventes (TVA, précompte…).">
      {(p) => <Formulaire p={p} />}
    </PageReglage>
  );
}

function Formulaire({ p }: { p: Parametres }) {
  const [taxe, setTaxe] = useState<TypeTaxe>(p.taxe_type);
  return (
    <FormulaireReglage valeurs={(f) => ({
      taxe_type: taxe, taxe_nom: String(f.get("taxe_nom") ?? p.taxe_nom), taxe_taux: Number(String(f.get("taxe_taux") ?? "0").replace(",", ".")) || 0,
      taxe_incluse: f.get("taxe_incluse") === "on",
    })}>
      <Carte titre="Taxe">
        <div className="grid gap-4 sm:grid-cols-3">
          <Liste libelle="Type" value={taxe} onChange={(e) => setTaxe(e.target.value as TypeTaxe)}>
            {TYPES_TAXE.map((t) => <option key={t.valeur} value={t.valeur}>{t.libelle}</option>)}
          </Liste>
          {taxe !== "aucune" && <>
            <Champ libelle="Nom" name="taxe_nom" defaultValue={p.taxe_nom} />
            <Champ libelle="Taux (%)" name="taxe_taux" inputMode="decimal" defaultValue={String(p.taxe_taux)} />
            {taxe !== "deduction" && <div className="sm:col-span-3"><Case libelle="Prix TTC (taxe incluse dans les prix)" name="taxe_incluse" defaultChecked={p.taxe_incluse} /></div>}
          </>}
        </div>
      </Carte>
    </FormulaireReglage>
  );
}
