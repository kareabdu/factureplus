-- =============================================================================
-- FacturePlus — Avoirs et acomptes clients
--
-- • Avoir (documents.type 'avoir', préfixe parametres.prefixe_avoir) : créé depuis une facture validée
--   (creer_avoir, gérant ou propriétaire), brouillon modifiable (quantités, lignes), validé par valider_document :
--   numéro AV-…, retour des produits en stock si documents.retour_stock (dans l'emplacement de chaque ligne),
--   montant imputé d'office sur la facture d'origine (règlement mode 'avoir', sans compte de trésorerie) ;
--   le reste éventuel devient un crédit du client, imputable sur ses autres factures (imputer_credit).
--   Total limité à celui de la facture moins ses autres avoirs. Annulation : imputations retirées, stock repris.
--   Une facture avec un avoir validé ne s'annule pas (annuler d'abord l'avoir).
-- • Acompte (acomptes_clients, numéro AC-…) : somme versée par un client avant sa facture, encaissée en trésorerie
--   à la réception (compte d'après le mode), puis imputée sur ses factures (règlement mode 'acompte', sans compte).
--   Annulable (gérant) tant qu'il n'est imputé sur aucune facture non annulée.
-- • Disponible d'un crédit = montant − imputations sur des factures non annulées (credits_client).
-- • Tableau de bord : ventes nettes des avoirs, encaissements = règlements en trésorerie + acomptes.
-- =============================================================================

alter type public.type_document add value if not exists 'avoir';
alter type public.mode_paiement add value if not exists 'avoir';
alter type public.mode_paiement add value if not exists 'acompte';

alter table public.parametres add column if not exists prefixe_acompte text not null default 'AC-'
  check (length(prefixe_acompte) <= 20);
grant update (prefixe_acompte) on public.parametres to authenticated;

-- Avoir : retour des produits en stock (sinon simple remise commerciale)
alter table public.documents add column if not exists retour_stock boolean not null default true;

-- -----------------------------------------------------------------------------
-- Acomptes clients
-- -----------------------------------------------------------------------------
create table if not exists public.acomptes_clients (
  id          uuid primary key default gen_random_uuid(),
  equipe_id   uuid not null references public.equipes (id) on delete cascade,
  client_id   uuid not null,
  numero      text not null,
  date        date not null default current_date,
  montant     bigint not null check (montant > 0),
  mode        public.mode_paiement not null default 'especes' check (mode::text not in ('credit', 'avoir', 'acompte')),
  compte_id   uuid,
  reference   text check (reference is null or length(reference) <= 60),
  notes       text check (notes is null or length(notes) <= 500),
  statut      text not null default 'valide' check (statut in ('valide', 'annule')),
  user_id     uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (id, equipe_id),
  foreign key (client_id, equipe_id) references public.clients (id, equipe_id) on delete restrict,
  foreign key (compte_id, equipe_id) references public.comptes_tresorerie (id, equipe_id)
);
create index if not exists acomptes_clients_client_idx on public.acomptes_clients (client_id, date desc);
create index if not exists acomptes_clients_equipe_idx on public.acomptes_clients (equipe_id, date desc);

alter table public.acomptes_clients enable row level security;
revoke all on public.acomptes_clients from anon, authenticated;
grant select on public.acomptes_clients to authenticated;
create policy acomptes_clients_lecture on public.acomptes_clients for select to authenticated
  using (prive.est_membre(equipe_id));

create trigger acomptes_clients_compte before insert or update on public.acomptes_clients
  for each row execute function prive.affecter_compte();
create trigger a_exiger_abonnement before insert or update or delete on public.acomptes_clients
  for each row execute function prive.exiger_abonnement();
-- Vendeur : enregistre un acompte (insertion), ne l'annule pas
create trigger b_exiger_gestionnaire before update or delete on public.acomptes_clients
  for each row execute function prive.exiger_gestionnaire();

-- Imputations : un règlement 'avoir' ou 'acompte' désigne son origine, et n'a jamais de compte de trésorerie
alter table public.reglements
  add column if not exists avoir_id uuid,
  add column if not exists acompte_id uuid,
  add foreign key (avoir_id, equipe_id) references public.documents (id, equipe_id) on delete cascade,
  add foreign key (acompte_id, equipe_id) references public.acomptes_clients (id, equipe_id) on delete restrict;
alter table public.reglements
  add constraint reglements_origine_credit check (
    ((mode::text = 'avoir') = (avoir_id is not null)) and ((mode::text = 'acompte') = (acompte_id is not null)));
create index if not exists reglements_avoir_idx on public.reglements (avoir_id) where avoir_id is not null;
create index if not exists reglements_acompte_idx on public.reglements (acompte_id) where acompte_id is not null;

create or replace function prive.type_compte_du_mode(p_mode text)
returns text language sql immutable set search_path = '' as $$
  select case p_mode
    when 'especes' then 'especes' when 'wave' then 'wave' when 'orange_money' then 'orange_money'
    when 'carte' then 'banque' when 'virement' then 'banque' when 'cheque' then 'banque'
    when 'credit' then null when 'avoir' then null when 'acompte' then null else 'especes' end;
$$;

-- -----------------------------------------------------------------------------
-- Crédit disponible
-- -----------------------------------------------------------------------------
create or replace function prive.disponible_acompte(p_acompte uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select case when a.statut = 'valide' then a.montant - coalesce((
    select sum(r.montant) from public.reglements r join public.documents d on d.id = r.document_id
    where r.acompte_id = a.id and d.statut <> 'annule'), 0) else 0 end
  from public.acomptes_clients a where a.id = p_acompte;
$$;

create or replace function prive.disponible_avoir(p_avoir uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select case when v.type::text = 'avoir' and v.statut = 'emis' then v.total - coalesce((
    select sum(r.montant) from public.reglements r join public.documents d on d.id = r.document_id
    where r.avoir_id = v.id and d.statut <> 'annule'), 0) else 0 end
  from public.documents v where v.id = p_avoir;
$$;

-- Crédits d'un client (acomptes et avoirs validés) avec leur reste disponible
create or replace function public.credits_client(p_client uuid)
returns table (type text, id uuid, numero text, date date, montant bigint, disponible bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_equipe uuid;
begin
  select equipe_id into v_equipe from public.clients where clients.id = p_client;
  if v_equipe is null then raise exception 'Client introuvable'; end if;
  perform prive.verifier_membre(v_equipe);
  return query
  select 'acompte'::text, a.id, a.numero, a.date, a.montant, prive.disponible_acompte(a.id)
  from public.acomptes_clients a where a.client_id = p_client and a.statut = 'valide'
  union all
  select 'avoir'::text, v.id, v.numero, v.date, v.total, prive.disponible_avoir(v.id)
  from public.documents v where v.client_id = p_client and v.type = 'avoir' and v.statut = 'emis'
  order by 4, 3;
end;
$$;

-- Imputation (interne) d'un crédit sur une facture validée non soldée
create or replace function prive.imputer(p_facture uuid, p_montant bigint, p_acompte uuid, p_avoir uuid, p_date date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  d public.documents;
  v_id uuid;
begin
  select * into d from public.documents where id = p_facture for update;
  if d.type <> 'facture' or d.statut <> 'emis' then
    raise exception 'Seule une facture validée non soldée peut recevoir un crédit';
  end if;
  if p_montant is null or p_montant <= 0 then raise exception 'Montant invalide'; end if;
  if p_montant > d.total - d.montant_paye then
    raise exception 'Le montant dépasse le reste à payer (%)', d.total - d.montant_paye;
  end if;
  insert into public.reglements (document_id, equipe_id, montant, mode, date, reference, user_id, avoir_id, acompte_id)
  values (p_facture, d.equipe_id, p_montant, (case when p_avoir is not null then 'avoir' else 'acompte' end)::public.mode_paiement,
    coalesce(p_date, current_date),
    (select numero from public.documents where id = p_avoir) ,
    (select auth.uid()), p_avoir, p_acompte)
  returning id into v_id;
  if p_acompte is not null then
    update public.reglements set reference = (select numero from public.acomptes_clients where id = p_acompte) where id = v_id;
  end if;
  update public.documents set montant_paye = montant_paye + p_montant,
    statut = case when montant_paye + p_montant >= total then 'paye'::public.statut_document else statut end
  where id = p_facture;
  return v_id;
end;
$$;

-- Imputation d'un acompte ou d'un avoir (un des deux) du client sur l'une de ses factures
create or replace function public.imputer_credit(
  p_facture uuid, p_montant bigint, p_acompte uuid default null, p_avoir uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  d public.documents;
  a public.acomptes_clients;
  v public.documents;
begin
  select * into d from public.documents where id = p_facture;
  if d.id is null then raise exception 'Facture introuvable'; end if;
  perform prive.verifier_membre(d.equipe_id);
  if (p_acompte is null) = (p_avoir is null) then raise exception 'Choisissez un acompte ou un avoir'; end if;
  if p_acompte is not null then
    select * into a from public.acomptes_clients where id = p_acompte for update;
    if a.id is null or a.equipe_id <> d.equipe_id then raise exception 'Acompte introuvable'; end if;
    if a.client_id is distinct from d.client_id then raise exception 'L''acompte appartient à un autre client'; end if;
    if p_montant > prive.disponible_acompte(a.id) then
      raise exception 'Montant supérieur au reste de l''acompte (%)', prive.disponible_acompte(a.id);
    end if;
  else
    select * into v from public.documents where id = p_avoir for update;
    if v.id is null or v.equipe_id <> d.equipe_id or v.type <> 'avoir' then raise exception 'Avoir introuvable'; end if;
    if not (v.source_id = d.id or (v.client_id is not null and v.client_id = d.client_id)) then
      raise exception 'L''avoir appartient à un autre client';
    end if;
    if p_montant > prive.disponible_avoir(v.id) then
      raise exception 'Montant supérieur au reste de l''avoir (%)', prive.disponible_avoir(v.id);
    end if;
  end if;
  return prive.imputer(p_facture, p_montant, p_acompte, p_avoir, current_date);
end;
$$;

-- -----------------------------------------------------------------------------
-- Acomptes : enregistrement et annulation
-- -----------------------------------------------------------------------------
create or replace function public.enregistrer_acompte(
  p_equipe uuid, p_client uuid, p_montant bigint, p_mode public.mode_paiement default 'especes',
  p_date date default current_date, p_reference text default null, p_notes text default null, p_compte uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  par public.parametres;
  v_date date := coalesce(p_date, current_date);
  v_id uuid;
begin
  perform prive.verifier_membre(p_equipe);
  if not exists (select 1 from public.clients where id = p_client and equipe_id = p_equipe) then
    raise exception 'Choisissez le client';
  end if;
  if p_montant is null or p_montant <= 0 then raise exception 'Montant invalide'; end if;
  if p_mode::text in ('credit', 'avoir', 'acompte') then raise exception 'Mode de paiement invalide pour un acompte'; end if;
  if p_compte is not null and not exists (
    select 1 from public.comptes_tresorerie where id = p_compte and equipe_id = p_equipe and actif) then
    raise exception 'Compte introuvable ou désactivé';
  end if;
  select * into par from public.parametres where equipe_id = p_equipe;
  insert into public.acomptes_clients (equipe_id, client_id, numero, date, montant, mode, compte_id, reference, notes, user_id)
  values (p_equipe, p_client,
    prive.formater_numero(par.format_numero, coalesce(par.prefixe_acompte, 'AC-'), extract(year from v_date)::int,
      prive.prochain_numero(p_equipe, 'acompte', v_date)),
    v_date, p_montant, p_mode, p_compte, nullif(trim(p_reference), ''), nullif(trim(p_notes), ''), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.annuler_acompte(p_acompte uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  a public.acomptes_clients;
begin
  select * into a from public.acomptes_clients where id = p_acompte for update;
  if a.id is null then raise exception 'Acompte introuvable'; end if;
  perform prive.verifier_gestionnaire(a.equipe_id);
  if a.statut = 'annule' then return; end if;
  if prive.disponible_acompte(a.id) < a.montant then
    raise exception 'Acompte déjà imputé sur une facture : retirez d''abord l''imputation';
  end if;
  update public.acomptes_clients set statut = 'annule' where id = p_acompte;
end;
$$;

-- -----------------------------------------------------------------------------
-- Avoirs
-- -----------------------------------------------------------------------------
create or replace function public.creer_avoir(p_facture uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  d public.documents;
  v_id uuid;
begin
  select * into d from public.documents where id = p_facture;
  if d.id is null then raise exception 'Facture introuvable'; end if;
  perform prive.verifier_gestionnaire(d.equipe_id);
  if d.type <> 'facture' or d.statut not in ('emis', 'paye') then
    raise exception 'Un avoir se crée depuis une facture validée';
  end if;
  insert into public.documents (equipe_id, type, client_id, client_nom, client_telephone, client_adresse,
    notes, taxe_type, taxe_nom, taxe_taux, taxe_incluse, source_id, user_id, emplacement_id)
  values (d.equipe_id, 'avoir', d.client_id, d.client_nom, d.client_telephone, d.client_adresse,
    'Avoir sur la facture ' || d.numero, d.taxe_type, d.taxe_nom, d.taxe_taux, d.taxe_incluse, d.id, (select auth.uid()),
    d.emplacement_id)
  returning id into v_id;
  insert into public.document_lignes (document_id, equipe_id, position, produit_id, emplacement_id, designation,
    description, unite, prix_unitaire, quantite, taxable, total)
  select v_id, equipe_id, position, produit_id, emplacement_id, designation, description, unite, prix_unitaire,
    quantite, taxable, total
  from public.document_lignes where document_id = p_facture;
  perform prive.recalculer_document(v_id);
  return v_id;
end;
$$;

-- Stock d'une facture (sorties) ou d'un avoir validé avec retour en stock (entrées), par produit et emplacement de ligne
create or replace function prive.synchroniser_stock_document(p_document uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  d public.documents;
  v_emplacement uuid;
  v_sens int;
  r record;
  v_n int := 0;
begin
  select * into d from public.documents where id = p_document;
  v_emplacement := coalesce(d.emplacement_id, prive.emplacement_principal(d.equipe_id));
  -- Quantité « sortie » requise : facture validée (+), avoir validé avec retour en stock (−), sinon 0
  v_sens := case when d.type = 'facture' and d.statut in ('emis', 'paye') then 1
                 when d.type = 'avoir' and d.statut = 'emis' and d.retour_stock then -1 else 0 end;
  for r in
    with requis as (
      select produit_id, coalesce(emplacement_id, v_emplacement) as emplacement_id, v_sens * sum(quantite) as q
      from public.document_lignes
      where document_id = p_document and produit_id is not null and v_sens <> 0
      group by produit_id, coalesce(emplacement_id, v_emplacement)
    ), deja as (
      select produit_id, emplacement_id, -sum(variation) as q
      from public.mouvements_stock where document_id = p_document
      group by produit_id, emplacement_id
    )
    select coalesce(a.produit_id, b.produit_id) as produit_id,
           coalesce(a.emplacement_id, b.emplacement_id) as emplacement_id,
           coalesce(a.q, 0) - coalesce(b.q, 0) as delta
    from requis a
    full join deja b on b.produit_id = a.produit_id and b.emplacement_id = a.emplacement_id
    -- Les réinjections d'abord ; ordre stable des produits pour éviter les interblocages
    order by 3, 1, 2
  loop
    if r.delta > 0 then
      perform prive.mouvementer(r.produit_id, 'sortie', r.delta,
        case when d.type = 'avoir' then 'Annulation d''avoir' else 'Facture' end,
        d.numero, p_document, p_emplacement => r.emplacement_id);
      v_n := v_n + 1;
    elsif r.delta < 0 then
      perform prive.mouvementer(r.produit_id, 'entree', -r.delta,
        case when d.type = 'avoir' then 'Avoir (retour)'
             when d.statut = 'annule' then 'Annulation de facture'
             -- Produit toujours facturé, mais plus depuis cet emplacement
             when exists (select 1 from public.document_lignes l where l.document_id = p_document
                          and l.produit_id = r.produit_id)
              and not exists (select 1 from public.document_lignes l where l.document_id = p_document
                          and l.produit_id = r.produit_id and coalesce(l.emplacement_id, v_emplacement) = r.emplacement_id)
               then 'Changement d''emplacement'
             else 'Correction de facture' end,
        d.numero, p_document, p_emplacement => r.emplacement_id);
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;
revoke execute on function prive.synchroniser_stock_document(uuid) from public;

create or replace function public.valider_document(p_document uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  d public.documents;
  f public.documents;
  par public.parametres;
  v_numero text;
  v_deja bigint;
  v_impute bigint;
begin
  select * into d from public.documents where id = p_document for update;
  perform prive.verifier_membre(d.equipe_id);
  if d.statut <> 'brouillon' then raise exception 'Document déjà validé'; end if;
  if not exists (select 1 from public.document_lignes where document_id = p_document) then
    raise exception 'Ajoutez au moins une ligne';
  end if;
  if trim(d.client_nom) = '' then
    if d.type = 'facture' then
      update public.documents set client_nom = 'Client de passage' where id = p_document;
    else
      raise exception 'Indiquez le client';
    end if;
  end if;
  if d.type = 'avoir' then
    perform prive.verifier_gestionnaire(d.equipe_id);
    select * into f from public.documents where id = d.source_id for update;
    if f.id is null or f.type <> 'facture' or f.statut not in ('emis', 'paye') then
      raise exception 'L''avoir doit porter sur une facture validée';
    end if;
    select coalesce(sum(total), 0) into v_deja from public.documents
    where source_id = f.id and type = 'avoir' and statut = 'emis' and id <> d.id;
    if d.total > f.total - v_deja then
      raise exception 'L''avoir (%) dépasse le montant encore remboursable de la facture (%)', d.total, f.total - v_deja;
    end if;
  end if;
  select * into par from public.parametres where equipe_id = d.equipe_id;
  v_numero := prive.formater_numero(par.format_numero,
    case d.type when 'facture' then par.prefixe_facture when 'proforma' then par.prefixe_proforma
                when 'avoir' then par.prefixe_avoir else par.prefixe_bl end,
    extract(year from d.date)::int, prive.prochain_numero(d.equipe_id, d.type::text, d.date));
  update public.documents set statut = 'emis', numero = v_numero, valide_le = now() where id = p_document;
  perform prive.synchroniser_stock_document(p_document);
  -- Avoir : imputé d'office sur le reste à payer de la facture d'origine ; le surplus reste un crédit du client
  if d.type = 'avoir' and f.statut = 'emis' then
    v_impute := least(d.total, f.total - f.montant_paye);
    if v_impute > 0 then perform prive.imputer(f.id, v_impute, null, d.id, d.date); end if;
  end if;
  return v_numero;
end;
$$;

create or replace function public.annuler_document(p_document uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d public.documents;
  r record;
begin
  select * into d from public.documents where id = p_document for update;
  perform prive.verifier_membre(d.equipe_id);
  if d.statut = 'brouillon' then raise exception 'Un brouillon se supprime, il ne s''annule pas'; end if;
  if d.statut = 'annule' then return; end if;
  if d.type = 'facture' and exists (select 1 from public.documents
      where source_id = d.id and type = 'avoir' and statut = 'emis') then
    raise exception 'Cette facture a un avoir validé : annulez d''abord l''avoir';
  end if;
  if d.type = 'avoir' then
    perform prive.verifier_gestionnaire(d.equipe_id);
    -- Imputations retirées des factures (non annulées) qui les avaient reçues
    for r in select x.id, x.document_id, x.montant from public.reglements x
             join public.documents f on f.id = x.document_id
             where x.avoir_id = d.id and f.statut <> 'annule' loop
      delete from public.reglements where id = r.id;
      update public.documents set montant_paye = montant_paye - r.montant, statut = 'emis' where id = r.document_id;
    end loop;
  end if;
  update public.documents set statut = 'annule' where id = p_document;
  perform prive.synchroniser_stock_document(p_document);
end;
$$;

create or replace function public.enregistrer_reglement(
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
  -- Avoir et acompte : imputés par public.imputer_credit (jamais saisis comme un encaissement)
  if p_mode::text in ('avoir', 'acompte') then raise exception 'Mode réservé aux avoirs et acomptes'; end if;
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

create or replace function public.mouvements_tresorerie(
  p_equipe uuid, p_compte uuid default null, p_du date default null, p_au date default null, p_limite int default 500
) returns table (
  date date, created_at timestamptz, compte_id uuid, montant bigint, origine text, libelle text, reference text,
  document_id uuid, achat_id uuid, depense_id uuid, operation_id uuid
) language plpgsql stable security definer set search_path = '' as $$
begin
  -- Réservé aux gestionnaires (comme depuis la migration equipe)
  perform prive.verifier_gestionnaire(p_equipe);
  return query
  select * from (
    select r.date, r.created_at, r.compte_id, r.montant, 'encaissement'::text,
      'Encaissement · ' || coalesce(nullif(d.client_nom, ''), 'Client'), coalesce(d.numero, r.reference),
      d.id, null::uuid, null::uuid, null::uuid
    from public.reglements r join public.documents d on d.id = r.document_id
    where r.equipe_id = p_equipe and r.compte_id is not null and d.statut <> 'annule'
    union all
    -- Acomptes clients : encaissés à la réception (leur imputation sur une facture n'est pas un mouvement)
    select ac.date, ac.created_at, ac.compte_id, ac.montant, 'acompte'::text,
      'Acompte · ' || coalesce(nullif(cl.nom, ''), 'Client'), ac.numero, null::uuid, null::uuid, null::uuid, null::uuid
    from public.acomptes_clients ac left join public.clients cl on cl.id = ac.client_id
    where ac.equipe_id = p_equipe and ac.compte_id is not null and ac.statut = 'valide'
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
    + coalesce((select sum(ac.montant) from public.acomptes_clients ac where ac.compte_id = c.id and ac.statut = 'valide'), 0)
    - coalesce((select sum(x.montant) from public.depenses x where x.compte_id = c.id), 0)
    - coalesce((select sum(a.montant_paye) from public.achats a where a.compte_id = c.id and a.statut = 'recu'), 0)
    + coalesce((select sum(o.montant) from public.operations_tresorerie o where o.compte_id = c.id), 0)
  from public.comptes_tresorerie c where c.id = p_compte;
$$;

-- -----------------------------------------------------------------------------
-- Enregistrement des documents : avoirs (taxe de la facture gardée, retour en stock, figés une fois validés)
-- -----------------------------------------------------------------------------
create or replace function public.enregistrer_document(p_equipe uuid, p_type public.type_document, p_id uuid, p_entete jsonb, p_lignes jsonb)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_id;
  d public.documents;
  par public.parametres;
  l jsonb;
  v_pos int := 0;
  v_produit uuid;
  v_emplacement uuid;
  v_client uuid := nullif(p_entete ->> 'client_id', '')::uuid;
  v_client_nom text := trim(coalesce(p_entete ->> 'client_nom', ''));
  v_brouillon boolean := true;
  v_total bigint;
begin
  perform prive.verifier_membre(p_equipe);
  -- Un avoir se crée depuis une facture (creer_avoir) et ne se modifie que par un gestionnaire
  if p_type = 'avoir' then
    if p_id is null then raise exception 'Un avoir se crée depuis une facture'; end if;
    perform prive.verifier_gestionnaire(p_equipe);
  end if;
  select * into par from public.parametres where equipe_id = p_equipe;

  if v_client is not null and v_client_nom = '' then
    select nom into v_client_nom from public.clients where id = v_client and equipe_id = p_equipe;
  end if;

  if v_id is null then
    insert into public.documents (equipe_id, type, user_id) values (p_equipe, p_type, (select auth.uid()))
    returning id into v_id;
  else
    select * into d from public.documents where id = v_id and equipe_id = p_equipe for update;
    if d.id is null then raise exception 'Document introuvable'; end if;
    if d.statut = 'annule' then raise exception 'Document annulé : il ne peut plus être modifié'; end if;
    if d.type = 'proforma' and d.statut in ('accepte', 'refuse') then
      raise exception 'Proforma acceptée ou refusée : elle ne peut plus être modifiée';
    end if;
    if d.type = 'bl' and d.statut <> 'brouillon' then
      raise exception 'Bon de livraison : il ne peut pas être modifié';
    end if;
    if d.type = 'avoir' and d.statut <> 'brouillon' then
      raise exception 'Avoir validé : il ne peut plus être modifié (annulez-le si besoin)';
    end if;
    if d.type <> p_type then raise exception 'Type de document incohérent'; end if;
    v_brouillon := d.statut = 'brouillon';
    if not v_brouillon and trim(v_client_nom) = '' then raise exception 'Indiquez le client'; end if;
  end if;

  update public.documents set
    client_id = v_client,
    client_nom = v_client_nom,
    client_telephone = nullif(trim(p_entete ->> 'client_telephone'), ''),
    client_adresse = nullif(trim(p_entete ->> 'client_adresse'), ''),
    date = coalesce(nullif(p_entete ->> 'date', '')::date, current_date),
    echeance = nullif(p_entete ->> 'echeance', '')::date,
    conditions = coalesce(nullif(p_entete ->> 'conditions', ''), par.conditions_defaut),
    notes = nullif(p_entete ->> 'notes', ''),
    images_notes = case when p_entete ? 'images_notes'
      then prive.images_notes_valides(p_equipe, p_entete -> 'images_notes') else images_notes end,
    retour_stock = coalesce((p_entete ->> 'retour_stock')::boolean, retour_stock)
  where id = v_id;

  -- Avoir : taxe de la facture d'origine (copiée à la création)
  if v_brouillon and p_type <> 'avoir' then
    update public.documents
    set taxe_type = par.taxe_type, taxe_nom = par.taxe_nom, taxe_taux = par.taxe_taux, taxe_incluse = par.taxe_incluse
    where id = v_id;
  end if;

  delete from public.document_lignes where document_id = v_id;
  for l in select * from jsonb_array_elements(coalesce(p_lignes, '[]'::jsonb)) loop
    v_produit := nullif(l ->> 'produit_id', '')::uuid;
    -- Emplacement de la ligne (factures) : null = celui de la facture ; seulement pour un produit du catalogue
    v_emplacement := case when p_type in ('facture', 'avoir') and v_produit is not null
      then prive.verifier_emplacement(p_equipe, nullif(l ->> 'emplacement_id', '')::uuid) end;
    insert into public.document_lignes (document_id, equipe_id, position, produit_id, emplacement_id, designation,
      description, unite, prix_unitaire, quantite, taxable, total)
    values (v_id, p_equipe, v_pos, v_produit, v_emplacement, trim(l ->> 'designation'),
      nullif(l ->> 'description', ''), nullif(l ->> 'unite', ''),
      (l ->> 'prix_unitaire')::bigint, (l ->> 'quantite')::numeric, coalesce((l ->> 'taxable')::boolean, true),
      round((l ->> 'prix_unitaire')::bigint * (l ->> 'quantite')::numeric));
    v_pos := v_pos + 1;
  end loop;

  perform prive.recalculer_document(v_id);

  if not v_brouillon then
    if not exists (select 1 from public.document_lignes where document_id = v_id) then
      raise exception 'Un document validé doit garder au moins une ligne';
    end if;
    if d.type = 'facture' then
      select total into v_total from public.documents where id = v_id;
      if d.montant_paye > v_total then
        raise exception 'Le total (%) ne peut pas être inférieur au montant déjà encaissé (%)', v_total, d.montant_paye;
      end if;
      if d.statut in ('emis', 'paye') then
        update public.documents
        set statut = case when d.montant_paye > 0 and d.montant_paye >= v_total
                          then 'paye'::public.statut_document else 'emis'::public.statut_document end
        where id = v_id;
      end if;
      perform prive.synchroniser_stock_document(v_id);
    end if;
  end if;

  return v_id;
end;
$$;

revoke all on function public.enregistrer_document(uuid, public.type_document, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.enregistrer_document(uuid, public.type_document, uuid, jsonb, jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- Tableau de bord : ventes nettes des avoirs ; encaissé = règlements en trésorerie + acomptes
-- -----------------------------------------------------------------------------
create or replace function public.resume_tableau_de_bord(
  p_equipe uuid,
  p_debut date default date_trunc('month', current_date)::date,
  p_fin date default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb := prive.resume_tableau_de_bord_complet(p_equipe, p_debut, p_fin);
  v_fin date := coalesce(p_fin, 'infinity'::date);
  v_avoirs_periode bigint;
  v_avoirs_annee bigint;
begin
  select coalesce(sum(total), 0) into v_avoirs_periode from public.documents
  where equipe_id = p_equipe and type = 'avoir' and statut = 'emis' and date between p_debut and v_fin;
  select coalesce(sum(total), 0) into v_avoirs_annee from public.documents
  where equipe_id = p_equipe and type = 'avoir' and statut = 'emis'
    and date >= date_trunc('year', current_date)::date and date < (date_trunc('year', current_date) + interval '1 year')::date;
  v := v || jsonb_build_object(
    'ventes_periode', (v ->> 'ventes_periode')::bigint - v_avoirs_periode,
    'ventes_annee', (v ->> 'ventes_annee')::bigint - v_avoirs_annee,
    'avoirs_periode', v_avoirs_periode,
    'encaisse_periode',
      (select coalesce(sum(r.montant), 0) from public.reglements r join public.documents d on d.id = r.document_id
       where r.equipe_id = p_equipe and r.date between p_debut and v_fin and r.compte_id is not null and d.statut <> 'annule')
      + (select coalesce(sum(a.montant), 0) from public.acomptes_clients a
         where a.equipe_id = p_equipe and a.statut = 'valide' and a.date between p_debut and v_fin));
  if not prive.est_admin(p_equipe) then
    v := v || jsonb_build_object('marge_periode', null, 'valeur_stock_achat', null);
  end if;
  return v;
end;
$$;

-- Journal : libellé des avoirs
create or replace function prive.libelle_document(d public.documents)
returns text language sql immutable set search_path = '' as $$
  select case d.type::text when 'facture' then 'Facture' when 'proforma' then 'Proforma' when 'avoir' then 'Avoir'
    else 'Bon de livraison' end || ' ' || coalesce(d.numero, '(brouillon)');
$$;

-- -----------------------------------------------------------------------------
-- Suppression de compte et corbeille : acomptes compris
-- -----------------------------------------------------------------------------
create or replace function prive.tables_boutique()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    'public.parametres', 'public.categories', 'public.emplacements', 'public.fournisseurs', 'public.clients',
    'public.produits', 'public.produit_fournisseurs', 'public.stocks_emplacement', 'public.comptes_tresorerie', 'public.acomptes_clients',
    'public.documents', 'public.document_lignes', 'public.reglements', 'public.achats', 'public.achat_lignes',
    'public.inventaires', 'public.inventaire_lignes', 'public.transferts_stock', 'public.transfert_lignes',
    'public.mouvements_stock', 'public.alertes_stock', 'public.depenses', 'public.operations_tresorerie', 'public.journal_activite',
    'prive.compteurs', 'public.membres_equipe'
  ]
$$;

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
  delete from public.acomptes_clients where equipe_id = any (v_equipes);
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
-- Droits
-- -----------------------------------------------------------------------------
revoke all on function prive.disponible_acompte(uuid), prive.disponible_avoir(uuid),
  prive.imputer(uuid, bigint, uuid, uuid, date) from public, anon, authenticated;
revoke all on function public.credits_client(uuid), public.imputer_credit(uuid, bigint, uuid, uuid),
  public.enregistrer_acompte(uuid, uuid, bigint, public.mode_paiement, date, text, text, uuid),
  public.annuler_acompte(uuid), public.creer_avoir(uuid) from public, anon;
grant execute on function public.credits_client(uuid), public.imputer_credit(uuid, bigint, uuid, uuid),
  public.enregistrer_acompte(uuid, uuid, bigint, public.mode_paiement, date, text, text, uuid),
  public.annuler_acompte(uuid), public.creer_avoir(uuid) to authenticated;
