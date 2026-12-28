"use client";

import { formaterMontant, formaterTaux, lireMontant, lireTaux, SANS_REMISE, type Remise, type TypeRemise } from "@factureplus/core";
import { useState } from "react";

import { styleChamp } from "@/components/ui";

const texteDe = (r: Remise) => (r.remise_type === "aucune" || !r.remise_valeur ? ""
  : r.remise_type === "pourcentage" ? formaterTaux(r.remise_valeur) : formaterMontant(r.remise_valeur, null));

/**
 * Remise facultative sur une vente : aucune, en pourcentage ou en montant (sur l'ensemble, avant la taxe).
 * Saisie invalide : remise nulle et message sous le champ.
 */
export function ChampRemise({ valeur, onChange, symbole, maximum, disabled }: {
  valeur: Remise; onChange: (r: Remise) => void; symbole?: string;
  /** Montant des articles : une remise en montant ne peut pas le dépasser */
  maximum?: number; disabled?: boolean;
}) {
  const [texte, setTexte] = useState(() => texteDe(valeur));
  const type = valeur.remise_type;
  const lire = (t: TypeRemise, s: string) => (t === "pourcentage" ? lireTaux(s) : lireMontant(s));
  const invalide = type !== "aucune" && texte.trim() !== "" && lire(type, texte) === null;
  const tropGrand = type === "montant" && maximum !== undefined && valeur.remise_valeur > maximum;

  function changerType(t: TypeRemise) {
    setTexte("");
    onChange(t === "aucune" ? SANS_REMISE : { remise_type: t, remise_valeur: 0 });
  }
  function changerTexte(s: string) {
    setTexte(s);
    onChange({ remise_type: type, remise_valeur: lire(type, s) ?? 0 });
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">Remise</span>
      <div className="flex gap-2">
        <select aria-label="Type de remise" value={type} disabled={disabled} onChange={(e) => changerType(e.target.value as TypeRemise)}
          className={`${styleChamp} pr-8 ${type === "aucune" ? "" : "max-w-36"}`}>
          <option value="aucune">Aucune</option>
          <option value="pourcentage">En pourcentage</option>
          <option value="montant">En montant</option>
        </select>
        {type !== "aucune" && (
          <div className="relative min-w-0 flex-1">
            <input aria-label={type === "pourcentage" ? "Taux de remise" : "Montant de la remise"} value={texte} disabled={disabled}
              inputMode={type === "pourcentage" ? "decimal" : "numeric"} placeholder="0" autoFocus={!texte}
              onFocus={(e) => e.target.select()} onChange={(e) => changerTexte(e.target.value)}
              onBlur={() => { if (!invalide) setTexte(texteDe(valeur)); }}
              className={`${styleChamp} montant pr-14 text-right`} />
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">
              {type === "pourcentage" ? "%" : symbole ?? ""}
            </span>
          </div>
        )}
      </div>
      {invalide && <span className="text-xs text-danger">{type === "pourcentage" ? "Taux entre 0 et 100, 2 décimales au plus." : "Montant invalide."}</span>}
      {tropGrand && <span className="text-xs text-danger">La remise dépasse le montant des articles.</span>}
    </div>
  );
}
