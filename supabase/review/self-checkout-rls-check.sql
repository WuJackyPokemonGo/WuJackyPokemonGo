-- READ ONLY. Lists row security, policies and grants for the self-checkout tables so they can be
-- checked before launch. Changes nothing. Do not run against production without owner approval.
select c.relname as table_name,c.relrowsecurity as rls_enabled,c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in('app_settings','orders','order_items','customer_accounts') order by 1;
select tablename,policyname,roles,cmd,qual,with_check from pg_policies
where schemaname='public' and tablename in('app_settings','orders','order_items','customer_accounts') order by 1,2;
select table_name,grantee,string_agg(privilege_type,',' order by privilege_type) privileges
from information_schema.role_table_grants
where table_schema='public' and table_name in('app_settings','orders','order_items','customer_accounts') and grantee in('anon','authenticated')
group by 1,2 order by 1,2;
select p.proname,array_to_string(p.proacl,',') acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname in('public','private') and p.proname like '%checkout%' order by 1;
