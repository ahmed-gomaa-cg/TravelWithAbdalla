-- Step 3: customer booking flow. Existing migration history is immutable.
alter table public.bookings add column free_children integer not null default 0
  constraint bookings_free_children_nonneg check (free_children >= 0);
alter table public.bookings drop constraint bookings_has_travellers;
alter table public.bookings add constraint bookings_has_travellers check (adults + children + free_children >= 1);

create or replace function public.create_booking(
  p_trip_id uuid, p_departure_id uuid, p_pickup_id uuid,
  p_adults integer, p_children integer, p_free_children integer, p_extra_ids uuid[],
  p_customer_name text, p_customer_phone text, p_customer_email text, p_notes text,
  p_source text, p_locale text, p_utm jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t public.trips%rowtype; d public.trip_departures%rowtype; pk public.trip_pickups%rowtype;
  v_seats integer; v_rate integer; v_deposit numeric; v_hold integer; v_discount numeric;
  v_subtotal numeric(10,2); v_disc numeric(10,2); v_total numeric(10,2); v_deposit_amount numeric(10,2);
  v_extras jsonb := '[]'::jsonb; v_extra record; v_ref text; v_alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_id uuid; v_i integer; v_cairo_today date := (now() at time zone 'Africa/Cairo')::date;
begin
  if p_adults < 0 or p_children < 0 or p_free_children < 0 or p_adults+p_children+p_free_children < 1 then raise exception 'invalid_travellers'; end if;
  if p_customer_phone !~ '^01[0125][0-9]{8}$' then raise exception 'invalid_phone'; end if;
  if p_source not in ('website','whatsapp') or p_locale not in ('ar','en') then raise exception 'invalid_request'; end if;
  select * into t from public.trips where id=p_trip_id and is_active;
  if not found or not exists(select 1 from public.destinations where id=t.destination_id and is_active)
    or not exists(select 1 from public.trip_types where id=t.type_id and is_active) then raise exception 'trip_unavailable'; end if;
  select * into d from public.trip_departures where id=p_departure_id and trip_id=p_trip_id for update;
  if not found then raise exception 'departure_closed'; end if;
  -- Release this departure's expired holds before checking seats.
  for v_id in select id from public.bookings where departure_id=d.id and status in ('pending','awaiting_payment') and hold_expires_at <= now() for update loop
    update public.bookings set status='cancelled' where id=v_id;
    insert into public.booking_events(booking_id,event_type,note) values(v_id,'note','Automatically cancelled: booking hold expired');
    update public.trip_departures set seats_reserved=greatest(0,seats_reserved-(select adults+children+free_children from public.bookings where id=v_id)), status=case when status='full' then 'open' else status end where id=d.id;
  end loop;
  select * into d from public.trip_departures where id=p_departure_id;
  if d.departure_date < v_cairo_today or d.status <> 'open' then raise exception 'departure_closed'; end if;
  if p_pickup_id is not null then
    select * into pk from public.trip_pickups where trip_id=p_trip_id and pickup_point_id=p_pickup_id;
    if not found then raise exception 'invalid_pickup'; end if;
  elsif exists(select 1 from public.trip_pickups where trip_id=p_trip_id) then
    raise exception 'invalid_pickup';
  end if;
  if exists(select 1 from unnest(coalesce(p_extra_ids,'{}'::uuid[])) x(id) left join public.trip_extras e on e.id=x.id and e.trip_id=p_trip_id and e.is_active where e.id is null) then raise exception 'invalid_extra'; end if;
  select coalesce(value_number,25) into v_deposit from public.site_settings where key='booking.deposit_percent'; v_deposit:=coalesce(t.deposit_percent,v_deposit,25);
  select coalesce(value_number,24)::integer into v_hold from public.site_settings where key='booking.seat_hold_hours'; v_hold:=coalesce(v_hold,24);
  select coalesce(value_number,5)::integer into v_rate from public.site_settings where key='booking.max_requests_per_phone_per_day'; v_rate:=coalesce(v_rate,5);
  if (select count(*) from public.bookings where customer_phone=p_customer_phone and (created_at at time zone 'Africa/Cairo')::date=v_cairo_today)>=v_rate then raise exception 'rate_limited'; end if;
  -- Atomic conditional update is the concurrency boundary; PostgreSQL rechecks the predicate after row-lock waits.
  update public.trip_departures set seats_reserved=seats_reserved+p_adults+p_children+p_free_children,
    status=case when seats_reserved+p_adults+p_children+p_free_children=capacity then 'full' else status end
    where id=d.id and status='open' and seats_reserved+p_adults+p_children+p_free_children<=capacity returning seats_reserved into v_seats;
  if not found then raise exception 'not_enough_seats'; end if;
  v_discount:=coalesce((select max(discount_percent) from public.offers where trip_id=t.id and is_active and starts_at<=now() and ends_at>now()),0);
  v_subtotal:=round((coalesce(d.price_adult_override,t.price_adult)*p_adults+coalesce(d.price_child_override,t.price_child)*p_children+coalesce(pk.extra_price,0)*(p_adults+p_children+p_free_children)+coalesce((select sum(e.price*case when e.per_person then p_adults+p_children+p_free_children else 1 end) from public.trip_extras e where e.id=any(coalesce(p_extra_ids,'{}'::uuid[]))),0))::numeric,2);
  v_disc:=round(v_subtotal*v_discount/100,2); v_total:=v_subtotal-v_disc; v_deposit_amount:=round(v_total*v_deposit/100,2);
  select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'name_ar',e.name_ar,'name_en',e.name_en,'price',e.price,'per_person',e.per_person) order by e.id),'[]'::jsonb) into v_extras from public.trip_extras e where e.id=any(coalesce(p_extra_ids,'{}'::uuid[]));
  for v_i in 1..12 loop
    v_ref:='TWA-'; for v_rate in 1..6 loop v_ref:=v_ref||substr(v_alphabet,1+floor(random()*length(v_alphabet))::integer,1); end loop;
    exit when not exists(select 1 from public.bookings where ref_code=v_ref);
  end loop;
  if exists(select 1 from public.bookings where ref_code=v_ref) then raise exception 'reference_collision'; end if;
  insert into public.bookings(ref_code,trip_id,departure_id,pickup_id,adults,children,free_children,extras,subtotal,discount,total,deposit_amount,status,source,locale,utm,customer_name,customer_phone,customer_email,notes,hold_expires_at)
  values(v_ref,t.id,d.id,p_pickup_id,p_adults,p_children,p_free_children,v_extras,v_subtotal,v_disc,v_total,v_deposit_amount,'pending',p_source,p_locale,
    case when jsonb_typeof(p_utm)='object' then p_utm else '{}'::jsonb end,left(btrim(p_customer_name),120),p_customer_phone,nullif(btrim(p_customer_email),''),left(nullif(btrim(p_notes),''),2000),now()+make_interval(hours=>v_hold)) returning id into v_id;
  return jsonb_build_object('id',v_id,'ref',v_ref,'status','pending','total',v_total,'deposit',v_deposit_amount,'hold_expires_at',now()+make_interval(hours=>v_hold));
