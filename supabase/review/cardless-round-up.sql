-- 無卡存款有零頭時存到整百、差額發折扣（2026-12-31 草稿，尚未在測試或正式環境執行；需 Jacky 授權）。
-- 需要先有 self-checkout.sql（現在的正式版本）和 discounts.sql。可重跑。不用改 Edge Function、不新增表格。
-- 規則：會員的無卡存款訂單金額不是整百時，後台確認收款的實收金額填「往上到整百」（例如 150 元填 200），
--   同一個交易裡：訂單照原金額收款、標成待交付，並發一張等額（50 元）、沒有使用期限的個人折扣。任何一步失敗就全部不算。
--   填訂單原金額＝客人剛好付清，不發折扣。填其他超過的金額一律拒絕。訪客沒有會員帳號，不能多收、也不發。
-- 不會重複發：確認收款會鎖住訂單，已收款的直接回目前狀態；折扣編號由訂單編號算出來，同一張訂單永遠是同一個編號。
-- 記帳：收款紀錄只記訂單金額。多存的錢記在訂單資料 settlement（received＝實際存入、round_up＝差額和折扣編號）。
--   所以銀行入帳會比收款紀錄多出差額；折扣用掉那次，營收會少算同樣金額。
-- 取消：只有沒收款的訂單能取消，那時還沒發折扣，不用收回。
-- 退款：只退訂單金額（收款紀錄就是上限），差額折扣照留，因為那是客人多付的錢。不會自動收回。
--   若把差額也退了現金，或收款確認錯了，店主到會員頁收回那張折扣（現有功能，沒用過才收得回；用過就收不回）。
-- 權限：能確認收款的管理員按下確認就會發，金額固定是 1～99 元的差額；自己填金額送折扣仍只有店主可以。
-- 退回：cardless-round-up-rollback.sql。
begin;
set local lock_timeout='5s';
do $need$ begin
 if to_regclass('private.member_discounts') is null or to_regprocedure('private.admin_checkout(text,jsonb)') is null then raise exception 'cardless-round-up: apply self-checkout.sql and discounts.sql first';end if;
end $need$;

-- 這張訂單應該存多少；不是無卡存款、已經整百、或不是會員，回 null。
create or replace function private.cardless_deposit(p_order uuid) returns bigint language sql stable security definer set search_path='' as $$
 select o.public_subtotal_twd::bigint+100-o.public_subtotal_twd%100 from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
  join public.customer_accounts a on a.user_id=(s.value->>'user_id')::uuid
 where o.id=p_order and s.value->>'payment_method' in('cardless','cardless2') and o.public_subtotal_twd%100>0$$;
revoke all on function private.cardless_deposit(uuid) from public,anon,authenticated;

-- 還沒收款時，後台確認收款要用的金額：{deposit 應存, credit 差額}。
create or replace function private.cardless_round_up(p_order uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('deposit',private.cardless_deposit(o.id),'credit',private.cardless_deposit(o.id)-o.public_subtotal_twd) from public.orders o
 where o.id=p_order and o.received_amount_twd=0 and o.status in('pending_review','awaiting_payment') and private.cardless_deposit(o.id) is not null$$;
revoke all on function private.cardless_round_up(uuid) from public,anon,authenticated;

-- 只由確認收款呼叫，和收款在同一個交易。
create or replace function private.give_cardless_round_up(p_order uuid,p_up jsonb) returns void language plpgsql volatile security definer set search_path='' as $$
declare gift uuid:=md5('cardless-round-up:'||p_order::text)::uuid;member uuid;code text;d private.member_discounts;
begin
 select (s.value->>'user_id')::uuid,o.public_code into member,code from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text where o.id=p_order;
 insert into private.member_discounts(id,user_id,kind,value,expires_at,reason,created_by)
 values(gift,member,'fixed',(p_up->>'credit')::int,null,'無卡存款存整百的差額（'||code||'）',auth.uid()) on conflict(id) do nothing returning * into d;
 if d.id is not null then
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason,after_data) values(auth.uid(),'customer_account',member::text,'member_discount_issued',d.reason,jsonb_build_object('id',d.id,'kind',d.kind,'value',d.value,'expires_at',null,'order_id',p_order));
 end if;
 update public.app_settings set value=jsonb_set(value,'{settlement}',(value->'settlement')||jsonb_build_object('received',p_up->'deposit','round_up',p_up||jsonb_build_object('discount_id',gift))),updated_at=now() where key='checkout_order:'||p_order::text;
end $$;
revoke all on function private.give_cardless_round_up(uuid,jsonb) from public,anon,authenticated;

-- 既有函式只加這幾處。每個地方都要剛好找到一次，否則整份中止。已套用就跳過。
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
  (5,'private.checkout_payment_checks(uuid)',$a$from rep where amount is distinct from total$a$,$b$from rep where amount is distinct from total and amount is distinct from private.cardless_deposit(p_id)$b$)) t(n,f,a,b) where f=fn order by n loop
   if position(r.b in src)>0 then continue;end if;
   if (length(src)-length(replace(src,r.a,'')))/length(r.a)<>1 then raise exception 'cardless-round-up: anchor % not found in %',r.n,fn;end if;
   src:=replace(src,r.a,r.b);
  end loop;
  if src<>was then execute src;end if;
 end loop;
end $patch$;
commit;
