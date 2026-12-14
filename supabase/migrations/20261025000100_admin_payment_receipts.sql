-- Attach or replace a private receipt on an existing payment. The payment audit
-- trigger remains authoritative, and historical receipt objects are retained.
create or replace function public.admin_set_payment_receipt(
  p_payment_id uuid,
  p_receipt_path text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_booking_id uuid;
  v_path_pattern text;
begin
  if not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_payment_id is null or p_receipt_path is null then
    raise exception 'invalid_payment';
  end if;

  -- Discover the parent first, then serialize booking -> payment exactly like
  -- payment-status corrections. This avoids reversing the reconciliation lock order.
  select booking_id into v_booking_id
  from public.payments
  where id = p_payment_id;
  if not found then
    raise exception 'invalid_payment';
  end if;

  perform 1 from public.bookings where id = v_booking_id for update;
  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then
    raise exception 'invalid_payment';
  end if;

  v_path_pattern := '^' || v_booking_id::text
    || '/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$';
  if p_receipt_path !~ v_path_pattern then
    raise exception 'invalid_receipt_path';
  end if;
  if not exists (
    select 1
    from storage.objects
    where bucket_id = 'payment-receipts'
      and name = p_receipt_path
  ) then
    raise exception 'receipt_object_missing';
  end if;

  -- A retry with the already-linked object is a no-op and creates no duplicate audit event.
  if v_payment.receipt_path is distinct from p_receipt_path then
    update public.payments
    set receipt_path = p_receipt_path
    where id = p_payment_id;
  end if;

  return v_booking_id;
end;
$$;

revoke all on function public.admin_set_payment_receipt(uuid,text) from public, anon;
grant execute on function public.admin_set_payment_receipt(uuid,text) to authenticated;
comment on function public.admin_set_payment_receipt(uuid,text) is
  'Staff-only attach/replace of an existing payment receipt. Updates receipt_path only; private historical objects are retained.';
