-- 套用 notification-reliability.sql 後的唯讀核對：只有一句查詢，不會改任何東西。每一列的 ok 都要是 true。
-- 「指紋」兩列要和套用前 precheck 記下的一樣，代表其他函式和排程都沒有被改到。
with a(fn,i,txt) as (values
 ('private.maintenance_work(text,text,jsonb)',1,$q$begin notifications:=private.notification_claim(coalesce(p_payload->>'leases','')='true');exception when others then notifications:='[]';raise warning'notification_claim failed: %',sqlstate;end;$q$),
 ('private.maintenance_work(text,text,jsonb)',2,$q$return private.notification_report(p_payload);
 elsif p_action='notification_check'then
  return private.notification_check(p_payload);$q$),
 ('private.admin_job_control(text,jsonb)',3,$q$from private.notification_outbox where delivered_at is null and voided_at is null and attempts>=3),'unconfirmed_notifications',(select count(*)from private.notification_outbox where delivered_at is null and voided_at is null and(last_status like'unconfirmed%'or last_status='network_unknown')),'pending_notifications',(select count(*)from private.notification_outbox where delivered_at is null and voided_at is null and attempts<3)$q$)),
b(sig,h,def) as (values
 ('private.notification_wait_since(text,timestamptz)','63da62f2cf7f889b4ff05b52df51785b',true),
 ('private.notification_quiet_until(timestamptz)','7a1aad9092460927e7242b28f25fcd8b',false),
 ('private.notification_claim(boolean,timestamptz)','e5a7c3e2f4fe5556e819872b6f0da6d5',true),
 ('private.notification_check(jsonb,timestamptz)','5cceed01a1c663fd01132b9951e87605',true),
 ('private.notification_report(jsonb,timestamptz)','1d4913714ac297c530042761eba2b846',true)),
f as (select p.oid::regprocedure::text n,md5(pg_get_functiondef(p.oid)||coalesce(p.proacl::text,'')) h from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname in('public','private') and p.prokind in('f','p')
 and p.proname not in('notification_wait_since','notification_quiet_until','notification_claim','notification_check','notification_report') and p.oid::regprocedure::text not in('private.maintenance_work(text,text,jsonb)','private.admin_job_control(text,jsonb)'))
select '新寫法 '||i||' 剛好出現一次（'||fn||'）' as item,coalesce((select (length(d)-length(replace(d,txt,'')))/length(txt)=1 from (select replace(pg_get_functiondef(to_regprocedure(fn)),E'\r','') d) x),false) as ok,'' as detail from a
union all select '內容和 repo 相同 '||sig,coalesce((select md5(replace(prosrc,E'\r',''))=h and prosecdef=def and proconfig=array['search_path=""'] from pg_proc where oid=to_regprocedure(sig)),false),'' from b
union all select '訪客和登入會員都不能執行 '||sig,coalesce(not has_function_privilege('anon',to_regprocedure(sig),'execute') and not has_function_privilege('authenticated',to_regprocedure(sig),'execute'),false),'' from b
union all select '通知佇列有兩個新欄位',(select count(*)=2 from pg_attribute where attrelid=to_regclass('private.notification_outbox') and attname in('lease_id','voided_at') and not attisdropped),''
union all select '通知佇列仍然只有資料庫自己能讀寫',(select relrowsecurity from pg_class where oid=to_regclass('private.notification_outbox')) and not has_table_privilege('anon','private.notification_outbox','select') and not has_table_privilege('authenticated','private.notification_outbox','select'),''
union all select '參考：通知佇列',true,(select count(*) filter(where attempts<3)||' 則待送，'||count(*) filter(where attempts>=3)||' 則已放棄，'||count(*) filter(where last_status like 'unconfirmed%')||' 則送達未確認' from private.notification_outbox where delivered_at is null and last_status is distinct from 'voided:not_due' and last_status is distinct from 'voided:newer')
union all select '指紋：其他既有函式',true,(select count(*)||' 個 '||md5(string_agg(n||h,',' order by n)) from f)
union all select '指紋：所有排程',true,(select count(*)||' 個 '||md5(coalesce(string_agg(jobname||schedule||command||active::text,',' order by jobname),'')) from cron.job)
order by 1;
