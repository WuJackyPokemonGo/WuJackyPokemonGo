-- APPLIED to production 2026-12-03 (migration usage_report_dispatch_20261203), with Jacky's consent.
-- GitHub drops scheduled runs of supabase-usage-report.yml (none on 12/02, 12/03), so pg_cron asks GitHub to run it
-- once a day, reusing the vault token wj_github_actions_token from catalog-snapshot-dispatch.sql.
create or replace function private.dispatch_usage_report() returns bigint
language plpgsql security definer set search_path='' as $$
declare token text;rid bigint;
begin
 select decrypted_secret into token from vault.decrypted_secrets where name='wj_github_actions_token' limit 1;
 if token is null then return null;end if;
 select net.http_post(
  url:='https://api.github.com/repos/WuJackyPokemonGo/WuJackyPokemonGo/actions/workflows/supabase-usage-report.yml/dispatches',
  headers:=jsonb_build_object('Authorization','Bearer '||token,'Accept','application/vnd.github+json','X-GitHub-Api-Version','2022-11-28','User-Agent','wu-jacky-usage-report','Content-Type','application/json'),
  body:=jsonb_build_object('ref','main'),timeout_milliseconds:=10000) into rid;
 return rid;
end $$;
revoke all on function private.dispatch_usage_report() from public,anon,authenticated;
-- 00:47 UTC = 08:47 Taipei
select cron.schedule('wu-jacky-usage-report','47 0 * * *','select private.dispatch_usage_report()');
