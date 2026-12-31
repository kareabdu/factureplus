-- =============================================================================
-- FacturePlus — Recréer un produit désactivé
-- Un produit avec un historique (stock, ventes) ne peut pas être supprimé : il est désactivé, et gardait son
-- code-barres et sa référence (uniques dans l'entreprise). Le ressaisir échouait (« déjà utilisé »).
-- Désormais, à la création (fiche « Nouveau produit », création depuis un achat scanné, ligne à créer d'un import),
-- un code-barres ou une référence porté par un produit DÉSACTIVÉ lui est retiré et passe au nouveau produit.
-- Le nouveau produit repart de zéro (aucun historique de ventes ni de stock) ; l'ancien reste désactivé avec
-- tout son historique, et les anciens documents restent liés à lui. Un code porté par un produit actif reste refusé.
-- =============================================================================

create or replace function prive.liberer_codes_desactives(p_equipe uuid, p_code_barres text, p_reference text)
returns void language plpgsql set search_path = '' as $$
begin
  if nullif(trim(p_code_barres), '') is not null then
    update public.produits set code_barres = null
    where equipe_id = p_equipe and not actif and code_barres = trim(p_code_barres);
  end if;
  if nullif(trim(p_reference), '') is not null then
    update public.produits set reference = null
    where equipe_id = p_equipe and not actif and reference = trim(p_reference);
  end if;
end;
$$;
revoke all on function prive.liberer_codes_desactives(uuid, text, text) from public, anon, authenticated;

create or replace function public.creer_produit(p_equipe uuid, p_produit jsonb, p_stock_initial numeric default 0)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_ref text := nullif(trim(p_produit ->> 'reference'), '');
  par public.parametres;
begin
  perform prive.verifier_membre(p_equipe);
  select * into par from public.parametres where equipe_id = p_equipe;
  if v_ref is null and par.ref_produit_auto then
    -- Compteur perpétuel (année fixe) pour les références produit
    v_ref := par.prefixe_ref_produit || lpad(prive.prochain_numero(p_equipe, 'produit', date '2000-01-01')::text, 4, '0');
  end if;
  -- Code-barres ou référence d'un produit désactivé : repris par le nouveau produit
  perform prive.liberer_codes_desactives(p_equipe, p_produit ->> 'code_barres', v_ref);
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
