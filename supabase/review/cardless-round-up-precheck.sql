-- cardless-round-up.sql 套用前檢查。只讀，不改任何東西。每一列的 ok 都要是 true 才能套用。
with src as(select to_regprocedure(f) o,f from unnest(array['private.admin_checkout(text,jsonb)','private.checkout_payment_checks(uuid)','private.self_checkout(text,jsonb,text)','private.checkout_snapshot(uuid)']) f),
 body as(select f,case when o is not null then pg_get_functiondef(o) end d from src),
 want(n,f,a) as(values
  (1,'private.admin_checkout(text,jsonb)',$a$got bigint;gap bigint;$a$),
  (2,'private.admin_checkout(text,jsonb)',$a$gap:=ord.public_subtotal_twd-got;$a$),
  (3,'private.admin_checkout(text,jsonb)',$a$perform private.sync_order_money(ord.id);$a$),
  (4,'private.admin_checkout(text,jsonb)',$a$'settlement',s.value->'settlement')$a$),
  (5,'private.checkout_payment_checks(uuid)',$a$from rep where amount is distinct from total$a$),
  (6,'private.self_checkout(text,jsonb,text)',$a$'discounts',private.checkout_discounts(member),$a$),
  (7,'private.self_checkout(text,jsonb,text)',$a$'terms_accepted_at',clock_timestamp(),'discount',disc,$a$),
  (8,'private.checkout_snapshot(uuid)',$a$'discount',s.value->'discount',$a$))
select '已套用 discounts.sql' item,to_regclass('private.member_discounts') is not null ok
union all select '已有會員資料表',to_regclass('public.customer_accounts') is not null
union all select '要改的地方 '||n||'（'||w.f||'）剛好找到一次',coalesce((length(d)-length(replace(d,a,'')))/length(a)=1,false) from want w join body b on b.f=w.f
union all select '還沒套用過本檔',to_regprocedure('private.cardless_round_up(uuid)') is null
union all select '沒有超過 1 分鐘還沒結束的交易',count(*)=0 from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid() and state<>'idle' and xact_start<now()-interval '1 minute';
