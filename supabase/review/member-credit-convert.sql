-- 把一張還沒用過的 NT$100 會員折扣轉成購物餘額（草稿，尚未執行；需 Jacky 授權）。先套用 member-credit.sql。
-- 用法：在 SQL Editor 把 <<折扣編號>> 換成那張折扣的 id。編號和客人資料不要寫進 repo、PR 或測試。
-- 同一個交易：確認是定額 100、沒用過、沒收回 → 收回舊折扣 → 發 100 餘額（沒有期限、可分次用），流水帳記原折扣編號。
-- 重跑不會多發。最後會列出結果：舊折扣已收回、餘額多 100。退回：member-credit-convert-rollback.sql。
begin;
do $convert$
declare target text:='<<折扣編號>>';d private.member_discounts;was bigint;
begin
 if target like '<<%' then raise exception 'member-credit-convert: set the discount id first';end if;
 select * into d from private.member_discounts where id=target::uuid for update;
 if d.id is null then raise exception 'member-credit-convert: discount not found';end if;
 if exists(select 1 from private.member_credit_entries where ref=d.id) then raise notice 'member-credit-convert: already converted, nothing changed';return;end if;
 if d.kind<>'fixed' or d.value<>100 then raise exception 'member-credit-convert: not a fixed NT$100 discount';end if;
 -- 用在逾期待取消的訂單上，折扣還占用著：等那張訂單真的取消後再轉。
 if private.member_discount_state(d)<>'unused' or d.order_id is not null and not exists(select 1 from public.orders o where o.id=d.order_id and o.status='cancelled') then raise exception 'member-credit-convert: discount is not unused (%)',private.member_discount_state(d);end if;
 was:=private.credit_balance(d.user_id);
 update private.member_discounts set revoked_at=clock_timestamp(),revoked_by=auth.uid() where id=d.id;
 perform private.credit_post(null,d.user_id,'grant','converted',100,null,d.id,'會員折扣轉成購物餘額',false);
 insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason,after_data) values(auth.uid(),'customer_account',d.user_id::text,'member_discount_converted','Unused NT$100 discount moved to credit',jsonb_build_object('discount_id',d.id,'amount',100));
 if private.credit_balance(d.user_id)<>was+100 then raise exception 'member-credit-convert: balance check failed';end if;
end $convert$;
select d.revoked_at is not null discount_revoked,e.amount credit_added,e.created_at from private.member_discounts d join private.member_credit_entries e on e.ref=d.id and e.kind='grant' where d.id::text='<<折扣編號>>';
commit;
