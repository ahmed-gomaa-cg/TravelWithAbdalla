-- SQL security test 2: signed-in users without a profile, staff and owner, plus the audit trail.
-- Requires a Supabase-style database with all 8 migrations applied. Rolled back at the end.
\set ON_ERROR_STOP on
begin;
\ir _helpers.sql
\ir _fixtures.sql

-- ---------------------------------------------------------------------------
-- Signed-in user WITHOUT a profile: "authenticated" is not staff.
-- ---------------------------------------------------------------------------
select tap.set_claims('00000000-0000-4000-8000-0000000000a3');
set local role authenticated;

select tap.rows($$select 1 from public.trips where slug = 'tap-active-trip'$$, 1, 'non-staff user sees public trips');
select tap.rows($$select 1 from public.trips where slug = 'tap-inactive-trip'$$, 0, 'non-staff user cannot see inactive trips');
select tap.rows($$select 1 from public.bookings$$, 0, 'non-staff user sees no bookings');
select tap.rows($$select 1 from public.payments$$, 0, 'non-staff user sees no payments');
select tap.rows($$select 1 from public.booking_events$$, 0, 'non-staff user sees no booking events');
select tap.rows($$select 1 from public.inquiries$$, 0, 'non-staff user sees no inquiries');
select tap.rows($$select 1 from public.profiles$$, 0, 'non-staff user sees no profiles');
select tap.rows($$select 1 from public.reviews$$, 0, 'non-staff user cannot read the reviews table');
select tap.rows($$select 1 from public.site_settings where key = 'tap.private_setting'$$, 0, 'non-staff user cannot read private settings');
select tap.rows($$select 1 from public.message_templates$$, 0, 'non-staff user sees no message templates');
select tap.ok(public.is_staff() = false and public.is_owner() = false and public.current_app_role() is null, 'non-staff user has no role');
select tap.throws($$insert into public.profiles (id, role) values ('00000000-0000-4000-8000-0000000000a3', 'owner')$$, '42501', 'a user cannot give themselves a profile');
select tap.throws($$insert into public.bookings (ref_code, trip_id, departure_id, subtotal, total, customer_name, customer_phone) values ('TWA-AAAAAA', 'ff000004-0000-4000-8000-000000000001', 'ff000007-0000-4000-8000-000000000001', 1, 1, 'x', '01012345678')$$, '42501', 'non-staff user cannot insert bookings');
select tap.throws($$insert into public.trips (slug, type_id, destination_id, title_ar, price_adult, price_child) values ('tap-x', 'ff000002-0000-4000-8000-000000000001', 'ff000001-0000-4000-8000-000000000001', 'x', 1, 1)$$, '42501', 'non-staff user cannot insert trips');
reset role;

-- ---------------------------------------------------------------------------
-- Staff
-- ---------------------------------------------------------------------------
select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;

select tap.ok(public.is_staff() and not public.is_owner() and public.current_app_role() = 'staff', 'staff user has role staff');
select tap.rows($$select 1 from public.bookings where id = 'ff000008-0000-4000-8000-000000000001'$$, 1, 'staff can read bookings');
select tap.rows($$select 1 from public.payments where booking_id = 'ff000008-0000-4000-8000-000000000001'$$, 1, 'staff can read payment rows (operational workflow)');
select tap.rows($$select 1 from public.trips where slug = 'tap-inactive-trip'$$, 1, 'staff can see inactive trips');
select tap.rows($$select 1 from public.site_settings where key = 'tap.private_setting'$$, 1, 'staff can read private settings');
select tap.rows($$select 1 from public.message_templates where key = 'tap.template'$$, 1, 'staff can read message templates');
select tap.rows($$select 1 from public.inquiries$$, 0, 'staff cannot read inquiries (owner only)');
select tap.rows($$select 1 from public.profiles$$, 1, 'staff can read only their own profile');

select public.admin_set_booking_status('ff000008-0000-4000-8000-000000000001'::uuid, 'awaiting_payment'::text, null::text);
select tap.rows($$select 1 from public.booking_events where booking_id = 'ff000008-0000-4000-8000-000000000001' and event_type = 'status_change' and from_status = 'pending' and to_status = 'awaiting_payment' and actor_id = '00000000-0000-4000-8000-0000000000a2'$$, 1, 'status change is audited by a trigger with the actor id');
select tap.throws($$update public.bookings set status = 'confirmed' where id = 'ff000008-0000-4000-8000-000000000001'$$, '42501', 'staff cannot directly update booking status');
select tap.throws($$insert into public.payments (booking_id, amount, method, status) values ('ff000008-0000-4000-8000-000000000001', 75, 'instapay', 'pending')$$, '42501', 'staff cannot insert payments directly');
select public.admin_record_payment('ff000008-0000-4000-8000-000000000001'::uuid, 75::numeric, 'instapay'::text, 'pending'::text, null::text, null::text, null::text);
select tap.rows($$select 1 from public.booking_events where booking_id = 'ff000008-0000-4000-8000-000000000001' and event_type = 'payment_recorded'$$, 2, 'payments are audited by a trigger (fixture + staff RPC payment)');
select tap.throws($$update public.payments set provider_ref = 'tap-ref' where id = 'ff000009-0000-4000-8000-000000000001'$$, '42501', 'staff cannot correct payments directly');
select tap.affected($$select 1$$, 1, 'payment corrections are reserved for the admin RPC contract');
select tap.throws($$insert into public.bookings (id, ref_code, trip_id, departure_id, subtotal, total, customer_name, customer_phone) values ('ff000008-0000-4000-8000-000000000002', 'TWA-CCCCCC', 'ff000004-0000-4000-8000-000000000001', 'ff000007-0000-4000-8000-000000000001', 1, 1, 'tap second', '01012345678')$$, '42501', 'staff cannot create bookings directly');
select tap.throws($$update public.payments set booking_id = 'ff000008-0000-4000-8000-000000000002' where id = 'ff000009-0000-4000-8000-000000000001'$$, '42501', 'staff cannot move payments directly');
select tap.affected($$update public.reviews set is_approved = true where id = 'ff00000a-0000-4000-8000-000000000002'$$, 1, 'staff can approve a review');
select tap.affected($$insert into public.trips (slug, type_id, destination_id, title_ar, price_adult, price_child) values ('tap-staff-trip', 'ff000002-0000-4000-8000-000000000001', 'ff000001-0000-4000-8000-000000000001', 'x', 1, 1)$$, 1, 'staff can create a trip');

