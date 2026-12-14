-- Travel with Abdallah: guarded manual booking-maintenance schedule handoff only.
-- Target Supabase project ref: wvcuegumvlwbsxwhzxqz
-- Target origin: https://wvcuegumvlwbsxwhzxqz.supabase.co
--
-- The authorized human operator must verify the project ref in the Supabase Dashboard before
-- execution. SQL cannot verify the Dashboard project identity from these comments.
-- Run this corrected complete file once in the target project's SQL Editor as the default postgres
-- role, only after a fresh read-only target-name check still returns no rows. Do not rerun the older
-- copy that used LOCK TABLE cron.job. This is not a migration, does not install pg_cron, and never
-- replaces, updates, disables, or removes an existing job. Any visible job named
-- twa-booking-maintenance makes the transaction fail. On SQLSTATE 40001, 40P01, or 42501, stop and
-- report the error; do not retry automatically.
--
-- The job performs real booking status transitions every hour: expired pending/awaiting-payment
-- holds become cancelled and release seats, and confirmed bookings whose trip has passed become
-- completed. It does not send customer email because these database transitions do not pass through
-- the admin email path. This bootstrap does not execute either maintenance function immediately.
-- The first execution is at the next top of an hour according to pg_cron's configured timezone;
-- the hourly cadence is timezone-independent. Do not change the cadence, command, or functions.

BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '20s';

-- Fixed, non-PII two-integer advisory-lock key for this database handoff and target job.
-- This is the transaction's first snapshot-bearing statement. A cooperating waiter can retain an
-- older SERIALIZABLE snapshot while it waits, so a conflicting managed-API upsert must fail with
-- SQLSTATE 40001 rather than overwrite. The advisory lock alone does not protect against clients
-- that do not take this same key.
SELECT pg_advisory_xact_lock(20261103, 42501);

DO $booking_maintenance_guard$
DECLARE
  v_job_id bigint;
  v_job_count integer;
  v_job_matches boolean;
BEGIN
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Booking-maintenance guard refused: run the file as the default postgres SQL Editor role.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_extension
    WHERE extname = 'pg_cron'
  ) THEN
    RAISE EXCEPTION 'Booking-maintenance guard refused: pg_cron is not installed.'
      USING ERRCODE = '55000';
  END IF;

  IF to_regclass('cron.job') IS NULL
     OR to_regprocedure('cron.schedule(text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Booking-maintenance guard refused: required pg_cron objects are missing.'
      USING ERRCODE = '55000';
  END IF;

  IF to_regclass('public.booking_phone_daily_limits') IS NULL
     OR to_regprocedure('public._admin_create_booking_internal(uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb,boolean)') IS NULL
     OR to_regprocedure('public.admin_record_payment(uuid,numeric,text,text,text,text,text)') IS NULL
     OR to_regprocedure('public.expire_booking_holds()') IS NULL
     OR to_regprocedure('public.complete_past_bookings()') IS NULL THEN
    RAISE EXCEPTION 'Booking-maintenance guard refused: required production schema markers are missing.'
      USING ERRCODE = '55000';
  END IF;

  IF NOT has_function_privilege(current_user, 'public.expire_booking_holds()', 'EXECUTE')
     OR NOT has_function_privilege(current_user, 'public.complete_past_bookings()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Booking-maintenance guard refused: postgres cannot execute the maintenance functions.'
      USING ERRCODE = '42501';
  END IF;

  -- This check covers every target-name row visible to the required postgres role, including an
  -- inactive job or one with a different command, database, or schedule. It does not claim global
  -- visibility of rows hidden from postgres by another role or policy.
  IF EXISTS (
    SELECT 1
    FROM cron.job
    WHERE jobname = 'twa-booking-maintenance'
  ) THEN
    RAISE EXCEPTION 'Booking-maintenance guard refused: a job named twa-booking-maintenance already exists; no changes were made.'
      USING ERRCODE = '55000';
  END IF;

  SELECT cron.schedule(
    'twa-booking-maintenance',
    '0 * * * *',
    'select public.expire_booking_holds(); select public.complete_past_bookings();'
  ) INTO v_job_id;

  IF v_job_id IS NULL THEN
    RAISE EXCEPTION 'Booking-maintenance guard refused: cron.schedule returned no job id.'
      USING ERRCODE = '55000';
  END IF;

  SELECT
    count(*)::integer,
    coalesce(bool_and(
      jobname = 'twa-booking-maintenance'
      AND schedule = '0 * * * *'
      AND command = 'select public.expire_booking_holds(); select public.complete_past_bookings();'
      AND database = current_database()
      AND username = current_user
      AND active
    ), false)
  INTO v_job_count, v_job_matches
  FROM cron.job
  WHERE jobid = v_job_id;

  IF v_job_count <> 1 OR NOT v_job_matches THEN
    RAISE EXCEPTION 'Booking-maintenance guard refused: the created job did not match the required configuration.'
      USING ERRCODE = '55000';
  END IF;
END
$booking_maintenance_guard$;

COMMIT;

-- READ-ONLY POSTFLIGHT. One metadata row only; the command and role are not exposed.
SELECT
  jobid AS job_id,
  jobname AS job_name,
  schedule,
  active,
  command = 'select public.expire_booking_holds(); select public.complete_past_bookings();' AS command_matches_expected,
  database = current_database() AS database_matches_current,
  username = current_user AS role_matches_current
FROM cron.job
WHERE jobname = 'twa-booking-maintenance';
