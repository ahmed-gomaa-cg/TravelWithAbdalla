\set ON_ERROR_STOP on
begin;
\ir _helpers.sql
\ir _fixtures.sql

select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;
select tap.rows($$select 1 from public.reviews where id = 'ff00000a-0000-4000-8000-000000000001'::uuid$$, 1, 'staff can read review moderation rows');
select tap.affected($$update public.reviews set is_approved = false where id = 'ff00000a-0000-4000-8000-000000000001'::uuid$$, 1, 'staff can hide a review');
select tap.affected($$update public.inquiries set status = 'closed' where id = 'ff00000b-0000-4000-8000-000000000001'::uuid$$, 0, 'staff cannot update inquiries');
select tap.ok((select (public.admin_dashboard_summary()->>'new_inquiries')::integer = 0), 'staff dashboard does not disclose new inquiry count');
select tap.throws($$select * from public.admin_report_monthly(current_date - 1, current_date + 1)$$, '42501', 'staff cannot read monthly reports');

reset role;
select tap.set_claims('00000000-0000-4000-8000-0000000000a1');
set local role authenticated;
select tap.affected($$update public.inquiries set status = 'contacted', admin_notes = 'tap engagement note' where id = 'ff00000b-0000-4000-8000-000000000001'::uuid$$, 1, 'owner can update inquiry status and notes');
select tap.ok((select (public.admin_dashboard_summary()->>'new_inquiries')::integer >= 0), 'owner dashboard has inquiry urgency field');
select tap.rows($$select * from public.admin_report_monthly(current_date - 1, current_date + 1)$$, 1, 'owner can read monthly reports');
select tap.rows($$select * from public.admin_report_top_trips(current_date - 1, current_date + 1, 10)$$, 1, 'owner can read top-trip reports');
select tap.rows($$select * from public.admin_report_sources(current_date - 1, current_date + 1)$$, 1, 'owner can read source reports');

reset role;
set local role anon;
select tap.throws($$select public.admin_dashboard_summary()$$, '42501', 'anon cannot execute dashboard summary');
select tap.throws($$select * from public.admin_report_sources(current_date - 1, current_date + 1)$$, '42501', 'anon cannot execute report sources');
reset role;
rollback;
