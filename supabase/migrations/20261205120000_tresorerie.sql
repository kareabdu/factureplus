-- =============================================================================
-- FacturePlus — Trésorerie : caisse, Wave, Orange Money, banque (repris de Facturall, sans comptabilité)
--
-- • comptes_tresorerie     : comptes de l'équipe (Caisse, Wave, Orange Money, Banque créés d'office), solde initial,
--                            emplacement facultatif (une caisse par boutique)
-- • reglements, depenses, achats : + compte_id, rempli d'après le mode de paiement s'il n'est pas choisi
--                            (espèces → caisse, wave → Wave, orange_money → Orange Money, carte / virement /
--                            chèque → banque, crédit → aucun compte)
-- • operations_tresorerie  : apports, retraits, transferts entre comptes, ajustements et clôtures de caisse
--                            (inaltérables, écrites par RPC)
-- • public.soldes_tresorerie / public.mouvements_tresorerie : soldes et mouvements calculés à partir de toutes
--   les origines (encaissements de factures non annulées, dépenses, achats réceptionnés payés, opérations)
-- =============================================================================

create table public.comptes_tresorerie (
  id              uuid primary key default gen_random_uuid(),
  equipe_id       uuid not null references public.equipes (id) on delete cascade,
  nom             text not null check (length(trim(nom)) between 1 and 100),
  type            text not null check (type in ('especes', 'wave', 'orange_money', 'banque', 'autre')),
  emplacement_id  uuid,
  solde_initial   bigint not null default 0,
  actif           boolean not null default true,
  created_at      timestamptz not null default now(),
  unique (id, equipe_id),
  unique (equipe_id, nom),
  foreign key (emplacement_id, equipe_id) references public.emplacements (id, equipe_id)
);

create table public.operations_tresorerie (
  id               uuid primary key default gen_random_uuid(),
  equipe_id        uuid not null references public.equipes (id) on delete cascade,
  compte_id        uuid not null,
  type             text not null check (type in ('apport', 'retrait', 'transfert', 'ajustement', 'cloture')),
  -- Montant signé : + entrée d'argent, − sortie
  montant          bigint not null,
  date             date not null default current_date,
  libelle          text check (libelle is null or length(libelle) <= 200),
  -- Transfert : les deux opérations partagent le même groupe ; clôture : solde attendu et montant compté
  groupe           uuid,
  solde_attendu    bigint,
  montant_compte   bigint,
  user_id          uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  check (montant <> 0 or type = 'cloture'),
  foreign key (compte_id, equipe_id) references public.comptes_tresorerie (id, equipe_id)
);
create index operations_tresorerie_compte_idx on public.operations_tresorerie (compte_id, date desc);

alter table public.reglements add column compte_id uuid,
  add foreign key (compte_id, equipe_id) references public.comptes_tresorerie (id, equipe_id);
alter table public.depenses add column compte_id uuid,
  add foreign key (compte_id, equipe_id) references public.comptes_tresorerie (id, equipe_id);
alter table public.achats add column compte_id uuid,
  add foreign key (compte_id, equipe_id) references public.comptes_tresorerie (id, equipe_id);

-- -----------------------------------------------------------------------------
-- Comptes par défaut et compte d'un mode de paiement
-- -----------------------------------------------------------------------------
create or replace function prive.comptes_par_defaut(p_equipe uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.comptes_tresorerie where equipe_id = p_equipe) then return; end if;
  insert into public.comptes_tresorerie (equipe_id, nom, type) values
    (p_equipe, 'Caisse', 'especes'), (p_equipe, 'Wave', 'wave'),
    (p_equipe, 'Orange Money', 'orange_money'), (p_equipe, 'Banque', 'banque')
  on conflict do nothing;
end;
$$;

create or replace function prive.type_compte_du_mode(p_mode text)
returns text language sql immutable set search_path = '' as $$
  select case p_mode
    when 'especes' then 'especes' when 'wave' then 'wave' when 'orange_money' then 'orange_money'
    when 'carte' then 'banque' when 'virement' then 'banque' when 'cheque' then 'banque'
    when 'credit' then null else 'especes' end;
$$;

