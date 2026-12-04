"use client";

import {
  cloturerCaisse, creerCompte, formaterMontant, LIBELLES_ORIGINE_TRESORERIE, LIBELLES_TYPE_COMPTE, libellePeriode,
  listerComptes, modifierCompte, mouvementsTresorerie, operationTresorerie, periodeParDefaut, soldesTresorerie,
  supprimerCompte, transfertTresorerie, type CompteTresorerie, type MouvementTresorerie, type Periode, type TypeCompte,
} from "@factureplus/core";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";

import { ChoixEmplacement } from "@/components/emplacements";
import { FiltresPeriode } from "@/components/filtres-periode";
import {
  Alerte, Badge, Bouton, Carte, Case, Champ, ChampMontant, EnTetePage, Indicateur, Info, Liste, Modale, Segments, Tableau, Vide,
} from "@/components/ui";
import { useDonnees, useEquipe } from "@/lib/espace";
import { supabase } from "@/lib/supabase";

const aujourdhui = () => new Date().toISOString().slice(0, 10);
const TYPES = Object.keys(LIBELLES_TYPE_COMPTE) as TypeCompte[];

type Action = "operation" | "transfert" | "cloture" | "nouveau-compte" | CompteTresorerie;

export default function Tresorerie() {
  const { equipeId, parametres, multiEmplacements } = useEquipe();
  const m = (v: number) => formaterMontant(v, parametres?.symbole_devise);
  const [periode, setPeriode] = useState<Periode>(() => periodeParDefaut());
  const [compteFiltre, setCompteFiltre] = useState<string>("");
  const [action, setAction] = useState<Action | null>(null);

  const comptes = useDonnees(async () => {
    const [liste, soldes] = await Promise.all([listerComptes(supabase, equipeId), soldesTresorerie(supabase, equipeId)]);
    return liste.map((c) => ({ ...c, solde: soldes.get(c.id) ?? 0 }));
  }, [equipeId]);
  const mouvements = useDonnees(
    () => mouvementsTresorerie(supabase, equipeId, { compteId: compteFiltre || null, du: periode.debut, au: periode.fin }),
    [equipeId, compteFiltre, periode.debut, periode.fin],
  );
  const liste = comptes.donnees ?? [];
  const actifs = liste.filter((c) => c.actif);
  const nomCompte = (id: string) => liste.find((c) => c.id === id)?.nom ?? "";
  const total = actifs.reduce((s, c) => s + c.solde, 0);
  const entrees = (mouvements.donnees ?? []).filter((x) => x.montant > 0).reduce((s, x) => s + x.montant, 0);
  const sorties = (mouvements.donnees ?? []).filter((x) => x.montant < 0).reduce((s, x) => s - x.montant, 0);

  async function terminer() {
    setAction(null);
    await Promise.all([comptes.recharger(), mouvements.recharger()]);
  }

  return (
    <>
      <EnTetePage titre="Trésorerie" description="Caisse, Wave, Orange Money, banque : l'argent disponible, compte par compte."
        action={<>
          <Bouton variante="secondaire" icone="plus" onClick={() => setAction("operation")} disabled={!actifs.length}>Apport / retrait</Bouton>
          <Bouton variante="secondaire" icone="transfert" onClick={() => setAction("transfert")} disabled={actifs.length < 2}>Transfert</Bouton>
          <Bouton icone="tresorerie" onClick={() => setAction("cloture")} disabled={!actifs.length}>Clôturer la caisse</Bouton>
        </>} />

      {comptes.erreur && <Alerte>{comptes.erreur}</Alerte>}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Indicateur libelle="Disponible (tous les comptes)" valeur={m(total)} ton={total < 0 ? "danger" : undefined} />
        {actifs.map((c) => (
          <button key={c.id} type="button" onClick={() => setCompteFiltre(compteFiltre === c.id ? "" : c.id)}
            className={`rounded-2xl border bg-surface p-4 text-left shadow-carte transition-colors sm:p-5 ${
              compteFiltre === c.id ? "border-primary" : "border-border hover:border-primary/40"}`}>
            <p className="flex items-center justify-between gap-2 text-sm text-muted">
              <span className="truncate">{c.nom}</span>
              {c.nom !== LIBELLES_TYPE_COMPTE[c.type] && <span className="shrink-0 text-xs">{LIBELLES_TYPE_COMPTE[c.type]}</span>}
            </p>
            <p className={`chiffre montant mt-1.5 text-xl font-semibold ${c.solde < 0 ? "text-danger" : ""}`}>{m(c.solde)}</p>
          </button>
        ))}
      </div>

      <FiltresPeriode periode={periode} onChange={setPeriode} className="mb-3" />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Liste libelle="Compte" value={compteFiltre} onChange={(e) => setCompteFiltre(e.target.value)}>
          <option value="">Tous les comptes</option>
          {liste.map((c) => <option key={c.id} value={c.id}>{c.nom}{c.actif ? "" : " (désactivé)"}</option>)}
        </Liste>
        <p className="pb-2 text-sm text-muted">
          {libellePeriode(periode)} : <span className="font-medium text-primary">+{m(entrees)}</span> · <span className="font-medium text-danger">−{m(sorties)}</span>
        </p>
      </div>

      {mouvements.erreur && <Alerte>{mouvements.erreur}</Alerte>}
      <Carte sansMarge className="mb-6">
        <Tableau entetes={[{ libelle: "Date" }, { libelle: "Opération" }, { libelle: "Compte" }, { libelle: "Montant", droite: true }]}
          vide={!mouvements.chargement && mouvements.donnees?.length === 0 ? (
            <Vide icone="tresorerie" titre="Aucun mouvement" texte="Encaissements, dépenses, achats payés et opérations de caisse apparaissent ici." />
          ) : undefined}>
          {(mouvements.donnees ?? []).map((x, i) => (
            <tr key={`${x.origine}-${x.operation_id ?? x.document_id ?? x.achat_id ?? x.depense_id}-${i}`}>
              <td className="whitespace-nowrap px-4 py-3 text-muted">{new Date(`${x.date}T00:00:00`).toLocaleDateString("fr-FR")}</td>
              <td className="px-4 py-3">
                <LienMouvement m={x}>
                  <span className="font-medium">{x.libelle || LIBELLES_ORIGINE_TRESORERIE[x.origine]}</span>
                </LienMouvement>
                <span className="block text-xs text-muted">{LIBELLES_ORIGINE_TRESORERIE[x.origine]}{x.reference ? ` · ${x.reference}` : ""}</span>
              </td>
              <td className="px-4 py-3 text-muted">{nomCompte(x.compte_id)}</td>
              <td className={`montant whitespace-nowrap px-4 py-3 text-right font-medium ${x.montant < 0 ? "text-danger" : "text-primary"}`}>
                {x.montant > 0 ? "+" : ""}{m(x.montant)}
              </td>
            </tr>
          ))}
        </Tableau>
      </Carte>

      <Carte titre="Comptes" action={<Bouton variante="secondaire" icone="plus" onClick={() => setAction("nouveau-compte")}>Nouveau compte</Bouton>}>
        <div className="divide-y divide-border">
          {liste.map((c) => (
            <button key={c.id} type="button" onClick={() => setAction(c)}
              className="flex w-full items-center justify-between gap-4 py-3 text-left text-sm hover:text-primary">
              <span>
                <span className="font-medium">{c.nom}</span>
                <span className="ml-2 text-muted">{LIBELLES_TYPE_COMPTE[c.type]}</span>
                {!c.actif && <span className="ml-2"><Badge>Désactivé</Badge></span>}
              </span>
              <span className="montant">{m(c.solde)}</span>
            </button>
          ))}
        </div>
      </Carte>

      <Modale ouverte={action === "operation"} titre="Apport ou retrait" onFermer={() => setAction(null)}>
        <FormOperation comptes={actifs} symbole={parametres?.symbole_devise} compteInitial={compteFiltre} onFin={terminer} />
      </Modale>
      <Modale ouverte={action === "transfert"} titre="Transfert entre comptes" onFermer={() => setAction(null)}>
        <FormTransfert comptes={actifs} symbole={parametres?.symbole_devise} onFin={terminer} />
      </Modale>
      <Modale ouverte={action === "cloture"} titre="Clôture de caisse" onFermer={() => void terminer()}>
        <FormCloture comptes={actifs} m={m} symbole={parametres?.symbole_devise} compteInitial={compteFiltre} onFin={terminer} />
      </Modale>
      <Modale ouverte={!!action && (action === "nouveau-compte" || typeof action === "object")}
        titre={typeof action === "object" && action ? "Modifier le compte" : "Nouveau compte"} onFermer={() => setAction(null)}>
        {action && (action === "nouveau-compte" || typeof action === "object") && (
          <FormCompte key={typeof action === "object" ? action.id : "nouveau"} compte={typeof action === "object" ? action : null}
            equipeId={equipeId} symbole={parametres?.symbole_devise} multiEmplacements={multiEmplacements} onFin={terminer} />
        )}
      </Modale>
    </>
  );
}

