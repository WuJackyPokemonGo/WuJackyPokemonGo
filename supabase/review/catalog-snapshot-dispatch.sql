-- REVIEW, NOT APPLIED. Keeps data/catalog-snapshot.json fresh without relying on GitHub's own schedule.
-- Why: GitHub drops many scheduled runs (12/2026: the 30-minute snapshot job ran 2–3 times a day and not at
-- all after 2026-12-01 16:22 UTC; the hourly health check behaved the same). pg_cron in Supabase is reliable
-- (store-maintenance runs every 15 minutes), so it watches for catalog changes and asks GitHub to run
-- .github/workflows/catalog-snapshot.yml ("workflow_dispatch") soon after something changes:
-- an admin saving a product, stock moving, a new image or public thumbnail, a category or a background edit.
--
-- Needs a GitHub fine-grained personal access token, this repository only, permission "Actions: Read and write"
-- (nothing else), saved by Jacky in the SQL editor — never in chat or in the repo:
--   select vault.create_secret('<token>','wj_github_actions_token','GitHub: start the catalog snapshot workflow');
-- Without the token nothing is sent (status 'no_token'). Apply only with Jacky's consent.

create table if not exists private.catalog_dispatch_state(
 id boolean primary key default true check(id),
 last_change timestamptz,   -- newest catalog change already handed to GitHub
 dispatched_at timestamptz, -- when the last request was sent
 request_id bigint,         -- pg_net request id, to see whether GitHub accepted it
 last_status text,
 updated_at timestamptz not null default now());
revoke all on table private.catalog_dispatch_state from public,anon,authenticated;

-- Newest change to anything the public catalogue snapshot contains.
create or replace function private.catalog_last_change() returns timestamptz
language sql stable security definer set search_path='' as $$
 select greatest(
  (select max(updated_at) from public.products),
  (select max(updated_at) from public.inventory_balances),
  (select max(created_at) from public.inventory_movements),
  (select max(created_at) from public.product_images),
  (select max(greatest(created_at,updated_at)) from public.product_categories),
  (select max(created_at) from storage.objects where bucket_id='storefront-thumbnails'),
  (select updated_at from public.app_settings where key='background_catalog_overrides'),
  -- 自助結帳的訂單會先保留庫存，公開庫存＝在庫－保留量，所以下單、取消、回報付款、核對也會改變目錄指紋。
  -- 沒算進來時，快照會一直對不上，每位訪客都改向 Supabase 下載完整目錄（2026-12-10 晚上的流量高峰）。
  (select max(greatest(created_at,updated_at)) from public.orders),
  (select max(updated_at) from public.app_settings where key like 'checkout_order:%'))
$$;
revoke all on function private.catalog_last_change() from public,anon,authenticated;

-- Called every 5 minutes. Waits 2 minutes after the last change (a batch of edits becomes one refresh),
-- sends at most one request every 10 minutes, and retries when GitHub did not accept the previous one.
create or replace function private.dispatch_catalog_snapshot(p_now timestamptz default clock_timestamp()) returns text
language plpgsql security definer set search_path='' as $$
declare changed timestamptz:=private.catalog_last_change();st private.catalog_dispatch_state;token text;rid bigint;code int;result text;
begin
 insert into private.catalog_dispatch_state(id) values(true) on conflict(id) do nothing;
 select * into st from private.catalog_dispatch_state where id for update;
 -- GitHub answers 204 when it accepts the request; anything else means the change was not handed over yet.
 if st.request_id is not null then
  select status_code into code from net._http_response where id=st.request_id;
  if code is not null and code<>204 then update private.catalog_dispatch_state set last_change=null,request_id=null,last_status='retry_after_http_'||code,updated_at=now();st.last_change:=null;st.request_id:=null;end if;
 end if;
 if changed is null or (st.last_change is not null and changed<=st.last_change) then result:='unchanged';
 elsif p_now-changed<interval '2 minutes' then result:='settling';
 elsif st.dispatched_at is not null and p_now-st.dispatched_at<interval '10 minutes' then result:='too_soon';
 else
  select decrypted_secret into token from vault.decrypted_secrets where name='wj_github_actions_token' limit 1;
  if token is null then result:='no_token';
  else
   select net.http_post(
    url:='https://api.github.com/repos/WuJackyPokemonGo/WuJackyPokemonGo/actions/workflows/catalog-snapshot.yml/dispatches',
    headers:=jsonb_build_object('Authorization','Bearer '||token,'Accept','application/vnd.github+json','X-GitHub-Api-Version','2022-11-28','User-Agent','wu-jacky-catalog-snapshot','Content-Type','application/json'),
    body:=jsonb_build_object('ref','main'),timeout_milliseconds:=10000) into rid;
   update private.catalog_dispatch_state set last_change=changed,dispatched_at=p_now,request_id=rid,last_status='dispatched',updated_at=now();
   return 'dispatched';
  end if;
 end if;
 update private.catalog_dispatch_state set last_status=result,updated_at=now();
 return result;
end $$;
revoke all on function private.dispatch_catalog_snapshot(timestamptz) from public,anon,authenticated;

select cron.schedule('wu-jacky-catalog-snapshot','*/5 * * * *','select private.dispatch_catalog_snapshot()');
