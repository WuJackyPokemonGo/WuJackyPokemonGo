-- 套用 active-checkout.sql 前的唯讀檢查：只有一句查詢，不會改任何東西。每一列的 ok 都要是 true 才能套用。
-- 看到 false：先不要套用，把整個結果拿回來比對。
select '相依資料表 '||x as item,to_regclass(x) is not null as ok,'' as detail from unnest(array['public.customer_accounts','public.orders','public.app_settings']) x
union all select '相依函式 '||x,to_regprocedure(x) is not null,'' from unnest(array['private.is_store_admin()','private.checkout_report_until(jsonb)','auth.uid()']) x
union all select '會員資料欄位 '||c,exists(select 1 from information_schema.columns where table_schema='public' and table_name='customer_accounts' and column_name=c),'' from unnest(array['user_id','line_name','suspended_at']) c
union all select 'customer_accounts.user_id 可以被參照',exists(select 1 from pg_index i where i.indrelid=to_regclass('public.customer_accounts') and i.indisunique and i.indpred is null and i.indnkeyatts=1 and i.indkey[0]=(select attnum from pg_attribute where attrelid=to_regclass('public.customer_accounts') and attname='user_id')),''
union all select '登入會員可以使用 private 結構',has_schema_privilege('authenticated','private','usage'),''
union all select '正在結帳的表（已套用過或還沒有都可以）',true,case when to_regclass('private.active_checkout') is null then '還沒有' else '已經有' end
union all select '自動清除排程（沒有 pg_cron 也能用）',true,case when to_regprocedure('cron.schedule(text,text,text)') is null then '沒有 pg_cron' else '有 pg_cron' end
union all select '沒有超過 1 分鐘還沒結束的交易',count(*)=0,count(*)||' 個' from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid() and state<>'idle' and xact_start<now()-interval '1 minute'
order by 1;
