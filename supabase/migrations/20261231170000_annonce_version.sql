-- Annonce d'une nouvelle version de l'app iPhone : notification push « mise à jour disponible ».
--
-- • Un administrateur de la plateforme annonce une version (RPC admin_annoncer_version) : une notification de type
--   'maj' entre dans la file « notifications_push », envoyée par la fonction Edge « push-stock » à tous les appareils
--   iOS enregistrés (comptes qui ont activé les notifications). Toucher la notification ouvre l'App Store
--   (géré par les builds de l'app faits depuis le 3 décembre 2026, dont la 1.0.3).
-- • annonces_version garde une ligne par version annoncée : une version ne s'annonce qu'une fois.
-- • admin_apercu_annonce_version : nombre d'appareils et de comptes visés, à montrer avant d'envoyer.

alter table public.notifications_push
  add column if not exists version text;

alter table public.notifications_push drop constraint if exists notifications_push_type_check;
alter table public.notifications_push
  add constraint notifications_push_type_check check (type in ('stock', 'paiement', 'maj'));

alter table public.notifications_push drop constraint if exists notifications_push_cible;
alter table public.notifications_push
  add constraint notifications_push_cible check (
    (type = 'stock' and equipe_id is not null and produit_id is not null and niveau is not null)
    or (type = 'paiement' and paiement_id is not null)
    or (type = 'maj' and version is not null)
  );

create table if not exists public.annonces_version (
  version      text primary key check (version ~ '^[0-9]{1,3}(\.[0-9]{1,3}){1,3}$'),
  titre        text not null,
  corps        text not null,
  appareils    int not null,
  annoncee_par uuid references auth.users (id) on delete set null,
  annoncee_le  timestamptz not null default now()
);
alter table public.annonces_version enable row level security;
revoke all on public.annonces_version from anon, authenticated;

-- Appareils et comptes visés par une annonce (iPhone et iPad)
create or replace function public.admin_apercu_annonce_version()
returns table (appareils int, comptes int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.verifier_admin_plateforme();
  return query
  select count(*)::int, count(distinct a.user_id)::int from public.appareils_push a where a.plateforme = 'ios';
end;
$$;

-- Annonce : une notification dans la file (envoi immédiat par pg_net), renvoie le nombre d'appareils visés
create or replace function public.admin_annoncer_version(p_version text, p_titre text, p_corps text)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_version text := trim(coalesce(p_version, ''));
  v_titre text := trim(coalesce(p_titre, ''));
  v_corps text := trim(coalesce(p_corps, ''));
  v_appareils int;
begin
  perform prive.verifier_admin_plateforme();
  if v_version !~ '^[0-9]{1,3}(\.[0-9]{1,3}){1,3}$' then
    raise exception 'Numéro de version invalide (exemple : 1.0.4).' using errcode = '22023';
  end if;
  if length(v_titre) not between 1 and 80 then
    raise exception 'Le titre doit faire entre 1 et 80 caractères.' using errcode = '22023';
  end if;
  if length(v_corps) not between 1 and 200 then
    raise exception 'Le texte doit faire entre 1 et 200 caractères.' using errcode = '22023';
  end if;
  if exists (select 1 from public.annonces_version where version = v_version) then
    raise exception 'La version % a déjà été annoncée.', v_version using errcode = '23505';
  end if;
  select count(*)::int into v_appareils from public.appareils_push where plateforme = 'ios';
  if v_appareils = 0 then
    raise exception 'Aucun iPhone n''a activé les notifications.' using errcode = '22023';
  end if;
  insert into public.annonces_version (version, titre, corps, appareils, annoncee_par)
  values (v_version, v_titre, v_corps, v_appareils, (select auth.uid()));
  insert into public.notifications_push (type, version, titre, corps) values ('maj', v_version, v_titre, v_corps);
  return v_appareils;
end;
$$;

-- Versions déjà annoncées (page Administration)
create or replace function public.admin_annonces_version()
returns table (version text, titre text, corps text, appareils int, annoncee_le timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.verifier_admin_plateforme();
  return query select a.version, a.titre, a.corps, a.appareils, a.annoncee_le
    from public.annonces_version a order by a.annoncee_le desc;
end;
$$;

revoke all on function public.admin_apercu_annonce_version(), public.admin_annoncer_version(text, text, text),
  public.admin_annonces_version() from public, anon;
grant execute on function public.admin_apercu_annonce_version(), public.admin_annoncer_version(text, text, text),
  public.admin_annonces_version() to authenticated;

-- Réservation : la version en plus, et les jetons iOS pour une annonce
drop function if exists public.reserver_notifications_push(int);

create or replace function public.reserver_notifications_push(p_limite int default 100)
returns table (id bigint, type text, produit_id uuid, paiement_id uuid, version text, niveau text, titre text, corps text, jetons text[])
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notifications_push n where n.created_at < now() - interval '30 days';
  return query
  with choisies as (
    select n.id from public.notifications_push n
    where n.envoyee_le is null and n.tentatives < 3 and n.created_at > now() - interval '1 day'
    order by n.id limit greatest(1, least(coalesce(p_limite, 100), 500))
    for update skip locked
  ), reservees as (
    update public.notifications_push n set envoyee_le = now(), tentatives = n.tentatives + 1
    from choisies c where n.id = c.id
    returning n.id, n.type, n.equipe_id, n.produit_id, n.paiement_id, n.version, n.niveau, n.titre, n.corps
  )
  select r.id, r.type, r.produit_id, r.paiement_id, r.version, r.niveau, r.titre, r.corps,
    case r.type
      when 'paiement' then array(select a.jeton from public.appareils_push a
                                 join public.administrateurs_plateforme ad on ad.utilisateur_id = a.user_id
                                 order by a.jeton)
      when 'maj' then array(select a.jeton from public.appareils_push a where a.plateforme = 'ios' order by a.jeton)
      else array(select a.jeton from public.appareils_push a join public.membres_equipe m on m.user_id = a.user_id
                 where m.equipe_id = r.equipe_id order by a.jeton)
    end
  from reservees r order by r.id;
end;
$$;

revoke all on function public.reserver_notifications_push(int) from public, anon, authenticated;
grant execute on function public.reserver_notifications_push(int) to service_role;
