-- =============================================================================
-- FacturePlus — Emplacements : barème par formule et accès par employé
-- 1. Nombre d'emplacements actifs selon la formule : Solo 1, Équipe 3, Pro illimité (essai : illimité).
--    Une boutique qui dépasse garde ses emplacements mais ne peut plus en créer ni en réactiver.
-- 2. Le propriétaire peut limiter un membre à certains emplacements (membres_equipe.emplacements, null = tous) :
--    il n'y vend pas, n'y fait aucun mouvement de stock et ne voit pas le stock des autres emplacements.
-- Règles recopiées dans packages/core/src/regles-abonnement.ts (FORMULES.emplacements).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Barème des emplacements
-- -----------------------------------------------------------------------------
create or replace function prive.emplacements_max(p_formule text)
returns integer language sql immutable set search_path = '' as $$
  select case p_formule when 'equipe' then 3 when 'pro' then null else 1 end;
$$;

create or replace function prive.limiter_emplacements()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_proprio uuid;
  v_max integer;
  v_actifs integer;
begin
  if (select auth.uid()) is null or current_setting('prive.suppression_compte', true) = 'on' then return new; end if;
  if not new.actif or (tg_op = 'UPDATE' and old.actif) then return new; end if;
  v_proprio := prive.proprietaire_de(new.equipe_id);
  if prive.etat_abonnement(v_proprio) in ('essai', 'admin') then return new; end if;
  v_max := prive.emplacements_max((select abonnement_formule from public.profils where id = v_proprio));
  if v_max is null then return new; end if;
  select count(*) into v_actifs from public.emplacements where equipe_id = new.equipe_id and actif and id <> new.id;
  if v_actifs >= v_max then
    raise exception 'Votre formule permet % emplacement(s) : passez à la formule supérieure pour en ajouter.', v_max
      using errcode = 'P0001', hint = 'formule_emplacements';
  end if;
  return new;
end;
$$;

drop trigger if exists c_limiter_emplacements on public.emplacements;
create trigger c_limiter_emplacements before insert or update of actif on public.emplacements
  for each row execute function prive.limiter_emplacements();

-- -----------------------------------------------------------------------------
-- 2. Accès d'un membre à certains emplacements
-- -----------------------------------------------------------------------------
alter table public.membres_equipe add column if not exists emplacements uuid[];

-- Emplacement accessible à l'utilisateur connecté (null = principal). Propriétaire et membre sans restriction : tous.
create or replace function prive.emplacement_autorise(p_equipe uuid, p_emplacement uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select m.role = 'proprietaire' or m.emplacements is null
      or coalesce(p_emplacement, (select id from public.emplacements where equipe_id = p_equipe and principal limit 1))
         = any (m.emplacements)
    from public.membres_equipe m
    where m.equipe_id = p_equipe and m.user_id = (select auth.uid())
  ), false);
$$;
grant execute on function prive.emplacement_autorise(uuid, uuid) to authenticated;

-- Tout mouvement de stock (vente, achat, inventaire, transfert, mouvement manuel) dans un emplacement autorisé
create or replace function prive.exiger_emplacement_autorise()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_nom text;
begin
  if (select auth.uid()) is null or current_setting('prive.suppression_compte', true) = 'on' then return new; end if;
  if not prive.emplacement_autorise(new.equipe_id, new.emplacement_id) then
    select nom into v_nom from public.emplacements where id = new.emplacement_id;
    raise exception 'Vous n''avez pas accès à l''emplacement « % ».', coalesce(v_nom, 'principal')
      using errcode = '42501', hint = 'emplacement_interdit';
  end if;
  return new;
end;
$$;

drop trigger if exists c_emplacement_autorise on public.mouvements_stock;
create trigger c_emplacement_autorise before insert on public.mouvements_stock
  for each row execute function prive.exiger_emplacement_autorise();

