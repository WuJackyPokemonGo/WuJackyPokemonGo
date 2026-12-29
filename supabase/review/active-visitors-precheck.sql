-- 套用 active-visitors.sql 前的唯讀檢查：只有一句查詢，不會改任何東西。每一列的 ok 都要是 true 才能套用。
-- 看到 false：先不要套用，把整個結果拿回來比對。
with s as (select case when to_regprocedure('private.track_store_event(text,uuid,uuid,uuid,text)') is not null then pg_get_functiondef(to_regprocedure('private.track_store_event(text,uuid,uuid,uuid,text)')) end src),
t as (select src,$a$ insert into private.analytics_visitors(day,visitor_hash)values(d,visitor)on conflict do nothing;$a$ a,$b$ insert into private.analytics_visitors(day,visitor_hash)values(d,visitor)on conflict do nothing;
 perform private.touch_active_visitor(secret,p_session,headers->>'user-agent');$b$ b from s)
select '統計函式的原文' as item,coalesce(position(b in src)>0 or ((length(src)-length(replace(src,a,'')))/length(a)=1 and position('touch_active_visitor' in src)=0),false) as ok,
 case when src is null then '找不到函式' when position(b in src)>0 then '已經套用過' else '出現 '||(length(src)-length(replace(src,a,'')))/length(a)||' 次（要剛好 1 次）' end as detail from t
union all select '函式裡用到的變數 '||v,coalesce(src~('\m'||v||'\M'),false),'' from s,unnest(array['secret','headers','p_session']) v
union all select '相依資料表 '||x,to_regclass(x) is not null,'' from unnest(array['private.analytics_limits','public.app_settings']) x
union all select '相依函式 '||x,to_regprocedure(x) is not null,'' from unnest(array['private.is_store_admin()','auth.uid()']) x
union all select '沒有超過 1 分鐘還沒結束的交易',count(*)=0,count(*)||' 個' from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid() and state<>'idle' and xact_start<now()-interval '1 minute'
order by 1;
