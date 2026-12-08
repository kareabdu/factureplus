"use client";

import {
  annulerInvitation, changerRoleMembre, chargerSieges, definirEmplacementsMembre, DESCRIPTIONS_ROLE, formaterMontant, inviterMembre, LIBELLES_ROLE,
  FORMULES, listerInvitations, listerMembres, retirerMembre, type RoleEquipe,
} from "@factureplus/core";
import { useState, type FormEvent, type ReactNode } from "react";

import { Alerte, Badge, Bouton, Carte, Champ, EnTetePage, LienBouton, Liste, Modale, Vide } from "@/components/ui";
import { useDonnees, useEquipe, useSession } from "@/lib/espace";
import { supabase } from "@/lib/supabase";

type RoleInvite = Exclude<RoleEquipe, "proprietaire">;

/** Équipe (propriétaire) : membres, rôles, invitations par e-mail, formule (nombre d'utilisateurs). */
export default function PageEquipe() {
  const { equipeId, emplacements } = useEquipe();
  const actifs = emplacements.filter((x) => x.actif);
  const { userId } = useSession();
  const membres = useDonnees(() => listerMembres(supabase, equipeId), [equipeId]);
  const invitations = useDonnees(() => listerInvitations(supabase, equipeId), [equipeId]);
  const sieges = useDonnees(() => chargerSieges(supabase, equipeId), [equipeId]);
  const [inviter, setInviter] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const s = sieges.donnees;
  const libres = s ? s.payes - s.employes - s.invitations : 0;
  const complet = !!s && !s.illimite && libres <= 0;

  async function recharger() {
    await Promise.all([membres.recharger(), invitations.recharger(), sieges.recharger()]);
  }

  async function action(fn: () => Promise<unknown>, succes?: string) {
    setErreur(null);
    setMessage(null);
    try {
      await fn();
      if (succes) setMessage(succes);
      await recharger();
    } catch (e) {
      setErreur((e as Error).message);
    }
  }

  return (
    <>
      <EnTetePage titre="Équipe" description="Invitez vos vendeurs et gérants : chacun se connecte avec son propre compte."
        action={<Bouton icone="plus" onClick={() => setInviter(true)} disabled={complet}>Inviter</Bouton>} />

      {erreur && <Alerte>{erreur}</Alerte>}
      {message && <Alerte type="succes">{message}</Alerte>}

      {s && (
        <Carte titre="Formule" className="mb-6">
          {s.illimite ? (
            <p className="text-sm text-muted">
              Essai gratuit : invitez autant d&apos;employés que vous voulez. Ensuite, choisissez la formule selon le nombre
              d&apos;utilisateurs : Solo (vous seul, {formaterMontant(FORMULES.solo.prix.mensuel)} par mois), Équipe (jusqu&apos;à 3,{" "}
              {formaterMontant(FORMULES.equipe.prix.mensuel)}) ou Pro (jusqu&apos;à 10, {formaterMontant(FORMULES.pro.prix.mensuel)}).
            </p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="text-sm">
                Formule <strong>{FORMULES[s.formule].libelle}</strong> : {FORMULES[s.formule].utilisateurs} utilisateur(s), vous compris.
                {" "}{s.employes} employé(s){s.invitations ? ` + ${s.invitations} invitation(s)` : ""} sur {s.payes} place(s).
                {s.employes > s.payes && <span className="block text-danger">Vos employés sont en lecture seule : passez à la formule supérieure.</span>}
              </p>
              {s.formule !== "pro" && (
                <LienBouton href="/abonnement" variante={complet ? "primaire" : "secondaire"}>Changer de formule</LienBouton>
              )}
            </div>
          )}
        </Carte>
      )}

      <Carte titre="Membres" className="mb-6" sansMarge>
        <ul className="divide-y divide-border">
          {(membres.donnees ?? []).map((m) => (
            <li key={m.membre_id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{m.nom}{m.user_id === userId ? " (vous)" : ""}</p>
                <p className="truncate text-sm text-muted">{m.email}</p>
              </div>
              {m.role === "proprietaire" ? <Badge ton="info">{LIBELLES_ROLE.proprietaire}</Badge> : (
                <>
                  <Liste aria-label={`Rôle de ${m.nom}`} value={m.role} className="w-36"
                    onChange={(e) => void action(() => changerRoleMembre(supabase, m.membre_id, e.target.value as RoleInvite), "Rôle modifié.")}>
                    <option value="membre">{LIBELLES_ROLE.membre}</option>
                    <option value="admin">{LIBELLES_ROLE.admin}</option>
                  </Liste>
                  <Bouton variante="secondaire" onClick={async () => {
                    if (window.confirm(`Retirer ${m.nom} de la boutique ? Il n'aura plus accès à vos données.`)) {
                      await action(() => retirerMembre(supabase, m.membre_id), `${m.nom} a été retiré.`);
                    }
                  }}>Retirer</Bouton>
                  {actifs.length > 1 && (
                    <div className="flex w-full flex-wrap items-center gap-1.5 text-sm">
                      <span className="mr-1 text-muted">Emplacements :</span>
                      <Pastille choisi={!m.emplacements} onClick={() => void action(() => definirEmplacementsMembre(supabase, m.membre_id, []), "Accès à tous les emplacements.")}>
                        Tous
                      </Pastille>
                      {actifs.map((x) => {
                        const choisi = !!m.emplacements?.includes(x.id);
                        return (
                          <Pastille key={x.id} choisi={choisi} onClick={() => {
                            const liste = choisi ? (m.emplacements ?? []).filter((y) => y !== x.id) : [...(m.emplacements ?? []), x.id];
                            void action(() => definirEmplacementsMembre(supabase, m.membre_id, liste), "Emplacements modifiés.");
                          }}>{x.nom}</Pastille>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      </Carte>

      <Carte titre="Invitations en attente" sansMarge>
        {invitations.donnees?.length === 0 ? (
          <div className="p-5"><Vide icone="equipe" titre="Aucune invitation en attente"
            texte="L'invité reçoit un e-mail ; il crée son compte avec cette adresse et rejoint la boutique." /></div>
        ) : (
          <ul className="divide-y divide-border">
            {(invitations.donnees ?? []).map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{i.email}</p>
                  <p className="text-sm text-muted">{LIBELLES_ROLE[i.role]} · expire le {new Date(i.expire_le).toLocaleDateString("fr-FR")}</p>
                </div>
                <Bouton variante="secondaire" onClick={() => void action(() => inviterMembre(supabase, equipeId, i.email, i.role as RoleInvite), "Invitation renvoyée.")}>
                  Renvoyer
                </Bouton>
                <Bouton variante="secondaire" onClick={() => void action(() => annulerInvitation(supabase, i.id), "Invitation annulée.")}>Annuler</Bouton>
              </li>
            ))}
          </ul>
        )}
      </Carte>

      <FormInvitation ouverte={inviter} onFermer={() => setInviter(false)}
        onInviter={async (email, role) => {
          await inviterMembre(supabase, equipeId, email, role);
          setInviter(false);
          setMessage(`Invitation envoyée à ${email}.`);
          await recharger();
        }} />
    </>
  );
}

function FormInvitation({ ouverte, onFermer, onInviter }: {
  ouverte: boolean; onFermer: () => void; onInviter: (email: string, role: RoleInvite) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<RoleInvite>("membre");
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(false);

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    setChargement(true);
    setErreur(null);
    try {
      await onInviter(email.trim(), role);
      setEmail("");
    } catch (err) {
      setErreur((err as Error).message);
    } finally {
      setChargement(false);
    }
  }

  return (
    <Modale ouverte={ouverte} titre="Inviter un membre" onFermer={onFermer}>
      <form onSubmit={envoyer} className="space-y-4">
        {erreur && <Alerte>{erreur}</Alerte>}
        <Champ libelle="E-mail" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)}
          placeholder="vendeur@exemple.sn" aide="L'invité doit créer son compte (ou se connecter) avec cette adresse." />
        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-sm font-medium">Rôle</legend>
          {(["membre", "admin"] as const).map((r) => (
            <label key={r} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${role === r ? "border-primary bg-primary-soft" : "border-border"}`}>
              <input type="radio" name="role" checked={role === r} onChange={() => setRole(r)} className="mt-1 accent-[var(--primary)]" />
              <span><span className="block text-sm font-medium">{LIBELLES_ROLE[r]}</span>
                <span className="block text-xs text-muted">{DESCRIPTIONS_ROLE[r]}</span></span>
            </label>
          ))}
        </fieldset>
        <div className="flex justify-end gap-2">
          <Bouton variante="secondaire" onClick={onFermer}>Annuler</Bouton>
          <Bouton type="submit" icone="plus" chargement={chargement}>Envoyer l&apos;invitation</Bouton>
        </div>
      </form>
    </Modale>
  );
}

/** Emplacement accessible au membre (choisi) ou non : un toucher bascule. */
function Pastille({ choisi, onClick, children }: { choisi: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="checkbox" aria-checked={choisi} onClick={onClick}
      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${choisi ? "border-primary bg-primary-soft text-primary" : "border-border text-muted hover:border-primary/40"}`}>
      {children}
    </button>
  );
}
