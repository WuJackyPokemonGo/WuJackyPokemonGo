-- cardless-round-up.sql 套用前檢查。只讀，不改任何東西。每一列的 ok 都要是 true 才能套用。
with src as(select (select pg_get_functiondef(p.oid) from pg_proc p where p.oid=to_regprocedure('private.admin_checkout(text,jsonb)')) a,(select pg_get_functiondef(p.oid) from pg_proc p where p.oid=to_regprocedure('private.checkout_payment_checks(uuid)')) c),
 want(n,body,anchor) as(select 1,a,$a$got bigint;gap bigint;$a$ from src union all select 2,a,$a$gap:=ord.public_subtotal_twd-got;$a$ from src
  union all select 3,a,$a$perform private.sync_order_money(ord.id);$a$ from src union all select 4,a,$a$'settlement',s.value->'settlement'$a$ from src
  union all select 5,c,$a$from rep where amount is distinct from total$a$ from src)
select '已套用 discounts.sql' item,to_regclass('private.member_discounts') is not null ok
union all select '已有會員資料表',to_regclass('public.customer_accounts') is not null
union all select '要改的地方 '||n||' 剛好找到一次',coalesce((length(body)-length(replace(body,anchor,'')))/length(anchor)=1,false) from want
union all select '還沒套用過本檔',to_regprocedure('private.cardless_round_up(uuid)') is null;
