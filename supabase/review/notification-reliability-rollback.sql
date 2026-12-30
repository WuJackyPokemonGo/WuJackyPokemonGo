-- 退回 notification-reliability.sql（草稿，尚未執行）。兩個既有函式改回原本的寫法，拿掉這支加的函式和欄位。
-- 已作廢、沒送出的等候提醒會刪掉，不然會被舊寫法當成待送。還沒送達的「送達未確認」改記回 network_unknown。已送出的紀錄、其他通知、訂單、備份都不動。
-- 新的 store-maintenance 不用跟著退。沒套用過、重跑都不會出錯。
begin;
set local lock_timeout='5s';
do $patch$
declare src text;fn regprocedure;fns text[]:=array['private.maintenance_work(text,text,jsonb)','private.maintenance_work(text,text,jsonb)','private.admin_job_control(text,jsonb)'];
 olds text[]:=array[
  $a$begin notifications:=private.notification_claim(coalesce(p_payload->>'leases','')='true');exception when others then notifications:='[]';raise warning'notification_claim failed: %',sqlstate;end;$a$,
  $a$return private.notification_report(p_payload);
 elsif p_action='notification_check'then
  return private.notification_check(p_payload);$a$,
  $a$from private.notification_outbox where delivered_at is null and voided_at is null and attempts>=3),'unconfirmed_notifications',(select count(*)from private.notification_outbox where delivered_at is null and voided_at is null and(last_status like'unconfirmed%'or last_status='network_unknown')),'pending_notifications',(select count(*)from private.notification_outbox where delivered_at is null and voided_at is null and attempts<3)$a$];
 news text[]:=array[
  $b$with picked as(select id from private.notification_outbox where delivered_at is null and attempts<3 and next_attempt_at<=now()and coalesce(lease_until,'-infinity')<now()order by id for update skip locked limit 10),claimed as(update private.notification_outbox n set lease_until=now()+interval'2 minutes'from picked p where n.id=p.id returning n.*)select coalesce(jsonb_agg(jsonb_build_object('id',id::text,'payload',payload)),'[]')into notifications from claimed;$b$,
  $b$update private.notification_outbox set attempts=attempts+1,last_status=left(p_payload->>'status',40),delivered_at=case when p_payload->>'status'='delivered'then now()else null end,next_attempt_at=now()+interval'30 minutes',lease_until=null where id=(p_payload->>'id')::bigint;
  return jsonb_build_object('saved',true);$b$,
  $b$from private.notification_outbox where delivered_at is null and attempts>=3),'pending_notifications',(select count(*)from private.notification_outbox where delivered_at is null and attempts<3)$b$];
begin
 for i in 1..3 loop
  fn:=fns[i]::regprocedure;src:=replace(pg_get_functiondef(fn),E'\r','');
  if position(olds[i] in src)=0 and position(news[i] in src)>0 then continue;end if;
  if (length(src)-length(replace(src,olds[i],'')))/length(olds[i])<>1 then raise exception 'notification-reliability rollback: anchor % not found in %',i,fn;end if;
  execute replace(src,olds[i],news[i]);
 end loop;
end $patch$;
do $$ begin
 if exists(select 1 from pg_attribute where attrelid='private.notification_outbox'::regclass and attname='voided_at' and not attisdropped) then
  delete from private.notification_outbox where voided_at is not null and delivered_at is null;
 end if;
end $$;
update private.notification_outbox set last_status='network_unknown' where delivered_at is null and last_status like 'unconfirmed%';
drop function if exists private.notification_wait_since(text,timestamptz),private.notification_quiet_until(timestamptz),private.notification_claim(boolean,timestamptz),private.notification_check(jsonb,timestamptz),private.notification_report(jsonb,timestamptz);
alter table private.notification_outbox drop column if exists lease_id,drop column if exists voided_at;
commit;
