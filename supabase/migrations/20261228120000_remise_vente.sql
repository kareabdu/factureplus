-- =============================================================================
-- FacturePlus — Remise facultative sur une vente
--
-- • documents.remise_type : 'aucune' (par défaut), 'pourcentage' ou 'montant' ; remise_valeur = le taux (0 à 100)
--   ou le montant saisi ; montant_remise = remise calculée, en devise (jamais plus que le sous-total).
-- • Remise sur l'ensemble du document, avant la taxe : net = sous-total − remise ; la base taxable est réduite au
--   prorata de sa part dans le sous-total ; taxe et total portent sur le net (prive.recalculer_document,
--   règle recopiée dans packages/core/src/taxe.ts : calculerTotaux).
-- • Factures et proformas : remise saisie dans l'en-tête (enregistrer_document, clés remise_type / remise_valeur ;
--   clés absentes = remise inchangée, pour les anciennes versions des apps). Bon de livraison : jamais de remise.
--   Proforma convertie : remise reprise. Avoir : remise de la facture reprise en pourcentage équivalent
--   (un retour partiel garde la même proportion), non modifiable.
-- • Caisse : vente_comptoir(…, p_remise_type, p_remise_valeur).
-- • Tableau de bord : marge de la période nette des remises.
-- =============================================================================

alter table public.documents
  add column if not exists remise_type text not null default 'aucune'
    check (remise_type in ('aucune', 'pourcentage', 'montant')),
  add column if not exists remise_valeur numeric not null default 0 check (remise_valeur >= 0),
  add column if not exists montant_remise bigint not null default 0 check (montant_remise >= 0);

alter table public.documents drop constraint if exists documents_remise_valide;
alter table public.documents add constraint documents_remise_valide check (
  (remise_type = 'aucune' and remise_valeur = 0)
  or (remise_type = 'pourcentage' and remise_valeur <= 100)
  or (remise_type = 'montant' and remise_valeur = trunc(remise_valeur)));

