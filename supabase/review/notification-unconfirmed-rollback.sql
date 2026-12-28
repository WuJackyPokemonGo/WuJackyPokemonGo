-- 回復 notification-unconfirmed.sql（草稿，尚未執行）。兩個函式改回原本的寫法；還沒送達的「送達未確認」改記回 network_unknown，不影響通知內容和重試。
-- 新的 store-maintenance 不用跟著退：沒有 maybe_sent 就不標「可能重複」。可重跑；沒套用過就不改函式。
begin;
set local lock_timeout='5s';
do $patch$
declare src text;fn regprocedure;fns text[]:=array['private.maintenance_work(text,text,jsonb)','private.maintenance_work(text,text,jsonb)','private.maintenance_work(text,text,jsonb)','private.admin_job_control(text,jsonb)'];
 olds text[]:=array[
  $b$with picked as(select id,(lease_until is not null or last_status like'unconfirmed%'or last_status='network_unknown')is true maybe_sent from private.notification_outbox where$b$,
  $b$update private.notification_outbox n set lease_until=now()+interval'2 minutes',last_status=case when p.maybe_sent and n.last_status not like'unconfirmed%'then'unconfirmed'when p.maybe_sent then coalesce(n.last_status,'unconfirmed')else n.last_status end from picked p where n.id=p.id returning n.*,p.maybe_sent)select coalesce(jsonb_agg(jsonb_build_object('id',id::text,'payload',payload,'maybe_sent',maybe_sent)),'[]')into notifications from claimed;$b$,
  $b$last_status=left(case when p_payload->>'status'='delivered'then'delivered'when p_payload->>'status'in('unconfirmed','network_unknown')then'unconfirmed'when last_status like'unconfirmed%'then'unconfirmed '||(p_payload->>'status')else p_payload->>'status'end,40),$b$,
  $b$'unconfirmed_notifications',(select count(*)from private.notification_outbox where delivered_at is null and(last_status like'unconfirmed%'or last_status='network_unknown')),'pending_notifications',$b$];
 news text[]:=array[
  $a$with picked as(select id from private.notification_outbox where$a$,
  $a$update private.notification_outbox n set lease_until=now()+interval'2 minutes'from picked p where n.id=p.id returning n.*)select coalesce(jsonb_agg(jsonb_build_object('id',id::text,'payload',payload)),'[]')into notifications from claimed;$a$,
  $a$last_status=left(p_payload->>'status',40),$a$,
  $a$'pending_notifications',$a$];
begin
 for i in 1..4 loop
  fn:=fns[i]::regprocedure;src:=pg_get_functiondef(fn);
  if position(olds[i] in src)=0 and position(news[i] in src)>0 then continue;end if;
  if (length(src)-length(replace(src,olds[i],'')))/length(olds[i])<>1 then raise exception 'notification-unconfirmed rollback: anchor % not found in %',i,fn;end if;
  execute replace(src,olds[i],news[i]);
 end loop;
end $patch$;
-- 舊的說法改回來，後台和舊程式才認得
update private.notification_outbox set last_status='network_unknown' where delivered_at is null and last_status like 'unconfirmed%';
commit;
