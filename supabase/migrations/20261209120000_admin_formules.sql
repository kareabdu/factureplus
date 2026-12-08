-- Administration : activation manuelle par formule (Solo, Équipe, Pro) et période (mensuel, annuel).
-- p_formule null : formule du compte inchangée. Le paiement manuel enregistre la formule.
-- admin_utilisateurs et admin_paiements renvoient aussi la formule.

drop function if exists public.admin_definir_abonnement(uuid, text, date, bigint);

create or replace function public.admin_definir_abonnement(
  p_utilisateur uuid, p_plan text, p_fin date default null, p_montant bigint default 0, p_formule text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_formule text;
begin
  perform prive.verifier_admin_plateforme();
  if not exists (select 1 from public.profils where id = p_utilisateur) then
    raise exception 'Utilisateur introuvable';
  end if;
  if p_plan is null then
    update public.profils
    set abonnement_statut = 'expire', essai_fin = least(essai_fin, now())
    where id = p_utilisateur;
    return;
  end if;
  if p_plan not in ('mensuel', 'annuel') then
    raise exception 'Plan invalide';
  end if;
  if p_formule is not null and not exists (select 1 from public.tarifs_formules() where formule = p_formule) then
    raise exception 'Formule inconnue';
  end if;
  if p_fin is null or p_fin < current_date then
    raise exception 'La date de fin doit être aujourd''hui ou plus tard';
  end if;
  update public.profils
  set abonnement_statut = 'actif', abonnement_plan = p_plan, abonnement_fin = p_fin,
      abonnement_formule = coalesce(p_formule, abonnement_formule)
  where id = p_utilisateur
  returning abonnement_formule into v_formule;
  if coalesce(p_montant, 0) > 0 then
    insert into public.paiements_abonnement (utilisateur_id, plan, formule, montant, moyen, statut, montant_recu, paye_le)
    values (p_utilisateur, p_plan, v_formule, p_montant, 'manuel', 'paye', p_montant, now());
  end if;
end;
$$;

drop function if exists public.admin_utilisateurs(text);

create or replace function public.admin_utilisateurs(p_recherche text default null)
returns table (
  id uuid, email text, nom_complet text, telephone text, created_at timestamptz,
  essai_fin timestamptz, abonnement_statut text, abonnement_plan text, abonnement_fin date,
  etat text, entreprise text, documents bigint, derniere_activite timestamptz, abonnement_formule text
) language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.verifier_admin_plateforme();
  return query
  select p.id, p.email, p.nom_complet, p.telephone, p.created_at,
         p.essai_fin, p.abonnement_statut, p.abonnement_plan, p.abonnement_fin,
         prive.etat_abonnement(p.id),
         e.nom,
         (select count(*) from public.documents d where d.equipe_id = e.id),
         (select max(d.updated_at) from public.documents d where d.equipe_id = e.id),
         p.abonnement_formule
  from public.profils p
  left join lateral (
    select eq.id, eq.nom from public.membres_equipe m join public.equipes eq on eq.id = m.equipe_id
    where m.user_id = p.id and m.role = 'proprietaire' order by m.created_at limit 1
  ) e on true
  where p_recherche is null or trim(p_recherche) = ''
     or p.email ilike '%' || trim(p_recherche) || '%'
     or p.nom_complet ilike '%' || trim(p_recherche) || '%'
     or e.nom ilike '%' || trim(p_recherche) || '%'
  order by p.created_at desc;
end;
$$;

drop function if exists public.admin_paiements(integer);

create or replace function public.admin_paiements(p_limite integer default 200)
returns table (
  id uuid, utilisateur_id uuid, email text, plan text, montant bigint, moyen text,
  statut text, reference text, created_at timestamptz, paye_le timestamptz, formule text
) language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.verifier_admin_plateforme();
  return query
  select pa.id, pa.utilisateur_id, coalesce(p.email, pa.email || ' (compte supprimé)'), pa.plan, pa.montant, pa.moyen,
         pa.statut, pa.reference, pa.created_at, pa.paye_le, pa.formule
  from public.paiements_abonnement pa left join public.profils p on p.id = pa.utilisateur_id
  order by pa.created_at desc
  limit least(greatest(p_limite, 1), 1000);
end;
$$;

revoke all on function public.admin_definir_abonnement(uuid, text, date, bigint, text), public.admin_utilisateurs(text),
  public.admin_paiements(integer) from public, anon;
grant execute on function public.admin_definir_abonnement(uuid, text, date, bigint, text), public.admin_utilisateurs(text),
  public.admin_paiements(integer) to authenticated;
