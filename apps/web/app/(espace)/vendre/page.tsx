"use client";

import {
  ajouterAuPanier, changerQuantite, fixerQuantite, formaterMontant, formaterQuantite, libelleModeCaisse, libelleRemise, ligneDepuisProduitCaisse,
  listerProduits, lireQuantite, monnaieARendre, montantEncaisse, montantsRapides, MODES_CAISSE, nomEmplacement,
  SANS_REMISE, stocksDeLEmplacement, totauxPanier, vendreAuComptoir, type LargeurTicket, type LignePanier, type ModePaiement, type Produit,
  type Remise, type ResultatVenteComptoir,
} from "@factureplus/core";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { ChoixEmplacement } from "@/components/emplacements";
import { Icone } from "@/components/icones";
import { ChampRemise } from "@/components/remise";
import { ChoixCompte } from "@/components/tresorerie";
import { Alerte, Bouton, Carte, Champ, ChampMontant, EnTetePage, LienBouton, Modale, Segments, Vide } from "@/components/ui";
import { useDonnees, useEquipe } from "@/lib/espace";
import { imprimerTicket } from "@/lib/impression";
import { supabase } from "@/lib/supabase";

const CLE_LARGEUR = "factureplus.ticket.largeur";
const lireLargeur = (): LargeurTicket => {
  try { return localStorage.getItem(CLE_LARGEUR) === "58" ? 58 : 80; } catch { return 80; }
};

