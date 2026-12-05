-- 可疑付款提醒（只提醒、不擋單）。建立 private.checkout_payment_checks，並讓 admin_checkout 的 detail 與 list 多回 checks。
-- 正式套用：migration checkout_payment_checks_20261205。canonical 在 supabase/review/self-checkout.sql。
-- Suspicious payment report checks for the owner. Warnings only: nothing is blocked or changed.
-- paid_before_order: the reported payment time is over 10 minutes before the order existed (an old receipt reused; 10 minutes allows for phone clocks).
-- same_image: a screenshot file identical (storage eTag) to one on another order. same_details: last five, amount and time (±2 min) match another order.
create or replace function private.checkout_payment_checks(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 with rep as(select o.public_code,o.created_at,o.public_subtotal_twd total,s.value->'payment_report' r,(s.value->>'reported_at')::timestamptz reported_at,
   (s.value#>>'{payment_report,amount}')::int amount,(s.value#>>'{payment_report,paid_at}')::timestamptz paid_at,nullif(s.value#>>'{payment_report,last_five}','') last_five
  from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text where o.id=p_id and s.value ? 'payment_report'),
 others as(select o.public_code code,s.value->'payment_report' r from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text where o.id<>p_id and s.value ? 'payment_report'),
 tags as(select distinct so.metadata->>'eTag' tag from rep cross join jsonb_array_elements_text(rep.r->'proofs') x join storage.objects so on so.bucket_id='payment-proofs' and so.name=x.value where so.metadata->>'eTag' is not null)
 select coalesce(jsonb_agg(c order by n),'[]'::jsonb) from(
  select 1 n,jsonb_build_object('code','paid_before_order','message','付款時間早於下單時間，可能是舊明細') c from rep where paid_at<date_trunc('minute',created_at)-interval '10 minutes'
  union all select 2,jsonb_build_object('code','paid_after_report','message','付款時間晚於回報時間，請核對') from rep where paid_at>reported_at+interval '5 minutes'
  union all select 3,jsonb_build_object('code','amount_mismatch','message',format('回報金額 NT$%s 與訂單總額 NT$%s 不同',amount,total)) from rep where amount is distinct from total
  union all select 4,jsonb_build_object('code','same_image','message','同一張截圖也用在其他訂單','orders',jsonb_agg(distinct o.code)) from others o
   where exists(select 1 from jsonb_array_elements_text(o.r->'proofs') x join storage.objects so on so.bucket_id='payment-proofs' and so.name=x.value where so.metadata->>'eTag' in(select tag from tags)) having count(*)>0
  union all select 5,jsonb_build_object('code','same_details','message','末五碼、金額、付款時間和其他訂單相同','orders',jsonb_agg(distinct o.code)) from rep join others o
   on rep.last_five is not null and o.r->>'last_five'=rep.last_five and (o.r->>'amount')::int=rep.amount and abs(extract(epoch from (o.r->>'paid_at')::timestamptz-rep.paid_at))<=120 having count(*)>0
 ) z;
$$;
revoke all on function private.checkout_payment_checks(uuid) from public,anon,authenticated;

do $patch$
declare src text:=pg_get_functiondef('private.admin_checkout(text,jsonb)'::regprocedure);
 d text:=$a$'reported_at',s.value->>'reported_at','user_id',s.value->>'user_id');end if;$a$;
 l text:=$b$jsonb_build_object('state',t.state,'report',t.meta->'payment_report','user_id',t.meta->>'user_id')$b$;
begin
 if position('checkout_payment_checks' in src)>0 then return;end if;
 if position(d in src)=0 or position(l in src)=0 then raise exception 'admin_checkout anchors not found';end if;
 src:=replace(src,d,$a$'reported_at',s.value->>'reported_at','user_id',s.value->>'user_id','checks',private.checkout_payment_checks(ord.id));end if;$a$);
 src:=replace(src,l,$b$jsonb_build_object('state',t.state,'report',t.meta->'payment_report','user_id',t.meta->>'user_id','checks',private.checkout_payment_checks(t.id))$b$);
 execute src;
end $patch$;