/** Lien vers la pièce d'origine (facture, achat, dépense) */
function LienMouvement({ m: x, children }: { m: MouvementTresorerie; children: ReactNode }) {
  const href = x.document_id ? `/ventes/document?id=${x.document_id}` : x.achat_id ? `/achats/document?id=${x.achat_id}`
    : x.depense_id ? "/depenses" : null;
  return href ? <Link href={href} className="hover:text-primary hover:underline">{children}</Link> : <>{children}</>;
}

function useEnvoi(onFin: () => Promise<void>) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(false);
  async function envoyer(e: FormEvent<HTMLFormElement>, action: () => Promise<unknown>) {
    e.preventDefault();
    setErreur(null);
    setChargement(true);
    try {
      await action();
      await onFin();
    } catch (err) {
      setErreur((err as Error).message);
    } finally {
      setChargement(false);
    }
  }
  return { erreur, setErreur, chargement, envoyer };
}

function ChoixDuCompte({ comptes, libelle = "Compte", ...props }: {
  comptes: CompteTresorerie[]; libelle?: string; value: string; onChange: (id: string) => void;
}) {
  return (
    <Liste libelle={libelle} value={props.value} onChange={(e) => props.onChange(e.target.value)} required>
      {comptes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
    </Liste>
  );
}

function FormOperation({ comptes, symbole, compteInitial, onFin }: {
  comptes: CompteTresorerie[]; symbole?: string; compteInitial: string; onFin: () => Promise<void>;
}) {
  const [type, setType] = useState<"apport" | "retrait">("apport");
  const [compte, setCompte] = useState(comptes.some((c) => c.id === compteInitial) ? compteInitial : comptes[0]?.id ?? "");
  const [montant, setMontant] = useState<number | null>(null);
  const [libelle, setLibelle] = useState("");
  const [date, setDate] = useState(aujourdhui());
  const { erreur, chargement, envoyer, setErreur } = useEnvoi(onFin);
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => {
      if (!montant || montant <= 0) { e.preventDefault(); return setErreur("Indiquez un montant."); }
      void envoyer(e, () => operationTresorerie(supabase, compte, type, montant, libelle, date));
    }}>
      {erreur && <Alerte>{erreur}</Alerte>}
      <Segments libelle="Type" valeur={type} onChange={setType}
        options={[{ valeur: "apport", libelle: "Apport (entrée)" }, { valeur: "retrait", libelle: "Retrait (sortie)" }]} />
      <ChoixDuCompte comptes={comptes} value={compte} onChange={setCompte} />
      <ChampMontant libelle="Montant" symbole={symbole} valeur={montant} onChange={setMontant} requis />
      <Champ libelle="Libellé" value={libelle} onChange={(e) => setLibelle(e.target.value)}
        placeholder={type === "apport" ? "Ex. fonds de caisse, apport du gérant" : "Ex. retrait du gérant, dépôt en banque"} />
      <Champ libelle="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      <Bouton type="submit" chargement={chargement}>Enregistrer</Bouton>
    </form>
  );
}