/** Vente au comptoir : recherche ou scan, panier, encaissement et ticket de caisse en une étape. */
export default function Vendre() {
  const { equipeId, parametres, emplacements, multiEmplacements, emplacementCourant, choisirEmplacementCourant } = useEquipe();
  const m = (v: number) => formaterMontant(v, parametres?.symbole_devise);
  const [emplacement, setEmplacement] = useState<string | null>(emplacementCourant?.id ?? null);
  const produits = useDonnees(() => listerProduits(supabase, equipeId), [equipeId]);
  const stocks = useDonnees(
    async () => (multiEmplacements && emplacement ? stocksDeLEmplacement(supabase, emplacement) : null),
    [multiEmplacements, emplacement],
  );

  const [recherche, setRecherche] = useState("");
  const [panier, setPanier] = useState<LignePanier[]>([]);
  const [mode, setMode] = useState<ModePaiement>("especes");
  const [recu, setRecu] = useState<number | null>(null);
  const [cleRecu, setCleRecu] = useState(0);
  const [compte, setCompte] = useState<string | null>(null);
  const [client, setClient] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [libre, setLibre] = useState(false);
  const [vente, setVente] = useState<(ResultatVenteComptoir & { recu: number | null }) | null>(null);
  // Remise facultative sur la vente : champ affiché à la demande
  const [remise, setRemise] = useState<Remise>(SANS_REMISE);
  const [avecRemise, setAvecRemise] = useState(false);
  const champRecherche = useRef<HTMLInputElement>(null);
  // Dernier produit ajouté (touché ou scanné) : sa ligne du panier est mise en évidence quelques instants
  const [misEnAvant, setMisEnAvant] = useState<{ produitId: string; fois: number } | null>(null);
  const lignesPanier = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!misEnAvant) return;
    lignesPanier.current?.querySelector(`[data-produit="${misEnAvant.produitId}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const t = setTimeout(() => setMisEnAvant(null), 2200);
    return () => clearTimeout(t);
  }, [misEnAvant]);

  const taxe = parametres ?? { taxe_type: "aucune" as const, taxe_nom: "", taxe_taux: 0, taxe_incluse: false };
  const totaux = totauxPanier(panier, taxe, remise);
  const remiseTropGrande = remise.remise_type === "montant" && remise.remise_valeur > totaux.sous_total;
  /** Quantité de chaque produit déjà dans le panier, pour mettre sa carte en évidence. */
  const dansPanier = useMemo(() => {
    const q = new Map<string, number>();
    for (const l of panier) if (l.produit_id) q.set(l.produit_id, (q.get(l.produit_id) ?? 0) + l.quantite);
    return q;
  }, [panier]);
  const rendu = mode === "especes" ? monnaieARendre(totaux.total, recu) : 0;
  const encaisse = montantEncaisse(totaux.total, recu, mode);

  const liste = useMemo(() => {
    const tous = produits.donnees ?? [];
    const r = recherche.trim().toLowerCase();
    if (!r) return tous;
    return tous.filter((p) => p.nom.toLowerCase().includes(r) || p.reference?.toLowerCase().includes(r) || p.code_barres?.toLowerCase() === r);
  }, [produits.donnees, recherche]);

  const quantiteDispo = (p: Produit) => stocks.donnees?.get(p.id) ?? (stocks.donnees ? 0 : p.quantite);
  /** Stock négatif refusé : produits du panier demandés au-delà du stock, signalés sur leur ligne avant l'encaissement. */
  const manques = new Map<string, { dispo: number; unite: string }>();
  if (parametres?.autoriser_stock_negatif === false) {
    for (const [id, q] of dansPanier) {
      const p = (produits.donnees ?? []).find((x) => x.id === id);
      if (p && q > quantiteDispo(p)) manques.set(id, { dispo: quantiteDispo(p), unite: p.unite });
    }
  }

  function ajouter(p: Produit) {
    setPanier((pa) => ajouterAuPanier(pa, ligneDepuisProduitCaisse(p)));
    setMisEnAvant((prec) => ({ produitId: p.id, fois: (prec?.fois ?? 0) + 1 }));
    setErreur(null);
  }

  // Entrée dans la recherche (douchette de codes-barres) : code exact, référence exacte, ou seul résultat
  function valider(e: FormEvent) {
    e.preventDefault();
    const r = recherche.trim().toLowerCase();
    if (!r) return;
    const tous = produits.donnees ?? [];
    const exact = tous.find((p) => p.code_barres?.toLowerCase() === r || p.reference?.toLowerCase() === r);
    const choisi = exact ?? (liste.length === 1 ? liste[0] : null);
    if (choisi) {
      ajouter(choisi);
      setRecherche("");
    } else {
      setErreur(`Aucun produit pour « ${recherche.trim()} ».`);
    }
  }

  function changerEmplacement(id: string | null) {
    setEmplacement(id);
    if (id) choisirEmplacementCourant(id);
  }

  function reinitialiser() {
    setPanier([]);
    setRecu(null);
    setCleRecu((k) => k + 1);
    setClient("");
    setMode("especes");
    setRemise(SANS_REMISE);
    setAvecRemise(false);
    setErreur(null);
    setMisEnAvant(null);
    setVente(null);
    champRecherche.current?.focus();
  }

  async function encaisser() {
    if (!panier.length) return;
    if (remiseTropGrande) {
      setErreur("La remise dépasse le montant des articles.");
      return;
    }
    if (mode === "especes" && recu !== null && recu < totaux.total) {
      setErreur(`Montant reçu inférieur au total : il manque ${m(totaux.total - recu)}. Choisissez « Crédit » pour une vente à régler plus tard.`);
      return;
    }
    setOccupe(true);
    setErreur(null);
    try {
      const r = await vendreAuComptoir(supabase, {
        equipeId, panier, mode, recu: mode === "especes" ? recu : null, compteId: compte,
        emplacementId: multiEmplacements ? emplacement : null, clientNom: client, remise,
      });
      setVente({ ...r, recu: mode === "especes" ? recu : null });
      void produits.recharger();
      void stocks.recharger();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setOccupe(false);
    }
  }

  async function ticket(largeur: LargeurTicket) {
    if (!vente || !parametres) return;
    try { localStorage.setItem(CLE_LARGEUR, String(largeur)); } catch { /* stockage indisponible */ }
    try {
      await imprimerTicket(vente.id, parametres, {
        largeur, recu: vente.recu, boutique: multiEmplacements ? nomEmplacement(emplacements, emplacement) : null,
      });
    } catch (e) {
      setErreur((e as Error).message);
    }
  }

  // Raccourci clavier : F2 pour encaisser
  useEffect(() => {
    const touche = (e: KeyboardEvent) => { if (e.key === "F2" && !vente) { e.preventDefault(); void encaisser(); } };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  });

  return (
    <>
      <EnTetePage titre="Vendre" description="Vente au comptoir : la facture est validée, le stock déduit et le paiement encaissé en une fois."
        action={multiEmplacements ? <ChoixEmplacement libelle="" valeur={emplacement} onChange={changerEmplacement} className="min-w-48" /> : undefined} />

      <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
        <section className="min-w-0">
          <form onSubmit={valider} className="mb-4 flex gap-2">
            <label className="relative flex-1">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted"><Icone nom="chercher" taille={17} /></span>
              <input ref={champRecherche} autoFocus type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)}
                placeholder="Rechercher ou scanner un code-barres…" aria-label="Rechercher ou scanner un produit"
                className="h-11 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary/15" />
            </label>
            <Bouton variante="secondaire" icone="plus" onClick={() => setLibre(true)}>Article libre</Bouton>
          </form>
          {produits.erreur && <Alerte>{produits.erreur}</Alerte>}
          {!produits.chargement && liste.length === 0 ? (
            <Vide icone="produits" titre={recherche ? "Aucun produit trouvé" : "Aucun produit"}
              texte={recherche ? "Essayez un autre nom, ou ajoutez un article libre." : "Ajoutez vos produits pour les vendre ici."}
              action={recherche ? undefined : <LienBouton href="/produits" icone="plus">Ajouter des produits</LienBouton>} />
          ) : (
            /* Petits écrans : bandeau sur deux rangées défilant de côté, pour garder le panier visible juste dessous */
            <div className="-mx-1 grid auto-cols-[10.5rem] grid-flow-col grid-rows-2 gap-3 overflow-x-auto px-1 pb-2 lg:mx-0 lg:auto-cols-auto lg:grid-flow-row lg:grid-cols-3 lg:grid-rows-none lg:overflow-visible lg:px-0 lg:pb-0 xl:grid-cols-4">
              {liste.slice(0, 120).map((p) => {
                const q = quantiteDispo(p);
                const auPanier = dansPanier.get(p.id) ?? 0;
                return (
                  <button key={p.id} type="button" onClick={() => ajouter(p)} aria-pressed={auPanier > 0}
                    aria-label={auPanier ? `Ajouter ${p.nom}, ${formaterQuantite(auPanier)} dans le panier` : `Ajouter ${p.nom}`}
                    className={`relative flex flex-col rounded-2xl border p-3 text-left shadow-carte transition-colors active:scale-[0.98] ${auPanier > 0
                      ? "border-primary bg-primary-soft ring-1 ring-primary" : "border-border bg-surface hover:border-primary/50"}`}>
                    {auPanier > 0 && (
                      <span className="chiffre absolute right-2 top-2 z-10 min-w-7 rounded-full bg-primary px-2 py-0.5 text-center text-xs font-semibold text-on-primary shadow-carte">
                        ×{formaterQuantite(auPanier)}
                      </span>
                    )}
                    {p.image_url
                      ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.image_url} alt="" className="mb-2 hidden aspect-[4/3] w-full rounded-xl object-cover lg:block" />
                      : <span className="mb-2 hidden aspect-[4/3] w-full items-center justify-center rounded-xl bg-surface-retrait text-muted lg:flex"><Icone nom="produits" taille={28} /></span>}
                    <span className={`line-clamp-2 text-sm font-medium ${auPanier > 0 ? "pr-9 lg:pr-0" : ""}`}>{p.nom}</span>
                    <span className="chiffre montant mt-1 font-semibold text-primary">{m(p.prix_vente)}</span>
                    <span className={`text-xs ${q <= 0 ? "text-danger" : "text-muted"}`}>Stock : {formaterQuantite(q)} {p.unite}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <aside className="lg:sticky lg:top-6 lg:self-start">
          <Carte titre={`Panier${totaux.articles ? ` · ${formaterQuantite(totaux.articles)} article${totaux.articles > 1 ? "s" : ""}` : ""}`}
            action={panier.length ? <button type="button" onClick={() => setPanier([])} className="text-sm text-muted hover:text-danger">Vider</button> : undefined}>
            {panier.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">Touchez un produit ou scannez son code-barres.</p>
            ) : (
              <ul ref={lignesPanier} className="-mx-1 mb-4 max-h-[40vh] divide-y divide-border overflow-y-auto">
                {panier.map((l, i) => {
                  const manque = l.produit_id ? manques.get(l.produit_id) : undefined;
                  return (
                  <li key={`${l.produit_id ?? l.designation}-${i}`} data-produit={l.produit_id ?? undefined}
                    className={`flex items-center gap-2 rounded-lg px-1 py-2.5 transition-colors duration-500 ${l.produit_id && l.produit_id === misEnAvant?.produitId
                      ? "bg-primary-soft ring-2 ring-inset ring-primary" : manque ? "bg-danger-soft" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{l.designation}</p>
                      <p className="text-xs text-muted">{m(l.prix_unitaire)}{l.unite ? ` / ${l.unite}` : ""}</p>
                      {manque && (
                        <p className="text-xs font-semibold text-danger">
                          Stock insuffisant : {formaterQuantite(manque.dispo)} {manque.unite} disponible{manque.dispo > 1 ? "s" : ""}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <BoutonQuantite libelle="Retirer un" onClick={() => setPanier((pa) => changerQuantite(pa, i, -1))}>−</BoutonQuantite>
                      <input aria-label={`Quantité de ${l.designation}`} inputMode="decimal" defaultValue={formaterQuantite(l.quantite)}
                        key={l.quantite} onFocus={(e) => e.target.select()}
                        onBlur={(e) => { const q = lireQuantite(e.target.value); if (q !== null) setPanier((pa) => fixerQuantite(pa, i, q)); }}
                        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                        className="h-8 w-14 rounded-lg border border-border bg-surface text-center text-sm outline-none focus:border-primary" />
                      <BoutonQuantite libelle="Ajouter un" onClick={() => setPanier((pa) => changerQuantite(pa, i, 1))}>+</BoutonQuantite>
                    </div>
                    <span className="chiffre montant w-24 text-right text-sm font-medium">{m(Math.round(l.prix_unitaire * l.quantite))}</span>
                  </li>
                  );
                })}
              </ul>
            )}

            {panier.length > 0 && (avecRemise ? (
              <div className="mb-3">
                <ChampRemise key={cleRecu} valeur={remise} symbole={parametres?.symbole_devise} maximum={totaux.sous_total}
                  onChange={(r) => { setRemise(r); setErreur(null); }} />
              </div>
            ) : (
              <button type="button" onClick={() => { setAvecRemise(true); setRemise({ remise_type: "pourcentage", remise_valeur: 0 }); }}
                className="mb-3 text-sm font-medium text-primary hover:underline">
                Ajouter une remise
              </button>
            ))}
            {(totaux.montant_taxe !== 0 || totaux.montant_remise !== 0) && (
              <div className="mb-1 space-y-1 text-sm text-muted">
                <p className="flex justify-between"><span>Sous-total</span><span className="chiffre">{m(totaux.sous_total)}</span></p>
                {totaux.montant_remise !== 0 && (
                  <p className="flex justify-between"><span>{libelleRemise(remise)}</span><span className="chiffre">- {m(totaux.montant_remise)}</span></p>
                )}
                {totaux.montant_taxe !== 0 && (
                  <p className="flex justify-between"><span>{parametres?.taxe_nom || "Taxe"} {Number(parametres?.taxe_taux)} %</span><span className="chiffre">{m(totaux.montant_taxe)}</span></p>
                )}
              </div>
            )}
            <p className="mb-4 flex items-baseline justify-between text-lg font-semibold">
              <span>Total</span><span className="chiffre montant text-2xl">{m(totaux.total)}</span>
            </p>

            <div className="space-y-4">
              <Segments libelle="Mode de paiement" valeur={mode} onChange={(v) => { setMode(v); setErreur(null); }}
                options={MODES_CAISSE.map((v) => ({ valeur: v, libelle: libelleModeCaisse(v) }))} />
              {mode === "especes" && (
                <div>
                  <ChampMontant key={cleRecu} libelle="Montant reçu" symbole={parametres?.symbole_devise} valeur={recu} onChange={setRecu}
                    aide="Laisser vide si le client paie le montant exact." />
                  {totaux.total > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {montantsRapides(totaux.total).map((v) => (
                        <button key={v} type="button" onClick={() => { setRecu(v); setCleRecu((k) => k + 1); }}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${recu === v ? "border-primary bg-primary-soft text-primary" : "border-border hover:border-primary/40"}`}>
                          {formaterMontant(v, null)}
                        </button>
                      ))}
                    </div>
                  )}
                  {rendu > 0 && <p className="mt-3 flex justify-between rounded-xl bg-primary-soft px-3 py-2 font-semibold text-primary">
                    <span>À rendre</span><span className="chiffre montant">{m(rendu)}</span></p>}
                </div>
              )}
              <ChoixCompte mode={mode} valeur={compte} onChange={setCompte} libelle="Compte encaissé" />
              <Champ libelle={mode === "credit" ? "Client (recommandé pour un crédit)" : "Client (facultatif)"} value={client}
                onChange={(e) => setClient(e.target.value)} placeholder="Client de passage" />
              {erreur && <Alerte>{erreur}</Alerte>}
              <Bouton className="h-12 w-full text-base" icone="caisse" chargement={occupe} disabled={!panier.length} onClick={() => void encaisser()}>
                {mode === "credit" ? `Valider à crédit · ${m(totaux.total)}` : `Encaisser ${m(encaisse)}`}
              </Bouton>
              <p className="text-center text-xs text-muted">Raccourci : F2</p>
            </div>
          </Carte>
        </aside>
      </div>

      <ArticleLibre ouverte={libre} onFermer={() => setLibre(false)} symbole={parametres?.symbole_devise}
        onAjouter={(l) => { setPanier((pa) => ajouterAuPanier(pa, l)); setLibre(false); }} />

      <Modale ouverte={!!vente} titre="Vente enregistrée" onFermer={reinitialiser}>
        {vente && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-surface-retrait p-4 text-center">
              <p className="text-sm text-muted">Facture {vente.numero}</p>
              <p className="chiffre montant mt-1 text-3xl font-semibold">{m(vente.total)}</p>
              {vente.recu !== null && vente.recu > vente.total && (
                <p className="mt-2 font-semibold text-primary">Rendre {m(vente.recu - vente.total)}</p>
              )}
              {vente.encaisse < vente.total && (
                <p className="mt-2 text-sm text-danger">Reste à payer : {m(vente.total - vente.encaisse)}</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {([58, 80] as const).map((l) => (
                <Bouton key={l} variante={lireLargeur() === l ? "primaire" : "secondaire"} icone="imprimer" onClick={() => void ticket(l)}>
                  Ticket {l} mm
                </Bouton>
              ))}
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <Link href={`/ventes/document?id=${vente.id}`} className="text-sm font-medium text-primary hover:underline">Voir la facture</Link>
              <Bouton onClick={reinitialiser} icone="plus">Nouvelle vente</Bouton>
            </div>
          </div>
        )}
      </Modale>
    </>
  );
}

function BoutonQuantite({ libelle, onClick, children }: { libelle: string; onClick: () => void; children: string }) {
  return (
    <button type="button" aria-label={libelle} onClick={onClick}
      className="flex size-8 items-center justify-center rounded-lg border border-border text-base font-semibold hover:border-primary/50">
      {children}
    </button>
  );
}

/** Article hors catalogue : désignation, prix, quantité. */
function ArticleLibre({ ouverte, onFermer, onAjouter, symbole }: {
  ouverte: boolean; onFermer: () => void; onAjouter: (l: LignePanier) => void; symbole?: string;
}) {
  const [designation, setDesignation] = useState("");
  const [prix, setPrix] = useState<number | null>(null);
  const [quantite, setQuantite] = useState("1");
  function ajouter(e: FormEvent) {
    e.preventDefault();
    const q = lireQuantite(quantite);
    if (!designation.trim() || prix === null || !q) return;
    onAjouter({ produit_id: null, designation: designation.trim(), unite: null, prix_unitaire: prix, quantite: q, taxable: true });
    setDesignation("");
    setPrix(null);
    setQuantite("1");
  }
  return (
    <Modale ouverte={ouverte} titre="Article libre" onFermer={onFermer}>
      <form onSubmit={ajouter} className="space-y-4">
        <Champ libelle="Désignation" required autoFocus value={designation} onChange={(e) => setDesignation(e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <ChampMontant key={String(ouverte)} libelle="Prix" symbole={symbole} valeur={prix} onChange={setPrix} requis />
          <Champ libelle="Quantité" inputMode="decimal" required value={quantite} onChange={(e) => setQuantite(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2">
          <Bouton variante="secondaire" onClick={onFermer}>Annuler</Bouton>
          <Bouton type="submit" icone="plus">Ajouter au panier</Bouton>
        </div>
      </form>
    </Modale>
  );
}
