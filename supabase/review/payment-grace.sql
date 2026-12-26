-- 付款回報寬限＋已回報保留到核對完＋逾時未付款限制（Jacky 12/11，ChatGPT／Grok 評估後決定）。
-- 轉帳、無卡存款、LINE Pay：下單後 hold_minutes（60）分鐘內付清；之後 report_grace_minutes（60）分鐘內不能再付款、但已付清的仍可回報，
-- 庫存繼續保留；下單後 2 小時仍沒回報才自動取消、釋出庫存。已回報的訂單不再 24 小時後釋出，保留到 Jacky 核對（收款或取消）。
-- 30 天內 2 筆逾時未付款被自動取消的會員／Email 不能再自助下單（PT429）。每位買家同時未付款訂單上限改 1。
-- 8591、海外單不受影響（寬限 0）。已存在的訂單沒有 report_grace_minutes，照舊（寬限 0）。
-- canonical：self-checkout.sql。已套用就跳過（可重跑）。
-- 整份在同一個交易裡：中途任何一步失敗，全部回到執行前，包括已經拆開的通知保護。
begin;
-- checkout-notify-isolation（第 2 版）已套用時：先拆外殼，讓下面的錨點對得到原函式；檔尾再包回去。沒套用就跳過。
do $iso$ begin if to_regprocedure('private.checkout_isolation_unwrap()') is not null then perform private.checkout_isolation_unwrap();end if;end $iso$;
create or replace function private.checkout_report_until(p_meta jsonb) returns timestamptz language sql stable set search_path='' as $$
 select (p_meta->>'hold_until')::timestamptz+make_interval(mins=>coalesce((p_meta->>'report_grace_minutes')::int,0));
$$;
revoke all on function private.checkout_report_until(jsonb) from public,anon,authenticated;

