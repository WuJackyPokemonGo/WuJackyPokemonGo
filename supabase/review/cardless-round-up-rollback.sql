-- 退回 cardless-round-up.sql（草稿，尚未執行）。函式改回原本的寫法。可重跑。
-- 已發出的折扣照留、照樣能用（那是客人多付的錢）；訂單上記的實際存入金額也留著。
-- 退回後網頁仍會請客人存到整百，要一起改回網頁文字，或改由店主到會員頁手動發折扣。
begin;
set local lock_timeout='5s';
do $patch$
declare fn text;was text;src text;r record;
begin
 foreach fn in array array['private.admin_checkout(text,jsonb)','private.checkout_payment_checks(uuid)'] loop
  was:=pg_get_functiondef(fn::regprocedure);src:=was;
  for r in select * from (values
  (1,'private.admin_checkout(text,jsonb)',$a$got bigint;gap bigint;$a$,$b$up jsonb;got bigint;gap bigint;$b$),
  (2,'private.admin_checkout(text,jsonb)',$a$gap:=ord.public_subtotal_twd-got;$a$,$b$
   -- cardless-round-up：實收剛好是往上到整百的金額，訂單照原金額收，差額發折扣。
   up:=private.cardless_round_up(ord.id);if got=(up->>'deposit')::bigint then got:=ord.public_subtotal_twd;else up:=null;end if;
   gap:=ord.public_subtotal_twd-got;$b$),
  (3,'private.admin_checkout(text,jsonb)',$a$perform private.sync_order_money(ord.id);$a$,$b$if up is not null then perform private.give_cardless_round_up(ord.id,up);end if;perform private.sync_order_money(ord.id);$b$),
  (4,'private.admin_checkout(text,jsonb)',$a$'settlement',s.value->'settlement')$a$,$b$'settlement',s.value->'settlement','round_up',private.cardless_round_up(ord.id))$b$),
  (5,'private.checkout_payment_checks(uuid)',$a$from rep where amount is distinct from total$a$,$b$from rep where amount is distinct from total and amount is distinct from private.cardless_deposit(p_id)$b$)) t(n,f,b,a) where f=fn order by n loop
   if position(r.a in src)=0 and position(r.b in src)>0 then continue;end if;
   if (length(src)-length(replace(src,r.a,'')))/length(r.a)<>1 then raise exception 'cardless-round-up rollback: anchor % not found in %',r.n,fn;end if;
   src:=replace(src,r.a,r.b);
  end loop;
  if src<>was then execute src;end if;
 end loop;
end $patch$;
drop function if exists private.give_cardless_round_up(uuid,jsonb);
drop function if exists private.cardless_round_up(uuid);
drop function if exists private.cardless_deposit(uuid);
commit;
