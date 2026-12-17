-- 已回報付款、還沒核對的訂單也算進「每位買家同時未付款上限」（資安掃描 12/17，Jacky 同意）。
-- 之前：回報付款後那筆就不算未付款，庫存又保留到 Jacky 核對；同一人回報一筆假付款就能再下一筆，一直占著庫存。
-- 之後：pending_review／awaiting_payment、實收 0、還有效的訂單，只要「已回報」或「還在付款／回報期限內」都算。
-- Jacky 核對收款（實收 > 0）或取消後就不算。上限仍是 max_unpaid_per_buyer（目前 1）。
-- 代價：真的付了錢的客人，在 Jacky 核對前不能再自助下第二筆。
-- canonical：self-checkout.sql。已套用就跳過（可重跑）。正式庫還沒套用。
do $patch$
declare src text;
begin
 src:=pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure);
 if position('unpaid-cap-reported.sql' in src)=0 then
  if position($a1$  -- Unpaid orders a buyer may hold at once (same email, or same caller fingerprint from the edge).
  select count(*) into pending_count from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
   where o.status in('pending_review','awaiting_payment') and o.received_amount_twd=0 and coalesce((s.value->>'active')::boolean,false)
   and private.checkout_report_until(s.value)>now() and not (s.value ? 'payment_report')
$a1$ in src)=0 then raise exception 'unpaid-cap-reported anchor 1 not found in self_checkout';end if;
  src:=replace(src,$a1$  -- Unpaid orders a buyer may hold at once (same email, or same caller fingerprint from the edge).
  select count(*) into pending_count from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
   where o.status in('pending_review','awaiting_payment') and o.received_amount_twd=0 and coalesce((s.value->>'active')::boolean,false)
   and private.checkout_report_until(s.value)>now() and not (s.value ? 'payment_report')
$a1$,$b1$  -- Unpaid orders a buyer may hold at once (same email, or same caller fingerprint from the edge).
  -- 已回報付款、還沒核對的也算（unpaid-cap-reported.sql）：不然回報一筆假付款就能一直占著庫存再下單。
  select count(*) into pending_count from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
   where o.status in('pending_review','awaiting_payment') and o.received_amount_twd=0 and coalesce((s.value->>'active')::boolean,false)
   and (s.value ? 'payment_report' or private.checkout_report_until(s.value)>now())
$b1$);
  if position('unpaid-cap-reported.sql' in src)=0 then raise exception 'unpaid-cap-reported replace failed';end if;
  execute src;
 end if;
end $patch$;