do $patch$
declare src text;
begin
 src:=pg_get_functiondef('private.checkout_held(uuid,uuid)'::regprocedure);
 if position('checkout_report_until' in src)=0 and position('report_grace_minutes' in src)=0 then
  if position($a1$ and (o.received_amount_twd>0 or (s.value->>'hold_until')::timestamptz>now());$a1$ in src)=0 then raise exception 'payment-grace anchor 1 not found in checkout_held';end if;
  src:=replace(src,$a1$ and (o.received_amount_twd>0 or (s.value->>'hold_until')::timestamptz>now());$a1$,$b1$ -- 已回報付款的保留到 Jacky 核對完；沒回報的保留到付款期限＋回報寬限（payment-grace.sql）。
 and (o.received_amount_twd>0 or s.value ? 'payment_report' or private.checkout_report_until(s.value)>now());$b1$);
  execute src;
 end if;
 src:=pg_get_functiondef('private.checkout_expire_due()'::regprocedure);
 if position('checkout_report_until' in src)=0 and position('report_grace_minutes' in src)=0 then
  if position($a2$and coalesce((s.value->>'active')::boolean,false) and (s.value->>'hold_until')::timestamptz<=now()$a2$ in src)=0 then raise exception 'payment-grace anchor 2 not found in checkout_expire_due';end if;
  src:=replace(src,$a2$and coalesce((s.value->>'active')::boolean,false) and (s.value->>'hold_until')::timestamptz<=now()$a2$,$b2$and coalesce((s.value->>'active')::boolean,false) and private.checkout_report_until(s.value)<=now()$b2$);
  execute src;
 end if;
 src:=pg_get_functiondef('private.checkout_snapshot(uuid)'::regprocedure);
 if position('checkout_report_until' in src)=0 and position('report_grace_minutes' in src)=0 then
  if position($a3$ 'expired',o.received_amount_twd=0 and o.status not in('completed','cancelled','refunded') and (s.value->>'hold_until')::timestamptz<=now(),$a3$ in src)=0 then raise exception 'payment-grace anchor 3 not found in checkout_snapshot';end if;
  src:=replace(src,$a3$ 'expired',o.received_amount_twd=0 and o.status not in('completed','cancelled','refunded') and (s.value->>'hold_until')::timestamptz<=now(),$a3$,$b3$ 'expired',o.received_amount_twd=0 and o.status not in('completed','cancelled','refunded') and not (s.value ? 'payment_report') and private.checkout_report_until(s.value)<=now(),
 -- 付款期限已過、還在回報寬限內（payment-grace.sql）：請勿再付款，已在期限內付清的仍可回報。
 'pay_closed',o.received_amount_twd=0 and o.status in('pending_review','awaiting_payment') and not (s.value ? 'payment_report') and (s.value->>'hold_until')::timestamptz<=now() and private.checkout_report_until(s.value)>now(),
 'report_until',case when coalesce((s.value->>'report_grace_minutes')::int,0)>0 then private.checkout_report_until(s.value) end,$b3$);
  execute src;
 end if;
 src:=pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure);
 if position('checkout_report_until' in src)=0 and position('report_grace_minutes' in src)=0 then
  if position($a4$   and (s.value->>'hold_until')::timestamptz>now() and not (s.value ? 'payment_report')$a4$ in src)=0 then raise exception 'payment-grace anchor 4 not found in self_checkout';end if;
  src:=replace(src,$a4$   and (s.value->>'hold_until')::timestamptz>now() and not (s.value ? 'payment_report')$a4$,$b4$   and private.checkout_report_until(s.value)>now() and not (s.value ? 'payment_report')$b4$);
  if position($a5$  if pending_count>=coalesce((cfg->>'max_unpaid_per_buyer')::int,2) then raise sqlstate 'PT429' using message='Too many unpaid orders';end if;$a5$ in src)=0 then raise exception 'payment-grace anchor 5 not found in self_checkout';end if;
  src:=replace(src,$a5$  if pending_count>=coalesce((cfg->>'max_unpaid_per_buyer')::int,2) then raise sqlstate 'PT429' using message='Too many unpaid orders';end if;$a5$,$b5$  if pending_count>=coalesce((cfg->>'max_unpaid_per_buyer')::int,2) then raise sqlstate 'PT429' using message='Too many unpaid orders';end if;
  -- 30 天內 2 筆逾時未付款被自動取消（payment-grace.sql，Jacky 12/11）：要先透過 LINE 聯繫，不能再自助下單。
  if (select count(*) from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
   where coalesce((s.value->>'auto_cancelled')::boolean,false) and o.created_at>now()-interval '30 days'
   and (lower(s.value#>>'{contact,email}')=lower(btrim(p_payload->>'email')) or (member is not null and s.value->>'user_id'=member::text)))>=2
   then raise sqlstate 'PT429' using message='Too many expired unpaid orders';end if;$b5$);
  if position($a6$   'report_hold_hours',(cfg->>'report_hold_hours')::int,
   -- The fee rate$a6$ in src)=0 then raise exception 'payment-grace anchor 6 not found in self_checkout';end if;
  src:=replace(src,$a6$   'report_hold_hours',(cfg->>'report_hold_hours')::int,
   -- The fee rate$a6$,$b6$   'report_hold_hours',(cfg->>'report_hold_hours')::int,
   'report_grace_minutes',case when p_payload->>'payment_method'='p8591' or private.checkout_is_overseas(p_payload->>'payment_method') then 0 else coalesce((cfg->>'report_grace_minutes')::int,0) end,
   -- The fee rate$b6$);
  if position($a7$  if ord.status not in('pending_review','awaiting_payment') or (meta->>'hold_until')::timestamptz<=clock_timestamp() then raise check_violation$a7$ in src)=0 then raise exception 'payment-grace anchor 7 not found in self_checkout';end if;
  src:=replace(src,$a7$  if ord.status not in('pending_review','awaiting_payment') or (meta->>'hold_until')::timestamptz<=clock_timestamp() then raise check_violation$a7$,$b7$  if ord.status not in('pending_review','awaiting_payment') or private.checkout_report_until(meta)<=clock_timestamp() then raise check_violation$b7$);
  if position($a8$  end loop;
  if (meta->>'hold_until')::timestamptz<=clock_timestamp() then raise check_violation$a8$ in src)=0 then raise exception 'payment-grace anchor 8 not found in self_checkout';end if;
  src:=replace(src,$a8$  end loop;
  if (meta->>'hold_until')::timestamptz<=clock_timestamp() then raise check_violation$a8$,$b8$  end loop;
  if private.checkout_report_until(meta)<=clock_timestamp() then raise check_violation$b8$);
  if position($a9$'hold_minutes',(cfg->>'hold_minutes')::int,'report_hold_hours',(cfg->>'report_hold_hours')::int,'max_units',(cfg->>'max_units')::int,$a9$ in src)=0 then raise exception 'payment-grace anchor 9 not found in self_checkout';end if;
  src:=replace(src,$a9$'hold_minutes',(cfg->>'hold_minutes')::int,'report_hold_hours',(cfg->>'report_hold_hours')::int,'max_units',(cfg->>'max_units')::int,$a9$,$b9$'hold_minutes',(cfg->>'hold_minutes')::int,'report_grace_minutes',coalesce((cfg->>'report_grace_minutes')::int,0),'report_hold_hours',(cfg->>'report_hold_hours')::int,'max_units',(cfg->>'max_units')::int,$b9$);
  execute src;
 end if;
 src:=pg_get_functiondef('private.admin_checkout(text,jsonb)'::regprocedure);
 if position('checkout_report_until' in src)=0 and position('report_grace_minutes' in src)=0 then
  if position($a10$   or coalesce((cfg->>'max_unpaid_per_buyer')::int,0) not between 1 and 20
$a10$ in src)=0 then raise exception 'payment-grace anchor 10 not found in admin_checkout';end if;
  src:=replace(src,$a10$   or coalesce((cfg->>'max_unpaid_per_buyer')::int,0) not between 1 and 20
$a10$,$b10$   or coalesce((cfg->>'max_unpaid_per_buyer')::int,0) not between 1 and 20
   or coalesce(cfg->>'report_grace_minutes','0')!~'^[0-9]{1,4}$' or ('0'||regexp_replace(coalesce(cfg->>'report_grace_minutes','0'),'[^0-9]','','g'))::numeric>1440
$b10$);
  execute src;
 end if;
end $patch$;
-- 設定：寬限 60 分鐘、每位買家同時 1 筆未付款（只在還沒設定寬限時改，重跑不覆蓋 Jacky 之後的調整）。
update public.app_settings set value=value||'{"report_grace_minutes":60,"max_unpaid_per_buyer":1}'::jsonb,updated_at=clock_timestamp()
 where key='self_checkout' and not (value ? 'report_grace_minutes');
-- checkout-notify-isolation（第 2 版）：包回外殼並確認生效。沒套用就跳過。
do $iso$ begin if to_regprocedure('private.checkout_isolation_wrap()') is not null then perform private.checkout_isolation_wrap();perform private.checkout_isolation_assert();end if;end $iso$;
commit;