function FormTransfert({ comptes, symbole, onFin }: { comptes: CompteTresorerie[]; symbole?: string; onFin: () => Promise<void> }) {
  const [source, setSource] = useState(comptes[0]?.id ?? "");
  const [destination, setDestination] = useState(comptes[1]?.id ?? "");
  const [montant, setMontant] = useState<number | null>(null);
  const [libelle, setLibelle] = useState("");
  const [date, setDate] = useState(aujourdhui());
  const { erreur, chargement, envoyer, setErreur } = useEnvoi(onFin);
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => {
      if (!montant || montant <= 0) { e.preventDefault(); return setErreur("Indiquez un montant."); }
      if (source === destination) { e.preventDefault(); return setErreur("Choisissez deux comptes différents."); }
      void envoyer(e, () => transfertTresorerie(supabase, source, destination, montant, libelle, date));
    }}>
      {erreur && <Alerte>{erreur}</Alerte>}
      <div className="grid gap-4 sm:grid-cols-2">
        <ChoixDuCompte comptes={comptes} libelle="De" value={source} onChange={setSource} />
        <ChoixDuCompte comptes={comptes} libelle="Vers" value={destination} onChange={setDestination} />
      </div>
      <ChampMontant libelle="Montant" symbole={symbole} valeur={montant} onChange={setMontant} requis />
      <Champ libelle="Libellé" value={libelle} onChange={(e) => setLibelle(e.target.value)} placeholder="Ex. dépôt des espèces en banque" />
      <Champ libelle="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      <Bouton type="submit" chargement={chargement}>Transférer</Bouton>
    </form>
  );
}

