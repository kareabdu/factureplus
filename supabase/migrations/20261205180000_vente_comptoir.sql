-- =============================================================================
-- FacturePlus — Vente au comptoir (caisse)
-- Une seule transaction : facture créée, validée (numéro, stock) et encaissée.
-- Logique côté client : packages/core/src/caisse.ts.
-- =============================================================================

-- p_lignes : comme enregistrer_document ([{ produit_id, designation, unite, prix_unitaire, quantite, taxable }])
-- p_montant : montant encaissé (null = total ; plafonné au total ; 0 ou mode « credit » = rien encaissé)
-- Renvoie { id, numero, total, encaisse }.
create or replace function public.vente_comptoir(
  p_equipe uuid,
  p_lignes jsonb,
  p_mode public.mode_paiement default 'especes',
  p_montant bigint default null,
  p_compte uuid default null,
  p_emplacement uuid default null,
  p_client_id uuid default null,
  p_client_nom text default null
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
    jsonb_build_object('client_id', p_client_id, 'client_nom', coalesce(trim(p_client_nom), '')), p_lignes);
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

revoke all on function public.vente_comptoir(uuid, jsonb, public.mode_paiement, bigint, uuid, uuid, uuid, text) from public, anon;
grant execute on function public.vente_comptoir(uuid, jsonb, public.mode_paiement, bigint, uuid, uuid, uuid, text) to authenticated;
