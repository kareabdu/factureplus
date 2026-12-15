-- Corbeille des comptes supprimés : quand un utilisateur supprime son compte, les boutiques dont il est propriétaire
-- sont d'abord archivées (une ligne JSON par table) dans prive.comptes_supprimes, gardées 30 jours puis purgées
-- chaque nuit (pg_cron). Un administrateur de la plateforme peut les restaurer dans un autre compte (le même
-- commerçant réinscrit) : admin_comptes_supprimes (liste), admin_restaurer_compte (restauration).
-- Les fichiers du stockage (photos, PDF), supprimés côté client avant, ne sont pas archivés.

create table prive.comptes_supprimes (
  id uuid primary key default gen_random_uuid(),
  utilisateur_id uuid not null,
  email text,
  nom_complet text,
  profil jsonb not null default '{}',
  -- [{ "equipe": {...}, "tables": { "produits": [...], ... } }]
  boutiques jsonb not null default '[]',
  produits integer not null default 0,
  documents integer not null default 0,
  supprime_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days',
  restaure_le timestamptz,
  restaure_vers uuid
);
create index comptes_supprimes_email on prive.comptes_supprimes (lower(email));
revoke all on prive.comptes_supprimes from public, anon, authenticated;

-- Tables d'une boutique, dans l'ordre de restauration (parents d'abord). Exclues : notifications_push, liens_documents
-- et invitations_equipe (techniques ou périmées). alertes_stock gardent leur niveau déjà notifié et membres_equipe
-- est restaurée en dernier : aucune notification de stock ne part pendant la restauration.
create or replace function prive.tables_boutique()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    'public.parametres', 'public.categories', 'public.emplacements', 'public.fournisseurs', 'public.clients',
    'public.produits', 'public.produit_fournisseurs', 'public.stocks_emplacement', 'public.comptes_tresorerie',
    'public.documents', 'public.document_lignes', 'public.reglements', 'public.achats', 'public.achat_lignes',
    'public.inventaires', 'public.inventaire_lignes', 'public.transferts_stock', 'public.transfert_lignes',
    'public.mouvements_stock', 'public.alertes_stock', 'public.depenses', 'public.operations_tresorerie', 'public.journal_activite',
    'prive.compteurs', 'public.membres_equipe'
  ]
$$;

