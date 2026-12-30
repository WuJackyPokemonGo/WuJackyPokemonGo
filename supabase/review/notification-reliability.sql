-- 通知可靠度（2026-12-30 草稿，尚未在測試或正式環境執行；需 Jacky 授權）。取代 notification-unconfirmed 的草稿，兩份不要一起套。
-- 改什麼
--  每次領取有自己的租約編號，回報要對得上；已送達的不會被遲到的回報改回失敗。
--  領取後中斷：算一次、延後 30 分鐘，不再每輪都擋在最前面；滿 3 次停止，列在後台「需處理的傳送失敗」。
--  等候提醒（待核對、待交付）送出前重新確認；台灣時間 22:00–10:00 延到 10:00，不算失敗；同一張訂單同一種只留最新一則。
--  沒收到 Discord 回應的記「送達未確認」，重送時標「可能重複」；後台多回傳這個筆數。
--  通知出錯不會讓同一次的備份領不到工作。備份、新訂單通知的內容、重試次數和間隔都不變。
-- 新舊都能用：notification-reliability-worker.patch（store-maintenance）可以先部署，也可以後部署。
-- 只適用 supabase/production/maintenance.sql 的版本；找不到要改的文字就整份不套用。可以重跑。
-- 前：notification-reliability-precheck.sql。後：notification-reliability-verify.sql。退回：notification-reliability-rollback.sql。
begin;
set local lock_timeout='5s';
alter table private.notification_outbox add column if not exists lease_id uuid,add column if not exists voided_at timestamptz;
-- 等候提醒現在還該不該送：該送回傳「從什麼時候開始等」，不該送回傳 null。條件和 private.checkout_wait_reminders 相同（測試會比對兩邊）。
create or replace function private.notification_wait_since(p_dedupe_key text,p_now timestamptz default now()) returns timestamptz
language plpgsql stable security definer set search_path='' as $$
declare kind text:=split_part(p_dedupe_key,':',1);ord uuid;since timestamptz;
begin
 if p_dedupe_key!~'^(checkout_report_waiting|checkout_delivery_waiting):[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}:' then return null;end if;
 ord:=split_part(p_dedupe_key,':',2)::uuid;
 if kind='checkout_report_waiting' then
  select (s.value->>'reported_at')::timestamptz into since from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
  where o.id=ord and o.status in('pending_review','awaiting_payment') and o.received_amount_twd=0 and s.value ? 'payment_report' and coalesce((s.value->>'active')::boolean,false);
  return case when since<=p_now-interval '3 hours' then since end;
 end if;
 select coalesce((s.value#>>'{settlement,at}')::timestamptz,o.received_at,o.updated_at) into since from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
 where o.id=ord and o.status='arrived_for_check';
 return case when since<=p_now-interval '12 hours' then since end;
-- 時間欄位壞掉時當成不該送，不能讓一筆壞資料擋住整批通知。
exception when data_exception then return null;
end $$;
-- 台灣時間 22:00 到隔天 10:00 不送等候提醒：在這段時間內回傳下一個 10:00，其餘回傳 null。
create or replace function private.notification_quiet_until(p_now timestamptz default now()) returns timestamptz
language sql immutable set search_path='' as $$
 select case when extract(hour from t)>=22 then (date_trunc('day',t)+interval '34 hours') at time zone 'Asia/Taipei'
  when extract(hour from t)<10 then (date_trunc('day',t)+interval '10 hours') at time zone 'Asia/Taipei' end from (select p_now at time zone 'Asia/Taipei' t) x
$$;
-- 領取。p_leases＝true 是新的 store-maintenance：每次領取一個新的租約編號，回報要帶同一個。舊程式不帶，租約編號留空。
create or replace function private.notification_claim(p_leases boolean default false,p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path='' as $$
declare lease uuid:=case when p_leases then gen_random_uuid() end;quiet timestamptz:=private.notification_quiet_until(p_now);result jsonb;
begin
 -- 上次領走後沒有回報結果（程式中途停掉）：算一次、延後 30 分鐘，讓後面的先送。可能已經送出，所以記「送達未確認」。
 update private.notification_outbox n set attempts=n.attempts+1,lease_until=null,next_attempt_at=p_now+interval '30 minutes',
  last_status=case when n.last_status like 'unconfirmed%' then n.last_status else 'unconfirmed' end
 where n.id in(select id from private.notification_outbox where delivered_at is null and voided_at is null and lease_until<p_now for update skip locked);
 -- 等候提醒：不再符合條件、或同一張訂單同一種有更新的，就作廢；夜間延到 10:00，不算失敗次數；其餘更新已等小時數。
 with c as(
  select id,dedupe_key from private.notification_outbox
  where delivered_at is null and voided_at is null and attempts<3 and lease_until is null and payload->>'type' in('checkout_report_waiting','checkout_delivery_waiting') for update skip locked
 ),v as(
  select id,private.notification_wait_since(dedupe_key,p_now) since,row_number() over(partition by split_part(dedupe_key,':',1),split_part(dedupe_key,':',2) order by id desc) nth from c
 )
 update private.notification_outbox n set
  voided_at=case when v.since is null or v.nth>1 then p_now end,
  last_status=case when v.since is null then 'voided:not_due' when v.nth>1 then 'voided:newer' else n.last_status end,
  -- 作廢的讓出原本的識別鍵：同一天條件又成立時還能再提醒。
  dedupe_key=case when v.since is null or v.nth>1 then n.dedupe_key||':void:'||n.id::text else n.dedupe_key end,
  next_attempt_at=greatest(n.next_attempt_at,quiet),
  payload=case when v.since is null or v.nth>1 then n.payload else n.payload||jsonb_build_object('hours',floor(extract(epoch from p_now-v.since)/3600)::int) end
 from v where n.id=v.id;
 with picked as(
  select id from private.notification_outbox where delivered_at is null and voided_at is null and attempts<3 and next_attempt_at<=p_now and lease_until is null
  order by attempts,id for update skip locked limit 10
 ),claimed as(
  -- 租約 10 分鐘，比一次執行的上限長，不會還在送就被別人領走。
  update private.notification_outbox n set lease_id=lease,lease_until=p_now+interval '10 minutes' from picked p where n.id=p.id returning n.*
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',id::text,'payload',payload,'maybe_sent',coalesce(last_status like 'unconfirmed%' or last_status='network_unknown',false))
  ||case when p_leases then jsonb_build_object('lease',lease_id,'recheck',payload->>'type' in('checkout_report_waiting','checkout_delivery_waiting')) else '{}'::jsonb end order by attempts,id),'[]') into result from claimed;
 return result;
end $$;
-- 送出前再確認一次（只有新程式會問，而且只問等候提醒）：租約還在、訂單還符合條件、不是夜間，才回 send＝true。
create or replace function private.notification_check(p_payload jsonb,p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path='' as $$
declare n private.notification_outbox;quiet timestamptz:=private.notification_quiet_until(p_now);
begin
 select * into n from private.notification_outbox where id=(p_payload->>'id')::bigint and lease_id::text=p_payload->>'lease' and lease_until>=p_now and delivered_at is null and voided_at is null for update;
 if not found then return jsonb_build_object('send',false,'reason','lease');end if;
 if n.payload->>'type' not in('checkout_report_waiting','checkout_delivery_waiting') then return jsonb_build_object('send',true);end if;
 if private.notification_wait_since(n.dedupe_key,p_now) is null then
  update private.notification_outbox set voided_at=p_now,lease_until=null,last_status='voided:not_due',dedupe_key=dedupe_key||':void:'||id::text where id=n.id;
  return jsonb_build_object('send',false,'reason','not_due');
 end if;
 if quiet is not null then
  update private.notification_outbox set next_attempt_at=quiet,lease_until=null where id=n.id;
  return jsonb_build_object('send',false,'reason','quiet');
 end if;
 return jsonb_build_object('send',true);
end $$;
-- 回報。租約編號要和最近一次領取相同；已送達或已作廢的不再改。不符就回 saved＝false，不報錯，不影響同一批的其他筆。
create or replace function private.notification_report(p_payload jsonb,p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s text:=coalesce(p_payload->>'status','failed');
begin
 -- 領取逾時已經算過一次的，遲到的回報只更新結果，不再多算一次、也不再延後。
 update private.notification_outbox set attempts=attempts+case when lease_until is null then 0 else 1 end,
  next_attempt_at=case when lease_until is null then next_attempt_at else p_now+interval '30 minutes' end,lease_until=null,
  delivered_at=case when s='delivered' then p_now end,
  last_status=left(case when s='delivered' then s when s in('unconfirmed','network_unknown') then 'unconfirmed'
   when last_status like 'unconfirmed%' then 'unconfirmed '||s else s end,40)
 where id=(p_payload->>'id')::bigint and lease_id::text is not distinct from p_payload->>'lease' and delivered_at is null and voided_at is null;
 return jsonb_build_object('saved',found);
end $$;
revoke all on function private.notification_wait_since(text,timestamptz),private.notification_quiet_until(timestamptz),private.notification_claim(boolean,timestamptz),private.notification_check(jsonb,timestamptz),private.notification_report(jsonb,timestamptz) from public,anon,authenticated;
do $patch$
declare src text;fn regprocedure;fns text[]:=array['private.maintenance_work(text,text,jsonb)','private.maintenance_work(text,text,jsonb)','private.admin_job_control(text,jsonb)'];
 olds text[]:=array[
  $a$with picked as(select id from private.notification_outbox where delivered_at is null and attempts<3 and next_attempt_at<=now()and coalesce(lease_until,'-infinity')<now()order by id for update skip locked limit 10),claimed as(update private.notification_outbox n set lease_until=now()+interval'2 minutes'from picked p where n.id=p.id returning n.*)select coalesce(jsonb_agg(jsonb_build_object('id',id::text,'payload',payload)),'[]')into notifications from claimed;$a$,
  $a$update private.notification_outbox set attempts=attempts+1,last_status=left(p_payload->>'status',40),delivered_at=case when p_payload->>'status'='delivered'then now()else null end,next_attempt_at=now()+interval'30 minutes',lease_until=null where id=(p_payload->>'id')::bigint;
  return jsonb_build_object('saved',true);$a$,
  $a$from private.notification_outbox where delivered_at is null and attempts>=3),'pending_notifications',(select count(*)from private.notification_outbox where delivered_at is null and attempts<3)$a$];
 news text[]:=array[
  $b$begin notifications:=private.notification_claim(coalesce(p_payload->>'leases','')='true');exception when others then notifications:='[]';raise warning'notification_claim failed: %',sqlstate;end;$b$,
  $b$return private.notification_report(p_payload);
 elsif p_action='notification_check'then
  return private.notification_check(p_payload);$b$,
  $b$from private.notification_outbox where delivered_at is null and voided_at is null and attempts>=3),'unconfirmed_notifications',(select count(*)from private.notification_outbox where delivered_at is null and voided_at is null and(last_status like'unconfirmed%'or last_status='network_unknown')),'pending_notifications',(select count(*)from private.notification_outbox where delivered_at is null and voided_at is null and attempts<3)$b$];
begin
 for i in 1..3 loop
  fn:=fns[i]::regprocedure;src:=replace(pg_get_functiondef(fn),E'\r','');
  if position(news[i] in src)>0 then continue;end if;
  if (length(src)-length(replace(src,olds[i],'')))/length(olds[i])<>1 then raise exception 'notification-reliability: anchor % not found in %',i,fn;end if;
  execute replace(src,olds[i],news[i]);
 end loop;
end $patch$;
commit;
