-- =============================================================================
-- Migration 6 of 8: audit trail (spec: "every booking status change and payment is logged
-- in booking_events").
--
-- The log is written by DATABASE TRIGGERS, so no application code path can change a booking
-- status or a payment without leaving a row, and a future bug cannot silently skip logging.
-- The functions are SECURITY DEFINER so they can insert into booking_events even though no
-- client role has an INSERT policy on that table.
-- =============================================================================

create or replace function public.audit_booking_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.booking_events (booking_id, event_type, from_status, to_status, note, actor_id)
    values (new.id, 'booking_created', null, new.status, 'booking created', (select auth.uid()));
  elsif new.status is distinct from old.status then
    insert into public.booking_events (booking_id, event_type, from_status, to_status, actor_id)
    values (new.id, 'status_change', old.status, new.status, (select auth.uid()));
  end if;
  return null;
end;
$$;

create trigger bookings_audit
  after insert or update on public.bookings
  for each row execute function public.audit_booking_changes();

create or replace function public.audit_payment_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_booking uuid;
  current_booking_status text;
begin
  if tg_op = 'UPDATE' and new.booking_id is distinct from old.booking_id then
    raise exception 'payments.booking_id is immutable; record a correction against the original booking'
      using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then
    target_booking := old.booking_id;
  else
    target_booking := new.booking_id;
  end if;

  select b.status into current_booking_status from public.bookings b where b.id = target_booking;

  if tg_op = 'INSERT' then
    insert into public.booking_events (booking_id, event_type, from_status, to_status, payment_id, metadata, actor_id)
    values (
      new.booking_id, 'payment_recorded', current_booking_status, current_booking_status, new.id,
      to_jsonb(new) - 'updated_at',
      (select auth.uid())
    );
  elsif tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
      insert into public.booking_events (booking_id, event_type, from_status, to_status, payment_id, metadata, actor_id)
      values (
        new.booking_id, 'payment_updated', current_booking_status, current_booking_status, new.id,
        jsonb_build_object(
          'old', to_jsonb(old) - 'updated_at',
          'new', to_jsonb(new) - 'updated_at'
        ),
        (select auth.uid())
      );
    end if;
  else
    insert into public.booking_events (booking_id, event_type, from_status, to_status, payment_id, metadata, actor_id)
    values (
      old.booking_id, 'payment_deleted', current_booking_status, current_booking_status, old.id,
      to_jsonb(old) - 'updated_at',
      (select auth.uid())
    );
  end if;
  return null;
end;
$$;

create trigger payments_audit
  after insert or update or delete on public.payments
  for each row execute function public.audit_payment_changes();

-- ---------------------------------------------------------------------------
-- booking_events is append-only for EVERYONE (clients, owner, even the service role):
-- updates, deletes and truncation are rejected. RLS also gives clients no write policy.
-- ---------------------------------------------------------------------------
create or replace function public.booking_events_block_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'booking_events is append-only (% is not allowed)', tg_op using errcode = '42501';
end;
$$;

create trigger booking_events_no_update_delete
  before update or delete on public.booking_events
  for each row execute function public.booking_events_block_changes();

create trigger booking_events_no_truncate
  before truncate on public.booking_events
  for each statement execute function public.booking_events_block_changes();
