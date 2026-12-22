\pset tuples_only on
set role anon;
select 'anon sees output rows', count(*) from outputs;
select 'anon output_config ok', output_config((select token from (select token from outputs) x limit 1)) is null;
reset role;
select 'anon cfg (as owner)', (output_config(token))->>'name' from outputs limit 1;
set role anon;
select 'anon get_live_key', get_live_key();
select 'anon regenerate', regenerate_remote_token();
reset role;
