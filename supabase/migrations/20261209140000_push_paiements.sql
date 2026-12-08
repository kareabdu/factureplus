-- Notifications push aux administrateurs de la plateforme : paiement d'abonnement confirmé.
--
-- La file « notifications_push » (vidée par la fonction Edge « push-stock ») devient générique :
--   type 'stock'    : équipe + produit + niveau, envoyée aux membres de l'équipe (inchangé) ;
--   type 'paiement' : paiement_id, envoyée aux appareils des administrateurs de la plateforme.
-- Le paiement manuel enregistré par un administrateur ne notifie pas (il vient de le saisir).

alter table public.notifications_push
  add column if not exists type text not null default 'stock' check (type in ('stock', 'paiement')),
  add column if not exists paiement_id uuid references public.paiements_abonnement (id) on delete cascade,
  alter column equipe_id drop not null,
  alter column produit_id drop not null,
  alter column niveau drop not null;

alter table public.notifications_push
  add constraint notifications_push_cible check (
    (type = 'stock' and equipe_id is not null and produit_id is not null and niveau is not null)
    or (type = 'paiement' and paiement_id is not null)
  );

-- Paiement confirmé (statut passé à « payé ») → notification aux administrateurs
create or replace function prive.notifier_paiement_abonnement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_qui text;
  v_formule text;
begin
  if new.statut <> 'paye' or new.moyen = 'manuel' then return null; end if;
  if tg_op = 'UPDATE' and old.statut = 'paye' then return null; end if;
  if not exists (select 1 from public.appareils_push a
                 join public.administrateurs_plateforme ad on ad.utilisateur_id = a.user_id) then
    return null;
  end if;
  select coalesce(
           (select eq.nom from public.membres_equipe m join public.equipes eq on eq.id = m.equipe_id
            where m.user_id = new.utilisateur_id and m.role = 'proprietaire' order by m.created_at limit 1),
           p.email, new.email, 'Compte supprimé')
    into v_qui
  from (select 1) x left join public.profils p on p.id = new.utilisateur_id;
  v_formule := case new.formule when 'equipe' then 'Équipe' when 'pro' then 'Pro' else 'Solo' end;
  insert into public.notifications_push (type, paiement_id, titre, corps)
  values ('paiement', new.id,
    'Paiement reçu : ' || replace(to_char(new.montant, 'FM999,999,999,990'), ',', ' ') || ' FCFA',
    format('%s · %s %s · %s', v_qui, v_formule, new.plan,
      case new.moyen when 'wave' then 'Wave' when 'orange_maxit' then 'Max It' when 'orange_qr' then 'Orange Money' else new.moyen end));
  return null;
exception when others then
  -- Ne fait jamais échouer la confirmation du paiement
  return null;
end;
$$;

drop trigger if exists notifier_paiement on public.paiements_abonnement;
create trigger notifier_paiement after insert or update of statut on public.paiements_abonnement
  for each row execute function prive.notifier_paiement_abonnement();

-- Réservation : type, identifiants et jetons selon le type
drop function if exists public.reserver_notifications_push(int);

create or replace function public.reserver_notifications_push(p_limite int default 100)
returns table (id bigint, type text, produit_id uuid, paiement_id uuid, niveau text, titre text, corps text, jetons text[])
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
    returning n.id, n.type, n.equipe_id, n.produit_id, n.paiement_id, n.niveau, n.titre, n.corps
  )
  select r.id, r.type, r.produit_id, r.paiement_id, r.niveau, r.titre, r.corps,
    case r.type
      when 'paiement' then array(select a.jeton from public.appareils_push a
                                 join public.administrateurs_plateforme ad on ad.utilisateur_id = a.user_id
                                 order by a.jeton)
      else array(select a.jeton from public.appareils_push a join public.membres_equipe m on m.user_id = a.user_id
                 where m.equipe_id = r.equipe_id order by a.jeton)
    end
  from reservees r order by r.id;
end;
$$;

revoke all on function public.reserver_notifications_push(int) from public, anon, authenticated;
grant execute on function public.reserver_notifications_push(int) to service_role;
