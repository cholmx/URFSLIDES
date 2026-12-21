\set ON_ERROR_STOP off
\pset tuples_only on
-- 1. first signup becomes admin and names the church
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000a', 'Admin@Example.org', '{"name":"Ann","church_name":"Grace"}');
select 'admin?', is_admin, name from profiles;
select 'church', name from church;
-- 2. second signup without invite is refused
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000b', 'bob@example.org');
select 'profiles after uninvited', count(*) from profiles;
-- 3. anon sees nothing and can't write
set role anon;
select 'anon songs' , count(*) from songs;
insert into songs (title) values ('x');
select 'join_status', join_status('')::text;
reset role;
-- 4. admin invites bob; bob signs up and is a member (not admin)
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select invite_member('Bob', ' BOB@example.org ', false);
select 'team', jsonb_array_length(list_team());
reset role;
select 'invited?', join_status('bob@example.org')->>'invited';
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000b', 'bob@example.org');
select 'bob', name, is_admin from profiles where email = 'bob@example.org';
-- 5. bob cannot do admin things, but can use songs and services
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select list_team();
select update_church('Hacked', null);
insert into songs (title, sections) values ('Amazing Grace', '[{"kind":"verse"}]');
select 'songs seen by bob', count(*) from songs;
select 'activity visible to bob', count(*) from activity;
select 'invites visible to bob', count(*) from invites;
select 'created', (create_service('Sunday', '2026-12-27', '', '[{"id":"g1","slides":[]}]')->>'version');
-- 6. stale save returns the base so the app can merge; matching version saves
select 'ok save', save_service(1, 1, 'Sunday', '2026-12-27', '', '[{"id":"g1","slides":[{"id":"s1"}]}]')->'service'->>'version';
select 'stale?', (save_service(1, 1, 'Sunday', '2026-12-27', '', '[]'))->>'stale', (save_service(1, 1, 'Sunday', '2026-12-27', '', '[]'))->'base'->>'title';
select 'by', save_service(1, 1, 'x', '', '', '[]')->>'by';
select 'versions', jsonb_array_length(list_versions(1));
select 'restore', restore_service_version(1, (select id from service_versions where version = 1 and service_id = 1))->>'version';
-- 7. theme delete resets references
insert into themes (name, data) values ('T', '{"name":"T"}');
select update_church(null, 'custom:1');
select delete_theme(1);
reset role;
select 'default theme', default_theme from church;
-- 8. admin sets bob's password
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select admin_set_password('00000000-0000-0000-0000-00000000000b', 'short');
select admin_set_password('00000000-0000-0000-0000-00000000000b', 'longenough1');
select 'activity for admin', count(*) from activity;
reset role;
select 'pw hashed', encrypted_password like '$2%' from auth.users where email = 'bob@example.org';
