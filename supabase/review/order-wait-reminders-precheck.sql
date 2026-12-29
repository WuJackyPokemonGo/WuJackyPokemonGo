-- 套用 order-wait-reminders.sql 前的唯讀檢查：只有一句查詢，不會改任何東西。每一列的 ok 都要是 true 才能套用。
-- 看到 false：先不要套用，把整個結果拿回來比對。不會列出客人資料或訂單編號，只有數量和小時數。
-- 「指紋」兩列請記下來：套用後、退回後都要和這次一樣。退回之後也是跑這一份。
with o as (select o.status::text status,o.received_amount_twd got,s.value v,o.received_at,o.updated_at from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text),
-- 條件和 private.checkout_wait_reminders 相同。
w as (select 'report' kind,(v->>'reported_at')::timestamptz since,interval '3 hours' lim from o where status in('pending_review','awaiting_payment') and got=0 and v ? 'payment_report' and coalesce((v->>'active')::boolean,false)
 union all select 'delivery',coalesce((v#>>'{settlement,at}')::timestamptz,received_at,updated_at),interval '12 hours' from o where status='arrived_for_check'),
due as (select kind,count(*) n,max(floor(extract(epoch from now()-since)/3600)) hours from w where since<=now()-lim group by kind),
f as (select p.oid::regprocedure::text n,md5(pg_get_functiondef(p.oid)||coalesce(p.proacl::text,'')) h from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname in('public','private') and p.prokind in('f','p') and p.proname<>'checkout_wait_reminders')
select '欄位 '||t||'.'||c as item,exists(select 1 from pg_attribute where attrelid=to_regclass(t) and attname=c and attnum>0 and not attisdropped) as ok,'' as detail
 from (values('public.orders','id'),('public.orders','public_code'),('public.orders','status'),('public.orders','received_amount_twd'),('public.orders','received_at'),('public.orders','updated_at'),('public.app_settings','key'),('public.app_settings','value'),('private.notification_outbox','dedupe_key'),('private.notification_outbox','payload')) x(t,c)
union all select '通知佇列的 dedupe_key 不能重複（同一天不重送靠這個）',exists(select 1 from pg_index i where i.indrelid=to_regclass('private.notification_outbox') and i.indisunique and i.indpred is null and i.indnkeyatts=1 and i.indkey[0]=(select attnum from pg_attribute where attrelid=to_regclass('private.notification_outbox') and attname='dedupe_key')),''
union all select '有排程功能 pg_cron',exists(select 1 from pg_extension where extname='pg_cron'),''
union all select '送通知的排程 wu-jacky-maintenance 開著',exists(select 1 from cron.job where jobname='wu-jacky-maintenance' and active),coalesce((select schedule from cron.job where jobname='wu-jacky-maintenance'),'找不到')
union all select '後台「自助下單 Discord 通知」開著',coalesce((select (value->>'discord_notify')::boolean from public.app_settings where key='self_checkout'),false),''
union all select '後台「啟用 Discord 日報與營運提醒」開著',coalesce((select (value->>'discord_enabled')::boolean from public.app_settings where key='jobs'),false),''
union all select '已設定 Discord 頻道',exists(select 1 from vault.secrets where name='wj_discord_webhook'),''
union all select '參考：等候提醒',true,case when to_regprocedure('private.checkout_wait_reminders(timestamptz)') is null then '還沒有' else '已經有' end||'；排程 '||(select count(*) from cron.job where jobname='wj-order-wait-reminders')||' 個'
union all select '參考：上線後第一輪會送「付款待核對」',true,coalesce((select n||' 則，最久 '||hours||' 小時' from due where kind='report'),'0 則')
union all select '參考：上線後第一輪會送「待交付」',true,coalesce((select n||' 則，最久 '||hours||' 小時' from due where kind='delivery'),'0 則')
union all select '參考：有收款、但狀態不在提醒範圍的自助訂單（不會提醒，要自己看）',true,(select count(*)||' 筆' from o where got>0 and status in('pending_review','awaiting_payment','paid_awaiting_purchase','ordered_from_supplier'))
union all select '參考：通知佇列',true,(select count(*) filter(where attempts<3)||' 則待送，'||count(*) filter(where attempts>=3)||' 則已放棄' from private.notification_outbox where delivered_at is null)
union all select '指紋：既有函式（不含等候提醒）',true,(select count(*)||' 個 '||md5(string_agg(n||h,',' order by n)) from f)
union all select '指紋：其他排程',true,(select count(*)||' 個 '||md5(coalesce(string_agg(jobname||schedule||command||active::text,',' order by jobname),'')) from cron.job where jobname<>'wj-order-wait-reminders')
order by 1;
