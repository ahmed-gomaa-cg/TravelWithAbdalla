-- READ-ONLY POSTFLIGHT. These queries expose schema/configuration indicators only, not PII.
SELECT
  27::integer AS expected_app_tables,
  count(*)::integer AS present_app_tables,
  count(*) FILTER (WHERE c.relrowsecurity)::integer AS rls_enabled_app_tables
FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
  AND c.relname = ANY (array['destinations', 'trip_types', 'pickup_points', 'trips', 'trip_images', 'trip_itinerary_items', 'trip_pickups', 'trip_departures', 'trip_extras', 'bookings', 'booking_events', 'payments', 'reviews', 'inquiries', 'media_assets', 'faq_categories', 'faqs', 'blog_posts', 'offers', 'site_settings', 'message_templates', 'content_pages', 'content_sections', 'content_items', 'navigation_items', 'profiles', 'booking_phone_daily_limits']::text[]);

SELECT
  32::integer AS expected_app_routine_names,
  count(DISTINCT p.proname)::integer AS present_app_routine_names,
  to_regclass('public.booking_phone_daily_limits') IS NOT NULL AS quota_guard_table_present,
  to_regprocedure('public._admin_create_booking_internal(uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb,boolean)') IS NOT NULL AS latest_booking_guard_present,
  to_regprocedure('public.admin_record_payment(uuid,numeric,text,text,text,text,text)') IS NOT NULL AS latest_receipt_guard_present
FROM pg_catalog.pg_proc AS p
JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = ANY (array['set_updated_at', 'current_app_role', 'is_owner', 'is_staff', 'profiles_guard', 'audit_booking_changes', 'audit_payment_changes', 'booking_events_block_changes', 'is_public_trip', 'is_public_navigation', 'create_booking', 'lookup_booking', 'expire_booking_holds', 'complete_past_bookings', 'create_inquiry', '_admin_create_booking_internal', 'admin_booking_seat_accounting', 'admin_reconcile_paid_amount', 'admin_departure_capacity_guard', 'admin_set_booking_status', 'admin_create_booking', 'admin_record_payment', 'admin_create_departures', 'admin_set_departure_status', 'admin_duplicate_trip', 'admin_dashboard_summary', 'admin_departure_manifest', 'admin_report_monthly', 'admin_report_top_trips', 'admin_report_sources', 'admin_update_payment_status', 'admin_set_payment_receipt']::text[]);

SELECT grantee, privilege_type, count(*)::integer AS grant_count
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('anon', 'authenticated', 'service_role')
GROUP BY grantee, privilege_type
ORDER BY grantee, privilege_type;

SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id IN ('public-media', 'payment-receipts')
ORDER BY id;

SELECT
  (SELECT count(*) FROM public.trips) AS trips_rows,
  (SELECT count(*) FROM public.profiles) AS profiles_rows,
  (SELECT count(*) FROM public.bookings) AS bookings_rows,
  (SELECT count(*) FROM public.payments) AS payments_rows,
  (SELECT count(*) FROM public.booking_phone_daily_limits) AS quota_rows;

-- Mandatory separate live checks remain: Dashboard project identity, Supabase plan, Auth/JWT,
-- Storage gateway and signed URLs, effective privileges through Supabase APIs, pg_cron job and
-- executions, backups/restore, and production content. This schema handoff is not a GO decision.
