-- =============================================================================
-- FacturePlus — Multi-utilisateurs
-- Rôles : proprietaire (tout, équipe, abonnement), admin = gérant (tout sauf équipe et abonnement),
-- membre = vendeur (ventes, caisse, clients, consultation des produits ; ni marges, ni trésorerie, ni achats,
-- ni dépenses ; aucune annulation ni suppression).
-- Invitations par e-mail, abonnement par siège (employés), journal d'activité.
-- Règles recopiées côté client : packages/core/src/regles-equipe.ts.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Contrôles de rôle (prive.est_admin = propriétaire ou gérant, existe déjà)
-- -----------------------------------------------------------------------------
create or replace function prive.role_dans(p_equipe uuid)
returns public.role_equipe language sql stable security definer set search_path = '' as $$
  select role from public.membres_equipe where equipe_id = p_equipe and user_id = (select auth.uid());
$$;

create or replace function prive.est_proprietaire(p_equipe uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(prive.role_dans(p_equipe) = 'proprietaire', false);
$$;

create or replace function prive.verifier_gestionnaire(p_equipe uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.verifier_membre(p_equipe);
  if not prive.est_admin(p_equipe) then
    raise exception 'Réservé au gérant ou au propriétaire de la boutique.' using errcode = '42501', hint = 'reserve_gestionnaire';
  end if;
end;
$$;

create or replace function prive.verifier_proprietaire(p_equipe uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.verifier_membre(p_equipe);
  if not prive.est_proprietaire(p_equipe) then
    raise exception 'Réservé au propriétaire de la boutique.' using errcode = '42501', hint = 'reserve_proprietaire';
  end if;
end;
$$;

grant execute on function prive.role_dans(uuid), prive.est_proprietaire(uuid), prive.verifier_gestionnaire(uuid),
  prive.verifier_proprietaire(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Sièges (abonnement par employé)
-- -----------------------------------------------------------------------------
alter table public.profils add column if not exists sieges_employes integer not null default 0 check (sieges_employes >= 0);

alter table public.paiements_abonnement
  add column if not exists type text not null default 'abonnement' check (type in ('abonnement', 'sieges')),
  add column if not exists sieges integer not null default 0 check (sieges >= 0);

-- Prix d'un siège d'employé (FCFA) : identique à PRIX_SIEGE (regles-abonnement.ts)
create or replace function public.tarifs_sieges()
returns table (plan text, prix_siege bigint)
language sql immutable set search_path = '' as $$
  values ('mensuel'::text, 1500::bigint), ('annuel', 15000)
$$;
grant execute on function public.tarifs_sieges() to anon, authenticated, service_role;

create or replace function prive.proprietaire_de(p_equipe uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select user_id from public.membres_equipe where equipe_id = p_equipe and role = 'proprietaire' limit 1;
$$;

-- Employés (membres hors propriétaire) dans la limite des sièges payés ; essai et administrateurs : illimité
create or replace function prive.sieges_ok(p_equipe uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select prive.etat_abonnement(prive.proprietaire_de(p_equipe)) in ('essai', 'admin')
    or (select count(*) from public.membres_equipe where equipe_id = p_equipe and role <> 'proprietaire')
       <= coalesce((select sieges_employes from public.profils where id = prive.proprietaire_de(p_equipe)), 0);
$$;

grant execute on function prive.proprietaire_de(uuid), prive.sieges_ok(uuid) to authenticated;

-- Écriture : abonnement du propriétaire actif, et siège payé pour un employé
create or replace function prive.exiger_abonnement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_equipe uuid;
begin
  -- Rôle service (fonctions Edge, maintenance) ou suppression de compte : pas de contrôle
  if (select auth.uid()) is null or current_setting('prive.suppression_compte', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then v_equipe := old.equipe_id; else v_equipe := new.equipe_id; end if;
  if not prive.abonnement_actif(v_equipe) then
    raise exception 'Votre accès a expiré : vos données sont en lecture seule.'
      using errcode = 'P0001', hint = 'abonnement_expire';
  end if;
  if not prive.est_proprietaire(v_equipe) and not prive.sieges_ok(v_equipe) then
    raise exception 'Siège non payé : demandez au propriétaire d''ajouter un siège à son abonnement.'
      using errcode = 'P0001', hint = 'siege_non_paye';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- -----------------------------------------------------------------------------
-- Vendeur : écritures limitées à ce qu'une vente entraîne (contrôle par déclencheur, valable aussi dans les RPC)
-- -----------------------------------------------------------------------------
create or replace function prive.exiger_gestionnaire()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_equipe uuid;
  v_ok boolean := false;
  v_statut text;
begin
  if (select auth.uid()) is null or current_setting('prive.suppression_compte', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  v_equipe := case when tg_op = 'DELETE' then old.equipe_id else new.equipe_id end;
  -- Gestionnaire : tout ; non-membre : les politiques RLS refusent ensuite
  if prive.est_admin(v_equipe) or not prive.est_membre(v_equipe) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_table_name = 'produits' then
    -- Stock modifié par une vente (quantité seulement)
    v_ok := tg_op = 'UPDATE'
      and (to_jsonb(new) - '{quantite,updated_at}'::text[]) = (to_jsonb(old) - '{quantite,updated_at}'::text[]);
  elsif tg_table_name = 'mouvements_stock' then
    v_ok := tg_op = 'INSERT' and to_jsonb(new) ->> 'document_id' is not null;
  elsif tg_table_name = 'documents' then
    -- Brouillon modifié ou validé ; document validé : encaissement, statut (sauf annulation)
    v_ok := tg_op = 'UPDATE' and new.statut <> 'annule'
      and (old.statut = 'brouillon'
           or (to_jsonb(new) - '{statut,montant_paye,updated_at}'::text[]) = (to_jsonb(old) - '{statut,montant_paye,updated_at}'::text[]));
  elsif tg_table_name = 'document_lignes' then
    select statut into v_statut from public.documents
    where id = case when tg_op = 'DELETE' then old.document_id else new.document_id end;
    v_ok := v_statut = 'brouillon';
  elsif tg_table_name in ('reglements', 'clients') then
    v_ok := tg_op <> 'DELETE';
  end if;

  if not v_ok then
    raise exception 'Action réservée au gérant ou au propriétaire de la boutique.'
      using errcode = '42501', hint = 'reserve_gestionnaire';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

do $$
declare
  t text;
begin
  -- Toute écriture réservée aux gestionnaires
  foreach t in array array[
    'parametres', 'categories', 'fournisseurs', 'produit_fournisseurs', 'achats', 'achat_lignes', 'depenses',
    'inventaires', 'inventaire_lignes', 'emplacements', 'transferts_stock', 'transfert_lignes',
    'comptes_tresorerie', 'operations_tresorerie', 'produits', 'document_lignes'
  ] loop
    execute format('drop trigger if exists b_exiger_gestionnaire on public.%I', t);
    execute format('create trigger b_exiger_gestionnaire before insert or update or delete on public.%I
      for each row execute function prive.exiger_gestionnaire()', t);
  end loop;
end;
$$;
create trigger b_exiger_gestionnaire before insert on public.mouvements_stock
  for each row execute function prive.exiger_gestionnaire();
create trigger b_exiger_gestionnaire before update or delete on public.documents
  for each row execute function prive.exiger_gestionnaire();
create trigger b_exiger_gestionnaire before delete on public.reglements
  for each row execute function prive.exiger_gestionnaire();
create trigger b_exiger_gestionnaire before delete on public.clients
  for each row execute function prive.exiger_gestionnaire();

-- -----------------------------------------------------------------------------
-- Vendeur : lectures fermées (achats, dépenses, trésorerie, inventaires, transferts, marges)
-- -----------------------------------------------------------------------------
drop policy if exists achats_lecture on public.achats;
create policy achats_lecture on public.achats for select to authenticated using (prive.est_admin(equipe_id));
drop policy if exists achat_lignes_lecture on public.achat_lignes;
create policy achat_lignes_lecture on public.achat_lignes for select to authenticated using (prive.est_admin(equipe_id));
drop policy if exists depenses_membres on public.depenses;
create policy depenses_membres on public.depenses for all to authenticated
  using (prive.est_admin(equipe_id)) with check (prive.est_admin(equipe_id));
drop policy if exists comptes_tresorerie_membres on public.comptes_tresorerie;
create policy comptes_tresorerie_membres on public.comptes_tresorerie for all to authenticated
  using (prive.est_admin(equipe_id)) with check (prive.est_admin(equipe_id));
drop policy if exists operations_tresorerie_lecture on public.operations_tresorerie;
create policy operations_tresorerie_lecture on public.operations_tresorerie for select to authenticated
  using (prive.est_admin(equipe_id));
drop policy if exists inventaires_lecture on public.inventaires;
create policy inventaires_lecture on public.inventaires for select to authenticated using (prive.est_admin(equipe_id));
drop policy if exists inventaire_lignes_lecture on public.inventaire_lignes;
create policy inventaire_lignes_lecture on public.inventaire_lignes for select to authenticated using (prive.est_admin(equipe_id));
drop policy if exists transferts_lecture on public.transferts_stock;
create policy transferts_lecture on public.transferts_stock for select to authenticated using (prive.est_admin(equipe_id));
drop policy if exists transfert_lignes_lecture on public.transfert_lignes;
create policy transfert_lignes_lecture on public.transfert_lignes for select to authenticated using (prive.est_admin(equipe_id));

-- Prix d'achat : la colonne reste lisible (les applications déjà installées lisent tous les champs des produits) ;
-- l'interface le masque au vendeur. Marges et valeur du stock au coût : masquées côté serveur (tableau de bord).

-- Trésorerie : soldes et mouvements réservés aux gestionnaires (contrôle remplacé dans la définition actuelle)
do $$
declare
  f text;
  def text;
begin
  foreach f in array array['public.soldes_tresorerie(uuid)', 'public.mouvements_tresorerie(uuid, uuid, date, date, integer)'] loop
    def := pg_get_functiondef(f::regprocedure);
    if position('prive.verifier_membre(p_equipe)' in def) = 0 then
      raise exception 'Contrôle d''accès introuvable dans %', f;
    end if;
    execute replace(def, 'prive.verifier_membre(p_equipe)', 'prive.verifier_gestionnaire(p_equipe)');
  end loop;
end;
$$;

-- Tableau de bord : marge et valeur du stock au coût masquées pour le vendeur
alter function public.resume_tableau_de_bord(uuid, date, date) rename to resume_tableau_de_bord_complet;
alter function public.resume_tableau_de_bord_complet(uuid, date, date) set schema prive;
revoke all on function prive.resume_tableau_de_bord_complet(uuid, date, date) from public, anon, authenticated;

create function public.resume_tableau_de_bord(
  p_equipe uuid,
  p_debut date default date_trunc('month', current_date)::date,
  p_fin date default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb := prive.resume_tableau_de_bord_complet(p_equipe, p_debut, p_fin);
begin
  if not prive.est_admin(p_equipe) then
    v := v || jsonb_build_object('marge_periode', null, 'valeur_stock_achat', null);
  end if;
  return v;
end;
$$;

-- -----------------------------------------------------------------------------
-- Journal d'activité (inaltérable, lu par les gestionnaires)
-- -----------------------------------------------------------------------------
create table public.journal_activite (
  id          bigint generated always as identity primary key,
  equipe_id   uuid not null references public.equipes (id) on delete cascade,
  user_id     uuid references auth.users (id) on delete set null,
  action      text not null check (length(action) <= 40),
  objet_type  text check (objet_type is null or length(objet_type) <= 40),
  objet_id    text check (objet_id is null or length(objet_id) <= 60),
  libelle     text not null check (length(libelle) <= 300),
  details     jsonb,
  created_at  timestamptz not null default now()
);
create index journal_activite_equipe_idx on public.journal_activite (equipe_id, created_at desc);

alter table public.journal_activite enable row level security;
revoke all on public.journal_activite from anon, authenticated;
grant select on public.journal_activite to authenticated;
create policy journal_lecture on public.journal_activite for select to authenticated using (prive.est_admin(equipe_id));

create or replace function prive.journaliser(
  p_equipe uuid, p_action text, p_objet_type text, p_objet_id text, p_libelle text, p_details jsonb default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('prive.suppression_compte', true) = 'on' then return; end if;
  insert into public.journal_activite (equipe_id, user_id, action, objet_type, objet_id, libelle, details)
  values (p_equipe, (select auth.uid()), p_action, p_objet_type, p_objet_id, left(p_libelle, 300), p_details);
end;
$$;

create or replace function prive.libelle_document(d public.documents)
returns text language sql immutable set search_path = '' as $$
  select case d.type when 'facture' then 'Facture' when 'proforma' then 'Proforma' else 'Bon de livraison' end
    || ' ' || coalesce(d.numero, '(brouillon)');
$$;

create or replace function prive.journal_declencheur()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  n jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  o jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_equipe uuid := coalesce(n, o) ->> 'equipe_id';
  v_nom text;
  v_doc public.documents;
begin
  if current_setting('prive.suppression_compte', true) = 'on' then return null; end if;

  if tg_table_name = 'documents' then
    if tg_op = 'DELETE' then
      perform prive.journaliser(v_equipe, 'document_supprime', 'document', o ->> 'id',
        prive.libelle_document(old) || ' supprimé(e)', jsonb_build_object('total', old.total));
    elsif new.statut = 'annule' and old.statut <> 'annule' then
      perform prive.journaliser(v_equipe, 'document_annule', 'document', n ->> 'id',
        prive.libelle_document(new) || ' annulé(e)', jsonb_build_object('total', new.total));
    elsif old.statut in ('emis', 'paye') and new.total <> old.total then
      perform prive.journaliser(v_equipe, 'document_modifie', 'document', n ->> 'id',
        prive.libelle_document(new) || ' modifié(e) : ' || old.total || ' → ' || new.total,
        jsonb_build_object('avant', old.total, 'apres', new.total));
    end if;
  elsif tg_table_name = 'reglements' then
    select * into v_doc from public.documents where id = old.document_id;
    perform prive.journaliser(v_equipe, 'reglement_supprime', 'document', o ->> 'document_id',
      'Règlement de ' || old.montant || ' supprimé sur ' || coalesce(prive.libelle_document(v_doc), 'un document'),
      jsonb_build_object('montant', old.montant, 'mode', old.mode));
  elsif tg_table_name = 'mouvements_stock' then
    -- Mouvements manuels seulement (ventes, achats, inventaires, transferts, import : journalisés ailleurs ou non)
    if new.document_id is null and new.achat_id is null and new.inventaire_id is null
       and coalesce(new.reference, '') not like 'TR-%' and coalesce(new.motif, '') not in ('Stock initial', 'Import') then
      select nom into v_nom from public.produits where id = new.produit_id;
      perform prive.journaliser(v_equipe, 'mouvement_stock', 'produit', new.produit_id::text,
        case new.type when 'entree' then 'Entrée' when 'sortie' then 'Sortie' else 'Ajustement' end
          || ' de stock : ' || coalesce(v_nom, 'produit') || ' '
          || case when new.variation > 0 then '+' else '' end || rtrim(to_char(new.variation, 'FM999999990.###'), '.')
          || coalesce(' (' || new.motif || ')', ''),
        jsonb_build_object('avant', new.quantite_avant, 'apres', new.quantite_apres));
    end if;
  elsif tg_table_name = 'inventaires' then
    if new.statut = 'cloture' and old.statut <> 'cloture' then
      perform prive.journaliser(v_equipe, 'inventaire_cloture', 'inventaire', n ->> 'id',
        'Inventaire ' || coalesce(new.reference, '') || ' clôturé', null);
    end if;
  elsif tg_table_name = 'transferts_stock' then
    perform prive.journaliser(v_equipe, 'transfert_stock', 'transfert', n ->> 'id', 'Transfert de stock ' || new.numero, null);
  elsif tg_table_name = 'operations_tresorerie' then
    select nom into v_nom from public.comptes_tresorerie where id = new.compte_id;
    perform prive.journaliser(v_equipe, 'operation_tresorerie', 'compte', new.compte_id::text,
      case new.type when 'apport' then 'Apport' when 'retrait' then 'Retrait' when 'transfert' then 'Transfert'
        when 'cloture' then 'Clôture de caisse' else 'Ajustement' end || ' ' || new.montant || ' sur ' || coalesce(v_nom, 'un compte') || coalesce(' (' || new.libelle || ')', ''),
      jsonb_build_object('montant', new.montant, 'type', new.type));
  elsif tg_table_name = 'produits' then
    if tg_op = 'DELETE' then
      perform prive.journaliser(v_equipe, 'produit_supprime', 'produit', o ->> 'id', 'Produit supprimé : ' || old.nom, null);
    elsif new.prix_vente <> old.prix_vente or new.prix_achat <> old.prix_achat then
      perform prive.journaliser(v_equipe, 'prix_modifie', 'produit', n ->> 'id',
        'Prix de ' || new.nom || ' : vente ' || old.prix_vente || ' → ' || new.prix_vente
          || case when new.prix_achat <> old.prix_achat then ', achat ' || old.prix_achat || ' → ' || new.prix_achat else '' end,
        null);
    end if;
  elsif tg_table_name = 'depenses' then
    perform prive.journaliser(v_equipe, 'depense_supprimee', 'depense', o ->> 'id',
      'Dépense supprimée : ' || old.commercant || ' (' || old.montant || ')', null);
  elsif tg_table_name = 'achats' then
    if new.statut = 'annule' and old.statut <> 'annule' then
      perform prive.journaliser(v_equipe, 'achat_annule', 'achat', n ->> 'id', 'Achat ' || coalesce(new.numero, '') || ' annulé', null);
    end if;
  elsif tg_table_name = 'membres_equipe' then
    select coalesce(nullif(trim(nom_complet), ''), email) into v_nom from public.profils
    where id = (coalesce(n, o) ->> 'user_id')::uuid;
    if tg_op = 'INSERT' and new.role <> 'proprietaire' then
      perform prive.journaliser(v_equipe, 'membre_ajoute', 'membre', n ->> 'user_id',
        coalesce(v_nom, 'Un utilisateur') || ' a rejoint la boutique (' || new.role || ')', null);
    elsif tg_op = 'UPDATE' and new.role <> old.role then
      perform prive.journaliser(v_equipe, 'role_modifie', 'membre', n ->> 'user_id',
        'Rôle de ' || coalesce(v_nom, 'un membre') || ' : ' || old.role || ' → ' || new.role, null);
    elsif tg_op = 'DELETE' and old.role <> 'proprietaire' then
      perform prive.journaliser(v_equipe, 'membre_retire', 'membre', o ->> 'user_id',
        coalesce(v_nom, 'Un membre') || ' ne fait plus partie de la boutique', null);
    end if;
  end if;
  return null;
end;
$$;

create trigger journal after update or delete on public.documents for each row execute function prive.journal_declencheur();
create trigger journal after delete on public.reglements for each row execute function prive.journal_declencheur();
create trigger journal after insert on public.mouvements_stock for each row execute function prive.journal_declencheur();
create trigger journal after update on public.inventaires for each row execute function prive.journal_declencheur();
create trigger journal after insert on public.transferts_stock for each row execute function prive.journal_declencheur();
create trigger journal after insert on public.operations_tresorerie for each row execute function prive.journal_declencheur();
create trigger journal after update or delete on public.produits for each row execute function prive.journal_declencheur();
create trigger journal after delete on public.depenses for each row execute function prive.journal_declencheur();
create trigger journal after update on public.achats for each row execute function prive.journal_declencheur();
create trigger journal after insert or update or delete on public.membres_equipe for each row execute function prive.journal_declencheur();

-- Journal lisible (nom de l'auteur), filtres facultatifs
create or replace function public.journal_equipe(
  p_equipe uuid, p_utilisateur uuid default null, p_du date default null, p_au date default null, p_limite integer default 200
) returns table (id bigint, created_at timestamptz, user_id uuid, auteur text, action text, objet_type text, objet_id text,
  libelle text, details jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.verifier_gestionnaire(p_equipe);
  return query
  select j.id, j.created_at, j.user_id, coalesce(nullif(trim(p.nom_complet), ''), p.email, 'Utilisateur supprimé'),
    j.action, j.objet_type, j.objet_id, j.libelle, j.details
  from public.journal_activite j left join public.profils p on p.id = j.user_id
  where j.equipe_id = p_equipe
    and (p_utilisateur is null or j.user_id = p_utilisateur)
    and (p_du is null or j.created_at >= p_du)
    and (p_au is null or j.created_at < p_au + 1)
  order by j.created_at desc, j.id desc
  limit least(greatest(coalesce(p_limite, 200), 1), 1000);
end;
$$;

-- -----------------------------------------------------------------------------
-- Membres et invitations
-- -----------------------------------------------------------------------------
create or replace function public.membres_de_equipe(p_equipe uuid)
returns table (membre_id uuid, user_id uuid, role public.role_equipe, nom text, email text, depuis timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.verifier_membre(p_equipe);
  return query
  select m.id, m.user_id, m.role, coalesce(nullif(trim(p.nom_complet), ''), split_part(coalesce(p.email, u.email), '@', 1)),
    coalesce(p.email, u.email)::text, m.created_at
  from public.membres_equipe m
  left join public.profils p on p.id = m.user_id
  left join auth.users u on u.id = m.user_id
  where m.equipe_id = p_equipe
  order by case m.role when 'proprietaire' then 0 when 'admin' then 1 else 2 end, m.created_at;
end;
$$;

create table public.invitations_equipe (
  id           uuid primary key default gen_random_uuid(),
  equipe_id    uuid not null references public.equipes (id) on delete cascade,
  email        text not null check (email = lower(trim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  role         public.role_equipe not null default 'membre' check (role <> 'proprietaire'),
  invite_par   uuid references auth.users (id) on delete set null,
  expire_le    timestamptz not null default now() + interval '14 days',
  acceptee_le  timestamptz,
  created_at   timestamptz not null default now()
);
create unique index invitations_en_attente on public.invitations_equipe (equipe_id, email) where acceptee_le is null;
create index invitations_email_idx on public.invitations_equipe (email) where acceptee_le is null;

alter table public.invitations_equipe enable row level security;
revoke all on public.invitations_equipe from anon, authenticated;
grant select on public.invitations_equipe to authenticated;
create policy invitations_lecture on public.invitations_equipe for select to authenticated using (prive.est_admin(equipe_id));

create or replace function prive.email_courant()
returns text language sql stable security definer set search_path = '' as $$
  select lower(trim(email)) from auth.users where id = (select auth.uid());
$$;

-- Sièges de l'équipe : payés, utilisés (employés), invitations en attente ; illimité pendant l'essai
create or replace function public.sieges_equipe(p_equipe uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_proprio uuid := prive.proprietaire_de(p_equipe);
  p public.profils;
begin
  perform prive.verifier_membre(p_equipe);
  select * into p from public.profils where id = v_proprio;
  return jsonb_build_object(
    'payes', coalesce(p.sieges_employes, 0),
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
    raise exception 'Tous vos sièges sont utilisés : ajoutez un siège à votre abonnement pour inviter un employé.'
      using errcode = 'P0001', hint = 'sieges_complets';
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

create or replace function public.annuler_invitation(p_invitation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  i public.invitations_equipe;
begin
  select * into i from public.invitations_equipe where id = p_invitation;
  if i.id is null then raise exception 'Invitation introuvable'; end if;
  perform prive.verifier_proprietaire(i.equipe_id);
  delete from public.invitations_equipe where id = p_invitation and acceptee_le is null;
end;
$$;

-- Invitations en attente pour l'utilisateur connecté (d'après son e-mail)
create or replace function public.mes_invitations()
returns table (id uuid, equipe_id uuid, equipe_nom text, role public.role_equipe, invite_par text, expire_le timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, i.equipe_id, e.nom, i.role, coalesce(nullif(trim(p.nom_complet), ''), p.email), i.expire_le
  from public.invitations_equipe i
  join public.equipes e on e.id = i.equipe_id
  left join public.profils p on p.id = i.invite_par
  where i.email = prive.email_courant() and i.acceptee_le is null and i.expire_le > now()
    and not exists (select 1 from public.membres_equipe m where m.equipe_id = i.equipe_id and m.user_id = (select auth.uid()))
  order by i.created_at desc;
$$;

create or replace function public.accepter_invitation(p_invitation uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  i public.invitations_equipe;
begin
  if (select auth.uid()) is null then raise exception 'Connectez-vous pour accepter l''invitation' using errcode = '42501'; end if;
  select * into i from public.invitations_equipe where id = p_invitation for update;
  if i.id is null or i.acceptee_le is not null then raise exception 'Invitation introuvable ou déjà utilisée'; end if;
  if i.expire_le <= now() then raise exception 'Invitation expirée : demandez une nouvelle invitation'; end if;
  if i.email <> prive.email_courant() then
    raise exception 'Cette invitation a été envoyée à une autre adresse e-mail (%)', i.email using errcode = '42501';
  end if;
  insert into public.membres_equipe (equipe_id, user_id, role) values (i.equipe_id, (select auth.uid()), i.role)
  on conflict do nothing;
  update public.invitations_equipe set acceptee_le = now() where id = p_invitation;
  return i.equipe_id;
end;
$$;

create or replace function public.changer_role_membre(p_membre uuid, p_role public.role_equipe)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.membres_equipe;
begin
  select * into m from public.membres_equipe where id = p_membre;
  if m.id is null then raise exception 'Membre introuvable'; end if;
  perform prive.verifier_proprietaire(m.equipe_id);
  if m.role = 'proprietaire' or p_role = 'proprietaire' then
    raise exception 'Le rôle de propriétaire ne peut pas être changé ici';
  end if;
  update public.membres_equipe set role = p_role where id = p_membre;
end;
$$;

create or replace function public.retirer_membre(p_membre uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.membres_equipe;
begin
  select * into m from public.membres_equipe where id = p_membre;
  if m.id is null then raise exception 'Membre introuvable'; end if;
  if m.user_id = (select auth.uid()) then
    -- Un employé quitte la boutique
    if m.role = 'proprietaire' then raise exception 'Le propriétaire ne peut pas quitter sa boutique'; end if;
  else
    perform prive.verifier_proprietaire(m.equipe_id);
    if m.role = 'proprietaire' then raise exception 'Le propriétaire ne peut pas être retiré'; end if;
  end if;
  delete from public.membres_equipe where id = p_membre;
end;
$$;

-- Équipes de l'utilisateur, avec l'état de son siège (employé au-delà des sièges payés)
create or replace function public.mes_equipes()
returns table (id uuid, nom text, role public.role_equipe)
language sql stable security definer set search_path = '' as $$
  select e.id, e.nom, m.role
  from public.membres_equipe m join public.equipes e on e.id = m.equipe_id
  where m.user_id = (select auth.uid())
  order by (m.role = 'proprietaire') desc, m.created_at;
$$;

-- -----------------------------------------------------------------------------
-- Paiement des sièges
-- -----------------------------------------------------------------------------
-- Montant d'un paiement pour l'utilisateur connecté :
--   'abonnement' : base du plan + sièges × prix du siège ;
--   'sieges' : sièges ajoutés en cours d'abonnement, au prorata des jours restants (arrondi à la centaine supérieure).
-- Règle recopiée dans montantPaiement (regles-abonnement.ts).
-- p_utilisateur : seulement pour le rôle service (fonction Edge de paiement) ; un utilisateur connecté calcule pour lui.
create or replace function public.montant_paiement_abonnement(
  p_type text, p_plan text, p_sieges integer default 0, p_utilisateur uuid default null
) returns bigint language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := coalesce((select auth.uid()), p_utilisateur);
  p public.profils;
  v_base bigint;
  v_duree integer;
  v_siege bigint;
  v_jours integer;
begin
  if v_uid is null then raise exception 'Connectez-vous' using errcode = '42501'; end if;
  if coalesce(p_sieges, 0) < 0 or p_sieges > 100 then raise exception 'Nombre de sièges invalide'; end if;
  select * into p from public.profils where id = v_uid;
  if p_type = 'abonnement' then
    select montant, duree_jours into v_base, v_duree from public.tarifs_abonnement() where plan = p_plan;
    select prix_siege into v_siege from public.tarifs_sieges() where plan = p_plan;
    if v_base is null then raise exception 'Formule inconnue'; end if;
    return v_base + coalesce(p_sieges, 0) * v_siege;
  elsif p_type = 'sieges' then
    if coalesce(p_sieges, 0) < 1 then raise exception 'Indiquez au moins un siège'; end if;
    if p.abonnement_statut <> 'actif' or p.abonnement_fin is null or p.abonnement_fin < current_date then
      raise exception 'Abonnez-vous d''abord : les sièges s''ajoutent à un abonnement en cours';
    end if;
    select duree_jours into v_duree from public.tarifs_abonnement() where plan = p.abonnement_plan;
    select prix_siege into v_siege from public.tarifs_sieges() where plan = p.abonnement_plan;
    v_jours := least(greatest(p.abonnement_fin - current_date, 1), v_duree);
    return ceil(p_sieges * v_siege * v_jours::numeric / v_duree / 100) * 100;
  end if;
  raise exception 'Type de paiement inconnu';
end;
$$;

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

  if v_paiement.type = 'sieges' then
    update public.profils set sieges_employes = sieges_employes + v_paiement.sieges where id = v_paiement.utilisateur_id;
    return true;
  end if;

  select duree_jours into v_jours from public.tarifs_abonnement() where plan = v_paiement.plan;
  select * into v_profil from public.profils where id = v_paiement.utilisateur_id for update;
  v_base := current_date;
  if v_profil.abonnement_statut = 'actif' and v_profil.abonnement_fin > current_date then
    v_base := v_profil.abonnement_fin;
  end if;
  update public.profils
  set abonnement_statut = 'actif', abonnement_plan = v_paiement.plan, abonnement_fin = v_base + v_jours,
      sieges_employes = v_paiement.sieges
  where id = v_paiement.utilisateur_id;
  return true;
end;
$$;

-- -----------------------------------------------------------------------------
-- Droits d'exécution
-- -----------------------------------------------------------------------------
revoke all on function prive.exiger_gestionnaire(), prive.journal_declencheur(), prive.journaliser(uuid, text, text, text, text, jsonb),
  prive.libelle_document(public.documents), prive.email_courant() from public, anon, authenticated;
revoke all on function public.resume_tableau_de_bord(uuid, date, date),
  public.journal_equipe(uuid, uuid, date, date, integer), public.membres_de_equipe(uuid), public.sieges_equipe(uuid),
  public.inviter_membre(uuid, text, public.role_equipe), public.annuler_invitation(uuid), public.mes_invitations(),
  public.accepter_invitation(uuid), public.changer_role_membre(uuid, public.role_equipe), public.retirer_membre(uuid),
  public.mes_equipes(), public.montant_paiement_abonnement(text, text, integer, uuid) from public, anon;
grant execute on function public.resume_tableau_de_bord(uuid, date, date),
  public.journal_equipe(uuid, uuid, date, date, integer), public.membres_de_equipe(uuid), public.sieges_equipe(uuid),
  public.inviter_membre(uuid, text, public.role_equipe), public.annuler_invitation(uuid), public.mes_invitations(),
  public.accepter_invitation(uuid), public.changer_role_membre(uuid, public.role_equipe), public.retirer_membre(uuid),
  public.mes_equipes(), public.montant_paiement_abonnement(text, text, integer, uuid) to authenticated;
grant execute on function public.montant_paiement_abonnement(text, text, integer, uuid) to service_role;
revoke all on function public.activer_paiement_abonnement(uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.activer_paiement_abonnement(uuid, bigint, text) to service_role;