-- -----------------------------------------------------------------------------
-- Calcul : sous-total → remise → taxe sur le net → total
-- -----------------------------------------------------------------------------
create or replace function prive.recalculer_document(p_document uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d public.documents;
  v_sous_total bigint;
  v_base bigint;
  v_remise bigint := 0;
  v_net bigint;
  v_taxe bigint := 0;
  v_total bigint;
begin
  select * into d from public.documents where id = p_document;
  select coalesce(sum(total), 0), coalesce(sum(total) filter (where taxable), 0)
    into v_sous_total, v_base
  from public.document_lignes where document_id = p_document;
  if d.remise_type = 'pourcentage' then
    v_remise := round(v_sous_total * d.remise_valeur / 100);
  elsif d.remise_type = 'montant' then
    v_remise := d.remise_valeur;
  end if;
  v_remise := greatest(0, least(v_remise, v_sous_total));
  -- Part taxable de la remise, au prorata
  if v_remise > 0 then
    v_base := v_base - round(v_remise::numeric * v_base / v_sous_total);
  end if;
  v_net := v_sous_total - v_remise;
  v_total := v_net;
  if d.taxe_type <> 'aucune' and d.taxe_taux > 0 then
    if d.taxe_incluse and d.taxe_type <> 'deduction' then
      v_taxe := round(v_base - v_base / (1 + d.taxe_taux / 100));
    else
      v_taxe := round(v_base * d.taxe_taux / 100) * case when d.taxe_type = 'deduction' then -1 else 1 end;
      v_total := v_net + v_taxe;
    end if;
  end if;
  update public.documents
  set sous_total = v_sous_total, montant_remise = v_remise, base_taxable = v_base, montant_taxe = v_taxe, total = v_total
  where id = p_document;
end;
$$;
revoke execute on function prive.recalculer_document(uuid) from public;

-- -----------------------------------------------------------------------------
-- Enregistrement des documents : remise de l'en-tête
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
  -- Remise : null = inchangée (clé absente de l'en-tête)
  v_remise_type text;
  v_remise_valeur numeric;
  v_doc public.documents;
begin
  perform prive.verifier_membre(p_equipe);
  -- Un avoir se crée depuis une facture (creer_avoir) et ne se modifie que par un gestionnaire
  if p_type = 'avoir' then
    if p_id is null then raise exception 'Un avoir se crée depuis une facture'; end if;
    perform prive.verifier_gestionnaire(p_equipe);
  end if;
  select * into par from public.parametres where equipe_id = p_equipe;

  -- Remise saisie (factures et proformas) ; un bon de livraison n'en a jamais, un avoir garde celle de la facture
  if p_type = 'bl' then
    v_remise_type := 'aucune';
  elsif p_type <> 'avoir' and p_entete ? 'remise_type' then
    v_remise_type := coalesce(nullif(p_entete ->> 'remise_type', ''), 'aucune');
    v_remise_valeur := coalesce(nullif(p_entete ->> 'remise_valeur', '')::numeric, 0);
    if v_remise_type not in ('aucune', 'pourcentage', 'montant') then raise exception 'Type de remise inconnu'; end if;
    if v_remise_valeur < 0 then raise exception 'La remise ne peut pas être négative'; end if;
    if v_remise_type = 'pourcentage' and v_remise_valeur > 100 then
      raise exception 'Une remise ne peut pas dépasser 100 %%';
    end if;
    if v_remise_type = 'montant' then v_remise_valeur := round(v_remise_valeur); end if;
  end if;
  if v_remise_type = 'aucune' or v_remise_valeur = 0 then
    v_remise_type := 'aucune';
    v_remise_valeur := 0;
  end if;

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
    retour_stock = coalesce((p_entete ->> 'retour_stock')::boolean, retour_stock),
    remise_type = coalesce(v_remise_type, remise_type),
    remise_valeur = coalesce(v_remise_valeur, remise_valeur)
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

  -- Remise en montant : pas plus que le montant des articles
  select * into v_doc from public.documents where id = v_id;
  if v_doc.remise_type = 'montant' and v_doc.remise_valeur > v_doc.sous_total and v_doc.sous_total > 0 then
    raise exception 'La remise (%) dépasse le montant des articles (%)', v_doc.remise_valeur, v_doc.sous_total;
  end if;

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
-- Proforma convertie : remise reprise
-- -----------------------------------------------------------------------------
create or replace function public.convertir_proforma(p_proforma uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  d public.documents;
  v_id uuid;
begin
  select * into d from public.documents where id = p_proforma for update;
  perform prive.verifier_membre(d.equipe_id);
  if d.type <> 'proforma' or d.statut not in ('emis', 'accepte') then
    raise exception 'Seule une proforma validée peut être convertie';
  end if;
  insert into public.documents (equipe_id, type, client_id, client_nom, client_telephone, client_adresse,
    conditions, notes, images_notes, taxe_type, taxe_nom, taxe_taux, taxe_incluse, remise_type, remise_valeur,
    source_id, user_id)
  values (d.equipe_id, 'facture', d.client_id, d.client_nom, d.client_telephone, d.client_adresse,
    d.conditions, d.notes, d.images_notes, d.taxe_type, d.taxe_nom, d.taxe_taux, d.taxe_incluse, d.remise_type,
    d.remise_valeur, d.id, (select auth.uid()))
  returning id into v_id;
  insert into public.document_lignes (document_id, equipe_id, position, produit_id, designation,
    description, unite, prix_unitaire, quantite, taxable, total)
  select v_id, equipe_id, position, produit_id, designation, description, unite, prix_unitaire,
    quantite, taxable, total
  from public.document_lignes where document_id = p_proforma;
  perform prive.recalculer_document(v_id);
  update public.documents set statut = 'accepte' where id = p_proforma;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Avoir : remise de la facture reprise en pourcentage équivalent
-- -----------------------------------------------------------------------------
create or replace function public.creer_avoir(p_facture uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  d public.documents;
  v_id uuid;
  v_avec_remise boolean;
begin
  select * into d from public.documents where id = p_facture;
  if d.id is null then raise exception 'Facture introuvable'; end if;
  perform prive.verifier_gestionnaire(d.equipe_id);
  if d.type <> 'facture' or d.statut not in ('emis', 'paye') then
    raise exception 'Un avoir se crée depuis une facture validée';
  end if;
  v_avec_remise := d.montant_remise > 0 and d.sous_total > 0;
  insert into public.documents (equipe_id, type, client_id, client_nom, client_telephone, client_adresse,
    notes, taxe_type, taxe_nom, taxe_taux, taxe_incluse, remise_type, remise_valeur, source_id, user_id, emplacement_id)
  values (d.equipe_id, 'avoir', d.client_id, d.client_nom, d.client_telephone, d.client_adresse,
    'Avoir sur la facture ' || d.numero, d.taxe_type, d.taxe_nom, d.taxe_taux, d.taxe_incluse,
    case when v_avec_remise then 'pourcentage' else 'aucune' end,
    case when not v_avec_remise then 0
         when d.remise_type = 'pourcentage' then d.remise_valeur
         else d.montant_remise * 100.0 / d.sous_total end,
    d.id, (select auth.uid()), d.emplacement_id)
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

-- -----------------------------------------------------------------------------
-- Caisse : remise sur la vente au comptoir
-- -----------------------------------------------------------------------------
drop function if exists public.vente_comptoir(uuid, jsonb, public.mode_paiement, bigint, uuid, uuid, uuid, text);

-- p_remise_type : 'aucune' | 'pourcentage' | 'montant' ; p_remise_valeur : taux (0 à 100) ou montant
create or replace function public.vente_comptoir(
  p_equipe uuid,
  p_lignes jsonb,
  p_mode public.mode_paiement default 'especes',
  p_montant bigint default null,
  p_compte uuid default null,
  p_emplacement uuid default null,
  p_client_id uuid default null,
  p_client_nom text default null,
  p_remise_type text default 'aucune',
  p_remise_valeur numeric default 0
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_numero text;
  v_total bigint;
  v_encaisse bigint;
begin
  perform prive.verifier_membre(p_equipe);
  if p_lignes is null or jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Le panier est vide';
  end if;
  if p_montant is not null and p_montant < 0 then raise exception 'Montant invalide'; end if;

  v_id := public.enregistrer_document(p_equipe, 'facture', null,
    jsonb_build_object('client_id', p_client_id, 'client_nom', coalesce(trim(p_client_nom), ''),
      'remise_type', coalesce(p_remise_type, 'aucune'), 'remise_valeur', coalesce(p_remise_valeur, 0)), p_lignes);
  if p_emplacement is not null then
    update public.documents set emplacement_id = prive.verifier_emplacement(p_equipe, p_emplacement) where id = v_id;
  end if;
  v_numero := public.valider_document(v_id);

  select total into v_total from public.documents where id = v_id;
  v_encaisse := case when p_mode = 'credit' then 0 else least(coalesce(p_montant, v_total), v_total) end;
  if v_encaisse > 0 then
    perform public.enregistrer_reglement(v_id, v_encaisse, p_mode, current_date, null, p_compte);
  end if;

  return jsonb_build_object('id', v_id, 'numero', v_numero, 'total', v_total, 'encaisse', v_encaisse);
end;
$$;

revoke all on function public.vente_comptoir(uuid, jsonb, public.mode_paiement, bigint, uuid, uuid, uuid, text, text, numeric) from public, anon;
grant execute on function public.vente_comptoir(uuid, jsonb, public.mode_paiement, bigint, uuid, uuid, uuid, text, text, numeric) to authenticated;

-- -----------------------------------------------------------------------------
-- Tableau de bord : marge nette des remises (ventes : déjà nettes, d'après documents.total)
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
  v_remises_periode bigint;
begin
  select coalesce(sum(total), 0) into v_avoirs_periode from public.documents
  where equipe_id = p_equipe and type = 'avoir' and statut = 'emis' and date between p_debut and v_fin;
  select coalesce(sum(total), 0) into v_avoirs_annee from public.documents
  where equipe_id = p_equipe and type = 'avoir' and statut = 'emis'
    and date >= date_trunc('year', current_date)::date and date < (date_trunc('year', current_date) + interval '1 year')::date;
  select coalesce(sum(montant_remise), 0) into v_remises_periode from public.documents
  where equipe_id = p_equipe and type = 'facture' and statut in ('emis', 'paye') and date between p_debut and v_fin;
  v := v || jsonb_build_object(
    'ventes_periode', (v ->> 'ventes_periode')::bigint - v_avoirs_periode,
    'ventes_annee', (v ->> 'ventes_annee')::bigint - v_avoirs_annee,
    'avoirs_periode', v_avoirs_periode,
    'remises_periode', v_remises_periode,
    'marge_periode', (v ->> 'marge_periode')::bigint - v_remises_periode,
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
