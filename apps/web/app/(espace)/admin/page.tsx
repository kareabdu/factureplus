"use client";

import {
  annoncerVersion, apercuAnnonceVersion, csvUtilisateurs, listerAnnoncesVersion, texteAnnonceVersion, definirAbonnement, finProposee, formaterMontant, FORMULES, LIBELLES_ETATS_ACCES, LIBELLES_MOYENS_ABONNEMENT,
  LIBELLES_STATUTS_PAIEMENT, listerComptesSupprimes, listerPaiementsPlateforme, listerUtilisateursPlateforme, ORDRE_FORMULES,
  PLANS_ABONNEMENT, prolongerEssai, restaurerCompte, statistiquesPlateforme, TONS_ETATS_ACCES, type CompteSupprime, type EtatAcces,
  type FormuleAbonnement, type PlanAbonnement, type UtilisateurPlateforme,
} from "@factureplus/core";
import { useDeferredValue, useState } from "react";

import {
  Alerte, Badge, Bouton, Carte, Case, Champ, Chargement, EnTetePage, Indicateur, Info, Liste, Modale, Recherche, Segments, Tableau, Vide, Zone,
} from "@/components/ui";
import { useDonnees, useEquipe } from "@/lib/espace";
import { supabase } from "@/lib/supabase";

const date = (iso: string | null) => (iso ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString("fr-FR") : "—");

