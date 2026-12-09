-- =============================================================================
-- FacturePlus — Trois téléphones de plus pour l'entreprise (5 au total), affichés sur les documents et le ticket
-- =============================================================================

alter table public.parametres
  add column if not exists telephone3 text check (telephone3 is null or length(telephone3) <= 30),
  add column if not exists telephone4 text check (telephone4 is null or length(telephone4) <= 30),
  add column if not exists telephone5 text check (telephone5 is null or length(telephone5) <= 30);

grant update (telephone3, telephone4, telephone5) on public.parametres to authenticated;
