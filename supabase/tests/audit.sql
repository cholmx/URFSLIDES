-- Who can do what? Run after the migrations. Every line should print "ok".
\pset tuples_only on
\set ON_ERROR_STOP off
-- 1. The signed-out role (anon) may not touch any table in public.
select case when count(*) = 0 then 'ok   anon has no table privileges' else 'FAIL anon can touch: ' || string_agg(table_name, ', ') end
  from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public';
-- 2. Every table in public has row level security on.
select case when count(*) = 0 then 'ok   row level security on for every table' else 'FAIL no RLS on: ' || string_agg(relname, ', ') end
  from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
-- 3. The only things a signed-out visitor may call.
select case when string_agg(p.proname, ', ' order by p.proname) = 'fonts_css, join_status, output_config' then 'ok   anon may only call fonts_css, join_status, output_config'
  else 'FAIL anon can call: ' || coalesce(string_agg(p.proname, ', ' order by p.proname), '(none)') end
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') and p.prokind = 'f' and p.proname not in ('is_member', 'is_admin');
-- 4. Trigger functions are not callable directly by anyone.
select case when count(*) = 0 then 'ok   trigger functions are not callable' else 'FAIL callable trigger functions: ' || string_agg(p.proname, ', ') end
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prorettype = 'trigger'::regtype and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'));
-- 5. Every function that changes data checks membership first.
select case when count(*) = 0 then 'ok   every callable function checks membership' else 'FAIL no membership check in: ' || string_agg(p.proname, ', ') end
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f' and has_function_privilege('authenticated', p.oid, 'execute')
    and p.proname not in ('is_member', 'is_admin', 'join_status', 'output_config', 'fonts_css', 'svc_json', 'list_versions', 'get_live_key', 'output_tokens_following')
    and pg_get_functiondef(p.oid) !~ 'is_member\(\)|is_admin\(\)';
-- 6. Reads that return data without an explicit check still filter on membership.
select case when count(*) = 0 then 'ok   read helpers filter on membership' else 'FAIL unguarded: ' || string_agg(p.proname, ', ') end
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('list_versions', 'get_live_key', 'output_tokens_following') and pg_get_functiondef(p.oid) !~ 'is_member\(\)';
-- 7. Buckets: public read, size and type limits set.
select case when count(*) = 2 then 'ok   media and fonts buckets are public with limits' else 'FAIL buckets' end
  from storage.buckets where id in ('media', 'fonts') and public and file_size_limit is not null and allowed_mime_types is not null;
-- 8. No SVG or script types may be uploaded.
select case when count(*) = 0 then 'ok   no script-capable upload types' else 'FAIL risky types allowed' end
  from storage.buckets, unnest(allowed_mime_types) t where t ~ '(svg|html|javascript|xml)';
