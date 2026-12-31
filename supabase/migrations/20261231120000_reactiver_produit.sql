-- =============================================================================
-- FacturePlus — Recréer un produit désactivé le réactive
-- Un produit avec un historique (stock, ventes) ne peut pas être supprimé : il est désactivé. S'il est ressaisi
-- (fiche « Nouveau produit », création depuis un achat scanné, import), on réactive sa fiche au lieu d'échouer
-- (code-barres ou référence déjà pris) ou de créer un doublon.
-- Correspondance, dans l'ordre (même équipe) :
--   1. même code-barres ;
--   2. même référence ;
--   3. même nom (casse et espaces de début et de fin ignorés), seulement si aucun produit actif ne porte ce nom,
--      qu'un seul produit désactivé le porte et que son code-barres et sa référence ne contredisent pas la saisie.
-- Si le code-barres ou la référence appartient à un produit actif, rien n'est réactivé (erreur habituelle).
-- =============================================================================

create or replace function prive.produit_desactive(p_equipe uuid, p_produit jsonb)
returns uuid language plpgsql stable set search_path = '' as $$
declare
  v_cb text := nullif(trim(p_produit ->> 'code_barres'), '');
  v_ref text := nullif(trim(p_produit ->> 'reference'), '');
  v_nom text := lower(nullif(trim(p_produit ->> 'nom'), ''));
  v_id uuid;
  v_actif boolean;
  v_ids uuid[];
begin
  if v_cb is not null then
    select id, actif into v_id, v_actif from public.produits where equipe_id = p_equipe and code_barres = v_cb;
    if v_id is not null then return case when v_actif then null else v_id end; end if;
  end if;
  if v_ref is not null then
    select id, actif into v_id, v_actif from public.produits where equipe_id = p_equipe and reference = v_ref;
    if v_id is not null then return case when v_actif then null else v_id end; end if;
  end if;
  if v_nom is null
     or exists (select 1 from public.produits where equipe_id = p_equipe and actif and lower(trim(nom)) = v_nom) then
    return null;
  end if;
  select array_agg(id) into v_ids from public.produits
  where equipe_id = p_equipe and not actif and lower(trim(nom)) = v_nom
    and (v_cb is null or code_barres is null) and (v_ref is null or reference is null);
  return case when cardinality(v_ids) = 1 then v_ids[1] end;
end;
$$;
revoke all on function prive.produit_desactive(uuid, jsonb) from public, anon, authenticated;