export default function Administration() {
  const { estAdmin } = useEquipe();
  const [vue, setVue] = useState<"utilisateurs" | "paiements" | "supprimes">("utilisateurs");
  const [filtre, setFiltre] = useState<EtatAcces | "">("");
  const [recherche, setRecherche] = useState("");
  const r = useDeferredValue(recherche);
  const [choisi, setChoisi] = useState<UtilisateurPlateforme | null>(null);
  const [supprime, setSupprime] = useState<CompteSupprime | null>(null);
  const [annonce, setAnnonce] = useState(false);
  const { donnees, erreur, recharger } = useDonnees(
    () => (estAdmin
      ? Promise.all([statistiquesPlateforme(supabase), listerUtilisateursPlateforme(supabase, r), listerPaiementsPlateforme(supabase),
        listerComptesSupprimes(supabase, r)])
      : Promise.resolve(null)),
    [estAdmin, r],
  );

  if (!estAdmin) return <Vide icone="admin" titre="Réservé aux administrateurs de FacturePlus" />;
  if (!donnees && !erreur) return <Chargement />;
  const [stats, utilisateurs, paiements, supprimes] = donnees ?? [null, [], [], []];
  const liste = filtre ? utilisateurs.filter((u) => u.etat === filtre) : utilisateurs;

  function exporter() {
    const lien = document.createElement("a");
    lien.href = URL.createObjectURL(new Blob([`﻿${csvUtilisateurs(liste)}`], { type: "text/csv;charset=utf-8" }));
    lien.download = `utilisateurs-factureplus-${new Date().toISOString().slice(0, 10)}.csv`;
    lien.click();
    URL.revokeObjectURL(lien.href);
  }

  return (
    <>
      <EnTetePage titre="Administration" description="Comptes, abonnements et paiements de la plateforme FacturePlus."
        action={
          <div className="flex flex-wrap gap-2">
            <Bouton variante="secondaire" onClick={() => setAnnonce(true)}>Annoncer une version</Bouton>
            <Bouton variante="secondaire" icone="telecharger" onClick={exporter} disabled={!liste.length}>Exporter les comptes</Bouton>
          </div>
        } />
      {erreur && <div className="mb-4"><Alerte>{erreur}</Alerte></div>}

      {stats && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Indicateur libelle="Comptes" valeur={stats.utilisateurs} detail={`+${stats.nouveaux_7_jours} ces 7 derniers jours`} />
          <Indicateur libelle="Abonnés" valeur={stats.abonnes} detail={`${stats.en_essai} en essai · ${stats.expires} expirés`} ton="succes" />
          <Indicateur libelle="Revenus du mois" valeur={formaterMontant(stats.revenus_mois)} />
          <Indicateur libelle="Revenus totaux" valeur={formaterMontant(stats.revenus_total)}
            detail={stats.paiements_en_attente ? `${stats.paiements_en_attente} paiement(s) en attente` : undefined} />
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segments libelle="Vue" valeur={vue} onChange={setVue}
          options={[{ valeur: "utilisateurs", libelle: "Utilisateurs" }, { valeur: "paiements", libelle: "Paiements" },
            { valeur: "supprimes", libelle: "Comptes supprimés" }]} />
        {vue === "utilisateurs" && (
          <>
            <Liste value={filtre} onChange={(e) => setFiltre(e.target.value as EtatAcces | "")} className="w-40">
              <option value="">Tous les états</option>
              {(["essai", "actif", "expire", "admin"] as const).map((e) => <option key={e} value={e}>{LIBELLES_ETATS_ACCES[e]}</option>)}
            </Liste>
            <Recherche valeur={recherche} onChange={setRecherche} placeholder="E-mail, nom, entreprise…" className="min-w-56 flex-1" />
          </>
        )}
        {vue === "supprimes" && (
          <Recherche valeur={recherche} onChange={setRecherche} placeholder="E-mail ou nom…" className="min-w-56 flex-1" />
        )}
      </div>

      {vue === "utilisateurs" ? (
        <Carte sansMarge>
          <Tableau entetes={[{ libelle: "Compte" }, { libelle: "Entreprise" }, { libelle: "Inscription" }, { libelle: "État" }, { libelle: "Fin d'accès" }, { libelle: "Documents", droite: true }]}
            vide={liste.length === 0 ? <Vide icone="compte" titre="Aucun compte" /> : undefined}>
            {liste.map((u) => (
              <tr key={u.id} onClick={() => setChoisi(u)} className="cursor-pointer hover:bg-surface-retrait">
                <td className="px-4 py-3">
                  <span className="font-medium">{u.nom_complet || u.email}</span>
                  {u.nom_complet && <span className="block text-xs text-muted">{u.email}</span>}
                </td>
                <td className="px-4 py-3 text-muted">{u.entreprise}</td>
                <td className="px-4 py-3 text-muted">{date(u.created_at)}</td>
                <td className="px-4 py-3"><Badge ton={TONS_ETATS_ACCES[u.etat]}>{LIBELLES_ETATS_ACCES[u.etat]}</Badge></td>
                <td className="px-4 py-3 text-muted">{u.etat === "actif" ? date(u.abonnement_fin) : u.etat === "admin" ? "—" : date(u.essai_fin)}</td>
                <td className="px-4 py-3 text-right">{u.documents}</td>
              </tr>
            ))}
          </Tableau>
        </Carte>
      ) : vue === "supprimes" ? (
        <>
          <p className="mb-3 text-sm text-muted">
            Boutiques des comptes supprimés, gardées 30 jours puis effacées définitivement. Pour restaurer, le commerçant
            doit d&apos;abord recréer un compte.
          </p>
          <Carte sansMarge>
            <Tableau entetes={[{ libelle: "Compte" }, { libelle: "Boutique" }, { libelle: "Supprimé le" }, { libelle: "Effacé le" }, { libelle: "Contenu" }, { libelle: "État" }]}
              vide={supprimes.length === 0 ? <Vide icone="compte" titre="Aucun compte supprimé ces 30 derniers jours" /> : undefined}>
              {supprimes.map((c) => (
                <tr key={c.id} onClick={() => setSupprime(c)} className="cursor-pointer hover:bg-surface-retrait">
                  <td className="px-4 py-3">
                    <span className="font-medium">{c.nom_complet || c.email}</span>
                    {c.nom_complet && <span className="block text-xs text-muted">{c.email}</span>}
                  </td>
                  <td className="px-4 py-3 text-muted">{c.boutiques ?? "Aucune boutique"}</td>
                  <td className="px-4 py-3 text-muted">{date(c.supprime_le)}</td>
                  <td className="px-4 py-3 text-muted">{date(c.expire_le)}</td>
                  <td className="px-4 py-3 text-muted">{c.produits} produits · {c.documents} documents</td>
                  <td className="px-4 py-3">
                    {c.restaure_le ? <Badge ton="succes">Restauré</Badge> : <Badge ton="attention">À restaurer</Badge>}
                  </td>
                </tr>
              ))}
            </Tableau>
          </Carte>
        </>
      ) : (
        <Carte sansMarge>
          <Tableau entetes={[{ libelle: "Date" }, { libelle: "Compte" }, { libelle: "Formule" }, { libelle: "Moyen" }, { libelle: "Statut" }, { libelle: "Montant", droite: true }]}
            vide={paiements.length === 0 ? <Vide icone="abonnement" titre="Aucun paiement" /> : undefined}>
            {paiements.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3 text-muted">{date(p.paye_le ?? p.created_at)}</td>
                <td className="px-4 py-3">{p.email ?? "Compte supprimé"}</td>
                <td className="px-4 py-3">{FORMULES[p.formule]?.libelle ?? "—"} · {PLANS_ABONNEMENT[p.plan].libelle.toLowerCase()}</td>
                <td className="px-4 py-3 text-muted">{LIBELLES_MOYENS_ABONNEMENT[p.moyen]}</td>
                <td className="px-4 py-3">
                  <Badge ton={p.statut === "paye" ? "succes" : p.statut === "en_attente" ? "attention" : "neutre"}>{LIBELLES_STATUTS_PAIEMENT[p.statut]}</Badge>
                </td>
                <td className="montant px-4 py-3 text-right">{formaterMontant(p.montant)}</td>
              </tr>
            ))}
          </Tableau>
        </Carte>
      )}

      <Modale ouverte={!!choisi} titre={choisi?.entreprise || choisi?.email || "Compte"} onFermer={() => setChoisi(null)}>
        {choisi && <FicheCompte key={choisi.id} u={choisi} onFin={async () => { setChoisi(null); await recharger(); }} />}
      </Modale>
      <Modale ouverte={annonce} titre="Annoncer une nouvelle version" onFermer={() => setAnnonce(false)}>
        {annonce && <FicheAnnonce />}
      </Modale>
      <Modale ouverte={!!supprime} titre={supprime?.boutiques || supprime?.email || "Compte supprimé"} onFermer={() => setSupprime(null)}>
        {supprime && <FicheSupprime key={supprime.id} c={supprime} onFin={recharger} />}
      </Modale>
    </>
  );
}

