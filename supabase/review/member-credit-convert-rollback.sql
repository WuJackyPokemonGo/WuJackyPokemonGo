-- 退回 member-credit-convert.sql：扣回 100 餘額，恢復原本的 NT$100 會員折扣（草稿，尚未執行）。
-- 用法：把 <<折扣編號>> 換成當初那張折扣的 id。只有轉入之後，這位會員的餘額完全沒有減少過才會退；用過就中止，改由人工處理。
-- 重跑不會多扣。退回後同一張折扣不能再轉第二次。
begin;
do $undo$
declare target text:='<<折扣編號>>';d private.member_discounts;g private.member_credit_entries;
begin
 if target like '<<%' then raise exception 'member-credit-convert-rollback: set the discount id first';end if;
 select * into d from private.member_discounts where id=target::uuid for update;
 select * into g from private.member_credit_entries where ref=target::uuid and kind='grant';
 if d.id is null or g.id is null then raise exception 'member-credit-convert-rollback: this discount was not converted';end if;
 if exists(select 1 from private.member_credit_entries where ref=d.id and kind='adjust') then raise notice 'member-credit-convert-rollback: already undone, nothing changed';return;end if;
 perform pg_advisory_xact_lock(hashtextextended(d.user_id::text,43));
 if exists(select 1 from private.member_credit_entries where user_id=d.user_id and seq>g.seq and amount<0) then raise exception 'member-credit-convert-rollback: credit has been used since; handle it by hand';end if;
 perform private.credit_post(null,d.user_id,'adjust','converted',-100,null,d.id,'退回：恢復原本的會員折扣',false);
 update private.member_discounts set revoked_at=null,revoked_by=null where id=d.id;
 insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason,after_data) values(auth.uid(),'customer_account',d.user_id::text,'member_discount_convert_undone','Credit moved back to the NT$100 discount',jsonb_build_object('discount_id',d.id,'amount',-100));
end $undo$;
select private.member_discount_state(d) discount_state,(select sum(amount) from private.member_credit_entries where ref=d.id) credit_left from private.member_discounts d where d.id::text='<<折扣編號>>';
commit;
