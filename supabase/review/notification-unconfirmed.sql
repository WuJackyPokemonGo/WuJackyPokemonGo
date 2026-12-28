-- Discord 通知沒收到回應時，狀態改記「送達未確認」（2026-12-28 草稿，尚未在測試或正式環境執行；需 Jacky 授權）。
-- 問題：送出後逾時或斷線時，Discord 可能已經收到。現在記成 network_unknown，30 分鐘後再送一則一樣的，看不出可能重複。
-- 做法（只改兩個函式，不動資料表、不自動當成已送達、重試次數和間隔不變）：
--   maintenance_work 的 notification_result：沒有回應記 unconfirmed；之後就算收到錯誤碼，也留著 unconfirmed，例如「unconfirmed http_500」。
--   maintenance_work 的 claim：多回 maybe_sent。先前送達未確認，或上次領走後一直沒有回報結果（程式中途停掉），就是 true。
--   admin_job_control 的 status：多回 unconfirmed_notifications（還沒確認送達、但可能已經收到的筆數）。
-- 新舊都能用：舊的 store-maintenance 不看 maybe_sent，回報的 network_unknown 會當成送達未確認；舊後台不看多出來的筆數。
-- 搭配：notification-unconfirmed-worker.patch（store-maintenance 兩份 worker.mjs）。先後不影響。退回：notification-unconfirmed-rollback.sql。
-- 只適用 supabase/production/maintenance.sql 的版本；找不到要改的文字就中止，什麼都不改。可重跑。
begin;
set local lock_timeout='5s';
do $patch$
declare src text;fn regprocedure;fns text[]:=array['private.maintenance_work(text,text,jsonb)','private.maintenance_work(text,text,jsonb)','private.maintenance_work(text,text,jsonb)','private.admin_job_control(text,jsonb)'];
 olds text[]:=array[
  $a$with picked as(select id from private.notification_outbox where$a$,
  $a$update private.notification_outbox n set lease_until=now()+interval'2 minutes'from picked p where n.id=p.id returning n.*)select coalesce(jsonb_agg(jsonb_build_object('id',id::text,'payload',payload)),'[]')into notifications from claimed;$a$,
  $a$last_status=left(p_payload->>'status',40),$a$,
  $a$'pending_notifications',$a$];
 news text[]:=array[
  $b$with picked as(select id,(lease_until is not null or last_status like'unconfirmed%'or last_status='network_unknown')is true maybe_sent from private.notification_outbox where$b$,
  $b$update private.notification_outbox n set lease_until=now()+interval'2 minutes',last_status=case when p.maybe_sent and n.last_status not like'unconfirmed%'then'unconfirmed'when p.maybe_sent then coalesce(n.last_status,'unconfirmed')else n.last_status end from picked p where n.id=p.id returning n.*,p.maybe_sent)select coalesce(jsonb_agg(jsonb_build_object('id',id::text,'payload',payload,'maybe_sent',maybe_sent)),'[]')into notifications from claimed;$b$,
  $b$last_status=left(case when p_payload->>'status'='delivered'then'delivered'when p_payload->>'status'in('unconfirmed','network_unknown')then'unconfirmed'when last_status like'unconfirmed%'then'unconfirmed '||(p_payload->>'status')else p_payload->>'status'end,40),$b$,
  $b$'unconfirmed_notifications',(select count(*)from private.notification_outbox where delivered_at is null and(last_status like'unconfirmed%'or last_status='network_unknown')),'pending_notifications',$b$];
begin
 for i in 1..4 loop
  fn:=fns[i]::regprocedure;src:=pg_get_functiondef(fn);
  if position(news[i] in src)>0 then continue;end if;
  if (length(src)-length(replace(src,olds[i],'')))/length(olds[i])<>1 then raise exception 'notification-unconfirmed: anchor % not found in %',i,fn;end if;
  execute replace(src,olds[i],news[i]);
 end loop;
end $patch$;
commit;
