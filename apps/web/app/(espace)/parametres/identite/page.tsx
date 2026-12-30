"use client";

import { envoyerImageProduit, trouverDevise, type Parametres } from "@factureplus/core";
import { useState } from "react";

import { FormulaireReglage, PageReglage, texteOuNul } from "@/components/reglage-entreprise";
import { Alerte, Carte, Champ, ChoixDevise } from "@/components/ui";
import { useEquipe } from "@/lib/espace";
import { supabase } from "@/lib/supabase";

export default function PageIdentite() {
  return (
    <PageReglage titre="Identité" description="Logo, nom et identifiants de l'entreprise, affichés sur vos documents.">
      {(p) => <Formulaire p={p} />}
    </PageReglage>
  );
}

function Formulaire({ p }: { p: Parametres }) {
  const { equipeId } = useEquipe();
  const [logo, setLogo] = useState(p.logo_url);
  const [erreurLogo, setErreurLogo] = useState<string | null>(null);

  async function changerLogo(fichier: File | undefined) {
    if (!fichier) return;
    setErreurLogo(null);
    try { setLogo(await envoyerImageProduit(supabase, equipeId, fichier, fichier.type)); } catch (e) { setErreurLogo((e as Error).message); }
  }

  return (
    <FormulaireReglage valeurs={(f) => ({
      nom_entreprise: String(f.get("nom_entreprise")).trim(), ninea: texteOuNul(f, "ninea"), rccm: texteOuNul(f, "rccm"),
      identifiant_fiscal: texteOuNul(f, "identifiant_fiscal"), logo_url: logo,
      devise: String(f.get("devise")), symbole_devise: trouverDevise(String(f.get("devise")))?.symbole ?? p.symbole_devise,
    })}>
      {erreurLogo && <Alerte type="erreur">{erreurLogo}</Alerte>}
      <Carte titre="Logo">
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logo && <img src={logo} alt="Logo" className="h-16 max-w-40 rounded-lg object-contain" />}
          <label className="text-sm">
            <span className="mb-1.5 block font-medium">Logo</span>
            <input type="file" accept="image/*" onChange={(e) => void changerLogo(e.target.files?.[0])}
              className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-primary-soft file:px-3 file:py-2 file:text-primary" />
          </label>
        </div>
      </Carte>
      <Carte titre="Entreprise">
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ libelle="Nom" name="nom_entreprise" defaultValue={p.nom_entreprise} required className="sm:col-span-2" />
          <Champ libelle="NINEA" name="ninea" defaultValue={p.ninea ?? ""} />
          <Champ libelle="RCCM" name="rccm" defaultValue={p.rccm ?? ""} />
          <Champ libelle="Identifiant fiscal (NIF)" name="identifiant_fiscal" defaultValue={p.identifiant_fiscal ?? ""} />
          <ChoixDevise name="devise" defaultValue={p.devise} />
        </div>
      </Carte>
    </FormulaireReglage>
  );
}
