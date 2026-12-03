-- APPLIED to production 2026-12-03 (migration product_shares_dispatch_20261203), with Jacky's consent.
-- GitHub often skips the scheduled runs of product-shares-sync.yml (4 a day planned, about 1 a day in practice),
-- so new product images keep loading from Supabase (counts against the 5 GB egress quota) until the next run.
-- pg_cron now asks GitHub to run it: at the four planned times, and within an hour whenever an approved
-- product image was added. Reuses the vault token wj_github_actions_token. The GitHub schedule stays as a backup;
-- the workflow queues in group main-data-writer and commits nothing when nothing changed, so extra runs are harmless.
create or replace function private.dispatch_product_shares(p_only_if_new_images boolean default false) returns bigint
language plpgsql security definer set search_path='' as $$
declare token text;rid bigint;
begin
 if p_only_if_new_images and not exists(
  select 1 from public.product_images where is_approved and public_path is not null and created_at>now()-interval '1 hour')
 then return null;end if;
 select decrypted_secret into token from vault.decrypted_secrets where name='wj_github_actions_token' limit 1;
 if token is null then return null;end if;
 select net.http_post(
  url:='https://api.github.com/repos/WuJackyPokemonGo/WuJackyPokemonGo/actions/workflows/product-shares-sync.yml/dispatches',
  headers:=jsonb_build_object('Authorization','Bearer '||token,'Accept','application/vnd.github+json','X-GitHub-Api-Version','2022-11-28','User-Agent','wu-jacky-product-shares','Content-Type','application/json'),
  body:=jsonb_build_object('ref','main'),timeout_milliseconds:=10000) into rid;
 return rid;
end $$;
revoke all on function private.dispatch_product_shares(boolean) from public,anon,authenticated;
-- 02:22, 06:22, 10:22, 14:22 UTC = 10:22, 14:22, 18:22, 22:22 Taipei (the planned times)
select cron.schedule('wu-jacky-product-shares','22 2,6,10,14 * * *','select private.dispatch_product_shares(false)');
-- every hour at :37: run only if an approved image was added in the last hour
select cron.schedule('wu-jacky-product-shares-new-images','37 * * * *','select private.dispatch_product_shares(true)');
