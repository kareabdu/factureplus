"use client";

import {
  chargerSieges, creerEmplacement, definirEmplacementPrincipal, emplacementsMax, FORMULES, LIBELLES_TYPE_EMPLACEMENT,
  modifierEmplacement, supprimerEmplacement,
  type Emplacement, type TypeEmplacement,
} from "@factureplus/core";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Alerte, Badge, Bouton, Carte, Champ, EnTetePage, Liste, Modale, Tableau } from "@/components/ui";
import { useDonnees, useEquipe } from "@/lib/espace";
import { supabase } from "@/lib/supabase";

const TYPES = Object.entries(LIBELLES_TYPE_EMPLACEMENT) as [TypeEmplacement, string][];

/**
 * Emplacements de stock : boutiques, dépôts, entrepôts. Le principal reçoit le stock quand aucun emplacement
 * n'est choisi (import, création de produit…). Dès deux emplacements actifs, ventes, achats, inventaires et
 * transferts proposent le choix de l'emplacement.
 */
export default function Emplacements() {
  const { equipeId, emplacements, multiEmplacements, rafraichirEmplacements } = useEquipe();
  // Barème de la formule : nombre d'emplacements actifs (essai : illimité)
  const formule = useDonnees(() => chargerSieges(supabase, equipeId), [equipeId]);
  const max = formule.donnees && !formule.donnees.illimite ? emplacementsMax(formule.donnees.formule) : null;
  const complet = max !== null && emplacements.filter((x) => x.actif).length >= max;
  const [edition, setEdition] = useState<Emplacement | "nouveau" | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);

  async function executer(cle: string, fn: () => Promise<unknown>) {
    setErreur(null);
    setOccupe(cle);
    try { await fn(); await rafraichirEmplacements(); } catch (e) { setErreur((e as Error).message); } finally { setOccupe(null); }
  }

  return (
    <>
      <EnTetePage titre="Emplacements"
        description="Boutiques, dépôts et entrepôts où vous gardez du stock. Avec un seul emplacement, rien ne change dans l'application."
        action={<Bouton icone="plus" onClick={() => setEdition("nouveau")} disabled={complet}>Nouvel emplacement</Bouton>} />
      {max !== null && formule.donnees && (
        <div className="mb-4"><Alerte type={complet ? "attention" : "info"}>
          Formule {FORMULES[formule.donnees.formule].libelle} : {max} emplacement{max > 1 ? "s" : ""} actif{max > 1 ? "s" : ""} au plus.
          {complet ? <> Pour en ajouter, <Link href="/abonnement" className="font-medium underline">passez à la formule supérieure</Link>.</> : null}
        </Alerte></div>
      )}
      {erreur && <div className="mb-4"><Alerte>{erreur}</Alerte></div>}
      {!multiEmplacements && (
        <div className="mb-4"><Alerte type="info">Ajoutez un deuxième emplacement (dépôt, autre boutique…) pour suivre le stock de chacun et faire des transferts.</Alerte></div>
      )}
      <Carte sansMarge>
        <Tableau entetes={[{ libelle: "Nom" }, { libelle: "Type" }, { libelle: "Adresse" }, { libelle: "État" }, { libelle: "" }]}>
          {emplacements.map((e) => (
            <tr key={e.id} className={e.actif ? "" : "opacity-60"}>
              <td className="px-4 py-3 font-medium">{e.nom} {e.principal && <Badge ton="info">Principal</Badge>}</td>
              <td className="px-4 py-3 text-muted">{LIBELLES_TYPE_EMPLACEMENT[e.type]}</td>
              <td className="px-4 py-3 text-muted">{e.adresse ?? "—"}</td>
              <td className="px-4 py-3">{e.actif ? <Badge ton="succes">Actif</Badge> : <Badge>Désactivé</Badge>}</td>
              <td className="px-4 py-3">
                <div className="flex flex-wrap justify-end gap-2">
                  <Bouton variante="discret" onClick={() => setEdition(e)}>Modifier</Bouton>
                  {!e.principal && e.actif && (
                    <Bouton variante="discret" chargement={occupe === `p${e.id}`}
                      onClick={() => executer(`p${e.id}`, () => definirEmplacementPrincipal(supabase, e.id))}>Principal</Bouton>
                  )}
                  {!e.principal && (
                    <Bouton variante="discret" chargement={occupe === `a${e.id}`}
                      onClick={() => executer(`a${e.id}`, () => modifierEmplacement(supabase, e.id, { actif: !e.actif }))}>
                      {e.actif ? "Désactiver" : "Réactiver"}
                    </Bouton>
                  )}
                  {!e.principal && (
                    <Bouton variante="discret" icone="supprimer" aria-label="Supprimer" chargement={occupe === `s${e.id}`}
                      onClick={() => {
                        if (window.confirm(`Supprimer « ${e.nom} » ? Un emplacement déjà utilisé ne peut pas être supprimé : désactivez-le.`))
                          void executer(`s${e.id}`, async () => {
                            try { await supprimerEmplacement(supabase, e.id); }
                            catch { throw new Error("Cet emplacement a déjà servi (stock, ventes ou mouvements) : désactivez-le plutôt."); }
                          });
                      }} />
                  )}
                </div>
              </td>
            </tr>
          ))}
        </Tableau>
      </Carte>

      <Modale ouverte={edition !== null} titre={edition === "nouveau" ? "Nouvel emplacement" : "Modifier l'emplacement"} onFermer={() => setEdition(null)}>
        {edition !== null && (
          <FormulaireEmplacement emplacement={edition === "nouveau" ? null : edition}
            onEnregistrer={async (saisie) => {
              if (edition === "nouveau") await creerEmplacement(supabase, equipeId, saisie);
              else await modifierEmplacement(supabase, edition.id, saisie);
              await rafraichirEmplacements();
              setEdition(null);
            }} />
        )}
      </Modale>
    </>
  );
}

function FormulaireEmplacement({ emplacement: e, onEnregistrer }: {
  emplacement: Emplacement | null; onEnregistrer: (saisie: { nom: string; type: TypeEmplacement; adresse: string | null }) => Promise<void>;
}) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(false);

  async function envoyer(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    const nom = String(f.get("nom") ?? "").trim();
    if (!nom) return setErreur("Indiquez le nom de l'emplacement.");
    setChargement(true);
    setErreur(null);
    try {
      await onEnregistrer({ nom, type: String(f.get("type")) as TypeEmplacement, adresse: String(f.get("adresse") ?? "").trim() || null });
    } catch (err) {
      const message = (err as Error).message;
      setErreur(/duplicate|unique|existe/i.test(message) ? "Un emplacement porte déjà ce nom." : message);
      setChargement(false);
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={envoyer}>
      {erreur && <Alerte>{erreur}</Alerte>}
      <Champ libelle="Nom" name="nom" defaultValue={e?.nom ?? ""} placeholder="Ex. Dépôt Thiaroye, Boutique Sandaga" required autoFocus maxLength={100} />
      <Liste libelle="Type" name="type" defaultValue={e?.type ?? "depot"}>
        {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </Liste>
      <Champ libelle="Adresse" name="adresse" defaultValue={e?.adresse ?? ""} maxLength={300} />
      <Bouton type="submit" chargement={chargement}>Enregistrer</Bouton>
    </form>
  );
}
