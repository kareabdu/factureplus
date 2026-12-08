-- =============================================================================
-- FacturePlus — Abonnement par formule (remplace les sièges d'employés)
-- Solo : 1 utilisateur (2 900 F/mois, 29 000 F/an) ; Équipe : jusqu'à 3 (4 900 / 49 000) ;
-- Pro : jusqu'à 10 (9 900 / 99 000). Propriétaire compris. Essai gratuit : utilisateurs illimités.
-- Changement de formule : la nouvelle s'applique dès le paiement, les jours déjà payés s'ajoutent à la fin.
-- Règles recopiées dans packages/core/src/regles-abonnement.ts (FORMULES).
-- =============================================================================

alter table public.profils
  add column if not exists abonnement_formule text not null default 'solo' check (abonnement_formule in ('solo', 'equipe', 'pro'));
alter table public.paiements_abonnement
  add column if not exists formule text not null default 'solo' check (formule in ('solo', 'equipe', 'pro'));

-- Sièges (version précédente) : retirés
drop function if exists public.montant_paiement_abonnement(text, text, integer, uuid);
drop function if exists public.tarifs_sieges();
alter table public.paiements_abonnement drop column if exists type, drop column if exists sieges;
alter table public.profils drop column if exists sieges_employes;

-- Barème : formule × période (identique à FORMULES)
create or replace function public.tarifs_formules()
returns table (formule text, utilisateurs integer, plan text, montant bigint, duree_jours integer)
language sql immutable set search_path = '' as $$
  values ('solo'::text, 1, 'mensuel'::text, 2900::bigint, 30), ('solo', 1, 'annuel', 29000, 365),
         ('equipe', 3, 'mensuel', 4900, 30), ('equipe', 3, 'annuel', 49000, 365),
         ('pro', 10, 'mensuel', 9900, 30), ('pro', 10, 'annuel', 99000, 365)
$$;
grant execute on function public.tarifs_formules() to anon, authenticated, service_role;

-- Employés permis (utilisateurs de la formule moins le propriétaire)
create or replace function prive.employes_max(p_formule text)
returns integer language sql immutable set search_path = '' as $$
  select coalesce((select max(utilisateurs) - 1 from public.tarifs_formules() where formule = p_formule), 0);
$$;

create or replace function prive.sieges_ok(p_equipe uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select prive.etat_abonnement(prive.proprietaire_de(p_equipe)) in ('essai', 'admin')
    or (select count(*) from public.membres_equipe where equipe_id = p_equipe and role <> 'proprietaire')
       <= prive.employes_max((select abonnement_formule from public.profils where id = prive.proprietaire_de(p_equipe)));
$$;

-- Places de l'équipe : employés permis par la formule, employés, invitations en attente ; illimité pendant l'essai
create or replace function public.sieges_equipe(p_equipe uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_proprio uuid := prive.proprietaire_de(p_equipe);
  p public.profils;
begin
  perform prive.verifier_membre(p_equipe);
  select * into p from public.profils where id = v_proprio;
  return jsonb_build_object(
    'formule', p.abonnement_formule,
    'payes', prive.employes_max(p.abonnement_formule),
    'employes', (select count(*) from public.membres_equipe where equipe_id = p_equipe and role <> 'proprietaire'),
    'invitations', (select count(*) from public.invitations_equipe
                    where equipe_id = p_equipe and acceptee_le is null and expire_le > now()),
    'illimite', prive.etat_abonnement(v_proprio) in ('essai', 'admin'),
    'etat', prive.etat_abonnement(v_proprio),
    'plan', p.abonnement_plan,
    'fin', p.abonnement_fin
  );
end;
$$;

-- Message d'invitation refusée faute de place : formule plutôt que siège
create or replace function public.inviter_membre(p_equipe uuid, p_email text, p_role public.role_equipe default 'membre')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_id uuid;
  s jsonb;
begin
  perform prive.verifier_proprietaire(p_equipe);
  if p_role = 'proprietaire' then raise exception 'Rôle invalide'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Adresse e-mail invalide'; end if;
  if exists (select 1 from public.membres_equipe m join auth.users u on u.id = m.user_id
             where m.equipe_id = p_equipe and lower(u.email) = v_email) then
    raise exception 'Cette personne fait déjà partie de la boutique';
  end if;
  s := public.sieges_equipe(p_equipe);
  if not (s ->> 'illimite')::boolean
     and not exists (select 1 from public.invitations_equipe
                     where equipe_id = p_equipe and email = v_email and acceptee_le is null and expire_le > now())
     and (s ->> 'employes')::int + (s ->> 'invitations')::int >= (s ->> 'payes')::int then
    raise exception 'Votre formule est complète : passez à la formule supérieure pour inviter un autre employé.'
      using errcode = 'P0001', hint = 'formule_complete';
  end if;

  delete from public.invitations_equipe where equipe_id = p_equipe and email = v_email and acceptee_le is null;
  insert into public.invitations_equipe (equipe_id, email, role, invite_par)
  values (p_equipe, v_email, p_role, (select auth.uid()))
  returning id into v_id;
  perform prive.journaliser(p_equipe, 'invitation', 'invitation', v_id::text,
    'Invitation envoyée à ' || v_email || ' (' || p_role || ')', null);
  return v_id;
end;
$$;

-- Écriture d'un employé au-delà de la formule : message adapté
create or replace function prive.exiger_abonnement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_equipe uuid;
begin
  if (select auth.uid()) is null or current_setting('prive.suppression_compte', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then v_equipe := old.equipe_id; else v_equipe := new.equipe_id; end if;
  if not prive.abonnement_actif(v_equipe) then
    raise exception 'Votre accès a expiré : vos données sont en lecture seule.'
      using errcode = 'P0001', hint = 'abonnement_expire';
  end if;
  if not prive.est_proprietaire(v_equipe) and not prive.sieges_ok(v_equipe) then
    raise exception 'Formule complète : demandez au propriétaire de passer à la formule supérieure.'
      using errcode = 'P0001', hint = 'formule_complete';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- Montant d'un paiement (formule × période), calculé par la base pour la fonction de paiement.
create or replace function public.montant_paiement_abonnement(p_formule text, p_plan text)
returns bigint language sql stable set search_path = '' as $$
  select montant from public.tarifs_formules() where formule = p_formule and plan = p_plan;
$$;

-- Activation : la formule payée s'applique tout de suite ; les jours restants s'ajoutent à la nouvelle période
create or replace function public.activer_paiement_abonnement(
  p_paiement uuid, p_montant_recu bigint, p_transaction text default null
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_paiement public.paiements_abonnement;
  v_profil   public.profils;
  v_jours    integer;
  v_base     date;
begin
  select * into v_paiement from public.paiements_abonnement where id = p_paiement for update;
  if not found then
    raise exception 'Paiement introuvable';
  end if;
  if v_paiement.statut = 'paye' then
    return false;
  end if;
  if p_montant_recu is null or p_montant_recu < v_paiement.montant then
    raise exception 'Montant reçu (%) inférieur au montant attendu (%)', p_montant_recu, v_paiement.montant;
  end if;

  update public.paiements_abonnement
  set statut = 'paye', paye_le = now(), montant_recu = p_montant_recu,
      transaction_id = coalesce(nullif(p_transaction, ''), transaction_id)
  where id = p_paiement;

  select duree_jours into v_jours from public.tarifs_abonnement() where plan = v_paiement.plan;
  select * into v_profil from public.profils where id = v_paiement.utilisateur_id for update;
  v_base := current_date;
  if v_profil.abonnement_statut = 'actif' and v_profil.abonnement_fin > current_date then
    v_base := v_profil.abonnement_fin;
  end if;
  update public.profils
  set abonnement_statut = 'actif', abonnement_plan = v_paiement.plan, abonnement_fin = v_base + v_jours,
      abonnement_formule = v_paiement.formule
  where id = v_paiement.utilisateur_id;
  return true;
end;
$$;

revoke all on function prive.employes_max(text) from public, anon;
grant execute on function prive.employes_max(text) to authenticated;
grant execute on function public.montant_paiement_abonnement(text, text) to anon, authenticated, service_role;
revoke all on function public.activer_paiement_abonnement(uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.activer_paiement_abonnement(uuid, bigint, text) to service_role;
