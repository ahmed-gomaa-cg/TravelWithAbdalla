-- Travel with Abdallah: manual first-owner profile handoff only.
-- Target Supabase project ref: wvcuegumvlwbsxwhzxqz
-- Target origin: https://wvcuegumvlwbsxwhzxqz.supabase.co
--
-- The authorized human operator must verify the project ref in the Supabase Dashboard before
-- execution. SQL cannot verify the Dashboard project identity from these comments.
-- This is not the fresh production schema bundle and must not be combined with or replaced by it.
-- Copy the selected confirmed Auth user's UUID locally from Dashboard, replace only the quoted
-- value below, and never place the UUID, email, password, or an error containing account data in
-- chat or repository artifacts.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '20s';

DO $first_owner_guard$
DECLARE
  v_owner_id_text text := 'REPLACE_WITH_OWNER_USER_ID';
  v_owner_id uuid;
  v_auth_user_count integer;
  v_has_nonblank_email boolean;
  v_has_confirmed_email boolean;
  v_is_not_deleted boolean;
  v_is_not_banned boolean;
BEGIN
  IF to_regclass('auth.users') IS NULL
     OR to_regclass('public.profiles') IS NULL
     OR to_regclass('public.booking_phone_daily_limits') IS NULL
     OR to_regprocedure('public.profiles_guard()') IS NULL THEN
    RAISE EXCEPTION 'First-owner guard refused: required production schema markers are missing.'
      USING ERRCODE = '55000';
  END IF;

  IF (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'auth'
      AND table_name = 'users'
      AND column_name IN ('id', 'email', 'email_confirmed_at', 'deleted_at', 'banned_until')
  ) <> 5 THEN
    RAISE EXCEPTION 'First-owner guard refused: required Auth metadata columns are missing.'
      USING ERRCODE = '55000';
  END IF;

  IF v_owner_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'First-owner guard refused: the local User ID is still a placeholder or is not a UUID.'
      USING ERRCODE = '22023';
  END IF;

  BEGIN
    v_owner_id := v_owner_id_text::uuid;
  EXCEPTION
    WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'First-owner guard refused: the local User ID is not a UUID.'
        USING ERRCODE = '22023';
  END;

  IF v_owner_id = '00000000-0000-0000-0000-000000000000'::uuid THEN
    RAISE EXCEPTION 'First-owner guard refused: the nil UUID is not allowed.'
      USING ERRCODE = '22023';
  END IF;

  -- This table lock serializes bootstrap attempts and conflicts with concurrent profile writes.
  LOCK TABLE public.profiles IN SHARE ROW EXCLUSIVE MODE;

  IF EXISTS (SELECT 1 FROM public.profiles) THEN
    RAISE EXCEPTION 'First-owner guard refused: public.profiles is not empty.'
      USING ERRCODE = '55000';
  END IF;

  SELECT
    count(*)::integer,
    coalesce(bool_and(nullif(btrim(candidate.email), '') IS NOT NULL), false),
    coalesce(bool_and(candidate.email_confirmed_at IS NOT NULL), false),
    coalesce(bool_and(candidate.deleted_at IS NULL), false),
    coalesce(bool_and(candidate.banned_until IS NULL OR candidate.banned_until <= now()), false)
  INTO
    v_auth_user_count,
    v_has_nonblank_email,
    v_has_confirmed_email,
    v_is_not_deleted,
    v_is_not_banned
  FROM (
    SELECT u.email, u.email_confirmed_at, u.deleted_at, u.banned_until
    FROM auth.users AS u
    WHERE u.id = v_owner_id
    FOR SHARE
  ) AS candidate;

  IF v_auth_user_count <> 1 THEN
    RAISE EXCEPTION 'First-owner guard refused: the selected Auth user is unavailable.'
      USING ERRCODE = '55000';
  END IF;

  IF NOT v_has_nonblank_email
     OR NOT v_has_confirmed_email
     OR NOT v_is_not_deleted
     OR NOT v_is_not_banned THEN
    RAISE EXCEPTION 'First-owner guard refused: the selected Auth user is not eligible.'
      USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.profiles (id, role, display_name, is_active)
  VALUES (v_owner_id, 'owner', 'Owner', true);
END
$first_owner_guard$;

COMMIT;

-- READ-ONLY POSTFLIGHT. Aggregate counts and booleans only; no account identifiers or displays.
SELECT
  count(*)::integer AS profile_count,
  count(*) FILTER (WHERE role = 'owner' AND is_active)::integer AS active_owner_count,
  count(*) = 1 AS profile_count_is_exactly_one,
  count(*) FILTER (WHERE role = 'owner' AND is_active) = 1 AS active_owner_count_is_exactly_one
FROM public.profiles;
