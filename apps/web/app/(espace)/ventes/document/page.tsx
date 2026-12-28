"use client";

import {
  annulerDocument, calculerTotaux, choisirEmplacementDocument, chargerDocument, dateModifiable, documentModifiable, modifierDateDocument, envoyerImageProduit, convertirProforma, creerBonLivraison, enregistrerDocument, enregistrerReglement,
  formaterMontant, formaterQuantite, LIBELLES_MODE_PAIEMENT, LIBELLES_TYPE_DOCUMENT, CLIENT_DE_PASSAGE, ligneDepuisArticleLibre, ligneDepuisProduit, lireMontant, lireQuantite,
  libelleRemise, refuserProforma, remiseDuDocument, resteAPayer, statutAffiche, supprimerBrouillon, supprimerReglement, totalLigne, validerDocument,
  type Document, type EnteteDocument, type LigneDocument, type ModePaiement, type Reglement, type TypeDocument, avoirsDeFacture, creditsClient, creerAvoir, imputerCredit, type CreditClient,
} from "@factureplus/core";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { libelleEnregistrementAuto, useEnregistrementAuto } from "@factureplus/core/react";
import { Suspense, useRef, useState, type FormEvent } from "react";

import { ChoixProduit, ChoixTiers } from "@/components/choix";
import { ChoixEmplacement, useNomEmplacement } from "@/components/emplacements";
import { ChampRemise } from "@/components/remise";
import { ChoixCompte } from "@/components/tresorerie";
import { Icone } from "@/components/icones";
import { Alerte, Badge, Bouton, Carte, Case, Champ, ChampMontant, Chargement, EnTetePage, Info, LienBouton, Liste, Modale, Tableau, Zone } from "@/components/ui";
import { useDonnees, useEquipe } from "@/lib/espace";
import { imprimerDocument } from "@/lib/impression";
import { supabase } from "@/lib/supabase";

export default function PageDocument() {
  return <Suspense fallback={<Chargement />}><Aiguillage /></Suspense>;
}

/** Brouillon (ou nouveau) → éditeur ; document validé → consultation. */
function Aiguillage() {
  const params = useSearchParams();
  const id = params.get("id");
  const type = (params.get("type") as TypeDocument) || "facture";
  const modifier = params.get("modifier") === "1";
  // Rechargé aussi en entrant / sortant du mode modification (données à jour après enregistrement)
  const { donnees, erreur, recharger } = useDonnees(() => (id ? chargerDocument(supabase, id) : Promise.resolve(null)), [id, modifier]);
  if (erreur && !donnees) return <Alerte>{erreur}</Alerte>;
  if (id && !donnees) return <Chargement />;
  if (!donnees || donnees.document.statut === "brouillon" || (modifier && documentModifiable(donnees.document))) {
    return <Editeur key={id ?? "nouveau"} type={donnees?.document.type ?? type} document={donnees?.document ?? null} lignesInitiales={donnees?.lignes ?? []} />;
  }
  return <Consultation document={donnees.document} lignes={donnees.lignes} reglements={donnees.reglements} recharger={recharger} />;
}

// ---------------------------------------------------------------------------
// Éditeur de brouillon
// ---------------------------------------------------------------------------

type Ligne = LigneDocument & { cle: number; stock?: number };
let compteur = 0;

/** État d'un document sérialisé (sans les clés d'affichage) pour repérer les modifications. */
function signatureDocument(entete: EnteteDocument, lignes: Ligne[]): string {
  return JSON.stringify([entete, lignes.map(({ produit_id, designation, unite, prix_unitaire, quantite, taxable, emplacement_id }) =>
    [produit_id, designation, unite, prix_unitaire, quantite, taxable, emplacement_id ?? null])]);
}