-- Premier compte actif du type correspondant au mode (comptes par défaut créés au besoin) ; crédit : aucun
create or replace function prive.compte_pour_mode(p_equipe uuid, p_mode text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_type text := prive.type_compte_du_mode(p_mode);
  v uuid;
begin
  if p_mode is null or v_type is null then return null; end if;
  perform prive.comptes_par_defaut(p_equipe);
  select id into v from public.comptes_tresorerie
  where equipe_id = p_equipe and type = v_type and actif order by created_at, nom limit 1;
  if v is null then
    select id into v from public.comptes_tresorerie
    where equipe_id = p_equipe and type = 'especes' and actif order by created_at, nom limit 1;
  end if;
  return v;
end;
$$;

-- Compte rempli d'après le mode (à la création, ou quand le mode change sans que le compte soit choisi)
create or replace function prive.affecter_compte()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  -- Colonne du mode selon la table (lue en jsonb : les trois tables n'ont pas les mêmes colonnes)
  v_colonne text := case tg_table_name when 'depenses' then 'moyen_paiement' when 'achats' then 'mode_paiement' else 'mode' end;
  v_mode text := to_jsonb(new) ->> v_colonne;
  v_ancien text;
begin
  if tg_op = 'INSERT' then
    if new.compte_id is null then new.compte_id := prive.compte_pour_mode(new.equipe_id, v_mode); end if;
  else
    v_ancien := to_jsonb(old) ->> v_colonne;
    if v_mode is distinct from v_ancien and new.compte_id is not distinct from old.compte_id then
      new.compte_id := prive.compte_pour_mode(new.equipe_id, v_mode);
    end if;
  end if;
  -- Compte d'une autre équipe refusé (la clé étrangère composite le garantit aussi)
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Reprise de l'existant
-- -----------------------------------------------------------------------------
do $$
declare
  e uuid;
begin
  for e in select id from public.equipes loop perform prive.comptes_par_defaut(e); end loop;
end;
$$;

update public.reglements r set compte_id = prive.compte_pour_mode(r.equipe_id, r.mode::text) where compte_id is null;
update public.depenses d set compte_id = prive.compte_pour_mode(d.equipe_id, d.moyen_paiement) where compte_id is null;
update public.achats a set compte_id = prive.compte_pour_mode(a.equipe_id, a.mode_paiement::text) where compte_id is null;

create trigger reglements_compte before insert or update on public.reglements
  for each row execute function prive.affecter_compte();
create trigger depenses_compte before insert or update on public.depenses
  for each row execute function prive.affecter_compte();
create trigger achats_compte before insert or update on public.achats
  for each row execute function prive.affecter_compte();

-- -----------------------------------------------------------------------------
-- Mouvements et soldes
-- -----------------------------------------------------------------------------
create or replace function public.mouvements_tresorerie(
  p_equipe uuid, p_compte uuid default null, p_du date default null, p_au date default null, p_limite int default 500
) returns table (
  date date, created_at timestamptz, compte_id uuid, montant bigint, origine text, libelle text, reference text,
  document_id uuid, achat_id uuid, depense_id uuid, operation_id uuid
) language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.verifier_membre(p_equipe);
  return query
  select * from (
    select r.date, r.created_at, r.compte_id, r.montant, 'encaissement'::text,
      'Encaissement · ' || coalesce(nullif(d.client_nom, ''), 'Client'), coalesce(d.numero, r.reference),
      d.id, null::uuid, null::uuid, null::uuid
    from public.reglements r join public.documents d on d.id = r.document_id
    where r.equipe_id = p_equipe and r.compte_id is not null and d.statut <> 'annule'
    union all
    select x.date_depense, x.created_at, x.compte_id, -x.montant, 'depense',
      'Dépense · ' || x.commercant, null, null, null, x.id, null
    from public.depenses x where x.equipe_id = p_equipe and x.compte_id is not null
    union all
    select a.date, coalesce(a.recu_le, a.created_at), a.compte_id, -a.montant_paye, 'achat',
      'Achat · ' || coalesce(nullif(a.fournisseur_nom, ''), 'Fournisseur'), a.numero, null, a.id, null, null
    from public.achats a
    where a.equipe_id = p_equipe and a.statut = 'recu' and a.montant_paye > 0 and a.compte_id is not null
    union all
    select o.date, o.created_at, o.compte_id, o.montant, o.type,
      coalesce(o.libelle, initcap(o.type)), null, null, null, null, o.id
    from public.operations_tresorerie o where o.equipe_id = p_equipe and (o.montant <> 0)
  ) m (date, created_at, compte_id, montant, origine, libelle, reference, document_id, achat_id, depense_id, operation_id)
  where (p_compte is null or m.compte_id = p_compte)
    and (p_du is null or m.date >= p_du) and (p_au is null or m.date <= p_au)
  order by m.date desc, m.created_at desc
  limit greatest(coalesce(p_limite, 500), 1);
end;
$$;

create or replace function prive.solde_compte(p_compte uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select c.solde_initial
    + coalesce((select sum(r.montant) from public.reglements r join public.documents d on d.id = r.document_id
                where r.compte_id = c.id and d.statut <> 'annule'), 0)
    - coalesce((select sum(x.montant) from public.depenses x where x.compte_id = c.id), 0)
    - coalesce((select sum(a.montant_paye) from public.achats a where a.compte_id = c.id and a.statut = 'recu'), 0)
    + coalesce((select sum(o.montant) from public.operations_tresorerie o where o.compte_id = c.id), 0)
  from public.comptes_tresorerie c where c.id = p_compte;
$$;

create or replace function public.soldes_tresorerie(p_equipe uuid)
returns table (compte_id uuid, solde bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform prive.verifier_membre(p_equipe);
  perform prive.comptes_par_defaut(p_equipe);
  return query select c.id, prive.solde_compte(c.id) from public.comptes_tresorerie c where c.equipe_id = p_equipe;
end;
$$;

-- -----------------------------------------------------------------------------
-- Opérations
-- -----------------------------------------------------------------------------
-- Apport (+), retrait (−) ou ajustement (montant signé)
create or replace function public.operation_tresorerie(
  p_compte uuid, p_type text, p_montant bigint, p_libelle text default null, p_date date default current_date
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  c public.comptes_tresorerie;
  v_id uuid;
begin
  select * into c from public.comptes_tresorerie where id = p_compte;
  if c.id is null then raise exception 'Compte introuvable'; end if;
  perform prive.verifier_membre(c.equipe_id);
  if p_type not in ('apport', 'retrait', 'ajustement') then raise exception 'Opération invalide'; end if;
  if p_montant is null or p_montant = 0 or (p_type <> 'ajustement' and p_montant < 0) then
    raise exception 'Montant invalide' using errcode = 'P0001';
  end if;
  insert into public.operations_tresorerie (equipe_id, compte_id, type, montant, date, libelle, user_id)
  values (c.equipe_id, c.id, p_type, case when p_type = 'retrait' then -p_montant else p_montant end,
    coalesce(p_date, current_date), nullif(trim(p_libelle), ''), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.transfert_tresorerie(
  p_source uuid, p_destination uuid, p_montant bigint, p_libelle text default null, p_date date default current_date
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  s public.comptes_tresorerie;
  d public.comptes_tresorerie;
  v_groupe uuid := gen_random_uuid();
begin
  select * into s from public.comptes_tresorerie where id = p_source;
  select * into d from public.comptes_tresorerie where id = p_destination;
  if s.id is null or d.id is null or s.equipe_id <> d.equipe_id then raise exception 'Compte introuvable'; end if;
  perform prive.verifier_membre(s.equipe_id);
  if s.id = d.id then raise exception 'Choisissez deux comptes différents' using errcode = 'P0001'; end if;
  if p_montant is null or p_montant <= 0 then raise exception 'Montant invalide' using errcode = 'P0001'; end if;
  insert into public.operations_tresorerie (equipe_id, compte_id, type, montant, date, libelle, groupe, user_id) values
    (s.equipe_id, s.id, 'transfert', -p_montant, coalesce(p_date, current_date),
      coalesce(nullif(trim(p_libelle), ''), 'Transfert vers ' || d.nom), v_groupe, (select auth.uid())),
    (s.equipe_id, d.id, 'transfert', p_montant, coalesce(p_date, current_date),
      coalesce(nullif(trim(p_libelle), ''), 'Transfert depuis ' || s.nom), v_groupe, (select auth.uid()));
  return v_groupe;
end;
$$;

-- Clôture de caisse : le montant compté devient le solde ; l'écart est enregistré (historique des clôtures)
create or replace function public.cloturer_caisse(p_compte uuid, p_montant_compte bigint, p_libelle text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  c public.comptes_tresorerie;
  v_solde bigint;
begin
  select * into c from public.comptes_tresorerie where id = p_compte for update;
  if c.id is null then raise exception 'Compte introuvable'; end if;
  perform prive.verifier_membre(c.equipe_id);
  if p_montant_compte is null then raise exception 'Montant invalide' using errcode = 'P0001'; end if;
  v_solde := prive.solde_compte(c.id);
  insert into public.operations_tresorerie (equipe_id, compte_id, type, montant, libelle, solde_attendu, montant_compte, user_id)
  values (c.equipe_id, c.id, 'cloture', p_montant_compte - v_solde,
    coalesce(nullif(trim(p_libelle), ''), case when p_montant_compte = v_solde then 'Clôture de caisse' else 'Clôture de caisse (écart)' end),
    v_solde, p_montant_compte, (select auth.uid()));
  return p_montant_compte - v_solde;
end;
$$;

-- Encaissement : compte facultatif (sinon d'après le mode)
drop function public.enregistrer_reglement(uuid, bigint, public.mode_paiement, date, text);
create function public.enregistrer_reglement(
  p_document uuid, p_montant bigint, p_mode public.mode_paiement default 'especes',
  p_date date default current_date, p_reference text default null, p_compte uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  d public.documents;
  v_id uuid;
begin
  select * into d from public.documents where id = p_document for update;
  perform prive.verifier_membre(d.equipe_id);
  if d.type <> 'facture' or d.statut <> 'emis' then
    raise exception 'Seule une facture validée non soldée peut recevoir un règlement';
  end if;
  if p_montant is null or p_montant <= 0 then raise exception 'Montant invalide'; end if;
  if p_montant > d.total - d.montant_paye then
    raise exception 'Le règlement dépasse le reste à payer (%)', d.total - d.montant_paye;
  end if;
  if p_compte is not null and not exists (
    select 1 from public.comptes_tresorerie where id = p_compte and equipe_id = d.equipe_id and actif) then
    raise exception 'Compte introuvable ou désactivé';
  end if;
  insert into public.reglements (document_id, equipe_id, montant, mode, date, reference, user_id, compte_id)
  values (p_document, d.equipe_id, p_montant, p_mode, coalesce(p_date, current_date),
    nullif(trim(p_reference), ''), (select auth.uid()), p_compte)
  returning id into v_id;
  update public.documents set montant_paye = montant_paye + p_montant,
    statut = case when montant_paye + p_montant >= total then 'paye'::public.statut_document else statut end
  where id = p_document;
  return v_id;
end;
$$;

-- Achats : compte de paiement choisi (p_entete.compte_id, facultatif ; sinon d'après le mode)
create or replace function public.enregistrer_achat(p_equipe uuid, p_id uuid, p_entete jsonb, p_lignes jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_id;
  a public.achats;
  l jsonb;
  v_pos int := 0;
  v_fournisseur uuid := nullif(p_entete ->> 'fournisseur_id', '')::uuid;
  v_nom text := trim(coalesce(p_entete ->> 'fournisseur_nom', ''));
  v_emplacement uuid;
  v_compte uuid := nullif(p_entete ->> 'compte_id', '')::uuid;
begin
  perform prive.verifier_membre(p_equipe);
  v_emplacement := prive.verifier_emplacement(p_equipe, nullif(p_entete ->> 'emplacement_id', '')::uuid);
  if v_compte is not null and not exists (
    select 1 from public.comptes_tresorerie where id = v_compte and equipe_id = p_equipe and actif) then
    raise exception 'Compte introuvable ou désactivé';
  end if;
  if v_fournisseur is not null and v_nom = '' then
    select nom into v_nom from public.fournisseurs where id = v_fournisseur and equipe_id = p_equipe;
  end if;
  if v_id is null then
    insert into public.achats (equipe_id, user_id) values (p_equipe, (select auth.uid())) returning id into v_id;
  else
    select * into a from public.achats where id = v_id and equipe_id = p_equipe for update;
    if a.id is null then raise exception 'Achat introuvable'; end if;
    if a.statut <> 'brouillon' then raise exception 'Achat réceptionné : il ne peut plus être modifié'; end if;
  end if;

  update public.achats set
    fournisseur_id = v_fournisseur,
    fournisseur_nom = v_nom,
    date = coalesce(nullif(p_entete ->> 'date', '')::date, current_date),
    reference_fournisseur = nullif(trim(p_entete ->> 'reference_fournisseur'), ''),
    mode_paiement = coalesce(nullif(p_entete ->> 'mode_paiement', '')::public.mode_paiement, 'especes'),
    montant_paye = coalesce((p_entete ->> 'montant_paye')::bigint, 0),
    notes = nullif(p_entete ->> 'notes', ''),
    emplacement_id = v_emplacement
  where id = v_id;
  -- Compte choisi : il remplace celui déduit du mode (déclencheur achats_compte)
  if v_compte is not null then update public.achats set compte_id = v_compte where id = v_id; end if;

  delete from public.achat_lignes where achat_id = v_id;
  for l in select * from jsonb_array_elements(coalesce(p_lignes, '[]'::jsonb)) loop
    insert into public.achat_lignes (achat_id, equipe_id, position, produit_id, quantite, cout_unitaire, total)
    values (v_id, p_equipe, v_pos, (l ->> 'produit_id')::uuid, (l ->> 'quantite')::numeric,
      (l ->> 'cout_unitaire')::bigint, round((l ->> 'cout_unitaire')::bigint * (l ->> 'quantite')::numeric));
    v_pos := v_pos + 1;
  end loop;

  update public.achats set total = (select coalesce(sum(total), 0) from public.achat_lignes where achat_id = v_id)
  where id = v_id;
  return v_id;
end;
$$;

-- Nouvelle équipe : comptes par défaut
create or replace function public.creer_equipe(p_nom text, p_devise text default 'XOF', p_symbole text default 'FCFA')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  insert into public.equipes (nom, created_by) values (trim(p_nom), (select auth.uid())) returning id into v_id;
  insert into public.membres_equipe (equipe_id, user_id, role) values (v_id, (select auth.uid()), 'proprietaire');
  insert into public.parametres (equipe_id, nom_entreprise, devise, symbole_devise)
  values (v_id, trim(p_nom), upper(p_devise), p_symbole);
  perform prive.emplacement_principal(v_id);
  perform prive.comptes_par_defaut(v_id);
  return v_id;
end;
$$;

-- Suppression de compte : trésorerie supprimée avant les emplacements (clé « restrict » comptes → emplacements)
create or replace function public.supprimer_mon_compte()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_equipes uuid[];
begin
  if v_uid is null then
    raise exception 'Connectez-vous pour supprimer votre compte.' using errcode = '42501';
  end if;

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

-- -----------------------------------------------------------------------------
-- RLS, droits, abonnement
-- -----------------------------------------------------------------------------
alter table public.comptes_tresorerie enable row level security;
alter table public.operations_tresorerie enable row level security;
revoke all on public.comptes_tresorerie, public.operations_tresorerie from anon, authenticated;

grant select, delete on public.comptes_tresorerie to authenticated;
grant insert (equipe_id, nom, type, emplacement_id, solde_initial),
  update (nom, type, emplacement_id, solde_initial, actif) on public.comptes_tresorerie to authenticated;
create policy comptes_tresorerie_membres on public.comptes_tresorerie for all to authenticated
  using (prive.est_membre(equipe_id)) with check (prive.est_membre(equipe_id));

grant select on public.operations_tresorerie to authenticated;
create policy operations_tresorerie_lecture on public.operations_tresorerie for select to authenticated
  using (prive.est_membre(equipe_id));

-- Compte choisi à la saisie d'une dépense (les achats passent par enregistrer_achat)
grant insert (compte_id), update (compte_id) on public.depenses to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['comptes_tresorerie', 'operations_tresorerie'] loop
    execute format(
      'create trigger a_exiger_abonnement before insert or update or delete on public.%I
         for each row execute function prive.exiger_abonnement()', t);
  end loop;
end;
$$;

revoke all on function prive.comptes_par_defaut(uuid), prive.compte_pour_mode(uuid, text), prive.affecter_compte(),
  prive.solde_compte(uuid), prive.type_compte_du_mode(text) from public, anon, authenticated;
revoke all on function public.mouvements_tresorerie(uuid, uuid, date, date, int), public.soldes_tresorerie(uuid),
  public.operation_tresorerie(uuid, text, bigint, text, date), public.transfert_tresorerie(uuid, uuid, bigint, text, date),
  public.cloturer_caisse(uuid, bigint, text),
  public.enregistrer_reglement(uuid, bigint, public.mode_paiement, date, text, uuid) from public, anon;
grant execute on function public.mouvements_tresorerie(uuid, uuid, date, date, int), public.soldes_tresorerie(uuid),
  public.operation_tresorerie(uuid, text, bigint, text, date), public.transfert_tresorerie(uuid, uuid, bigint, text, date),
  public.cloturer_caisse(uuid, bigint, text),
  public.enregistrer_reglement(uuid, bigint, public.mode_paiement, date, text, uuid) to authenticated;