function FormCloture({ comptes, m, symbole, compteInitial, onFin }: {
  comptes: (CompteTresorerie & { solde: number })[]; m: (v: number) => string; symbole?: string; compteInitial: string;
  onFin: () => Promise<void>;
}) {
  const caisses = comptes.filter((c) => c.type === "especes");
  const choix = caisses.length ? caisses : comptes;
  const [compte, setCompte] = useState(choix.some((c) => c.id === compteInitial) ? compteInitial : choix[0]?.id ?? "");
  const [compte_, setCompte_] = useState<number | null>(null);
  const [libelle, setLibelle] = useState("");
  const [ecart, setEcart] = useState<number | null>(null);
  const attendu = comptes.find((c) => c.id === compte)?.solde ?? 0;
  const { erreur, chargement, envoyer } = useEnvoi(async () => undefined);
  if (ecart !== null) {
    return (
      <div className="flex flex-col gap-4">
        <Alerte type={ecart === 0 ? "succes" : "attention"}>
          {ecart === 0 ? "Caisse juste : aucun écart." : `Écart de ${ecart > 0 ? "+" : ""}${m(ecart)} ${ecart > 0 ? "(excédent)" : "(manquant)"}. Le solde est maintenant le montant compté.`}
        </Alerte>
        <Bouton onClick={() => void onFin()}>Fermer</Bouton>
      </div>
    );
  }
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => {
      void envoyer(e, async () => setEcart(await cloturerCaisse(supabase, compte, compte_ ?? 0, libelle)));
    }}>
      {erreur && <Alerte>{erreur}</Alerte>}
      <p className="text-sm text-muted">Comptez l&apos;argent présent : le montant compté devient le solde du compte et l&apos;écart est enregistré.</p>
      <ChoixDuCompte comptes={choix} value={compte} onChange={setCompte} />
      <Info libelle="Solde attendu" valeur={m(attendu)} fort />
      <ChampMontant libelle="Montant compté" symbole={symbole} valeur={compte_} onChange={setCompte_} requis />
      {compte_ !== null && <Info libelle="Écart" valeur={`${compte_ - attendu > 0 ? "+" : ""}${m(compte_ - attendu)}`} />}
      <Champ libelle="Note" value={libelle} onChange={(e) => setLibelle(e.target.value)} placeholder="Ex. clôture du soir" />
      <Bouton type="submit" chargement={chargement} disabled={compte_ === null}>Clôturer</Bouton>
    </form>
  );
}

function FormCompte({ compte: c, equipeId, symbole, multiEmplacements, onFin }: {
  compte: CompteTresorerie | null; equipeId: string; symbole?: string; multiEmplacements: boolean; onFin: () => Promise<void>;
}) {
  const [nom, setNom] = useState(c?.nom ?? "");
  const [type, setType] = useState<TypeCompte>(c?.type ?? "especes");
  const [soldeInitial, setSoldeInitial] = useState<number | null>(c?.solde_initial ?? null);
  const [emplacement, setEmplacement] = useState<string | null>(c?.emplacement_id ?? null);
  const [actif, setActif] = useState(c?.actif ?? true);
  const { erreur, setErreur, chargement, envoyer } = useEnvoi(onFin);

  async function effacer() {
    if (!c || !window.confirm(`Supprimer le compte « ${c.nom} » ?`)) return;
    try {
      await supprimerCompte(supabase, c.id);
      await onFin();
    } catch {
      setErreur("Ce compte a déjà des mouvements : désactivez-le plutôt.");
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => void envoyer(e, async () => {
      const saisie = { nom, type, solde_initial: soldeInitial ?? 0, emplacement_id: emplacement };
      if (c) await modifierCompte(supabase, c.id, { ...saisie, actif });
      else await creerCompte(supabase, equipeId, saisie);
    })}>
      {erreur && <Alerte>{erreur}</Alerte>}
      <Champ libelle="Nom" value={nom} onChange={(e) => setNom(e.target.value)} required autoFocus placeholder="Ex. Caisse boutique, Wave pro" />
      <Liste libelle="Type" value={type} onChange={(e) => setType(e.target.value as TypeCompte)}>
        {TYPES.map((t) => <option key={t} value={t}>{LIBELLES_TYPE_COMPTE[t]}</option>)}
      </Liste>
      <ChampMontant libelle="Solde initial" symbole={symbole} valeur={soldeInitial} onChange={setSoldeInitial}
        aide="Argent présent avant de commencer le suivi" />
      {multiEmplacements && <ChoixEmplacement libelle="Emplacement (facultatif)" valeur={emplacement} onChange={setEmplacement} />}
      {c && <Case libelle="Compte actif" aide="Un compte désactivé n'est plus proposé" checked={actif} onChange={(e) => setActif(e.target.checked)} />}
      <div className="flex flex-wrap justify-between gap-2">
        {c ? <Bouton variante="danger" onClick={() => void effacer()}>Supprimer</Bouton> : <span />}
        <Bouton type="submit" chargement={chargement}>Enregistrer</Bouton>
      </div>
    </form>
  );
}