function Editeur({ type, document: d, lignesInitiales }: { type: TypeDocument; document: Document | null; lignesInitiales: LigneDocument[] }) {
  const router = useRouter();
  const { equipeId, parametres, multiEmplacements, emplacementCourant, emplacements, peut } = useEquipe();
  const m = (v: number) => formaterMontant(v, parametres?.symbole_devise);
  // Emplacement d'où sort le stock de la facture (choix proposé à partir de deux emplacements)
  const [emplacement, setEmplacement] = useState<string | null>(d ? d.emplacement_id ?? null : emplacementCourant?.id ?? null);
  // Emplacement des lignes sans emplacement propre : celui de la facture, sinon le principal
  const emplacementLignes = emplacement ?? emplacements.find((x) => x.principal)?.id ?? "";
  const [entete, setEntete] = useState<EnteteDocument>(() => d ? {
    client_id: d.client_id, client_nom: d.client_nom, client_telephone: d.client_telephone, client_adresse: d.client_adresse,
    date: d.date, echeance: d.echeance, conditions: d.conditions, notes: d.notes, images_notes: d.images_notes ?? [],
    ...(d.type === "avoir" ? { retour_stock: d.retour_stock ?? true } : {}),
    ...(d.type !== "bl" ? remiseDuDocument(d) : {}),
  } : { client_nom: "", date: new Date().toISOString().slice(0, 10), remise_type: "aucune", remise_valeur: 0 });
  const [lignes, setLignes] = useState<Ligne[]>(() => lignesInitiales.map((l) => ({ ...l, cle: ++compteur })));
  const [erreur, setErreur] = useState<string | null>(null);
  const [action, setAction] = useState<string | null>(null);
  const brouillon = !d || d.statut === "brouillon";
  // Identifiant du brouillon, créé au premier enregistrement automatique d'un nouveau document
  const [idBrouillon, setIdBrouillon] = useState<string | null>(d?.id ?? null);
  const idRef = useRef<string | null>(d?.id ?? null);
  // Un brouillon suit les paramètres actuels ; un document validé (et un avoir, même brouillon) garde sa taxe d'origine
  const reglageTaxe = d && (!brouillon || d.type === "avoir")
    ? { taxe_type: d.taxe_type, taxe_nom: d.taxe_nom, taxe_taux: d.taxe_taux, taxe_incluse: d.taxe_incluse }
    : { taxe_type: parametres?.taxe_type ?? "aucune", taxe_nom: parametres?.taxe_nom ?? "TVA", taxe_taux: parametres?.taxe_taux ?? 0, taxe_incluse: parametres?.taxe_incluse ?? false };
  // Remise facultative (factures et proformas) ; un avoir garde celle de sa facture, au prorata des articles rendus
  const remise = remiseDuDocument(entete);
  const totaux = calculerTotaux(lignes, reglageTaxe, remise);
  const remiseTropGrande = remise.remise_type === "montant" && remise.remise_valeur > totaux.sous_total;
  const maj = (cle: number, c: Partial<Ligne>) => setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...c } : l)));
  const libelle = LIBELLES_TYPE_DOCUMENT[type];

  // Brouillon enregistré automatiquement après chaque modification (dès qu'il a une ligne valide)
  const auto = useEnregistrementAuto({
    actif: brouillon && !action && !remiseTropGrande && lignes.length > 0 && lignes.every((l) => l.designation.trim() && l.quantite > 0),
    signature: signatureDocument(entete, lignes),
    enregistrer: async () => {
      const id = await enregistrerDocument(supabase, equipeId, type, idRef.current, entete, lignes);
      idRef.current = id;
      setIdBrouillon(id);
    },
  });
  const etatAuto = brouillon ? libelleEnregistrementAuto(auto.etat, auto.heure) : null;

  async function enregistrer(mode: "brouillon" | "valider" | "enregistrer") {
    if (lignes.some((l) => !l.designation.trim() || !(l.quantite > 0))) return setErreur("Chaque ligne doit avoir une désignation et une quantité.");
    if (mode !== "brouillon" && !lignes.length) return setErreur("Ajoutez au moins une ligne.");
    if (remiseTropGrande) return setErreur("La remise dépasse le montant des articles.");
    // Facture sans client : « Client de passage » (même règle que valider_document)
    const sansClient = !entete.client_nom?.trim();
    if (mode !== "brouillon" && sansClient && type !== "facture") return setErreur("Indiquez le client.");
    const enteteFinale = mode !== "brouillon" && sansClient ? { ...entete, client_id: null, client_nom: CLIENT_DE_PASSAGE } : entete;
    if (mode === "enregistrer" && d && type === "facture" && totaux.total < d.montant_paye) {
      return setErreur(`Le total ne peut pas être inférieur au montant déjà encaissé (${m(d.montant_paye)}).`);
    }
    setErreur(null);
    setAction(mode);
    try {
      await auto.attendre(); // un enregistrement automatique en cours a pu créer le brouillon
      if (enteteFinale !== entete) setEntete(enteteFinale);
      const id = await enregistrerDocument(supabase, equipeId, type, idRef.current, enteteFinale, lignes);
      idRef.current = id;
      auto.marquer(signatureDocument(enteteFinale, lignes));
      if (type === "facture" && multiEmplacements && emplacement && emplacement !== d?.emplacement_id) {
        await choisirEmplacementDocument(supabase, id, emplacement);
      }
      if (mode === "valider") await validerDocument(supabase, id);
      router.replace(mode === "brouillon" ? `/ventes?type=${type}` : `/ventes/document?id=${id}`);
    } catch (e) {
      setErreur((e as Error).message);
      setAction(null);
    }
  }

  return (
    <>
      <EnTetePage titre={!d ? `Nouvelle ${libelle.toLowerCase()}` : brouillon ? `${libelle} (brouillon)` : `Modifier ${d.numero}`}
        retour={d && !brouillon ? `/ventes/document?id=${d.id}` : `/ventes?type=${type}`}
        action={brouillon ? <>
          {idBrouillon && peut("supprimer") && <Bouton variante="danger" icone="supprimer" disabled={!!action} onClick={async () => {
            if (!window.confirm("Supprimer ce brouillon ?")) return;
            setAction("supprimer");
            await auto.attendre();
            await supprimerBrouillon(supabase, idRef.current ?? idBrouillon);
            router.replace(`/ventes?type=${type}`);
          }}>Supprimer</Bouton>}
          <Bouton variante="secondaire" chargement={action === "brouillon"} disabled={!!action} onClick={() => enregistrer("brouillon")}>Enregistrer le brouillon</Bouton>
          <Bouton chargement={action === "valider"} disabled={!!action} onClick={() => enregistrer("valider")}>Valider</Bouton>
        </> : <Bouton chargement={action === "enregistrer"} disabled={!!action} onClick={() => enregistrer("enregistrer")}>Enregistrer les modifications</Bouton>} />
      {etatAuto && (
        <p className={`-mt-3 mb-4 text-xs ${auto.etat === "erreur" ? "text-danger" : "text-muted"}`} role="status">{etatAuto}</p>
      )}
      {erreur && <div className="mb-4"><Alerte>{erreur}</Alerte></div>}
      {!brouillon && type === "facture" && (
        <div className="mb-4"><Alerte type="info">Le numéro est conservé. Les quantités modifiées sont reportées sur le stock à l&apos;enregistrement.</Alerte></div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-6">
          <Carte titre="Client">
            <div className="grid gap-4 sm:grid-cols-2">
              <ChoixTiers type="clients" libelle="Client enregistré" valeur={entete.client_id ?? null}
                onChange={(c) => setEntete((e) => c ? { ...e, client_id: c.id, client_nom: c.nom, client_telephone: c.telephone, client_adresse: c.adresse } : { ...e, client_id: null })} />
              <Champ libelle="Nom affiché" value={entete.client_nom ?? ""} onChange={(ev) => setEntete((e) => ({ ...e, client_nom: ev.target.value }))} disabled={!!entete.client_id} />
              <Champ libelle="Téléphone" value={entete.client_telephone ?? ""} onChange={(ev) => setEntete((e) => ({ ...e, client_telephone: ev.target.value }))} disabled={!!entete.client_id} />
              <Champ libelle="Adresse" value={entete.client_adresse ?? ""} onChange={(ev) => setEntete((e) => ({ ...e, client_adresse: ev.target.value }))} disabled={!!entete.client_id} />
            </div>
          </Carte>

          <Carte titre={`Articles (${lignes.length})`} sansMarge>
            <div className="border-b border-border p-4">
              <ChoixProduit placeholder="Ajouter un produit ou un article déjà saisi : nom, référence, code-barres…"
                onChoisir={(p) => setLignes((ls) => {
                  // Même produit déjà facturé depuis l'emplacement de la facture : quantité + 1 (sinon nouvelle ligne)
                  const i = ls.findIndex((l) => l.produit_id === p.id && !l.emplacement_id);
                  if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, quantite: l.quantite + 1 } : l));
                  return [...ls, { ...ligneDepuisProduit(p), cle: ++compteur, stock: p.quantite }];
                })}
                onChoisirArticle={(a) => setLignes((ls) => {
                  const i = ls.findIndex((l) => !l.produit_id && l.designation.trim().toLowerCase() === a.designation.toLowerCase());
                  if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, quantite: l.quantite + 1 } : l));
                  return [...ls, { ...ligneDepuisArticleLibre(a), cle: ++compteur }];
                })} />
            </div>
            {/* Désignation : toute la largeur restante (au moins 14 rem), les colonnes chiffrées au plus juste */}
            <Tableau entetes={[{ libelle: "Désignation", className: "w-full min-w-56" }, { libelle: "Quantité", className: "w-24" }, { libelle: "Prix unitaire", className: "w-32 whitespace-nowrap" }, { libelle: "Taxable", className: "w-16" }, { libelle: "Montant", droite: true, className: "whitespace-nowrap" }, { libelle: "" }]}
              vide={lignes.length === 0 ? <p className="p-5 text-sm text-muted">Recherchez un produit ou un article déjà saisi ci-dessus, ou ajoutez une ligne libre.</p> : undefined}>
              {lignes.map((l) => (
                <tr key={l.cle}>
                  <td className="px-4 py-2">
                    {l.produit_id ? <span className="font-medium">{l.designation}</span>
                      : <input value={l.designation} onChange={(e) => maj(l.cle, { designation: e.target.value })} placeholder="Désignation"
                        className="h-9 w-full rounded-lg border border-border bg-surface px-2 text-sm" />}
                    {l.stock !== undefined && type === "facture" && l.quantite > l.stock && <div className="text-xs text-warning">Stock disponible : {formaterQuantite(l.stock)}</div>}
                    {/* Factures : emplacement d'où sort ce produit (le même produit peut sortir de plusieurs emplacements) */}
                    {(type === "facture" || (type === "avoir" && entete.retour_stock !== false)) && multiEmplacements && l.produit_id && (
                      <select aria-label={type === "avoir" ? "Retour en stock dans" : "Sortie du stock depuis"} value={l.emplacement_id ?? emplacementLignes}
                        onChange={(e) => maj(l.cle, { emplacement_id: e.target.value === emplacementLignes ? null : e.target.value })}
                        className="mt-1 h-8 max-w-full rounded-lg border border-border bg-surface px-2 text-xs text-muted">
                        {emplacements.filter((x) => x.actif || x.id === l.emplacement_id).map((x) => (
                          <option key={x.id} value={x.id}>{type === "avoir" ? "Retour dans" : "Depuis"} : {x.nom}{x.id === emplacementLignes ? " (facture)" : ""}</option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    <input defaultValue={formaterQuantite(l.quantite)} key={`q${l.quantite}`} inputMode="decimal" aria-label="Quantité"
                      onBlur={(e) => { const q = lireQuantite(e.target.value); if (q) maj(l.cle, { quantite: q }); }}
                      className="montant h-9 w-full rounded-lg border border-border bg-surface px-2 text-right text-sm" />
                  </td>
                  <td className="px-4 py-2">
                    <input defaultValue={formaterMontant(l.prix_unitaire, null)} inputMode="numeric" aria-label="Prix unitaire"
                      onChange={(e) => maj(l.cle, { prix_unitaire: lireMontant(e.target.value) ?? 0 })}
                      className="montant h-9 w-full rounded-lg border border-border bg-surface px-2 text-right text-sm" />
                  </td>
                  <td className="px-4 py-2 text-center">
                    <input type="checkbox" checked={l.taxable} onChange={(e) => maj(l.cle, { taxable: e.target.checked })} aria-label="Soumis à la taxe" className="size-4 accent-[var(--primary)]" />
                  </td>
                  <td className="montant whitespace-nowrap px-4 py-2 text-right font-medium">{m(totalLigne(l))}</td>
                  <td className="px-2 py-2">
                    <button type="button" onClick={() => setLignes((ls) => ls.filter((x) => x.cle !== l.cle))} aria-label="Retirer la ligne" className="rounded-lg p-1.5 text-muted hover:bg-danger-soft hover:text-danger">
                      <Icone nom="supprimer" taille={17} />
                    </button>
                  </td>
                </tr>
              ))}
            </Tableau>
            <div className="border-t border-border p-4">
              <Bouton variante="discret" icone="plus" onClick={() => setLignes((ls) => [...ls, { cle: ++compteur, produit_id: null, designation: "", prix_unitaire: 0, quantite: 1, taxable: true }])}>
                Ligne libre (service, frais…)
              </Bouton>
            </div>
          </Carte>
        </div>

        <div className="flex flex-col gap-6">
          <Carte titre="Totaux">
            {(type === "facture" || type === "proforma") && (
              <div className="mb-3">
                <ChampRemise valeur={remise} symbole={parametres?.symbole_devise} maximum={totaux.sous_total}
                  onChange={(r) => setEntete((e) => ({ ...e, ...r }))} />
              </div>
            )}
            {(totaux.montant_taxe !== 0 || totaux.montant_remise !== 0) && <Info libelle="Sous-total" valeur={m(totaux.sous_total)} />}
            {totaux.montant_remise !== 0 && <Info libelle={libelleRemise(remise)} valeur={`- ${m(totaux.montant_remise)}`} />}
            {totaux.montant_taxe !== 0 && <Info libelle={`${reglageTaxe.taxe_nom} ${reglageTaxe.taxe_taux} %${reglageTaxe.taxe_incluse ? " (incluse)" : ""}`} valeur={m(totaux.montant_taxe)} />}
            <Info libelle="Total" valeur={m(totaux.total)} fort />
          </Carte>
          <Carte titre="Détails">
            <div className="flex flex-col gap-4">
              {type === "facture" && <ChoixEmplacement libelle="Emplacement par défaut" valeur={emplacement} onChange={setEmplacement} />}
              {type === "avoir" && (
                <Case libelle="Remettre les produits en stock" checked={entete.retour_stock !== false}
                  onChange={(e) => setEntete((x) => ({ ...x, retour_stock: e.target.checked }))}
                  aide="Retour de marchandises. Décochez pour une simple remise (geste commercial) sans effet sur le stock." />
              )}
              <Champ libelle="Date" type="date" value={entete.date ?? ""} onChange={(e) => setEntete((x) => ({ ...x, date: e.target.value }))} />
              {type === "facture" && <Champ libelle="Échéance" type="date" value={entete.echeance ?? ""} onChange={(e) => setEntete((x) => ({ ...x, echeance: e.target.value || null }))} />}
              <Zone libelle="Conditions" value={entete.conditions ?? ""} onChange={(e) => setEntete((x) => ({ ...x, conditions: e.target.value }))}
                placeholder={parametres?.conditions_defaut ?? undefined} />
              <Zone libelle="Notes" value={entete.notes ?? ""} onChange={(e) => setEntete((x) => ({ ...x, notes: e.target.value }))} />
              <ImagesNotes images={entete.images_notes ?? []} equipeId={equipeId} onErreur={setErreur}
                onChange={(images_notes) => setEntete((x) => ({ ...x, images_notes }))} />
            </div>
          </Carte>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Consultation d'un document validé
// ---------------------------------------------------------------------------

const MODES: ModePaiement[] = ["especes", "wave", "orange_money", "carte", "virement", "cheque", "autre"];

function Consultation({ document: d, lignes, reglements, recharger }: {
  document: Document; lignes: LigneDocument[]; reglements: Reglement[]; recharger: () => Promise<void>;
}) {
  const router = useRouter();
  const { parametres, multiEmplacements, peut } = useEquipe();
  const nomEmplacement = useNomEmplacement();
  const m = (v: number) => formaterMontant(v, parametres?.symbole_devise);
  const [erreur, setErreur] = useState<string | null>(null);
  const [encaisser, setEncaisser] = useState(false);
  const [livraison, setLivraison] = useState(false);
  const [credit, setCredit] = useState(false);
  const [occupe, setOccupe] = useState<string | null>(null);
  // Facture : ses avoirs, et les crédits disponibles du client (acomptes, avoirs)
  const avoirs = useDonnees(() => (d.type === "facture" ? avoirsDeFacture(supabase, d.id) : Promise.resolve([])), [d.id, d.statut, d.montant_paye]);
  const credits = useDonnees(() => (d.type === "facture" && d.client_id ? creditsClient(supabase, d.client_id) : Promise.resolve([])),
    [d.id, d.client_id, d.montant_paye]);
  const creditsDisponibles = (credits.donnees ?? []).filter((c) => c.disponible > 0);
  const s = statutAffiche(d);
  const reste = resteAPayer(d);
  const libelle = LIBELLES_TYPE_DOCUMENT[d.type];

  async function executer(cle: string, fn: () => Promise<unknown>) {
    setErreur(null);
    setOccupe(cle);
    try { await fn(); } catch (e) { setErreur((e as Error).message); } finally { setOccupe(null); }
  }

  return (
    <>
      <EnTetePage titre={`${libelle} ${d.numero}`} retour={`/ventes?type=${d.type}`}
        description={<span className="flex items-center gap-2">{new Date(`${d.date}T00:00:00`).toLocaleDateString("fr-FR")} <Badge ton={s.ton}>{s.libelle}</Badge></span>}
        action={<>
          {d.type === "facture" && d.statut === "emis" && <Bouton onClick={() => setEncaisser(true)}>Encaisser</Bouton>}
          {d.type === "facture" && d.statut === "emis" && creditsDisponibles.length > 0 && (
            <Bouton variante="secondaire" onClick={() => setCredit(true)}>Utiliser un crédit</Bouton>
          )}
          {d.type === "facture" && (d.statut === "emis" || d.statut === "paye") && peut("annuler") && (
            <Bouton variante="secondaire" chargement={occupe === "avoir"}
              onClick={() => executer("avoir", async () => router.push(`/ventes/document?id=${await creerAvoir(supabase, d.id)}`))}>Créer un avoir</Bouton>
          )}
          {documentModifiable(d) && peut("modifier_valide") && <LienBouton href={`/ventes/document?id=${d.id}&modifier=1`} variante="secondaire">Modifier</LienBouton>}
          <Bouton variante="secondaire" icone="imprimer" chargement={occupe === "imprimer"} onClick={() => executer("imprimer", () => imprimerDocument(d.id, parametres!))}>Imprimer / PDF</Bouton>
          {d.type === "proforma" && d.statut === "emis" && <>
            <Bouton chargement={occupe === "convertir"} onClick={() => executer("convertir", async () => router.push(`/ventes/document?id=${await convertirProforma(supabase, d.id)}`))}>Accepté → facture</Bouton>
            <Bouton variante="secondaire" onClick={() => executer("refuser", async () => { await refuserProforma(supabase, d.id); await recharger(); })}>Refusé</Bouton>
          </>}
          {d.type === "facture" && (d.statut === "emis" || d.statut === "paye") && (
            <Bouton variante="secondaire" onClick={() => setLivraison(true)}>Bon de livraison</Bouton>
          )}
          {["emis", "paye"].includes(d.statut) && peut("annuler") && (
            <Bouton variante="danger" chargement={occupe === "annuler"} onClick={() => {
              if (window.confirm(d.type === "facture" ? "Annuler la facture ? Le stock sera réintégré. Action définitive."
                : d.type === "avoir" ? "Annuler l'avoir ? Son imputation sur la facture est retirée et le stock retourné ressort. Action définitive."
                : "Annuler ce document ? Action définitive."))
                void executer("annuler", async () => { await annulerDocument(supabase, d.id); await recharger(); });
            }}>Annuler</Bouton>
          )}
        </>} />
      {erreur && <div className="mb-4"><Alerte>{erreur}</Alerte></div>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Carte titre={d.client_nom} sansMarge>
          <Tableau entetes={[{ libelle: "Désignation" }, { libelle: "Quantité", droite: true }, ...(d.type === "bl" ? [] : [{ libelle: "Prix unitaire", droite: true }, { libelle: "Montant", droite: true }])]}>
            {lignes.map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-3">
                  {l.produit_id ? <Link href={`/produits/fiche?id=${l.produit_id}`} className="hover:underline">{l.designation}</Link> : l.designation}
                  {multiEmplacements && l.emplacement_id && <span className="block text-xs text-muted">Depuis : {nomEmplacement(l.emplacement_id)}</span>}
                </td>
                <td className="montant px-4 py-3 text-right">{formaterQuantite(l.quantite)} {l.unite}</td>
                {d.type !== "bl" && <>
                  <td className="montant px-4 py-3 text-right">{m(l.prix_unitaire)}</td>
                  <td className="montant px-4 py-3 text-right font-medium">{m(l.total ?? 0)}</td>
                </>}
              </tr>
            ))}
          </Tableau>
          {d.notes && <p className="whitespace-pre-line border-t border-border p-4 text-sm text-muted">{d.notes}</p>}
          {!!d.images_notes?.length && (
            <div className="flex flex-wrap gap-3 border-t border-border p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {d.images_notes.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="Image des notes" className="h-24 max-w-48 rounded-lg object-contain" /></a>)}
            </div>
          )}
        </Carte>

        <div className="flex flex-col gap-6">
          {d.type !== "bl" && (
            <Carte titre="Montants">
              {(d.montant_taxe !== 0 || !!d.montant_remise) && <Info libelle="Sous-total" valeur={m(d.sous_total)} />}
              {!!d.montant_remise && <Info libelle={libelleRemise(remiseDuDocument(d))} valeur={`- ${m(d.montant_remise)}`} />}
              {d.montant_taxe !== 0 && <Info libelle={`${d.taxe_nom} ${d.taxe_taux} %`} valeur={m(d.montant_taxe)} />}
              <Info libelle="Total" valeur={m(d.total)} fort />
              {d.type === "facture" && <>
                <Info libelle="Payé" valeur={m(d.montant_paye)} />
                <Info libelle="Reste à payer" valeur={m(reste)} fort={reste > 0} />
              </>}
            </Carte>
          )}
          {reglements.length > 0 && (
            <Carte titre="Règlements" sansMarge>
              <ul className="divide-y divide-border">
                {reglements.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <span>{LIBELLES_MODE_PAIEMENT[r.mode]}<span className="block text-xs text-muted">{new Date(`${r.date}T00:00:00`).toLocaleDateString("fr-FR")}{r.reference ? ` · ${r.reference}` : ""}</span></span>
                    <span className="flex items-center gap-2">
                      <span className="montant font-medium">{m(r.montant)}</span>
                      {d.statut !== "annule" && peut("supprimer") && (
                        <button type="button" aria-label="Supprimer le règlement" className="rounded-lg p-1 text-muted hover:bg-danger-soft hover:text-danger"
                          onClick={() => { if (window.confirm("Supprimer ce règlement ?")) void executer("reg", async () => { await supprimerReglement(supabase, r.id); await recharger(); }); }}>
                          <Icone nom="supprimer" taille={16} />
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </Carte>
          )}
          {d.type === "facture" && multiEmplacements && <Carte titre="Stock"><Info libelle="Emplacement" valeur={nomEmplacement(d.emplacement_id)} /></Carte>}
          {d.type === "bl" && (d.livreur || (dateModifiable(d) && (d.statut === "brouillon" || peut("modifier_valide")))) && (
            <Carte titre="Livraison">
              {d.livreur && <Info libelle="Livreur" valeur={d.livreur} />}
              {/* Date du bon modifiable même validé (vendeur : brouillon seulement) */}
              {dateModifiable(d) && (d.statut === "brouillon" || peut("modifier_valide")) && (
                <div className="mt-2">
                  <Champ libelle="Date du bon" type="date" defaultValue={d.date} key={d.date}
                    onBlur={(e) => {
                      const date = e.target.value;
                      if (date && date !== d.date) void executer("date", async () => { await modifierDateDocument(supabase, d.id, date); await recharger(); });
                    }} />
                </div>
              )}
            </Carte>
          )}
          {d.type === "avoir" && (
            <Carte titre="Avoir">
              <Info libelle="Nature" valeur={d.retour_stock === false ? "Remise (sans retour en stock)" : "Retour de marchandises"} />
              <p className="mt-2 text-sm text-muted">Imputé d&apos;office sur la facture d&apos;origine ; le reste éventuel est un crédit du client, utilisable sur ses autres factures.</p>
            </Carte>
          )}
          {(avoirs.donnees ?? []).length > 0 && (
            <Carte titre="Avoirs" sansMarge>
              <ul className="divide-y divide-border">
                {(avoirs.donnees ?? []).map((a) => (
                  <li key={a.id}>
                    <Link href={`/ventes/document?id=${a.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-surface-retrait">
                      <span>{a.numero ?? "Brouillon"} <Badge ton={statutAffiche(a).ton}>{statutAffiche(a).libelle}</Badge></span>
                      <span className="montant font-medium">{m(a.total)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Carte>
          )}
          {d.source_id && <Link href={`/ventes/document?id=${d.source_id}`} className="text-sm text-primary hover:underline">{d.type === "proforma" ? "Voir la proforma d'origine" : d.type === "facture" ? "Voir la proforma d'origine" : "Voir la facture d'origine"} →</Link>}
        </div>
      </div>

      <Modale ouverte={livraison} titre="Bon de livraison" onFermer={() => setLivraison(false)}>
        <form className="flex flex-col gap-4" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const livreur = String(f.get("livreur") ?? "");
          const date = String(f.get("date") ?? "") || null;
          void executer("bl", async () => { setLivraison(false); router.push(`/ventes/document?id=${await creerBonLivraison(supabase, d.id, livreur, date)}`); });
        }}>
          <Champ libelle="Date du bon" name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required />
          <Champ libelle="Nom du livreur" name="livreur" maxLength={100} autoFocus placeholder="Ex. Moussa Diack"
            aide="Affiché sur le bon de livraison. Facultatif." />
          <div className="flex justify-end gap-2">
            <Bouton type="button" variante="secondaire" onClick={() => setLivraison(false)}>Annuler</Bouton>
            <Bouton type="submit" chargement={occupe === "bl"}>Créer le bon</Bouton>
          </div>
        </form>
      </Modale>

      <Modale ouverte={credit} titre="Utiliser un crédit du client" onFermer={() => setCredit(false)}>
        <FormCredit document={d} reste={reste} credits={creditsDisponibles}
          onFait={async () => { setCredit(false); await Promise.all([recharger(), credits.recharger()]); }} />
      </Modale>

      <Modale ouverte={encaisser} titre="Encaisser un règlement" onFermer={() => setEncaisser(false)}>
        <FormReglement document={d} reste={reste} onFait={async () => { setEncaisser(false); await recharger(); }} />
      </Modale>
    </>
  );
}

/** Imputation d'un acompte ou d'un avoir du client sur la facture (sans mouvement de trésorerie). */
function FormCredit({ document: d, reste, credits, onFait }: { document: Document; reste: number; credits: CreditClient[]; onFait: () => Promise<void> }) {
  const { parametres } = useEquipe();
  const m = (v: number) => formaterMontant(v, parametres?.symbole_devise);
  const [choisi, setChoisi] = useState(credits[0]?.id ?? "");
  const credit = credits.find((c) => c.id === choisi);
  const [montant, setMontant] = useState<number | null>(credit ? Math.min(credit.disponible, reste) : null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(false);

  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!credit) return setErreur("Choisissez un crédit.");
    if (!montant || montant <= 0) return setErreur("Montant invalide.");
    setChargement(true);
    try {
      await imputerCredit(supabase, d.id, credit, montant);
      await onFait();
    } catch (err) {
      setErreur((err as Error).message);
      setChargement(false);
    }
  }

  return (
    <form onSubmit={envoyer} className="flex flex-col gap-4">
      <p className="text-sm text-muted">Reste à payer : <strong className="montant text-foreground">{m(reste)}</strong>. Aucun mouvement de caisse : l&apos;acompte a déjà été encaissé, l&apos;avoir réduit la dette.</p>
      {erreur && <Alerte>{erreur}</Alerte>}
      <Liste libelle="Crédit" value={choisi} onChange={(e) => {
        setChoisi(e.target.value);
        const c = credits.find((x) => x.id === e.target.value);
        if (c) setMontant(Math.min(c.disponible, reste));
      }}>
        {credits.map((c) => (
          <option key={c.id} value={c.id}>{c.type === "acompte" ? "Acompte" : "Avoir"} {c.numero} · disponible {m(c.disponible)}</option>
        ))}
      </Liste>
      <ChampMontant libelle="Montant à imputer" symbole={parametres?.symbole_devise} valeur={montant} onChange={setMontant} requis />
      <Bouton type="submit" chargement={chargement}>Imputer sur la facture</Bouton>
    </form>
  );
}

function FormReglement({ document: d, reste, onFait }: { document: Document; reste: number; onFait: () => Promise<void> }) {
  const { parametres } = useEquipe();
  const [montant, setMontant] = useState<number | null>(reste);
  const [mode, setMode] = useState<ModePaiement>("especes");
  const [compte, setCompte] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(false);

  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!montant || montant <= 0) return setErreur("Montant invalide.");
    setChargement(true);
    try {
      await enregistrerReglement(supabase, d.id, montant, mode, String(f.get("date")) || undefined, String(f.get("reference") || "") || undefined, compte);
      await onFait();
    } catch (err) {
      setErreur((err as Error).message);
      setChargement(false);
    }
  }

  return (
    <form onSubmit={envoyer} className="flex flex-col gap-4">
      <p className="text-sm text-muted">Reste à payer : <strong className="montant text-foreground">{formaterMontant(reste, parametres?.symbole_devise)}</strong></p>
      {erreur && <Alerte>{erreur}</Alerte>}
      <ChampMontant libelle="Montant" symbole={parametres?.symbole_devise} valeur={montant} onChange={setMontant} requis />
      <Liste libelle="Mode de paiement" value={mode} onChange={(e) => setMode(e.target.value as ModePaiement)}>
        {MODES.map((c) => <option key={c} value={c}>{LIBELLES_MODE_PAIEMENT[c]}</option>)}
      </Liste>
      <ChoixCompte mode={mode} valeur={compte} onChange={setCompte} libelle="Compte crédité" />
      <Champ libelle="Date" name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} />
      <Champ libelle="Référence de transaction" name="reference" />
      <Bouton type="submit" chargement={chargement}>Enregistrer le règlement</Bouton>
    </form>
  );
}

const MAX_IMAGES_NOTES = 4;

/** Images insérées dans les notes (imprimées sous le texte), 4 au plus. */
function ImagesNotes({ images, equipeId, onChange, onErreur }: {
  images: string[]; equipeId: string; onChange: (images: string[]) => void; onErreur: (message: string) => void;
}) {
  const [envoi, setEnvoi] = useState(false);

  async function ajouter(fichier: File | undefined) {
    if (!fichier) return;
    setEnvoi(true);
    try {
      const url = await envoyerImageProduit(supabase, equipeId, fichier, fichier.type || "image/jpeg");
      onChange([...images, url].slice(0, MAX_IMAGES_NOTES));
    } catch (e) {
      onErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {images.map((u) => (
        <div key={u} className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={u} alt="Image des notes" className="h-20 w-20 rounded-lg border border-border object-cover" />
          <button type="button" onClick={() => onChange(images.filter((x) => x !== u))} aria-label="Retirer l'image"
            className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-foreground text-xs text-background">✕</button>
        </div>
      ))}
      {images.length < MAX_IMAGES_NOTES && (
        <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-xs text-primary hover:bg-surface-retrait">
          <Icone nom="recu" taille={20} />
          {envoi ? "Envoi…" : "Image"}
          <input type="file" accept="image/*" className="sr-only" disabled={envoi}
            onChange={(e) => { void ajouter(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}
    </div>
  );
}
