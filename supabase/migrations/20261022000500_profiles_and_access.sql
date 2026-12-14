-- =============================================================================
-- Migration 5 of 8: staff profiles and role helpers (spec sections 6 and 7).
--
-- Customers have NO accounts. Supabase Auth is used by administrators only, but "authenticated"
-- is NOT the same as "staff": a signed-in user is staff/owner only if an ACTIVE row exists in
-- public.profiles. Nothing creates a profile automatically on sign-up (there is deliberately no
-- trigger on auth.users), so an arbitrary person who signs up gets no access.
--
-- Bootstrapping the first owner is a manual one-off SQL step documented in README.md
-- ("Create the first owner"). No e-mail, password or user id is stored in this repository.
-- =============================================================================

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null constraint profiles_role_valid check (role in ('owner', 'staff')),
  display_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.profiles is 'Staff/owner roles for Supabase Auth users. Only the owner manages rows; roles are never self-service.';
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Role helpers used by RLS policies.
-- SECURITY DEFINER so they can read public.profiles without triggering that table's own RLS
-- (which would recurse). search_path is pinned to '' and every reference is schema-qualified.
-- EXECUTE is limited to the `authenticated` role in migration 7; anon cannot call them.
-- ---------------------------------------------------------------------------
create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid())
    and p.is_active
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() = 'owner', false)
$$;

-- Owner or staff. Used for trips/bookings/reviews work that both roles may do.
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() in ('owner', 'staff'), false)
$$;

comment on function public.current_app_role() is 'Role of the calling Supabase Auth user from public.profiles, or NULL for anon / non-staff users.';

-- ---------------------------------------------------------------------------
-- Guard: the last active owner can never be deleted, deactivated or demoted, and the
-- user id of a profile cannot be changed. (Escalating roles is already impossible for
-- staff because they have no INSERT/UPDATE/DELETE policy on profiles.)
-- ---------------------------------------------------------------------------
create or replace function public.profiles_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  other_owners integer;
begin
  if tg_op = 'UPDATE' and new.id is distinct from old.id then
    raise exception 'profiles.id is immutable' using errcode = '23514';
  end if;

  if old.role = 'owner' and old.is_active
     and (tg_op = 'DELETE' or new.role <> 'owner' or not new.is_active) then
    -- Lock the complete active-owner set, not just the row being removed. Concurrent
    -- removals must wait or one transaction must abort (deadlock/serialization failure),
    -- rather than both observing the other owner and leaving the site ownerless.
    -- Do not replace this with an unlocked count or a snapshot-only advisory-lock check.
    perform p.id from public.profiles p
    where p.role = 'owner' and p.is_active
    order by p.id for update;

    select count(*) into other_owners
    from public.profiles p
    where p.role = 'owner' and p.is_active and p.id <> old.id;

    if other_owners = 0 then
      raise exception 'the last active owner cannot be removed, deactivated or demoted' using errcode = '23514';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger profiles_guard_trigger
  before update or delete on public.profiles
  for each row execute function public.profiles_guard();
