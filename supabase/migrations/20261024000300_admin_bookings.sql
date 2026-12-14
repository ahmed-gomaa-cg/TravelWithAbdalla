-- Booking module: audited payment corrections. Monetary reconciliation and audit
-- events remain owned by the existing payment triggers.
create or replace function public.admin_update_payment_status(
 p_payment_id uuid, p_status text, p_note text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
 v_payment public.payments%rowtype;
 v_booking_id uuid;
begin
 if not public.is_staff() then
  raise exception 'forbidden' using errcode = '42501';
 end if;
 if p_payment_id is null or p_status is null
    or p_status not in ('pending','confirmed','failed','refunded') then
  raise exception 'invalid_payment';
 end if;
 -- Serialize corrections on the booking before changing any payment, so the
 -- confirmed-payment aggregate cannot lose a concurrent payment update.
 select booking_id into v_booking_id from public.payments where id = p_payment_id;
 if not found then raise exception 'invalid_payment'; end if;
 perform 1 from public.bookings where id = v_booking_id for update;
 select * into v_payment from public.payments where id = p_payment_id for update;
 if not found then raise exception 'invalid_payment'; end if;
 if not (
  (v_payment.status = 'pending' and p_status in ('confirmed','failed'))
  or (v_payment.status = 'confirmed' and p_status = 'refunded')
  or (v_payment.status = 'failed' and p_status = 'pending')
 ) then
  raise exception 'invalid_transition';
 end if;
 update public.payments
 set status = p_status,
     note = coalesce(nullif(btrim(p_note),''), note)
 where id = p_payment_id;
end;
$$;
revoke all on function public.admin_update_payment_status(uuid,text,text) from public, anon;
grant execute on function public.admin_update_payment_status(uuid,text,text) to authenticated;
comment on function public.admin_update_payment_status(uuid,text,text) is
 'Staff-only payment corrections: pending to confirmed/failed, failed to pending, confirmed to refunded. Trigger-audited and reconciled.';
