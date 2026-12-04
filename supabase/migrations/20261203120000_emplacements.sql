-- =============================================================================
-- FacturePlus — Emplacements (boutiques, dépôts, entrepôts) et transferts de stock
--
-- • emplacements          : lieux de stock de l'équipe ; un emplacement principal par équipe (créé d'office)
-- • stocks_emplacement    : quantité de chaque produit par emplacement, écrite uniquement par prive.mouvementer
-- • produits.quantite     : reste le TOTAL de l'équipe (listes, alertes, import, PDF inchangés)
-- • mouvements_stock      : + emplacement (et quantités avant / après dans l'emplacement), + transfert d'origine
-- • documents, achats, inventaires : emplacement concerné (null = principal)
-- • transferts_stock      : déplacement de marchandise entre deux emplacements, validé immédiatement
--
-- Règles :
-- • prive.mouvementer(…, p_emplacement) : null = principal ; l'ajustement fixe la quantité DE L'EMPLACEMENT ;
--   le refus de stock négatif (réglage désactivé) s'applique à l'emplacement.
-- • prive.synchroniser_stock_document rapproche par (produit, emplacement) : changer l'emplacement d'une facture
--   émise réinjecte dans l'ancien et sort du nouveau (toujours idempotent).
-- • Un emplacement principal ne se désactive pas ; un emplacement qui garde du stock non plus.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Emplacements
-- -----------------------------------------------------------------------------
create table public.emplacements (
  id          uuid primary key default gen_random_uuid(),
  equipe_id   uuid not null references public.equipes (id) on delete cascade,
  nom         text not null check (length(trim(nom)) between 1 and 100),
  type        text not null default 'boutique' check (type in ('boutique', 'depot', 'entrepot', 'autre')),
  adresse     text check (adresse is null or length(adresse) <= 300),
  principal   boolean not null default false,
  actif       boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (id, equipe_id),
  unique (equipe_id, nom)
);
create unique index emplacements_un_principal on public.emplacements (equipe_id) where principal;

-- Emplacement principal de l'équipe, créé au besoin
create or replace function prive.emplacement_principal(p_equipe uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v uuid;
begin
  select id into v from public.emplacements where equipe_id = p_equipe and principal;
  if v is null then
    insert into public.emplacements (equipe_id, nom, type, principal)
    values (p_equipe, 'Principal', 'boutique', true)
    on conflict do nothing
    returning id into v;
    if v is null then select id into v from public.emplacements where equipe_id = p_equipe and principal; end if;
  end if;
  return v;
end;
$$;

-- Garde-fous : le principal reste actif ; un emplacement avec du stock ne se désactive pas
create or replace function prive.controler_emplacement()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.actif and not new.actif then
    if old.principal then
      raise exception 'L''emplacement principal ne peut pas être désactivé' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.stocks_emplacement s where s.emplacement_id = old.id and s.quantite <> 0) then
      raise exception 'Cet emplacement contient encore du stock : transférez-le avant de le désactiver'
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Stock par emplacement
-- -----------------------------------------------------------------------------
create table public.stocks_emplacement (
  produit_id      uuid not null,
  emplacement_id  uuid not null,
  equipe_id       uuid not null references public.equipes (id) on delete cascade,
  quantite        numeric(14, 3) not null default 0,
  primary key (produit_id, emplacement_id),
  foreign key (produit_id, equipe_id) references public.produits (id, equipe_id) on delete cascade,
  foreign key (emplacement_id, equipe_id) references public.emplacements (id, equipe_id)
);
create index stocks_emplacement_emplacement_idx on public.stocks_emplacement (emplacement_id);

create trigger emplacements_controle before update of actif on public.emplacements
  for each row execute function prive.controler_emplacement();

-- -----------------------------------------------------------------------------
-- Transferts
-- -----------------------------------------------------------------------------
create table public.transferts_stock (
  id              uuid primary key default gen_random_uuid(),
  equipe_id       uuid not null references public.equipes (id) on delete cascade,
  numero          text not null check (length(numero) <= 60),
  date            date not null default current_date,
  source_id       uuid not null,
  destination_id  uuid not null,
  notes           text check (notes is null or length(notes) <= 1000),
  user_id         uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  check (source_id <> destination_id),
  unique (id, equipe_id),
  foreign key (source_id, equipe_id) references public.emplacements (id, equipe_id),
  foreign key (destination_id, equipe_id) references public.emplacements (id, equipe_id)
);
create index transferts_equipe_idx on public.transferts_stock (equipe_id, created_at desc);

create table public.transfert_lignes (
  transfert_id  uuid not null,
  produit_id    uuid not null,
  equipe_id     uuid not null,
  position      int not null default 0,
  quantite      numeric(14, 3) not null check (quantite > 0),
  primary key (transfert_id, produit_id),
  foreign key (transfert_id, equipe_id) references public.transferts_stock (id, equipe_id) on delete cascade,
  foreign key (produit_id, equipe_id) references public.produits (id, equipe_id)
);

-- -----------------------------------------------------------------------------
-- Colonnes ajoutées
-- -----------------------------------------------------------------------------
alter table public.mouvements_stock
  add column emplacement_id     uuid,
  add column emplacement_avant  numeric(14, 3),
  add column emplacement_apres  numeric(14, 3),
  add column transfert_id       uuid references public.transferts_stock (id),
  add foreign key (emplacement_id, equipe_id) references public.emplacements (id, equipe_id);
create index mouvements_emplacement_idx on public.mouvements_stock (emplacement_id, created_at desc);
create index mouvements_transfert_idx on public.mouvements_stock (transfert_id) where transfert_id is not null;

alter table public.documents add column emplacement_id uuid,
  add foreign key (emplacement_id, equipe_id) references public.emplacements (id, equipe_id);
alter table public.achats add column emplacement_id uuid,
  add foreign key (emplacement_id, equipe_id) references public.emplacements (id, equipe_id);
alter table public.inventaires add column emplacement_id uuid,
  add foreign key (emplacement_id, equipe_id) references public.emplacements (id, equipe_id);

-- -----------------------------------------------------------------------------
-- Reprise de l'existant : un emplacement principal par équipe, stock actuel recopié dedans
-- -----------------------------------------------------------------------------
insert into public.emplacements (equipe_id, nom, type, principal)
select e.id, 'Principal', 'boutique', true from public.equipes e
where not exists (select 1 from public.emplacements x where x.equipe_id = e.id and x.principal);

insert into public.stocks_emplacement (produit_id, emplacement_id, equipe_id, quantite)
select p.id, em.id, p.equipe_id, p.quantite
from public.produits p join public.emplacements em on em.equipe_id = p.equipe_id and em.principal
where p.quantite <> 0;

update public.mouvements_stock m set emplacement_id = em.id
from public.emplacements em where em.equipe_id = m.equipe_id and em.principal and m.emplacement_id is null;

-- -----------------------------------------------------------------------------
-- Cœur : un mouvement de stock atomique, dans un emplacement
-- -----------------------------------------------------------------------------
drop function prive.mouvementer(uuid, public.type_mouvement, numeric, text, text, uuid, uuid, uuid);

create function prive.mouvementer(
  p_produit uuid, p_type public.type_mouvement, p_quantite numeric,
  p_motif text default null, p_reference text default null,
  p_document uuid default null, p_achat uuid default null, p_inventaire uuid default null,
  p_emplacement uuid default null, p_transfert uuid default null
) returns numeric language plpgsql security definer set search_path = '' as $$
declare
  p public.produits;
  v_emplacement uuid;
  v_nom_emplacement text;
  v_avant_emp numeric;
  v_variation numeric;
  v_apres numeric;
begin
  if p_quantite is null or p_quantite < 0 or (p_type <> 'ajustement' and p_quantite = 0) then
    raise exception 'Quantité invalide';
  end if;

  select * into p from public.produits where id = p_produit for update;
  if p.id is null then raise exception 'Produit introuvable'; end if;

  v_emplacement := coalesce(p_emplacement, prive.emplacement_principal(p.equipe_id));
  select nom into v_nom_emplacement from public.emplacements where id = v_emplacement and equipe_id = p.equipe_id;
  if v_nom_emplacement is null then raise exception 'Emplacement introuvable'; end if;

  insert into public.stocks_emplacement (produit_id, emplacement_id, equipe_id)
  values (p_produit, v_emplacement, p.equipe_id) on conflict do nothing;
  select quantite into v_avant_emp from public.stocks_emplacement
  where produit_id = p_produit and emplacement_id = v_emplacement for update;

  v_variation := case p_type
    when 'entree' then p_quantite
    when 'sortie' then -p_quantite
    else p_quantite - v_avant_emp
  end;
  v_apres := p.quantite + v_variation;
  -- Stock négatif accepté si l'entreprise l'autorise (réglage par défaut) ; sinon contrôle dans l'emplacement
  if v_avant_emp + v_variation < 0 and not coalesce(
       (select par.autoriser_stock_negatif from public.parametres par where par.equipe_id = p.equipe_id), false) then
    if (select count(*) from public.emplacements where equipe_id = p.equipe_id and actif) > 1 then
      raise exception 'Stock insuffisant pour « % » à « % » (disponible : %)', p.nom, v_nom_emplacement,
        trim(to_char(v_avant_emp, 'FM999999999990.###')) using errcode = 'P0001';
    end if;
    raise exception 'Stock insuffisant pour « % » (disponible : %)', p.nom,
      trim(to_char(v_avant_emp, 'FM999999999990.###')) using errcode = 'P0001';
  end if;

  if v_variation <> 0 then
    update public.produits set quantite = v_apres where id = p_produit;
    update public.stocks_emplacement set quantite = v_avant_emp + v_variation
    where produit_id = p_produit and emplacement_id = v_emplacement;
    insert into public.mouvements_stock (equipe_id, produit_id, type, variation, quantite_avant, quantite_apres,
      motif, reference, document_id, achat_id, inventaire_id, user_id,
      emplacement_id, emplacement_avant, emplacement_apres, transfert_id)
    values (p.equipe_id, p_produit, p_type, v_variation, p.quantite, v_apres,
      nullif(trim(p_motif), ''), nullif(trim(p_reference), ''), p_document, p_achat, p_inventaire, (select auth.uid()),
      v_emplacement, v_avant_emp, v_avant_emp + v_variation, p_transfert);
  end if;

  perform prive.synchroniser_alerte(p_produit);
  return v_apres;
end;
$$;
revoke all on function prive.mouvementer(uuid, public.type_mouvement, numeric, text, text, uuid, uuid, uuid, uuid, uuid)
  from public, anon, authenticated;

-- Emplacement actif de l'équipe (null → principal)
create or replace function prive.verifier_emplacement(p_equipe uuid, p_emplacement uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if p_emplacement is null then return null; end if;
  if not exists (select 1 from public.emplacements where id = p_emplacement and equipe_id = p_equipe and actif) then
    raise exception 'Emplacement introuvable ou désactivé' using errcode = 'P0001';
  end if;
  return p_emplacement;
end;
$$;

-- RPC publique : mouvement manuel (emplacement facultatif)
drop function public.mouvementer_stock(uuid, public.type_mouvement, numeric, text, text);
create function public.mouvementer_stock(
  p_produit uuid, p_type public.type_mouvement, p_quantite numeric,
  p_motif text default null, p_reference text default null, p_emplacement uuid default null
) returns numeric language plpgsql security definer set search_path = '' as $$
declare
  v_equipe uuid := (select equipe_id from public.produits where id = p_produit);
begin
  perform prive.verifier_membre(v_equipe);
  return prive.mouvementer(p_produit, p_type, p_quantite, p_motif, p_reference,
    p_emplacement => prive.verifier_emplacement(v_equipe, p_emplacement));
end;
$$;

-- -----------------------------------------------------------------------------
-- Documents de vente : stock rapproché par (produit, emplacement)
-- -----------------------------------------------------------------------------
create or replace function prive.synchroniser_stock_document(p_document uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  d public.documents;
  v_emplacement uuid;
  r record;
  v_n int := 0;
begin
  select * into d from public.documents where id = p_document;
  v_emplacement := coalesce(d.emplacement_id, prive.emplacement_principal(d.equipe_id));
  for r in
    with requis as (
      select produit_id, v_emplacement as emplacement_id, sum(quantite) as q
      from public.document_lignes
      where document_id = p_document and produit_id is not null
        and d.type = 'facture' and d.statut in ('emis', 'paye')
      group by produit_id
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
      perform prive.mouvementer(r.produit_id, 'sortie', r.delta, 'Facture', d.numero, p_document,
        p_emplacement => r.emplacement_id);
      v_n := v_n + 1;
    elsif r.delta < 0 then
      perform prive.mouvementer(r.produit_id, 'entree', -r.delta,
        case when d.statut = 'annule' then 'Annulation de facture'
             when r.emplacement_id is distinct from v_emplacement then 'Changement d''emplacement'
             else 'Correction de facture' end,
        d.numero, p_document, p_emplacement => r.emplacement_id);
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;

-- Emplacement d'un document de vente (le stock d'une facture émise suit)
create or replace function public.choisir_emplacement_document(p_document uuid, p_emplacement uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d public.documents;
begin
  select * into d from public.documents where id = p_document for update;
  if d.id is null then raise exception 'Document introuvable'; end if;
  perform prive.verifier_membre(d.equipe_id);
  if d.statut = 'annule' then raise exception 'Document annulé : il ne peut plus être modifié'; end if;
  perform prive.verifier_emplacement(d.equipe_id, p_emplacement);
  update public.documents set emplacement_id = p_emplacement where id = p_document;
  perform prive.synchroniser_stock_document(p_document);
end;
$$;

-- -----------------------------------------------------------------------------
-- Achats : emplacement de réception
-- p_entete : { fournisseur_id, fournisseur_nom, date, reference_fournisseur, mode_paiement, montant_paye, notes,
--              emplacement_id }
-- -----------------------------------------------------------------------------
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
begin
  perform prive.verifier_membre(p_equipe);
  v_emplacement := prive.verifier_emplacement(p_equipe, nullif(p_entete ->> 'emplacement_id', '')::uuid);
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

create or replace function public.receptionner_achat(p_achat uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  a public.achats;
  l record;
  v_numero text;
begin
  select * into a from public.achats where id = p_achat for update;
  perform prive.verifier_membre(a.equipe_id);
  if a.statut <> 'brouillon' then raise exception 'Achat déjà réceptionné'; end if;
  if not exists (select 1 from public.achat_lignes where achat_id = p_achat) then
    raise exception 'Ajoutez au moins une ligne';
  end if;
  if a.montant_paye > a.total then raise exception 'Le montant payé dépasse le total'; end if;
  v_numero := 'ACH-' || extract(year from a.date)::int || '-'
    || lpad(prive.prochain_numero(a.equipe_id, 'achat', a.date)::text, 4, '0');
  update public.achats set statut = 'recu', numero = v_numero, recu_le = now() where id = p_achat;
  for l in select * from public.achat_lignes where achat_id = p_achat order by produit_id, position loop
    perform prive.mouvementer(l.produit_id, 'entree', l.quantite, 'Achat', v_numero, p_achat => p_achat,
      p_emplacement => a.emplacement_id);
    -- Dernier coût d'achat connu
    update public.produits set prix_achat = l.cout_unitaire where id = l.produit_id;
  end loop;
  return v_numero;
end;
$$;

create or replace function public.annuler_achat(p_achat uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  a public.achats;
  l record;
begin
  select * into a from public.achats where id = p_achat for update;
  perform prive.verifier_membre(a.equipe_id);
  if a.statut <> 'recu' then raise exception 'Seul un achat réceptionné peut être annulé'; end if;
  update public.achats set statut = 'annule' where id = p_achat;
  for l in
    select produit_id, emplacement_id, sum(variation) as q from public.mouvements_stock
    where achat_id = p_achat group by produit_id, emplacement_id having sum(variation) > 0 order by produit_id, emplacement_id
  loop
    perform prive.mouvementer(l.produit_id, 'sortie', l.q, 'Annulation d''achat', a.numero, p_achat => p_achat,
      p_emplacement => l.emplacement_id);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Inventaires : par emplacement
-- -----------------------------------------------------------------------------
drop function public.creer_inventaire(uuid, text);
create function public.creer_inventaire(p_equipe uuid, p_notes text default null, p_emplacement uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_n int;
  v_emplacement uuid;
begin
  perform prive.verifier_membre(p_equipe);
  v_emplacement := coalesce(prive.verifier_emplacement(p_equipe, p_emplacement), prive.emplacement_principal(p_equipe));
  v_n := prive.prochain_numero(p_equipe, 'inventaire');
  insert into public.inventaires (equipe_id, reference, notes, user_id, emplacement_id)
  values (p_equipe, 'INV-' || extract(year from current_date)::int || '-' || lpad(v_n::text, 3, '0'),
    p_notes, (select auth.uid()), v_emplacement)
  returning id into v_id;
  insert into public.inventaire_lignes (inventaire_id, produit_id, equipe_id, quantite_theorique)
  select v_id, p.id, p_equipe, coalesce(s.quantite, 0)
  from public.produits p
  left join public.stocks_emplacement s on s.produit_id = p.id and s.emplacement_id = v_emplacement
  where p.equipe_id = p_equipe and p.actif;
  return v_id;
end;
$$;

create or replace function public.cloturer_inventaire(p_inventaire uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  inv public.inventaires;
  v_emplacement uuid;
  l record;
  v_ecarts int := 0;
begin
  select * into inv from public.inventaires where id = p_inventaire for update;
  perform prive.verifier_membre(inv.equipe_id);
  if inv.statut <> 'brouillon' then raise exception 'Inventaire déjà clôturé'; end if;
  v_emplacement := coalesce(inv.emplacement_id, prive.emplacement_principal(inv.equipe_id));
  for l in
    select il.produit_id, il.quantite_comptee, coalesce(s.quantite, 0) as actuel
    from public.inventaire_lignes il
    left join public.stocks_emplacement s on s.produit_id = il.produit_id and s.emplacement_id = v_emplacement
    where il.inventaire_id = p_inventaire and il.quantite_comptee is not null
    order by il.produit_id
  loop
    -- Écart sur le stock actuel de l'emplacement : les ventes faites pendant le comptage sont prises en compte
    if l.actuel <> l.quantite_comptee then
      perform prive.mouvementer(l.produit_id, 'ajustement', l.quantite_comptee, 'Inventaire', inv.reference,
        p_inventaire => p_inventaire, p_emplacement => v_emplacement);
      v_ecarts := v_ecarts + 1;
    end if;
  end loop;
  update public.inventaires set statut = 'cloture', ecarts = v_ecarts, cloture_le = now() where id = p_inventaire;
  return v_ecarts;
end;
$$;

-- -----------------------------------------------------------------------------
-- Transferts : RPC (validé immédiatement)
-- p_lignes : [{ produit_id, quantite }]
-- -----------------------------------------------------------------------------
create or replace function public.transferer_stock(
  p_equipe uuid, p_source uuid, p_destination uuid, p_lignes jsonb, p_notes text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_numero text;
  v_source text;
  v_destination text;
  l record;
  v_pos int := 0;
begin
  perform prive.verifier_membre(p_equipe);
  if p_source is null or p_destination is null or p_source = p_destination then
    raise exception 'Choisissez deux emplacements différents' using errcode = 'P0001';
  end if;
  perform prive.verifier_emplacement(p_equipe, p_source);
  perform prive.verifier_emplacement(p_equipe, p_destination);
  select nom into v_source from public.emplacements where id = p_source;
  select nom into v_destination from public.emplacements where id = p_destination;
  if not exists (
    select 1 from jsonb_array_elements(coalesce(p_lignes, '[]'::jsonb)) x where (x ->> 'quantite')::numeric > 0
  ) then
    raise exception 'Ajoutez au moins un produit à transférer' using errcode = 'P0001';
  end if;

  v_numero := 'TR-' || extract(year from current_date)::int || '-'
    || lpad(prive.prochain_numero(p_equipe, 'transfert')::text, 4, '0');
  insert into public.transferts_stock (equipe_id, numero, source_id, destination_id, notes, user_id)
  values (p_equipe, v_numero, p_source, p_destination, nullif(trim(p_notes), ''), (select auth.uid()))
  returning id into v_id;

  for l in
    select (x ->> 'produit_id')::uuid as produit_id, sum((x ->> 'quantite')::numeric) as q
    from jsonb_array_elements(p_lignes) x
    where (x ->> 'quantite')::numeric > 0
    group by 1 order by 1
  loop
    if not exists (select 1 from public.produits where id = l.produit_id and equipe_id = p_equipe) then
      raise exception 'Produit introuvable';
    end if;
    insert into public.transfert_lignes (transfert_id, produit_id, equipe_id, position, quantite)
    values (v_id, l.produit_id, p_equipe, v_pos, l.q);
    v_pos := v_pos + 1;
    perform prive.mouvementer(l.produit_id, 'sortie', l.q, 'Transfert vers ' || v_destination, v_numero,
      p_emplacement => p_source, p_transfert => v_id);
    perform prive.mouvementer(l.produit_id, 'entree', l.q, 'Transfert depuis ' || v_source, v_numero,
      p_emplacement => p_destination, p_transfert => v_id);
  end loop;
  return v_id;
end;
$$;

-- Emplacement principal : un seul par équipe
create or replace function public.definir_emplacement_principal(p_emplacement uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_equipe uuid := (select equipe_id from public.emplacements where id = p_emplacement);
begin
  perform prive.verifier_membre(v_equipe);
  perform prive.verifier_emplacement(v_equipe, p_emplacement);
  update public.emplacements set principal = false where equipe_id = v_equipe and principal and id <> p_emplacement;
  update public.emplacements set principal = true where id = p_emplacement;
end;
$$;

-- Nouvelle équipe : emplacement principal créé d'office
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
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Suppression de compte : tables liées par clé « restrict » (journal, transferts) d'abord
-- -----------------------------------------------------------------------------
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

  -- Ordre imposé par les clés « on delete restrict » (journal de stock, lignes → produits, emplacements)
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
  delete from public.emplacements where equipe_id = any (v_equipes);
  delete from public.equipes where id = any (v_equipes); -- le reste suit par cascade

  delete from auth.users where id = v_uid;
end;
$$;

-- -----------------------------------------------------------------------------
-- RLS, droits, abonnement
-- -----------------------------------------------------------------------------
alter table public.emplacements enable row level security;
alter table public.stocks_emplacement enable row level security;
alter table public.transferts_stock enable row level security;
alter table public.transfert_lignes enable row level security;
revoke all on public.emplacements, public.stocks_emplacement, public.transferts_stock, public.transfert_lignes
  from anon, authenticated;

-- Emplacements : écrits directement par les membres (le principal par RPC) ; suppression d'un emplacement
-- jamais utilisé (sinon refusée par les clés étrangères : le désactiver)
grant select, delete on public.emplacements to authenticated;
grant insert (equipe_id, nom, type, adresse), update (nom, type, adresse, actif) on public.emplacements to authenticated;
create policy emplacements_membres on public.emplacements for all to authenticated
  using (prive.est_membre(equipe_id)) with check (prive.est_membre(equipe_id));
create policy emplacements_suppression on public.emplacements as restrictive for delete to authenticated
  using (not principal);

grant select on public.stocks_emplacement, public.transferts_stock, public.transfert_lignes to authenticated;
create policy stocks_emplacement_lecture on public.stocks_emplacement for select to authenticated
  using (prive.est_membre(equipe_id));
create policy transferts_lecture on public.transferts_stock for select to authenticated
  using (prive.est_membre(equipe_id));
create policy transfert_lignes_lecture on public.transfert_lignes for select to authenticated
  using (prive.est_membre(equipe_id));

do $$
declare
  t text;
begin
  foreach t in array array['emplacements', 'stocks_emplacement', 'transferts_stock', 'transfert_lignes'] loop
    execute format(
      'create trigger a_exiger_abonnement before insert or update or delete on public.%I
         for each row execute function prive.exiger_abonnement()', t);
  end loop;
end;
$$;

revoke all on function prive.emplacement_principal(uuid), prive.verifier_emplacement(uuid, uuid),
  prive.controler_emplacement() from public, anon, authenticated;
revoke all on function public.mouvementer_stock(uuid, public.type_mouvement, numeric, text, text, uuid),
  public.choisir_emplacement_document(uuid, uuid), public.creer_inventaire(uuid, text, uuid),
  public.transferer_stock(uuid, uuid, uuid, jsonb, text), public.definir_emplacement_principal(uuid)
  from public, anon;
grant execute on function public.mouvementer_stock(uuid, public.type_mouvement, numeric, text, text, uuid),
  public.choisir_emplacement_document(uuid, uuid), public.creer_inventaire(uuid, text, uuid),
  public.transferer_stock(uuid, uuid, uuid, jsonb, text), public.definir_emplacement_principal(uuid)
  to authenticated;
