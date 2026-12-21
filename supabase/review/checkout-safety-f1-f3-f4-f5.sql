-- 交易安全 F1／F3／F4／F5（2026-12-16 草稿，尚未在測試或正式環境執行；需 Jacky 授權）。
-- F1 逾時取消排除計次：管理員確認「已在付款期限內付清」的自動取消訂單可排除第 7 條 30 天計次；
--    保留原取消紀錄，只在訂單 meta 加 timeout_excluded（操作人、時間、原因、付款時間），並寫 audit_logs。
--    同一筆重複操作不會重複寫；也可撤銷排除（同樣留紀錄）。一般會員不能呼叫（admin 權限檢查）。
-- F3 自動取消通知 Jacky：checkout_expire_due 取消時寫一筆通知佇列（每筆訂單 1 次），區分付款方式與取消原因。
-- F4 8591／海外收款截止前提醒：已開賣場或已聯繫、尚未收款、距保留期限 3 小時內，提醒 Jacky 核對一次。
-- F5 付款回報後未核對提醒：回報滿 12 小時提醒一次、滿 20 小時（接近 24 小時）再提醒一次；已核對或已關閉就不再提醒。
-- 通知只進 private.notification_outbox，由既有 store-maintenance 依 discord_notify 開關投遞；失敗保留在佇列、依既有規則重試（30 分鐘、最多 3 次）。
-- 通知內容只有公開單號、LINE 名稱、付款方式、金額與時間，沒有 Email、查詢碼、帳號或截圖。
-- 既有函式只改 3 處（錨點替換，找不到錨點就中止且不改任何東西；已套用就跳過，可重跑）：
--   self_checkout 的 30 天計次 → 改呼叫 checkout_timeout_count；checkout_expire_due 取消後通知、提醒呼叫。
-- 與 checkout-notify-isolation.sql（第九階段 P0-1）的順序：兩種都可以。
--   先套本檔：之後再套 isolation，會把本檔的 checkout_notify_cancelled、checkout_followup_reminders 也包上錯誤保護。
--   先套 isolation：本檔改的是 checkout_expire_due_unsafe（原本內容），但本檔的兩個新函式沒有外殼，請再跑一次 isolation（可重跑）。
-- 回復：supabase/review/checkout-safety-f1-f3-f4-f5-rollback.sql。
begin;