end $$;

create or replace function public.lookup_booking(p_ref text,p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bookings%rowtype;
begin
  if p_phone !~ '^01[0125][0-9]{8}$' or p_ref !~ '^TWA-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$' then return null; end if;
  select * into b from public.bookings where ref_code=p_ref and customer_phone=p_phone;
  if not found then return null; end if;
  if b.status in ('pending','awaiting_payment') and b.hold_expires_at<=now() then
    update public.bookings set status='cancelled' where id=b.id;
    insert into public.booking_events(booking_id,event_type,note) values(b.id,'note','Automatically cancelled: booking hold expired');
    update public.trip_departures set seats_reserved=greatest(0,seats_reserved-b.adults-b.children-b.free_children),status=case when status='full' then 'open' else status end where id=b.departure_id;
    select * into b from public.bookings where id=b.id;
  end if;
  return jsonb_build_object('ref',b.ref_code,'status',b.status,'trip_id',b.trip_id,'departure_id',b.departure_id,'pickup_id',b.pickup_id,'adults',b.adults,'children',b.children,'free_children',b.free_children,'extras',b.extras,'total',b.total,'deposit',b.deposit_amount,'paid',b.paid_amount,'hold_expires_at',b.hold_expires_at,'locale',b.locale);
end $$;

create or replace function public.expire_booking_holds() returns integer language plpgsql security definer set search_path = '' as $$
declare n integer:=0; b record;
begin
 for b in select id,departure_id,adults+children+free_children seats from public.bookings where status in ('pending','awaiting_payment') and hold_expires_at<=now() for update loop
  update public.bookings set status='cancelled' where id=b.id;
  insert into public.booking_events(booking_id,event_type,note) values(b.id,'note','Automatically cancelled: booking hold expired');
  update public.trip_departures set seats_reserved=greatest(0,seats_reserved-b.seats),status=case when status='full' then 'open' else status end where id=b.departure_id;n:=n+1;
 end loop; return n;
end $$;

create or replace function public.complete_past_bookings() returns integer language plpgsql security definer set search_path = '' as $$
declare n integer:=0; b record;
begin
 for b in select x.id from public.bookings x join public.trip_departures d on d.id=x.departure_id where x.status='confirmed' and coalesce(d.end_date,d.departure_date)<(now() at time zone 'Africa/Cairo')::date for update of x loop
  update public.bookings set status='completed' where id=b.id;n:=n+1;
  insert into public.booking_events(booking_id,event_type,note) values(b.id,'note','Automatically completed: trip end date passed');
 end loop;return n;
end $$;

create or replace function public.create_inquiry(p_kind text,p_name text,p_phone text,p_email text,p_organization text,p_people integer,p_date date,p_trip uuid,p_message text,p_locale text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare n integer; limit_n integer; v_id uuid;
begin
 if p_kind not in ('group','private_yacht','contact') or p_locale not in ('ar','en') or p_name is null or btrim(p_name)='' then raise exception 'invalid_request'; end if;
 if p_phone is not null and p_phone !~ '^01[0125][0-9]{8}$' then raise exception 'invalid_phone'; end if;
 select coalesce(value_number,5)::integer into limit_n from public.site_settings where key='booking.max_requests_per_phone_per_day';limit_n:=coalesce(limit_n,5);
 if p_phone is not null then select count(*) into n from public.inquiries where phone=p_phone and (created_at at time zone 'Africa/Cairo')::date=(now() at time zone 'Africa/Cairo')::date; if n>=limit_n then raise exception 'rate_limited'; end if; end if;
 insert into public.inquiries(kind,name,phone,email,organization,people_count,preferred_date,trip_id,message,locale) values(p_kind,left(btrim(p_name),120),p_phone,nullif(btrim(p_email),''),left(nullif(btrim(p_organization),''),200),p_people,p_date,p_trip,left(nullif(btrim(p_message),''),3000),p_locale) returning id into v_id; return v_id;
end $$;

revoke all on function public.create_booking(uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb) from public,anon,authenticated;
revoke all on function public.lookup_booking(text,text) from public,anon,authenticated;
revoke all on function public.expire_booking_holds() from public,anon,authenticated;
revoke all on function public.complete_past_bookings() from public,anon,authenticated;
revoke all on function public.create_inquiry(text,text,text,text,text,integer,date,uuid,text,text) from public,anon,authenticated;
grant execute on function public.create_booking(uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb) to service_role;
grant execute on function public.lookup_booking(text,text) to service_role;
grant execute on function public.expire_booking_holds() to service_role;
grant execute on function public.complete_past_bookings() to service_role;
grant execute on function public.create_inquiry(text,text,text,text,text,integer,date,uuid,text,text) to service_role;

insert into public.message_templates(key,channel,label_ar,label_en,body_ar,body_en,placeholders,is_active) values
('email.booking_received_customer','email','استلام طلب الحجز للعميل','Booking request received by customer','مرحبًا {customer_name}، استلمنا طلبك {ref} لرحلة {trip_name} يوم {date}. الإجمالي {total} جنيه والعربون المقترح {deposit} جنيه.','Hello {customer_name}, we received request {ref} for {trip_name} on {date}. The total is EGP {total}, with a requested deposit of EGP {deposit}.',array['customer_name','ref','trip_name','date','total','deposit'],true),
('email.booking_new_admin','email','حجز جديد للإدارة','New booking for the team','طلب جديد {ref} للرحلة {trip_name} بتاريخ {date}، من {pickup}. العميل {customer_name}، الهاتف {phone}، البريد {email}. المسافرون: {adults} بالغ و{children} طفل و{free_children} طفل مجاني. الإجمالي {total} جنيه، المصدر {source}.','New request {ref} for {trip_name} on {date}, departing from {pickup}. Customer: {customer_name}; phone: {phone}; email: {email}. Travellers: {adults} adults, {children} children, {free_children} free children. Total: EGP {total}; source: {source}.',array['ref','trip_name','date','pickup','customer_name','phone','email','adults','children','free_children','total','source'],true),
('email.inquiry_new_admin','email','طلب تواصل جديد للإدارة','New inquiry for the team','طلب {kind} جديد من {name}، الهاتف {phone}، البريد {email}، الجهة {organization}، العدد {people}، التاريخ {date}. الرسالة: {message}','New {kind} request from {name}; phone: {phone}; email: {email}; organisation: {organization}; group size: {people}; preferred date: {date}. Message: {message}',array['kind','name','phone','email','organization','people','date','message'],true)
on conflict(key) do nothing;

do $$ begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
  perform cron.schedule('twa-booking-maintenance','0 * * * *','select public.expire_booking_holds(); select public.complete_past_bookings();');
 end if;
exception when undefined_table or undefined_function or insufficient_privilege then null; end $$;
