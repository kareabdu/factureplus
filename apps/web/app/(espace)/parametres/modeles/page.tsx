"use client";

import type { ModeleDocument, Parametres, TypeDocument } from "@factureplus/core";
import { useState } from "react";

import { ChoixModele } from "@/components/choix-modele";
import { FormulaireReglage, PageReglage } from "@/components/reglage-entreprise";
import { Carte, Case, Segments } from "@/components/ui";

export default function PageModeles() {
  return (
    <PageReglage titre="Modèles de documents" description="Présentation des factures, proformas et bons de livraison.">
      {(p) => <Formulaire p={p} />}
    </PageReglage>
  );
}

function Formulaire({ p }: { p: Parametres }) {
  const [modele, setModele] = useState<ModeleDocument>(p.modele_document ?? "classique");
  // Proformas et bons de livraison : modèle propre ou celui des factures (null)
  const [modeleProforma, setModeleProforma] = useState<ModeleDocument | null>(p.modele_proforma ?? null);
  const [modeleBl, setModeleBl] = useState<ModeleDocument | null>(p.modele_bl ?? null);
  const [imagesProduits, setImagesProduits] = useState(p.images_produits_document ?? false);
  const [typeModele, setTypeModele] = useState<TypeDocument>("facture");
  const [couleur, setCouleur] = useState(p.couleur_document);
  return (
    <FormulaireReglage valeurs={() => ({
      couleur_document: couleur, modele_document: modele, modele_proforma: modeleProforma, modele_bl: modeleBl, images_produits_document: imagesProduits,
    })}>
      <Carte titre="Modèle par type de document">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Segments libelle="Type de document" valeur={typeModele} onChange={setTypeModele}
            options={[{ valeur: "facture", libelle: "Facture" }, { valeur: "proforma", libelle: "Proforma" }, { valeur: "bl", libelle: "Bon de livraison" }]} />
          {typeModele !== "facture" && (
            <Case libelle="Même modèle que les factures"
              checked={(typeModele === "proforma" ? modeleProforma : modeleBl) === null}
              onChange={(e) => {
                const v = e.target.checked ? null : modele;
                if (typeModele === "proforma") setModeleProforma(v); else setModeleBl(v);
              }} />
          )}
        </div>
        {typeModele === "facture" || (typeModele === "proforma" ? modeleProforma : modeleBl) !== null ? (
          <ChoixModele key={typeModele} type={typeModele} sansCouleur={typeModele !== "facture"}
            modele={typeModele === "facture" ? modele : (typeModele === "proforma" ? modeleProforma : modeleBl) ?? modele}
            couleur={couleur} parametres={{ ...p, modele_proforma: modeleProforma, modele_bl: modeleBl, images_produits_document: imagesProduits }}
            onChange={(c) => {
              if (c.modele) (typeModele === "facture" ? setModele : typeModele === "proforma" ? setModeleProforma : setModeleBl)(c.modele);
              if (c.couleur) setCouleur(c.couleur);
            }} />
        ) : (
          <p className="text-sm text-muted">Les {typeModele === "proforma" ? "proformas" : "bons de livraison"} utilisent le modèle des factures.</p>
        )}
      </Carte>
      <Carte titre="Contenu des documents">
        <Case libelle="Image des produits sur les documents" checked={imagesProduits} onChange={(e) => setImagesProduits(e.target.checked)}
          aide="Ajoute une colonne « Image » (photo du produit) aux factures, proformas et bons de livraison. Vide pour un article sans photo." />
      </Carte>
    </FormulaireReglage>
  );
}