select tap.throws($$delete from public.bookings$$, '42501', 'staff cannot delete bookings');
select tap.throws($$delete from public.payments$$, '42501', 'staff cannot delete payments');
select tap.throws($$update public.bookings set total = 1 where id = 'ff000008-0000-4000-8000-000000000001'$$, '42501', 'staff cannot update booking pricing');
select tap.affected($$update public.bookings set admin_notes = 'staff note' where id = 'ff000008-0000-4000-8000-000000000001'$$, 1, 'staff may update only booking admin_notes');
select tap.throws($$update public.booking_events set note = 'tamper'$$, '42501', 'staff cannot edit the audit log');
select tap.throws($$delete from public.booking_events$$, '42501', 'staff cannot delete from the audit log');
select tap.throws($$insert into public.booking_events (booking_id, event_type) values ('ff000008-0000-4000-8000-000000000001', 'note')$$, '42501', 'staff cannot insert audit rows by hand');
select tap.throws($$insert into public.destinations (slug, name_ar) values ('tap-staff-dest', 'x')$$, '42501', 'staff cannot create destinations (owner only)');
select tap.affected($$update public.site_settings set value_text = 'hacked' where key = 'tap.public_setting'$$, 0, 'staff cannot change settings');
select tap.affected($$update public.message_templates set body_ar = 'hacked'$$, 0, 'staff cannot change message templates');
select tap.affected($$update public.profiles set role = 'owner' where id = '00000000-0000-4000-8000-0000000000a2'$$, 0, 'staff cannot promote themselves');
select tap.throws($$insert into public.profiles (id, role) values ('00000000-0000-4000-8000-0000000000a3', 'owner')$$, '42501', 'staff cannot create profiles');
reset role;

-- ---------------------------------------------------------------------------
-- Owner
-- ---------------------------------------------------------------------------
select tap.set_claims('00000000-0000-4000-8000-0000000000a1');
set local role authenticated;

select tap.ok(public.is_owner() and public.is_staff() and public.current_app_role() = 'owner', 'owner user has role owner');
select tap.ok((select count(*) from public.inquiries where id = 'ff00000b-0000-4000-8000-000000000001') = 1, 'owner can read inquiries');
select tap.ok((select count(*) from public.profiles where id in ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2')) = 2, 'owner can read other users profiles');
select tap.affected($$update public.site_settings set value_text = 'edited' where key = 'tap.public_setting'$$, 1, 'owner can edit settings');
select tap.affected($$update public.message_templates set body_ar = 'edited' where key = 'tap.template'$$, 1, 'owner can edit message templates');
select tap.affected($$insert into public.destinations (slug, name_ar) values ('tap-owner-dest', 'x')$$, 1, 'owner can create destinations');
select tap.affected($$insert into public.profiles (id, role) values ('00000000-0000-4000-8000-0000000000a3', 'staff')$$, 1, 'owner can create a staff profile');
select tap.throws($$update public.profiles set role = 'staff' where id = '00000000-0000-4000-8000-0000000000a1'$$, '23514', 'the last active owner cannot be demoted');
select tap.throws($$delete from public.bookings$$, '42501', 'even the owner cannot delete bookings from a client session');
select tap.throws($$update public.booking_events set note = 'tamper'$$, '42501', 'even the owner cannot edit the audit log from a client session');
reset role;

-- ---------------------------------------------------------------------------
-- Privileged session: the audit log is append-only for everyone (trigger), and the last owner
-- cannot be removed even by direct SQL.
-- ---------------------------------------------------------------------------
select tap.throws($$update public.booking_events set note = 'tamper'$$, '42501', 'audit log update is blocked by trigger even for the superuser');
select tap.throws($$delete from public.booking_events$$, '42501', 'audit log delete is blocked by trigger even for the superuser');
select tap.throws($$truncate public.booking_events$$, '42501', 'audit log truncate is blocked by trigger even for the superuser');
select tap.throws($$delete from public.profiles where id = '00000000-0000-4000-8000-0000000000a1'$$, '23514', 'the last active owner cannot be deleted');
select tap.throws($$update public.profiles set id = gen_random_uuid() where id = '00000000-0000-4000-8000-0000000000a2'$$, '23514', 'profile ids are immutable');

select tap.affected($$delete from public.payments where id = 'ff000009-0000-4000-8000-000000000001'$$, 1, 'privileged payment deletion is audited');
select tap.rows($$select 1 from public.booking_events where payment_id = 'ff000009-0000-4000-8000-000000000001' and event_type = 'payment_deleted' and metadata->>'provider_ref' is null and metadata->>'receipt_path' is null$$, 1, 'deleted payment snapshot survives in the audit log');
update public.profiles set is_active = false where id = '00000000-0000-4000-8000-0000000000a2';
select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;
select tap.ok(not public.is_staff(), 'an inactive staff profile grants no staff role');
select tap.rows($$select 1 from public.bookings$$, 0, 'inactive staff cannot read bookings');
reset role;

rollback;
