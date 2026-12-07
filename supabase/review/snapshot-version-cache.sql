-- 上市前（Jacky 12/07）：storefront_snapshot_version 每次都把整個商品目錄算一次 md5（正式平均 153 ms），
-- 而每位訪客開頁就會叫一次。社群宣布時大量同時開頁，資料庫 CPU 會先被這支吃滿。
-- 改法：結果存 20 秒。20 秒內直接回存好的答案（約 1 ms）；過期時只讓一個連線重算（advisory lock），
-- 其他連線先回上一個答案，不會一起重算。內容最多晚 20 秒反映，頁面只是多讀一次 Supabase 或晚 20 秒換新，不會錯。
-- 套用：建立 private.snapshot_version_cache、private.storefront_snapshot_version_compute()，
-- public.storefront_snapshot_version() 改讀快取（security definer，只回跟原本一樣的兩個雜湊）。重跑安全。
create table if not exists private.snapshot_version_cache(
 id int primary key default 1 check(id=1),
 value jsonb not null,
 computed_at timestamptz not null);
alter table private.snapshot_version_cache enable row level security;
revoke all on private.snapshot_version_cache from public,anon,authenticated;

create or replace function private.storefront_snapshot_version_compute() returns jsonb
language plpgsql stable set search_path='' as $$
declare h text:='';o int:=0;n int;part text;
begin
 loop
  select string_agg(x::text,E'\n' order by ord),count(*) into part,n
   from private.storefront_catalog(o,100) with ordinality t(x,ord);
  h:=md5(h||coalesce(part,''));
  exit when n<100 or o>=20000;
  o:=o+100;
 end loop;
 return jsonb_build_object('catalog',h,'overrides',md5(coalesce(public.background_catalog_overrides()::text,'')));
end $$;
revoke all on function private.storefront_snapshot_version_compute() from public,anon,authenticated;

create or replace function public.storefront_snapshot_version() returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare c private.snapshot_version_cache;v jsonb;
begin
 select * into c from private.snapshot_version_cache where id=1;
 if found and c.computed_at>clock_timestamp()-interval '20 seconds' then return c.value;end if;
 -- 過期：只有拿到鎖的那個連線重算；其他人有舊答案就先回舊答案
 if not pg_try_advisory_xact_lock(hashtext('wj.storefront_snapshot_version')) then
  if found then return c.value;end if;
  return private.storefront_snapshot_version_compute();
 end if;
 v:=private.storefront_snapshot_version_compute();
 insert into private.snapshot_version_cache(id,value,computed_at)values(1,v,clock_timestamp())
  on conflict(id)do update set value=excluded.value,computed_at=excluded.computed_at;
 return v;
end $$;
revoke all on function public.storefront_snapshot_version() from public;
grant execute on function public.storefront_snapshot_version() to anon,authenticated;
