-- 後台「正在逛」（2026-12-28 草稿，尚未在測試或正式環境執行；需 Jacky 授權）。
-- 沿用現有的匿名統計：網站本來就會送事件，這裡只多記「這個分頁最後一次動作的時間」。網站前端不用改，請求不增加。
-- 每個分頁一列：只有加鹽雜湊過的隨機值（關掉分頁就沒有、每天換）和時間。不記是誰、看了什麼、IP、裝置；和每日統計的雜湊不同，兩邊對不起來。
-- 已停用統計、開啟不追蹤的人本來就不送事件，不會算到。自稱爬蟲的瀏覽器不算（只當場看一眼，不留紀錄）。
-- 5 分鐘沒動作就不算；過期的列在下一個事件時清掉，有 pg_cron 時另外每 15 分鐘清一次。
-- 既有函式只加一句，放在原本的統計之後；這一句自己出錯也不影響統計。原文要剛好找到一次，否則整份中止。
-- 套用前先跑 active-visitors-precheck.sql（只讀）。可重跑。退回：active-visitors-rollback.sql。
begin;
set local lock_timeout='5s';
create table if not exists private.active_visitors(visitor text primary key,seen_at timestamptz not null);
revoke all on table private.active_visitors from public,anon,authenticated;

create or replace function private.touch_active_visitor(p_secret text,p_session uuid,p_agent text) returns void language plpgsql security definer set search_path='' as $$
declare me text;
begin
 if p_session is null or p_secret is null or coalesce(p_agent,'')~*'bot|crawl|spider|slurp|headless|preview|facebookexternalhit|lighthouse' then return;end if;
 me:=encode(sha256(convert_to(p_secret||'|active|'||p_session::text,'UTF8')),'hex');
 -- 先寫自己、再清別人的（正被更新的跳過），同時很多人也不會互相卡住。
 insert into private.active_visitors as a(visitor,seen_at) values(me,clock_timestamp()) on conflict(visitor) do update set seen_at=excluded.seen_at;
 delete from private.active_visitors where visitor in(select a.visitor from private.active_visitors a where a.visitor<>me and a.seen_at<=clock_timestamp()-interval '5 minutes' for update skip locked);
exception when others then return;
end $$;
revoke all on function private.touch_active_visitor(text,uuid,text) from public,anon,authenticated;

-- count：最近 5 分鐘有動作的分頁數。enabled：統計有沒有開。capped：今天的統計是否已到每日上限（之後的動作不會再記）。
create or replace function private.admin_active_visitors() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not private.is_store_admin() then raise insufficient_privilege;end if;
 return jsonb_build_object('count',(select count(*) from private.active_visitors where seen_at>clock_timestamp()-interval '5 minutes'),
  'enabled',coalesce((select (value->>'analytics_enabled')::boolean from public.app_settings where key='jobs'),true),
  'capped',exists(select 1 from private.analytics_limits where key='day:'||((now() at time zone 'Asia/Taipei')::date)::text and count>=20000));
end $$;
revoke all on function private.admin_active_visitors() from public,anon;
grant execute on function private.admin_active_visitors() to authenticated;
create or replace function public.admin_active_visitors() returns jsonb language sql stable security invoker set search_path='' as $$select private.admin_active_visitors();$$;
revoke all on function public.admin_active_visitors() from public,anon;
grant execute on function public.admin_active_visitors() to authenticated;

do $patch$
declare f constant text:='private.track_store_event(text,uuid,uuid,uuid,text)';
 a constant text:=$a$ insert into private.analytics_visitors(day,visitor_hash)values(d,visitor)on conflict do nothing;$a$;
 b constant text:=$b$ insert into private.analytics_visitors(day,visitor_hash)values(d,visitor)on conflict do nothing;
 perform private.touch_active_visitor(secret,p_session,headers->>'user-agent');$b$;
 src text;
begin
 if to_regprocedure(f) is null then raise exception 'active-visitors: % not found',f;end if;
 src:=pg_get_functiondef(f::regprocedure);
 if position(b in src)>0 then return;end if;
 if (length(src)-length(replace(src,a,'')))/length(a)<>1 or position('touch_active_visitor' in src)>0 then raise exception 'active-visitors: anchor not found exactly once in %',f;end if;
 execute replace(src,a,b);
end $patch$;

do $cron$begin
 if to_regprocedure('cron.schedule(text,text,text)') is not null then
  execute $c$select cron.schedule('wj-active-visitors-cleanup','*/15 * * * *','delete from private.active_visitors where seen_at<=now()-interval ''5 minutes''')$c$;
 end if;
end $cron$;
commit;