-- Réinsertion de lignes archivées : seulement les colonnes présentes dans l'archive et encore dans la table (une
-- colonne ajoutée depuis garde sa valeur par défaut), identifiants d'origine gardés (overriding system value)
create or replace function prive.inserer_lignes(p_table text, p_lignes jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_colonnes text;
begin
  if p_lignes is null or jsonb_array_length(p_lignes) = 0 then return; end if;
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_colonnes
  from pg_attribute a
  where a.attrelid = p_table::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
    and p_lignes -> 0 ? a.attname;
  execute format('insert into %1$s (%2$s) overriding system value select %2$s from jsonb_populate_recordset(null::%1$s, $1)',
    p_table, v_colonnes) using p_lignes;
end;
$$;

-- Archive des boutiques possédées par un utilisateur (appelée par supprimer_mon_compte avant la suppression)
create or replace function prive.archiver_compte(p_uid uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_boutiques jsonb := '[]';
  v_tables jsonb;
  v_lignes jsonb;
  v_equipe uuid;
  t text;
begin
  for v_equipe in select equipe_id from public.membres_equipe where user_id = p_uid and role = 'proprietaire' loop
    v_tables := '{}';
    foreach t in array prive.tables_boutique() loop
      execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from %s x where equipe_id = $1', t)
        into v_lignes using v_equipe;
      v_tables := v_tables || jsonb_build_object(t, v_lignes);
    end loop;
    v_boutiques := v_boutiques || jsonb_build_array(jsonb_build_object(
      'equipe', (select to_jsonb(e) from public.equipes e where e.id = v_equipe), 'tables', v_tables));
  end loop;

  insert into prive.comptes_supprimes (utilisateur_id, email, nom_complet, profil, boutiques, produits, documents)
  select p_uid, u.email, p.nom_complet, coalesce(to_jsonb(p), '{}'), v_boutiques,
    (select count(*) from jsonb_array_elements(v_boutiques) b, jsonb_array_elements(b -> 'tables' -> 'public.produits')),
    (select count(*) from jsonb_array_elements(v_boutiques) b, jsonb_array_elements(b -> 'tables' -> 'public.documents'))
  from auth.users u left join public.profils p on p.id = u.id
  where u.id = p_uid
  returning id into v_id;
  return v_id;
end;
$$;

-- Suppression de compte : archive d'abord, puis suppression inchangée
create or replace function public.supprimer_mon_compte()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_equipes uuid[];
begin
  if v_uid is null then
    raise exception 'Connectez-vous pour supprimer votre compte.' using errcode = '42501';
  end if;

  perform prive.archiver_compte(v_uid);

  select coalesce(array_agg(equipe_id), '{}') into v_equipes
  from public.membres_equipe where user_id = v_uid and role = 'proprietaire';

  perform set_config('prive.suppression_compte', 'on', true);

  delete from public.mouvements_stock where equipe_id = any (v_equipes);
  delete from public.transfert_lignes where equipe_id = any (v_equipes);
  delete from public.transferts_stock where equipe_id = any (v_equipes);
  delete from public.stocks_emplacement where equipe_id = any (v_equipes);
  delete from public.reglements where equipe_id = any (v_equipes);
  delete from public.document_lignes where equipe_id = any (v_equipes);
  delete from public.documents where equipe_id = any (v_equipes);
  delete from public.achat_lignes where equipe_id = any (v_equipes);
  delete from public.achats where equipe_id = any (v_equipes);
  delete from public.inventaire_lignes where equipe_id = any (v_equipes);
  delete from public.inventaires where equipe_id = any (v_equipes);
  delete from public.operations_tresorerie where equipe_id = any (v_equipes);
  delete from public.depenses where equipe_id = any (v_equipes);
  delete from public.comptes_tresorerie where equipe_id = any (v_equipes);
  delete from public.emplacements where equipe_id = any (v_equipes);
  delete from public.equipes where id = any (v_equipes);

  delete from auth.users where id = v_uid;
end;
$$;

-- Administration : comptes supprimés encore restaurables (les plus récents d'abord), recherche sur e-mail ou nom
create or replace function public.admin_comptes_supprimes(p_recherche text default null)
returns table (id uuid, email text, nom_complet text, boutiques text, produits integer, documents integer,
  supprime_le timestamptz, expire_le timestamptz, restaure_le timestamptz, restaure_vers_email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.verifier_admin_plateforme();
  return query
  select c.id, c.email, c.nom_complet,
    (select string_agg(b -> 'equipe' ->> 'nom', ', ') from jsonb_array_elements(c.boutiques) b),
    c.produits, c.documents, c.supprime_le, c.expire_le, c.restaure_le,
    (select u.email::text from auth.users u where u.id = c.restaure_vers)
  from prive.comptes_supprimes c
  where c.expire_le > now()
    and (nullif(trim(p_recherche), '') is null
         or c.email ilike '%' || trim(p_recherche) || '%' or c.nom_complet ilike '%' || trim(p_recherche) || '%')
  order by c.supprime_le desc;
end;
$$;

-- Restauration dans le compte p_email (le commerçant réinscrit) : boutiques avec leurs identifiants d'origine,
-- l'ancien utilisateur remplacé par le nouveau partout, abonnement du profil repris, paiements rattachés.
create or replace function public.admin_restaurer_compte(p_archive uuid, p_email text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c prive.comptes_supprimes;
  v_vers uuid;
  v_boutiques jsonb;
  b jsonb;
  t text;
  v_lignes jsonb;
  v_n integer := 0;
begin
  perform prive.verifier_admin_plateforme();
  select * into c from prive.comptes_supprimes where id = p_archive for update;
  if not found or c.expire_le <= now() then raise exception 'Archive introuvable ou expirée'; end if;
  if c.restaure_le is not null then raise exception 'Ce compte a déjà été restauré'; end if;
  select id into v_vers from auth.users where lower(email) = lower(trim(p_email));
  if v_vers is null then raise exception 'Aucun compte FacturePlus avec l''e-mail %', trim(p_email); end if;

  -- Déclencheurs d'abonnement, de droits, d'emplacements et de journal neutralisés (comme pour une suppression)
  perform set_config('prive.suppression_compte', 'on', true);

  -- Ancien identifiant remplacé par le nouveau dans toutes les lignes (propriétaire, auteur des ventes…)
  v_boutiques := replace(c.boutiques::text, c.utilisateur_id::text, v_vers::text)::jsonb;

  for b in select * from jsonb_array_elements(v_boutiques) loop
    if exists (select 1 from public.equipes where id = (b -> 'equipe' ->> 'id')::uuid) then
      raise exception 'La boutique « % » existe déjà', b -> 'equipe' ->> 'nom';
    end if;
    perform prive.inserer_lignes('public.equipes', jsonb_build_array(b -> 'equipe'));
    foreach t in array prive.tables_boutique() loop
      v_lignes := coalesce(b -> 'tables' -> t, '[]');
      if t = 'public.membres_equipe' then
        -- Employés dont le compte n'existe plus : écartés
        select coalesce(jsonb_agg(m), '[]') into v_lignes from jsonb_array_elements(v_lignes) m
        where exists (select 1 from auth.users u where u.id = (m ->> 'user_id')::uuid);
      end if;
      perform prive.inserer_lignes(t, v_lignes);
    end loop;
    v_n := v_n + 1;
  end loop;

  -- Abonnement repris s'il est plus favorable que celui du nouveau compte
  update public.profils p set
    abonnement_statut = c.profil ->> 'abonnement_statut',
    abonnement_plan = c.profil ->> 'abonnement_plan',
    abonnement_fin = (c.profil ->> 'abonnement_fin')::date,
    abonnement_formule = coalesce(c.profil ->> 'abonnement_formule', p.abonnement_formule)
  where p.id = v_vers and c.profil ->> 'abonnement_statut' = 'actif'
    and (c.profil ->> 'abonnement_fin')::date >= current_date
    and (p.abonnement_fin is null or p.abonnement_fin < (c.profil ->> 'abonnement_fin')::date);

  -- Paiements conservés à la suppression (sans utilisateur) : rattachés au nouveau compte
  update public.paiements_abonnement set utilisateur_id = v_vers
  where utilisateur_id is null and lower(email) = lower(c.email);

  update prive.comptes_supprimes set restaure_le = now(), restaure_vers = v_vers where id = c.id;
  return jsonb_build_object('boutiques', v_n, 'produits', c.produits, 'documents', c.documents);
end;
$$;

revoke all on function prive.archiver_compte(uuid), prive.tables_boutique(), prive.inserer_lignes(text, jsonb)
  from public, anon, authenticated;
revoke all on function public.admin_comptes_supprimes(text), public.admin_restaurer_compte(uuid, text) from public, anon;
grant execute on function public.admin_comptes_supprimes(text), public.admin_restaurer_compte(uuid, text) to authenticated;

-- Purge quotidienne des archives de plus de 30 jours (pg_cron, disponible sur Supabase)
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('purger-comptes-supprimes', '30 3 * * *',
      $cron$ delete from prive.comptes_supprimes where expire_le < now() $cron$);
  end if;
end;
$$;
