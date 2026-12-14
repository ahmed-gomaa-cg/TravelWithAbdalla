-- =============================================================================
-- Travel with Abdallah - migration 1 of 8: shared helpers
-- Apply the 8 migration files in numeric order (Supabase dashboard > SQL Editor,
-- or `supabase db push` later). Each file is meant to be applied ONCE; make later
-- changes in new files. Spec reference: section 6.
-- =============================================================================

-- gen_random_uuid() is built into PostgreSQL 13+ (Supabase runs 15+): no extension needed.

-- Keeps updated_at current on every UPDATE. SECURITY INVOKER, no table access.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

comment on function public.set_updated_at() is
  'Trigger helper: stamps updated_at = now() before every UPDATE.';