-- Lecture du stock et des mouvements : emplacements autorisés seulement
drop policy if exists stocks_emplacement_lecture on public.stocks_emplacement;
create policy stocks_emplacement_lecture on public.stocks_emplacement for select to authenticated
  using (prive.est_membre(equipe_id) and prive.emplacement_autorise(equipe_id, emplacement_id));
drop policy if exists mouvements_lecture on public.mouvements_stock;
create policy mouvements_lecture on public.mouvements_stock for select to authenticated
  using (prive.est_membre(equipe_id) and prive.emplacement_autorise(equipe_id, emplacement_id));

-- Choix du propriétaire : liste d'emplacements (vide ou null = tous)
create or replace function public.definir_emplacements_membre(p_membre uuid, p_emplacements uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.membres_equipe;
  v_liste uuid[] := case when coalesce(array_length(p_emplacements, 1), 0) = 0 then null else p_emplacements end;
begin
  select * into m from public.membres_equipe where id = p_membre;
  if m.id is null then raise exception 'Membre introuvable'; end if;
  perform prive.verifier_proprietaire(m.equipe_id);
  if m.role = 'proprietaire' then raise exception 'Le propriétaire a accès à tous les emplacements'; end if;
  if v_liste is not null and exists (
    select 1 from unnest(v_liste) e
    where not exists (select 1 from public.emplacements x where x.id = e and x.equipe_id = m.equipe_id)) then
    raise exception 'Emplacement introuvable';
  end if;
  update public.membres_equipe set emplacements = v_liste where id = p_membre;
  perform prive.journaliser(m.equipe_id, 'role_modifie', 'membre', m.user_id::text,
    'Emplacements de ' || coalesce((select coalesce(nullif(trim(nom_complet), ''), email) from public.profils where id = m.user_id), 'un membre')
      || ' : ' || coalesce((select string_agg(nom, ', ' order by nom) from public.emplacements where id = any (v_liste)), 'tous'),
    null);
end;
$$;
revoke all on function public.definir_emplacements_membre(uuid, uuid[]) from public, anon;
grant execute on function public.definir_emplacements_membre(uuid, uuid[]) to authenticated;

-- Membres (liste de l'équipe) et équipes de l'utilisateur : avec les emplacements autorisés
drop function if exists public.membres_de_equipe(uuid);
create function public.membres_de_equipe(p_equipe uuid)
returns table (membre_id uuid, user_id uuid, role public.role_equipe, nom text, email text, depuis timestamptz, emplacements uuid[])
language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.verifier_membre(p_equipe);
  return query
  select m.id, m.user_id, m.role, coalesce(nullif(trim(p.nom_complet), ''), split_part(coalesce(p.email, u.email), '@', 1)),
    coalesce(p.email, u.email)::text, m.created_at, m.emplacements
  from public.membres_equipe m
  left join public.profils p on p.id = m.user_id
  left join auth.users u on u.id = m.user_id
  where m.equipe_id = p_equipe
  order by case m.role when 'proprietaire' then 0 when 'admin' then 1 else 2 end, m.created_at;
end;
$$;
revoke all on function public.membres_de_equipe(uuid) from public, anon;
grant execute on function public.membres_de_equipe(uuid) to authenticated;

drop function if exists public.mes_equipes();
create function public.mes_equipes()
returns table (id uuid, nom text, role public.role_equipe, emplacements uuid[])
language sql stable security definer set search_path = '' as $$
  select e.id, e.nom, m.role, case when m.role = 'proprietaire' then null else m.emplacements end
  from public.membres_equipe m join public.equipes e on e.id = m.equipe_id
  where m.user_id = (select auth.uid())
  order by (m.role = 'proprietaire') desc, m.created_at;
$$;
revoke all on function public.mes_equipes() from public, anon;
grant execute on function public.mes_equipes() to authenticated;

revoke all on function prive.limiter_emplacements(), prive.exiger_emplacement_autorise() from public, anon, authenticated;