-- F1：30 天內「有效」逾時取消次數（排除管理員確認準時付款者）。自助下單與後台查詢共用同一個算法。
create or replace function private.checkout_timeout_count(p_email text,p_user uuid) returns integer language sql stable security definer set search_path='' as $$
 select count(*)::int from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
 where coalesce((s.value->>'auto_cancelled')::boolean,false) and not (s.value ? 'timeout_excluded') and o.created_at>now()-interval '30 days'
  and ((nullif(btrim(p_email),'') is not null and lower(s.value#>>'{contact,email}')=lower(btrim(p_email))) or (p_user is not null and s.value->>'user_id'=p_user::text));
$$;
revoke all on function private.checkout_timeout_count(text,uuid) from public,anon,authenticated;

-- F3：自動取消通知（只通知 Jacky）。原因依付款方式區分；同一訂單只寫一次（dedupe_key）。
create or replace function private.checkout_notify_cancelled(p_order uuid) returns void language plpgsql security definer set search_path='' as $$
declare o public.orders;m jsonb;
begin
 if not coalesce((select (value->>'discord_notify')::boolean from public.app_settings where key='self_checkout'),false) then return;end if;
 select * into o from public.orders where id=p_order;select value into m from public.app_settings where key='checkout_order:'||p_order::text;
 if o.id is null or m is null then return;end if;
 insert into private.notification_outbox(dedupe_key,payload) values('checkout_auto_cancelled:'||p_order::text,jsonb_build_object(
  'type','checkout_auto_cancelled','code',o.public_code,'method',m->>'payment_method','p8591_region',coalesce(m#>>'{p8591,region}','tw'),
  'reason',case when m->>'payment_method'='p8591' then 'p8591_unpaid' when private.checkout_is_overseas(m->>'payment_method') then 'overseas_unpaid' else 'unreported' end,
  'total',o.public_subtotal_twd,'line_name',m#>>'{contact,line_name}','at',to_char(now() at time zone 'Asia/Taipei','YYYY/MM/DD HH24:MI')))
 on conflict(dedupe_key) do nothing;
end $$;
revoke all on function private.checkout_notify_cancelled(uuid) from public,anon,authenticated;

-- F4、F5：提醒 Jacky。由 checkout_expire_due 在每次排程呼叫；各段以 dedupe_key 確保只寫一次。
create or replace function private.checkout_followup_reminders() returns integer language plpgsql security definer set search_path='' as $$
declare n integer:=0;r record;
begin
 if not coalesce((select (value->>'discord_notify')::boolean from public.app_settings where key='self_checkout'),false) then return 0;end if;
 -- F4：8591 已開賣場／海外已聯繫，尚未收款，距保留期限 3 小時內（期限已過的交給自動取消，不再提醒）。
 for r in select o.id,o.public_code,s.value m,(s.value->>'hold_until')::timestamptz until
  from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
  where coalesce((s.value->>'active')::boolean,false) and o.status in('pending_review','awaiting_payment') and o.received_amount_twd=0
   and not (s.value ? 'payment_report')
   and ((s.value->>'payment_method'='p8591' and s.value#>>'{p8591,opened_at}' is not null)
    or (private.checkout_is_overseas(s.value->>'payment_method') and s.value#>>'{overseas,contacted_at}' is not null))
   and (s.value->>'hold_until')::timestamptz>now() and (s.value->>'hold_until')::timestamptz<=now()+interval '3 hours' loop
  insert into private.notification_outbox(dedupe_key,payload) values('checkout_deadline_soon:'||r.id::text,jsonb_build_object(
   'type','checkout_deadline_soon','code',r.public_code,'method',r.m->>'payment_method','p8591_region',coalesce(r.m#>>'{p8591,region}','tw'),
   'line_name',r.m#>>'{contact,line_name}','minutes_left',greatest(0,floor(extract(epoch from r.until-now())/60))::int,
   'until',to_char(r.until at time zone 'Asia/Taipei','YYYY/MM/DD HH24:MI'))) on conflict(dedupe_key) do nothing;
  if found then n:=n+1;end if;
 end loop;
 -- F5：已回報、尚未確認收款、訂單仍有效。滿 12 小時一次、滿 20 小時一次；確認收款或取消後就不再符合條件。
 for r in select o.id,o.public_code,s.value m,floor(extract(epoch from now()-(s.value->>'reported_at')::timestamptz)/3600)::int hours
  from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
  where coalesce((s.value->>'active')::boolean,false) and o.status in('pending_review','awaiting_payment') and o.received_amount_twd=0
   and s.value ? 'payment_report' and (s.value->>'reported_at')::timestamptz<=now()-interval '12 hours' loop
  insert into private.notification_outbox(dedupe_key,payload) values('checkout_report_waiting:'||r.id::text||':'||case when r.hours>=20 then '20' else '12' end,jsonb_build_object(
   'type','checkout_report_waiting','code',r.public_code,'method',r.m->>'payment_method','p8591_region',coalesce(r.m#>>'{p8591,region}','tw'),
   'line_name',r.m#>>'{contact,line_name}','hours',r.hours,'stage',case when r.hours>=20 then 20 else 12 end)) on conflict(dedupe_key) do nothing;
  if found then n:=n+1;end if;
 end loop;
 return n;
end $$;
revoke all on function private.checkout_followup_reminders() from public,anon,authenticated;

-- F1 後台動作（獨立函式，不改 admin_checkout 本體）：
--  timeout_status：查某訂單的買家目前 30 天有效逾時次數與排除狀態。
--  exclude_timeout：只限自動取消的訂單；付款時間必須在該單付款期限（hold_until）之前或當下；原因 2～500 字。
--  restore_timeout：撤銷排除（例如誤按），原因必填。
create or replace function private.admin_checkout_followup(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare ord public.orders;s public.app_settings;paid timestamptz;reason text;
begin
 if auth.uid() is null or not private.is_store_admin() then raise insufficient_privilege;end if;
 select * into ord from public.orders where id=(p_payload->>'id')::uuid for update;
 select * into s from public.app_settings where key='checkout_order:'||ord.id::text for update;
 if ord.id is null or s.key is null then raise no_data_found;end if;
 if p_action='timeout_status' then
  return jsonb_build_object('auto_cancelled',coalesce((s.value->>'auto_cancelled')::boolean,false),'excluded',s.value->'timeout_excluded',
   'buyer_count_30d',private.checkout_timeout_count(s.value#>>'{contact,email}',nullif(s.value->>'user_id','')::uuid));
 end if;
 if p_action not in('exclude_timeout','restore_timeout') then raise invalid_parameter_value;end if;
 if not coalesce((s.value->>'auto_cancelled')::boolean,false) then raise check_violation using message='Only automatically cancelled orders can be excluded';end if;
 reason:=btrim(coalesce(p_payload->>'reason',''));
 if length(reason) not between 2 and 500 then raise check_violation using message='A reason is required';end if;
 if p_action='exclude_timeout' then
  if s.value ? 'timeout_excluded' then return jsonb_build_object('excluded',s.value->'timeout_excluded','changed',false);end if;
  begin paid:=(p_payload->>'paid_at')::timestamptz;exception when others then paid:=null;end;
  if paid is null or paid>(s.value->>'hold_until')::timestamptz or paid<ord.created_at then raise check_violation using message='Payment time must be within the payment deadline';end if;
  update public.app_settings set value=value||jsonb_build_object('timeout_excluded',jsonb_build_object('by',auth.uid(),'at',clock_timestamp(),'reason',reason,'paid_at',paid)),updated_at=now() where key=s.key returning * into s;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'order',ord.id::text,'checkout_timeout_excluded',left(reason,500));
  return jsonb_build_object('excluded',s.value->'timeout_excluded','changed',true);
 end if;
 if not (s.value ? 'timeout_excluded') then return jsonb_build_object('excluded',null,'changed',false);end if;
 update public.app_settings set value=(value-'timeout_excluded')||jsonb_build_object('timeout_exclusion_history',coalesce(value->'timeout_exclusion_history','[]'::jsonb)||jsonb_build_array(value->'timeout_excluded'||jsonb_build_object('restored_by',auth.uid(),'restored_at',clock_timestamp(),'restore_reason',reason))),updated_at=now() where key=s.key;
 insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'order',ord.id::text,'checkout_timeout_restored',left(reason,500));
 return jsonb_build_object('excluded',null,'changed',true);
end $$;
revoke all on function private.admin_checkout_followup(text,jsonb) from public,anon;
grant execute on function private.admin_checkout_followup(text,jsonb) to authenticated;
create or replace function public.admin_checkout_followup(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.admin_checkout_followup(p_action,p_payload);$$;
revoke all on function public.admin_checkout_followup(text,jsonb) from public,anon;
grant execute on function public.admin_checkout_followup(text,jsonb) to authenticated;

-- 既有函式的 3 處錨點替換。
do $patch$
declare src text;
begin
 src:=pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure);
 if position('private.checkout_timeout_count(' in src)=0 then
  if position($a1$  if (select count(*) from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
   where coalesce((s.value->>'auto_cancelled')::boolean,false) and o.created_at>now()-interval '30 days'
   and (lower(s.value#>>'{contact,email}')=lower(btrim(p_payload->>'email')) or (member is not null and s.value->>'user_id'=member::text)))>=2$a1$ in src)=0 then
   raise exception 'checkout-safety anchor 1 not found in self_checkout';end if;
  src:=replace(src,$a1$  if (select count(*) from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
   where coalesce((s.value->>'auto_cancelled')::boolean,false) and o.created_at>now()-interval '30 days'
   and (lower(s.value#>>'{contact,email}')=lower(btrim(p_payload->>'email')) or (member is not null and s.value->>'user_id'=member::text)))>=2$a1$,
   $b1$  -- 第 7 條計次排除管理員確認準時付款者（checkout-safety F1）。
  if private.checkout_timeout_count(btrim(p_payload->>'email'),member)>=2$b1$);
  execute src;
 end if;
 -- 已套用 checkout-notify-isolation.sql 時，原本的內容在 checkout_expire_due_unsafe（外殼只負責錯誤保護），改那一個。
 src:=pg_get_functiondef(coalesce(to_regprocedure('private.checkout_expire_due_unsafe()'),'private.checkout_expire_due()'::regprocedure));
 if position('private.checkout_notify_cancelled(' in src)=0 then
  if position($a2$values('order',r.id::text,'checkout_auto_cancelled','Unpaid hold expired; stock released');$a2$ in src)=0 then raise exception 'checkout-safety anchor 2 not found in checkout_expire_due';end if;
  if position($a3$ perform private.checkout_8591_reminders();$a3$ in src)=0 then raise exception 'checkout-safety anchor 3 not found in checkout_expire_due';end if;
  src:=replace(src,$a2$values('order',r.id::text,'checkout_auto_cancelled','Unpaid hold expired; stock released');$a2$,
   $b2$values('order',r.id::text,'checkout_auto_cancelled','Unpaid hold expired; stock released');
  perform private.checkout_notify_cancelled(r.id);$b2$);
  src:=replace(src,$a3$ perform private.checkout_8591_reminders();$a3$,$b3$ perform private.checkout_8591_reminders();
 perform private.checkout_followup_reminders();$b3$);
  execute src;
 end if;
end $patch$;
-- V4: restore notification isolation atomically after replacing the F functions.
do $recheck$
begin
 if to_regprocedure('private.checkout_isolation_wrap()') is not null then
  perform private.checkout_isolation_wrap();
  perform private.checkout_isolation_assert();
 elsif to_regprocedure('private.checkout_isolation_assert()') is not null then
  raise exception 'Incomplete checkout notification isolation';
 end if;
end $recheck$;
commit;
