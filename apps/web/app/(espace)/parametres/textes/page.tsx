"use client";

import { FormulaireReglage, PageReglage, texteOuNul } from "@/components/reglage-entreprise";
import { Carte, Zone } from "@/components/ui";

export default function PageTextes() {
  return (
    <PageReglage titre="Textes des factures" description="Conditions et pied de page ajoutés à vos factures.">
      {(p) => (
        <FormulaireReglage valeurs={(f) => ({ conditions_defaut: texteOuNul(f, "conditions_defaut"), pied_facture: texteOuNul(f, "pied_facture") })}>
          <Carte titre="Textes des factures">
            <div className="grid gap-4">
              <Zone libelle="Conditions par défaut" name="conditions_defaut" defaultValue={p.conditions_defaut ?? ""} placeholder="Ex. Paiement à 30 jours" />
              <Zone libelle="Pied de page" name="pied_facture" defaultValue={p.pied_facture ?? ""} placeholder="Ex. Merci pour votre confiance" />
            </div>
          </Carte>
        </FormulaireReglage>
      )}
    </PageReglage>
  );
}
