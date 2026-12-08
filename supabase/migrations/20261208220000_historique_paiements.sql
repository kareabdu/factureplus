-- =============================================================================
-- FacturePlus — Paiements d'abonnement conservés après la suppression d'un compte
-- Avant : paiements_abonnement.utilisateur_id → auth.users « on delete cascade » : supprimer son compte effaçait
-- ses paiements (cas du 08/12/2026 : paiement Wave reçu, introuvable en base). Désormais le paiement reste,
-- sans utilisateur, avec l'adresse e-mail du payeur (copiée à la création).
-- =============================================================================

alter table public.paiements_abonnement add column if not exists email text;

-- Adresse e-mail du payeur, recopiée à la création du paiement
create or replace function prive.email_paiement()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email is null and new.utilisateur_id is not null then
    select email into new.email from auth.users where id = new.utilisateur_id;
  end if;
  return new;
end;
$$;
revoke all on function prive.email_paiement() from public, anon, authenticated;

drop trigger if exists paiements_email on public.paiements_abonnement;
create trigger paiements_email before insert on public.paiements_abonnement
  for each row execute function prive.email_paiement();

update public.paiements_abonnement pa set email = u.email
from auth.users u where u.id = pa.utilisateur_id and pa.email is null;

-- Suppression du compte : le paiement reste, sans utilisateur
alter table public.paiements_abonnement alter column utilisateur_id drop not null;
alter table public.paiements_abonnement drop constraint if exists paiements_abonnement_utilisateur_id_fkey;
alter table public.paiements_abonnement add constraint paiements_abonnement_utilisateur_id_fkey
  foreign key (utilisateur_id) references auth.users (id) on delete set null;

-- Confirmation d'un paiement dont le compte a été supprimé : marqué payé, aucun abonnement à prolonger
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
  if v_paiement.utilisateur_id is null then return true; end if;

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
revoke all on function public.activer_paiement_abonnement(uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.activer_paiement_abonnement(uuid, bigint, text) to service_role;

-- Administration : e-mail du payeur même quand le compte n'existe plus
create or replace function public.admin_paiements(p_limite integer default 200)
returns table (
  id uuid, utilisateur_id uuid, email text, plan text, montant bigint, moyen text,
  statut text, reference text, created_at timestamptz, paye_le timestamptz
) language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.verifier_admin_plateforme();
  return query
  select pa.id, pa.utilisateur_id, coalesce(p.email, pa.email || ' (compte supprimé)'), pa.plan, pa.montant, pa.moyen,
         pa.statut, pa.reference, pa.created_at, pa.paye_le
  from public.paiements_abonnement pa left join public.profils p on p.id = pa.utilisateur_id
  order by pa.created_at desc
  limit least(greatest(p_limite, 1), 1000);
end;
$$;
