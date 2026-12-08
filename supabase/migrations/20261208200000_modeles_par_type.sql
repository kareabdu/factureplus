-- =============================================================================
-- FacturePlus — Modèles de document : quatre de plus et un modèle par type de document
--   elegant : en-tête centré, filets fins ; colore : grand bandeau de couleur ; compact : en-tête sur une ligne,
--   petits caractères ; sobre : noir et blanc.
--   modele_proforma / modele_bl : modèle propre aux proformas et aux bons de livraison (null = celui des factures).
-- Rendu : packages/core/src/impression.ts (MODELES_DOCUMENT, modeleDuType).
-- =============================================================================

alter table public.parametres drop constraint if exists parametres_modele_document_check;
alter table public.parametres add constraint parametres_modele_document_check
  check (modele_document in ('classique', 'bandeau', 'client', 'moderne', 'elegant', 'colore', 'compact', 'sobre'));

alter table public.parametres
  add column if not exists modele_proforma text
    check (modele_proforma in ('classique', 'bandeau', 'client', 'moderne', 'elegant', 'colore', 'compact', 'sobre')),
  add column if not exists modele_bl text
    check (modele_bl in ('classique', 'bandeau', 'client', 'moderne', 'elegant', 'colore', 'compact', 'sobre'));

grant update (modele_proforma, modele_bl) on public.parametres to authenticated;
