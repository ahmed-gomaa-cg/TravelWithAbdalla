-- Test helpers. Included with \ir inside each test file's transaction, so everything created
-- here is discarded by the final ROLLBACK. No pgTAP or other extension is needed.

create schema tap;
grant usage on schema tap to public;

-- Fails the test run with a message unless the condition is true.
create function tap.ok(condition boolean, description text) returns void
language plpgsql as $$
begin
  if condition is not true then
    raise exception 'FAIL: %', description;
  end if;
  raise notice 'ok - %', description;
end;
$$;

-- The statement must raise exactly this SQLSTATE under the CURRENT role (permission denied and
-- RLS violations are both 42501, check violation 23514, foreign key 23503, unique 23505).
create function tap.throws(statement text, expected_sqlstate text, description text, expected_constraint text default null) returns void
language plpgsql as $$
declare
  actual_constraint text;
begin
  begin
    execute statement;
  exception when others then
    get stacked diagnostics actual_constraint = constraint_name;
    if expected_constraint is not null and actual_constraint is distinct from expected_constraint then
      raise exception 'FAIL: % (expected constraint %, got %)', description, expected_constraint, actual_constraint;
    end if;
    if sqlstate = expected_sqlstate then
      raise notice 'ok - %', description;
      return;
    end if;
    raise exception 'FAIL: % (expected SQLSTATE %, got % - %)', description, expected_sqlstate, sqlstate, sqlerrm;
  end;
  raise exception 'FAIL: % (statement succeeded but was expected to fail with %)', description, expected_sqlstate;
end;
$$;

-- The query (a SELECT) must return exactly this many rows under the CURRENT role.
create function tap.rows(query text, expected bigint, description text) returns void
language plpgsql as $$
declare
  actual bigint;
begin
  execute 'select count(*) from (' || query || ') as q' into actual;
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected % rows, got %)', description, expected, actual;
  end if;
  raise notice 'ok - %', description;
end;
$$;

-- The INSERT/UPDATE/DELETE must affect exactly this many rows under the CURRENT role
-- (RLS silently filters rows for UPDATE/DELETE, so 0 is the expected "denied" result there).
create function tap.affected(statement text, expected bigint, description text) returns void
language plpgsql as $$
declare
  actual bigint;
begin
  execute statement;
  get diagnostics actual = row_count;
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected % affected rows, got %)', description, expected, actual;
  end if;
  raise notice 'ok - %', description;
end;
$$;

-- Impersonate a Supabase Auth user (what PostgREST does): set the JWT claims, then the role.
-- Call as the first statement after RESET ROLE.
-- Usage:  select tap.login('<uuid>');   (the role switch is done by the caller with SET LOCAL ROLE)
create function tap.set_claims(user_id text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
end;
$$;
