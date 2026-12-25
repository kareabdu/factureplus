-- =============================================================================
-- FacturePlus — Emplacement par ligne de facture et date des bons de livraison
-- 1. document_lignes.emplacement_id : un même produit peut sortir de plusieurs emplacements sur une même facture
--    (une ligne par emplacement). null = emplacement de la facture (documents.emplacement_id, sinon principal).
--    prive.synchroniser_stock_document calcule le stock requis par produit ET emplacement de ligne.
-- 2. Bon de livraison : date choisie à la création (creer_bl) et modifiable ensuite (modifier_date_document),
--    sans effet sur le stock ni sur la numérotation. Vendeur : réservé au gérant après validation (b_exiger_gestionnaire).
-- =============================================================================

alter table public.document_lignes add column if not exists emplacement_id uuid,
  add foreign key (emplacement_id, equipe_id) references public.emplacements (id, equipe_id);
create index if not exists document_lignes_emplacement_idx on public.document_lignes (emplacement_id) where emplacement_id is not null;

-- -----------------------------------------------------------------------------
-- Stock d'une facture : requis par produit et emplacement de ligne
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
      select produit_id, coalesce(emplacement_id, v_emplacement) as emplacement_id, sum(quantite) as q
      from public.document_lignes
      where document_id = p_document and produit_id is not null
        and d.type = 'facture' and d.statut in ('emis', 'paye')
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
      perform prive.mouvementer(r.produit_id, 'sortie', r.delta, 'Facture', d.numero, p_document,
        p_emplacement => r.emplacement_id);
      v_n := v_n + 1;
    elsif r.delta < 0 then
      perform prive.mouvementer(r.produit_id, 'entree', -r.delta,
        case when d.statut = 'annule' then 'Annulation de facture'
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

-- -----------------------------------------------------------------------------
-- Enregistrement : emplacement de chaque ligne (documents_figes + emplacement_id)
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
      then prive.images_notes_valides(p_equipe, p_entete -> 'images_notes') else images_notes end
  where id = v_id;

  if v_brouillon then
    update public.documents
    set taxe_type = par.taxe_type, taxe_nom = par.taxe_nom, taxe_taux = par.taxe_taux, taxe_incluse = par.taxe_incluse
    where id = v_id;
  end if;

  delete from public.document_lignes where document_id = v_id;
  for l in select * from jsonb_array_elements(coalesce(p_lignes, '[]'::jsonb)) loop
    v_produit := nullif(l ->> 'produit_id', '')::uuid;
    -- Emplacement de la ligne (factures) : null = celui de la facture ; seulement pour un produit du catalogue
    v_emplacement := case when p_type = 'facture' and v_produit is not null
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
-- Bon de livraison : date à la création, lignes avec leur emplacement
-- -----------------------------------------------------------------------------
drop function if exists public.creer_bl(uuid, text);

create or replace function public.creer_bl(p_facture uuid, p_livreur text default null, p_date date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  d public.documents;
  v_id uuid;
begin
  select * into d from public.documents where id = p_facture;
  perform prive.verifier_membre(d.equipe_id);
  if d.type <> 'facture' or d.statut not in ('emis', 'paye') then
    raise exception 'Le bon de livraison se crée depuis une facture validée';
  end if;
  insert into public.documents (equipe_id, type, date, client_id, client_nom, client_telephone, client_adresse,
    notes, livreur, source_id, user_id, emplacement_id)
  values (d.equipe_id, 'bl', coalesce(p_date, current_date), d.client_id, d.client_nom, d.client_telephone, d.client_adresse,
    'Facture ' || d.numero, nullif(left(trim(p_livreur), 100), ''), d.id, (select auth.uid()), d.emplacement_id)
  returning id into v_id;
  insert into public.document_lignes (document_id, equipe_id, position, produit_id, emplacement_id, designation,
    description, unite, prix_unitaire, quantite, taxable, total)
  select v_id, equipe_id, position, produit_id, emplacement_id, designation, description, unite, prix_unitaire,
    quantite, taxable, total
  from public.document_lignes where document_id = p_facture;
  perform prive.recalculer_document(v_id);
  perform public.valider_document(v_id);
  return v_id;
end;
$$;

-- Date d'un bon de livraison (brouillon ou validé, pas annulé)
create or replace function public.modifier_date_document(p_document uuid, p_date date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d public.documents;
begin
  select * into d from public.documents where id = p_document for update;
  if d.id is null then raise exception 'Document introuvable'; end if;
  perform prive.verifier_membre(d.equipe_id);
  if d.type <> 'bl' then raise exception 'Seule la date d''un bon de livraison se modifie ainsi'; end if;
  if d.statut = 'annule' then raise exception 'Document annulé : il ne peut plus être modifié'; end if;
  if p_date is null then raise exception 'Indiquez la date'; end if;
  update public.documents set date = p_date where id = p_document;
end;
$$;

revoke all on function public.creer_bl(uuid, text, date), public.modifier_date_document(uuid, date) from public, anon;
grant execute on function public.creer_bl(uuid, text, date), public.modifier_date_document(uuid, date) to authenticated;

-- Fonction interne : pas d'exécution directe (comme fermer_fonctions_internes_prive)
revoke execute on function prive.synchroniser_stock_document(uuid) from public;
