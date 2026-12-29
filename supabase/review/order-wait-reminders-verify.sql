-- 套用 order-wait-reminders.sql 後的唯讀核對：只有一句查詢，不會改任何東西。每一列的 ok 都要是 true。
-- 「指紋」兩列要和套用前 precheck 記下的一樣，代表既有函式和其他排程都沒有被改到。
with p as (select to_regprocedure('private.checkout_wait_reminders(timestamptz)') f),
f as (select p.oid::regprocedure::text n,md5(pg_get_functiondef(p.oid)||coalesce(p.proacl::text,'')) h from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname in('public','private') and p.prokind in('f','p') and p.proname<>'checkout_wait_reminders'),
q as (select * from private.notification_outbox where payload->>'type' in('checkout_report_waiting','checkout_delivery_waiting'))
select '等候提醒的內容和 repo 相同' as item,coalesce((select md5(replace(prosrc,E'\r',''))='586ffd6310d0d85a6f1c4f0049709fba' from pg_proc where oid=(select f from p)),false) as ok,'' as detail
union all select '函式的執行身分和搜尋路徑',coalesce((select prosecdef and proconfig=array['search_path=""'] from pg_proc where oid=(select f from p)),false),''
union all select '訪客和登入會員都不能執行',coalesce((select not has_function_privilege('anon',f,'execute') and not has_function_privilege('authenticated',f,'execute') from p where f is not null),false),''
union all select '排程剛好一個、開著、每 30 分鐘',(select count(*)=1 and coalesce(bool_and(active and schedule='*/30 * * * *' and command='select private.checkout_wait_reminders()'),false) from cron.job where jobname='wj-order-wait-reminders'),''
union all select '沒有放棄的等候提醒',(select count(*)=0 from q where delivered_at is null and attempts>=3),(select count(*) from q where delivered_at is null and attempts>=3)||' 則'
union all select '參考：等候提醒（台灣時間 10:00–22:00 的整點或半點之後才會有）',true,(select count(*) filter(where delivered_at is not null)||' 則已送，'||count(*) filter(where delivered_at is null and attempts<3)||' 則待送' from q)
union all select '指紋：既有函式（不含等候提醒）',true,(select count(*)||' 個 '||md5(string_agg(n||h,',' order by n)) from f)
union all select '指紋：其他排程',true,(select count(*)||' 個 '||md5(coalesce(string_agg(jobname||schedule||command||active::text,',' order by jobname),'')) from cron.job where jobname<>'wj-order-wait-reminders')
order by 1;
