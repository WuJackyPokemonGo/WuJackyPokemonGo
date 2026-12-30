-- 套用 notification-reliability.sql 前的唯讀檢查：只有一句查詢，不會改任何東西。每一列的 ok 都要是 true 才能套用。
-- 不會列出客人資料或訂單編號。「指紋」請記下來：套用後、退回後都要和這次一樣。退回之後也是跑這一份。
with a(fn,i,txt) as (values
 ('private.maintenance_work(text,text,jsonb)',1,$q$with picked as(select id from private.notification_outbox where delivered_at is null and attempts<3 and next_attempt_at<=now()and coalesce(lease_until,'-infinity')<now()order by id for update skip locked limit 10),claimed as(update private.notification_outbox n set lease_until=now()+interval'2 minutes'from picked p where n.id=p.id returning n.*)select coalesce(jsonb_agg(jsonb_build_object('id',id::text,'payload',payload)),'[]')into notifications from claimed;$q$),
 ('private.maintenance_work(text,text,jsonb)',2,$q$update private.notification_outbox set attempts=attempts+1,last_status=left(p_payload->>'status',40),delivered_at=case when p_payload->>'status'='delivered'then now()else null end,next_attempt_at=now()+interval'30 minutes',lease_until=null where id=(p_payload->>'id')::bigint;
  return jsonb_build_object('saved',true);$q$),
 ('private.admin_job_control(text,jsonb)',3,$q$from private.notification_outbox where delivered_at is null and attempts>=3),'pending_notifications',(select count(*)from private.notification_outbox where delivered_at is null and attempts<3)$q$)),
f as (select p.oid::regprocedure::text n,md5(pg_get_functiondef(p.oid)||coalesce(p.proacl::text,'')) h from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname in('public','private') and p.prokind in('f','p')
 and p.proname not in('notification_wait_since','notification_quiet_until','notification_claim','notification_check','notification_report') and p.oid::regprocedure::text not in('private.maintenance_work(text,text,jsonb)','private.admin_job_control(text,jsonb)'))
select '要改的文字 '||i||' 剛好出現一次（'||fn||'）' as item,coalesce((select (length(d)-length(replace(d,txt,'')))/length(txt)=1 from (select replace(pg_get_functiondef(to_regprocedure(fn)),E'\r','') d) x),false) as ok,'' as detail from a
union all select '沒有同名的函式',not exists(select 1 from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='private' and p.proname in('notification_wait_since','notification_quiet_until','notification_claim','notification_check','notification_report')),''
union all select '通知佇列還沒有新欄位',not exists(select 1 from pg_attribute where attrelid=to_regclass('private.notification_outbox') and attname in('lease_id','voided_at') and not attisdropped),''
union all select '欄位 '||t||'.'||c,exists(select 1 from pg_attribute where attrelid=to_regclass(t) and attname=c and attnum>0 and not attisdropped),''
 from (values('public.orders','status'),('public.orders','received_amount_twd'),('public.orders','received_at'),('public.orders','updated_at'),('public.app_settings','value'),('private.notification_outbox','lease_until'),('private.notification_outbox','last_status'),('private.notification_outbox','next_attempt_at')) x(t,c)
union all select '參考：等候提醒',true,case when to_regprocedure('private.checkout_wait_reminders(timestamptz)') is null then '還沒有（這支可以照套）' else '已經有' end
union all select '參考：通知佇列',true,(select count(*) filter(where attempts<3)||' 則待送，'||count(*) filter(where attempts>=3)||' 則已放棄，'||count(*) filter(where attempts<3 and lease_until<now())||' 則領取後沒有回報' from private.notification_outbox where delivered_at is null)
union all select '參考：備份',true,(select coalesce(string_agg(state||' '||n,'，' order by state),'沒有紀錄') from (select state,count(*) n from private.backup_runs group by state) b)
union all select '指紋：其他既有函式',true,(select count(*)||' 個 '||md5(string_agg(n||h,',' order by n)) from f)
union all select '指紋：所有排程',true,(select count(*)||' 個 '||md5(coalesce(string_agg(jobname||schedule||command||active::text,',' order by jobname),'')) from cron.job)
order by 1;