-- Création : un produit désactivé correspondant est réactivé avec les valeurs saisies
-- (champs laissés vides : valeur de la fiche gardée ; stock initial : stock de l'emplacement principal fixé par
-- un ajustement « Réactivation », stock gardé si aucun n'est saisi).
create or replace function public.creer_produit(p_equipe uuid, p_produit jsonb, p_stock_initial numeric default 0)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_ref text := nullif(trim(p_produit ->> 'reference'), '');
  par public.parametres;
begin
  perform prive.verifier_membre(p_equipe);
  select * into par from public.parametres where equipe_id = p_equipe;

  v_id := prive.produit_desactive(p_equipe, p_produit);
  if v_id is not null then
    perform 1 from public.produits where id = v_id for update;
    update public.produits set
      actif        = true,
      nom          = coalesce(nullif(trim(p_produit ->> 'nom'), ''), nom),
      reference    = coalesce(v_ref, reference),
      code_barres  = coalesce(nullif(trim(p_produit ->> 'code_barres'), ''), code_barres),
      categorie_id = coalesce(nullif(p_produit ->> 'categorie_id', '')::uuid, categorie_id),
      description  = coalesce(nullif(p_produit ->> 'description', ''), description),
      unite        = coalesce(nullif(trim(p_produit ->> 'unite'), ''), unite),
      prix_vente   = coalesce((p_produit ->> 'prix_vente')::bigint, prix_vente),
      prix_achat   = coalesce((p_produit ->> 'prix_achat')::bigint, prix_achat),
      seuil_alerte = coalesce((p_produit ->> 'seuil_alerte')::numeric, seuil_alerte),
      image_url    = coalesce(nullif(p_produit ->> 'image_url', ''), image_url)
    where id = v_id;
    if coalesce(p_stock_initial, 0) > 0 then
      perform prive.mouvementer(v_id, 'ajustement', p_stock_initial, 'Réactivation');
    else
      perform prive.synchroniser_alerte(v_id);
    end if;
    return v_id;
  end if;

  if v_ref is null and par.ref_produit_auto then
    -- Compteur perpétuel (année fixe) pour les références produit
    v_ref := par.prefixe_ref_produit || lpad(prive.prochain_numero(p_equipe, 'produit', date '2000-01-01')::text, 4, '0');
  end if;
  insert into public.produits (equipe_id, nom, reference, code_barres, categorie_id, description, unite,
    prix_vente, prix_achat, seuil_alerte, image_url)
  values (p_equipe, trim(p_produit ->> 'nom'), v_ref, nullif(trim(p_produit ->> 'code_barres'), ''),
    nullif(p_produit ->> 'categorie_id', '')::uuid, nullif(p_produit ->> 'description', ''),
    coalesce(nullif(trim(p_produit ->> 'unite'), ''), par.unite_defaut, 'Pcs'),
    coalesce((p_produit ->> 'prix_vente')::bigint, 0), coalesce((p_produit ->> 'prix_achat')::bigint, 0),
    coalesce((p_produit ->> 'seuil_alerte')::numeric, 0), nullif(p_produit ->> 'image_url', ''))
  returning id into v_id;
  if coalesce(p_stock_initial, 0) > 0 then
    perform prive.mouvementer(v_id, 'entree', p_stock_initial, 'Stock initial');
  else
    perform prive.synchroniser_alerte(v_id);
  end if;
  return v_id;
end;
$$;

-- Import : une ligne « à créer » qui correspond à un produit désactivé met à jour ce produit et le réactive
-- (sauf colonne Actif = non) ; son stock est alors ajusté (« Import ») comme pour un produit existant.
create or replace function public.importer_produits(p_equipe uuid, p_lignes jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l jsonb;
  s jsonb;
  v_numero text;
  v_id uuid;
  v_cat uuid;
  v_quantite numeric;
  v_principal uuid;
  v_emplacement uuid;
  v_actuel numeric;
  v_cree boolean;
  v_reactive boolean;
  v_ajuste boolean;
  v_crees int := 0;
  v_modifies int := 0;
  v_ajustes int := 0;
  v_categories int := 0;
  v_etat text;
  v_message text;
  v_indice text;
  -- Quantités à fixer pour la ligne : (emplacement, quantité)
  v_cibles jsonb;
begin
  perform prive.verifier_membre(p_equipe);
  if p_lignes is null or jsonb_typeof(p_lignes) <> 'array' then raise exception 'Lignes d''import invalides'; end if;
  if jsonb_array_length(p_lignes) > 5000 then
    raise exception 'Trop de lignes : 5000 produits au plus par import.';
  end if;
  select id into v_principal from public.emplacements where equipe_id = p_equipe and principal limit 1;

  for l in select value from jsonb_array_elements(p_lignes) loop
    v_numero := coalesce(l ->> 'numero', '?');
    begin
      -- Catégorie par nom (sans tenir compte de la casse), créée si besoin
      v_cat := null;
      if nullif(trim(l ->> 'categorie'), '') is not null then
        select id into v_cat from public.categories
        where equipe_id = p_equipe and lower(nom) = lower(trim(l ->> 'categorie')) limit 1;
        if v_cat is null then
          insert into public.categories (equipe_id, nom) values (p_equipe, trim(l ->> 'categorie')) returning id into v_cat;
          v_categories := v_categories + 1;
        end if;
      end if;

      -- Quantités par emplacement (colonnes du fichier), sinon quantité de la ligne (emplacement indiqué ou principal)
      if jsonb_typeof(l -> 'stocks') = 'array' and jsonb_array_length(l -> 'stocks') > 0 then
        v_cibles := l -> 'stocks';
      elsif l ? 'quantite' and l ->> 'quantite' is not null then
        v_cibles := jsonb_build_array(jsonb_build_object(
          'emplacement_id', coalesce(nullif(l ->> 'emplacement_id', ''), v_principal::text), 'quantite', l -> 'quantite'));
      else
        v_cibles := '[]'::jsonb;
      end if;
      for s in select value from jsonb_array_elements(v_cibles) loop
        if (s ->> 'quantite')::numeric < 0 then raise exception 'Quantité négative'; end if;
        perform prive.verifier_emplacement(p_equipe, nullif(s ->> 'emplacement_id', '')::uuid);
      end loop;

      v_id := nullif(l ->> 'produit_id', '')::uuid;
      v_reactive := false;
      if v_id is null then
        v_id := prive.produit_desactive(p_equipe, l);
        v_reactive := v_id is not null;
      end if;
      v_cree := v_id is null;
      v_ajuste := false;

      if v_cree then
        if nullif(trim(l ->> 'nom'), '') is null then raise exception 'Nom obligatoire'; end if;
        v_id := public.creer_produit(p_equipe,
          (l - 'numero' - 'produit_id' - 'categorie' - 'quantite' - 'actif' - 'image_url' - 'stocks' - 'emplacement_id')
            || jsonb_build_object('categorie_id', v_cat),
          0);
        if (l ->> 'actif')::boolean is false then
          update public.produits set actif = false where id = v_id;
        end if;
        v_crees := v_crees + 1;
      else
        perform 1 from public.produits where id = v_id and equipe_id = p_equipe for update;
        if not found then raise exception 'Produit introuvable (supprimé entre-temps ?)'; end if;
        update public.produits set
          nom          = coalesce(nullif(trim(l ->> 'nom'), ''), nom),
          reference    = coalesce(nullif(trim(l ->> 'reference'), ''), reference),
          code_barres  = coalesce(nullif(trim(l ->> 'code_barres'), ''), code_barres),
          categorie_id = case when v_cat is not null then v_cat else categorie_id end,
          description  = coalesce(nullif(l ->> 'description', ''), description),
          unite        = coalesce(nullif(trim(l ->> 'unite'), ''), unite),
          prix_vente   = coalesce((l ->> 'prix_vente')::bigint, prix_vente),
          prix_achat   = coalesce((l ->> 'prix_achat')::bigint, prix_achat),
          seuil_alerte = coalesce((l ->> 'seuil_alerte')::numeric, seuil_alerte),
          actif        = coalesce((l ->> 'actif')::boolean, case when v_reactive then true else actif end)
        where id = v_id;
        v_modifies := v_modifies + 1;
      end if;

      -- Stock de chaque emplacement fixé à la quantité du fichier (ajustement seulement s'il change)
      for s in select value from jsonb_array_elements(v_cibles) loop
        v_emplacement := coalesce(nullif(s ->> 'emplacement_id', '')::uuid, v_principal);
        v_quantite := (s ->> 'quantite')::numeric;
        select coalesce((select quantite from public.stocks_emplacement
                         where produit_id = v_id and emplacement_id = v_emplacement), 0) into v_actuel;
        if v_quantite <> v_actuel then
          -- Produit créé : entrée « Stock initial » ; existant : ajustement à la quantité du fichier
          if v_cree then
            perform prive.mouvementer(v_id, 'entree', v_quantite, 'Stock initial', null, null, null, null, v_emplacement);
          else
            perform prive.mouvementer(v_id, 'ajustement', v_quantite, 'Import', null, null, null, null, v_emplacement);
          end if;
          v_ajuste := true;
        end if;
      end loop;
      if v_ajuste then v_ajustes := v_ajustes + 1; end if;
    exception when others then
      get stacked diagnostics v_etat = returned_sqlstate, v_message = message_text, v_indice = pg_exception_hint;
      v_message := case
        when v_etat = '23505' and v_message like '%code_barres%' then 'code-barres déjà utilisé par un autre produit'
        when v_etat = '23505' and v_message like '%reference%' then 'référence déjà utilisée par un autre produit'
        when v_etat = '23505' then 'élément en double'
        when v_etat = '23514' then 'valeur invalide (texte trop long ou nombre négatif)'
        when v_etat in ('22P02', '22003') then 'nombre invalide'
        else v_message
      end;
      raise exception 'Ligne % : %', v_numero, v_message
        using errcode = case when v_etat = '42501' then '42501' else 'P0001' end, hint = coalesce(v_indice, '');
    end;
  end loop;

  return jsonb_build_object('crees', v_crees, 'modifies', v_modifies,
    'stocks_ajustes', v_ajustes, 'categories_creees', v_categories);
end;
$$;
