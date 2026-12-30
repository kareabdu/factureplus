"use client";

import { FormulaireReglage, PageReglage, texteOuNul } from "@/components/reglage-entreprise";
import { Carte, Champ } from "@/components/ui";

const CHAMPS = ["adresse", "telephone", "telephone2", "telephone3", "telephone4", "telephone5", "email", "site_web"] as const;

export default function PageCoordonnees() {
  return (
    <PageReglage titre="Coordonnées" description="Adresse, téléphones et contacts affichés en en-tête des documents.">
      {(p) => (
        <FormulaireReglage valeurs={(f) => Object.fromEntries(CHAMPS.map((c) => [c, texteOuNul(f, c)]))}>
          <Carte titre="Adresse">
            <Champ libelle="Adresse" name="adresse" defaultValue={p.adresse ?? ""} />
          </Carte>
          <Carte titre="Téléphones">
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="Téléphone" name="telephone" defaultValue={p.telephone ?? ""} />
              <Champ libelle="Téléphone 2" name="telephone2" defaultValue={p.telephone2 ?? ""} />
              <Champ libelle="Téléphone 3" name="telephone3" defaultValue={p.telephone3 ?? ""} />
              <Champ libelle="Téléphone 4" name="telephone4" defaultValue={p.telephone4 ?? ""} />
              <Champ libelle="Téléphone 5" name="telephone5" defaultValue={p.telephone5 ?? ""} />
            </div>
          </Carte>
          <Carte titre="En ligne">
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="E-mail" name="email" type="email" defaultValue={p.email ?? ""} />
              <Champ libelle="Site web" name="site_web" defaultValue={p.site_web ?? ""} />
            </div>
          </Carte>
        </FormulaireReglage>
      )}
    </PageReglage>
  );
}