function FicheCompte({ u, onFin }: { u: UtilisateurPlateforme; onFin: () => Promise<void> }) {
  const [plan, setPlan] = useState<PlanAbonnement>("mensuel");
  const [fin, setFin] = useState(() => finProposee("mensuel"));
  const [formule, setFormule] = useState<FormuleAbonnement>(u.abonnement_formule ?? "solo");
  const [encaisse, setEncaisse] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [action, setAction] = useState<string | null>(null);

  const montant = FORMULES[formule].prix[plan];

  async function executer(cle: string, f: () => Promise<void>) {
    setAction(cle);
    setErreur(null);
    try {
      await f();
      await onFin();
    } catch (e) {
      setErreur((e as Error).message);
      setAction(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {erreur && <Alerte>{erreur}</Alerte>}
      <div>
        <Badge ton={TONS_ETATS_ACCES[u.etat]}>{LIBELLES_ETATS_ACCES[u.etat]}</Badge>
        <div className="mt-2">
          <Info libelle="E-mail" valeur={u.email ?? "—"} />
          {u.nom_complet && <Info libelle="Nom" valeur={u.nom_complet} />}
          {u.telephone && <Info libelle="Téléphone" valeur={u.telephone} />}
          <Info libelle="Inscription" valeur={date(u.created_at)} />
          <Info libelle="Fin d'essai" valeur={date(u.essai_fin)} />
          {u.abonnement_fin && <Info libelle="Fin d'abonnement" valeur={`${date(u.abonnement_fin)} (${u.abonnement_plan ?? "—"})`} fort />}
          <Info libelle="Formule" valeur={`${FORMULES[u.abonnement_formule]?.libelle ?? "—"} · ${FORMULES[u.abonnement_formule]?.description ?? ""}`} />
          <Info libelle="Documents" valeur={u.documents} />
          <Info libelle="Dernière activité" valeur={date(u.derniere_activite)} />
        </div>
      </div>

      {u.etat !== "admin" && (
        <>
          <div className="flex flex-col gap-3 rounded-2xl border border-border p-4">
            <p className="font-medium">Activer un abonnement</p>
            <Segments libelle="Période" valeur={plan} onChange={(p) => { setPlan(p); setFin(finProposee(p)); }}
              options={(Object.keys(PLANS_ABONNEMENT) as PlanAbonnement[]).map((c) => ({ valeur: c, libelle: PLANS_ABONNEMENT[c].libelle }))} />
            <div role="radiogroup" aria-label="Formule" className="grid gap-2 sm:grid-cols-3">
              {ORDRE_FORMULES.map((code) => {
                const f = FORMULES[code];
                const choisi = formule === code;
                return (
                  <button key={code} type="button" role="radio" aria-checked={choisi} onClick={() => setFormule(code)}
                    className={`flex min-w-0 flex-col items-start gap-0.5 rounded-xl border p-3 text-left transition-colors ${
                      choisi ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/40"}`}>
                    <span className="flex w-full flex-wrap items-center justify-between gap-1 text-sm font-medium">
                      {f.libelle}{u.abonnement_formule === code && u.abonnement_statut === "actif" && <Badge ton="info">Actuelle</Badge>}
                    </span>
                    <span className="montant font-semibold">{formaterMontant(f.prix[plan])}</span>
                    <span className="text-xs text-muted">{PLANS_ABONNEMENT[plan].periode} · {f.description}</span>
                  </button>
                );
              })}
            </div>
            <Champ libelle="Jusqu'au" type="date" value={fin} onChange={(e) => setFin(e.target.value)} />
            <Case libelle={`Paiement reçu (${formaterMontant(montant)})`} checked={encaisse}
              onChange={(e) => setEncaisse(e.target.checked)} aide="Enregistre le montant dans les revenus (espèces, virement…)" />
            <div>
              <Bouton chargement={action === "activer"}
                onClick={() => executer("activer", () => definirAbonnement(supabase, u.id, plan, fin, encaisse ? montant : 0, formule))}>
                Activer {FORMULES[formule].libelle} {PLANS_ABONNEMENT[plan].libelle.toLowerCase()}
              </Bouton>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Bouton variante="secondaire" chargement={action === "essai"} onClick={() => executer("essai", () => prolongerEssai(supabase, u.id, 7))}>
              Prolonger l&apos;essai de 7 jours
            </Bouton>
            {u.etat !== "expire" && (
              <Bouton variante="danger" chargement={action === "arreter"}
                onClick={() => {
                  if (window.confirm(`Arrêter l'accès de ${u.email} ? Le compte passera en lecture seule.`)) {
                    void executer("arreter", () => definirAbonnement(supabase, u.id, null));
                  }
                }}>
                Arrêter l&apos;accès
              </Bouton>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function FicheSupprime({ c, onFin }: { c: CompteSupprime; onFin: () => Promise<void> }) {
  const [email, setEmail] = useState(c.email ?? "");
  const [erreur, setErreur] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);
  const [encours, setEncours] = useState(false);

  async function restaurer() {
    if (!window.confirm(`Restaurer ${c.boutiques ?? "les boutiques"} dans le compte ${email.trim()} ?`)) return;
    setEncours(true);
    setErreur(null);
    try {
      const r = await restaurerCompte(supabase, c.id, email);
      setSucces(`Restauré : ${r.boutiques} boutique(s), ${r.produits} produits, ${r.documents} documents.`);
      await onFin();
    } catch (e) {
      setErreur((e as Error).message);
    }
    setEncours(false);
  }

  return (
    <div className="flex flex-col gap-4">
      {erreur && <Alerte>{erreur}</Alerte>}
      {succes && <Alerte type="succes">{succes}</Alerte>}
      <div>
        <Info libelle="E-mail" valeur={c.email ?? "—"} />
        {c.nom_complet && <Info libelle="Nom" valeur={c.nom_complet} />}
        <Info libelle="Boutiques" valeur={c.boutiques ?? "Aucune"} />
        <Info libelle="Contenu" valeur={`${c.produits} produits, ${c.documents} documents`} />
        <Info libelle="Supprimé le" valeur={date(c.supprime_le)} />
        <Info libelle="Effacé définitivement le" valeur={date(c.expire_le)} fort />
        {c.restaure_le && <Info libelle="Restauré le" valeur={`${date(c.restaure_le)} dans ${c.restaure_vers_email ?? "—"}`} />}
      </div>
      {!c.restaure_le && !succes && (
        <div className="flex flex-col gap-3 rounded-2xl border border-border p-4">
          <p className="font-medium">Restaurer dans un compte</p>
          <Champ libelle="E-mail du compte FacturePlus" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
            aide="Le commerçant doit avoir recréé son compte. Boutiques, stock, documents, numérotation et abonnement en cours sont repris." />
          <div>
            <Bouton chargement={encours} disabled={!email.trim()} onClick={restaurer}>Restaurer</Bouton>
          </div>
        </div>
      )}
    </div>
  );
}

/** Notification « nouvelle version » à tous les iPhone qui ont activé les notifications (toucher → App Store). */
function FicheAnnonce() {
  const { donnees, erreur: erreurChargement, recharger } = useDonnees(
    () => Promise.all([apercuAnnonceVersion(supabase), listerAnnoncesVersion(supabase)]), [],
  );
  const [version, setVersion] = useState("");
  const [titre, setTitre] = useState<string | null>(null);
  const [corps, setCorps] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);
  const [encours, setEncours] = useState(false);

  if (!donnees && !erreurChargement) return <Chargement />;
  const [apercu, annonces] = donnees ?? [{ appareils: 0, comptes: 0 }, []];
  const propose = texteAnnonceVersion(version || "x.y.z");
  const t = titre ?? propose.titre;
  const c = corps ?? propose.corps;
  const versionValide = /^\d{1,3}(\.\d{1,3}){1,3}$/.test(version.trim());

  async function envoyer() {
    if (!window.confirm(`Envoyer « ${t} » à ${apercu.appareils} iPhone (${apercu.comptes} comptes) ? Impossible d'annuler.`)) return;
    setEncours(true);
    setErreur(null);
    try {
      const n = await annoncerVersion(supabase, version, t, c);
      setSucces(`Notification envoyée à ${n} iPhone.`);
      await recharger();
    } catch (e) {
      setErreur((e as Error).message);
    }
    setEncours(false);
  }

  return (
    <div className="flex flex-col gap-4">
      {(erreur || erreurChargement) && <Alerte>{erreur ?? erreurChargement}</Alerte>}
      {succes && <Alerte type="succes">{succes}</Alerte>}
      <p className="text-sm text-muted">
        Envoyée aux {apercu.appareils} iPhone ({apercu.comptes} comptes) qui ont activé les notifications. Toucher la
        notification ouvre FacturePlus sur l&apos;App Store. Une version ne s&apos;annonce qu&apos;une fois.
      </p>
      {!succes && (
        <>
          <Champ libelle="Version publiée sur l'App Store" placeholder="1.0.4" value={version} onChange={(e) => setVersion(e.target.value)} />
          <Champ libelle="Titre" maxLength={80} value={t} onChange={(e) => setTitre(e.target.value)} />
          <Zone libelle="Texte" maxLength={200} value={c} onChange={(e) => setCorps(e.target.value)} />
          <div>
            <Bouton chargement={encours} disabled={!versionValide || !t.trim() || !c.trim() || !apercu.appareils} onClick={envoyer}>
              Envoyer à {apercu.appareils} iPhone
            </Bouton>
          </div>
        </>
      )}
      {annonces.length > 0 && (
        <div>
          <p className="mb-1 font-medium">Déjà annoncées</p>
          {annonces.map((a) => (
            <Info key={a.version} libelle={`${a.version} · ${date(a.annoncee_le)}`} valeur={`${a.appareils} iPhone`} />
          ))}
        </div>
      )}
    </div>
  );
}
