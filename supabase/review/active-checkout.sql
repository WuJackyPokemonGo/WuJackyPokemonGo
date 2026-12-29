-- 後台「正在結帳」（2026-12-28 草稿，尚未在測試或正式環境執行；需 Jacky 授權）。
-- 只記「已登入會員打開結帳頁」：每位會員一列，覆寫，不留歷史。只有最後動作時間、步驟，和這次開頁的隨機代號（分辨兩個分頁，不是裝置代號）。
-- 不記購物車內容、IP、裝置、定位、輸入的文字；訪客不記。
-- 會員是誰由登入狀態（auth.uid()）決定，沒有會員編號的參數。只有店家管理員能讀。
-- 5 分鐘沒動靜就不列；過期的列在下一位會員回報時清掉，有 pg_cron 時另外每 15 分鐘清一次。
-- 不改任何既有函式和資料表。需要先有 self-checkout.sql。和其他草稿先後都可以，可重跑。退回：active-checkout-rollback.sql。
begin;
set local lock_timeout='5s';
create table if not exists private.active_checkout(
 user_id uuid primary key references public.customer_accounts(user_id) on delete cascade,
 step text not null check(step in('cart','form','sending')),
 page uuid not null,
 seen_at timestamptz not null);
revoke all on table private.active_checkout from public,anon,authenticated;

create or replace function private.checkout_presence(p_step text,p_page uuid) returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null then raise insufficient_privilege;end if;
 if p_page is null or p_step is null or p_step not in('cart','form','sending','left') then raise invalid_parameter_value using message='Unknown checkout step';end if;
 -- 先處理自己的列、最後才清別人的：等鎖時手上沒有別人的列，才不會互相卡死。
 if p_step='left' then
  -- 另一個分頁還在結帳時（代號不同），不把它移掉。
  delete from private.active_checkout where user_id=me and page=p_page;
 elsif exists(select 1 from public.customer_accounts where user_id=me and suspended_at is null) then
  -- 20 秒內重複、內容相同就不寫。
  insert into private.active_checkout as a(user_id,step,page,seen_at) values(me,p_step,p_page,clock_timestamp())
  on conflict(user_id) do update set step=excluded.step,page=excluded.page,seen_at=excluded.seen_at
   where a.step<>excluded.step or a.page<>excluded.page or a.seen_at<excluded.seen_at-interval '20 seconds';
 end if;
 -- 順手清掉別人過期的列；正被更新的跳過，不等鎖。
 delete from private.active_checkout where user_id in(select a.user_id from private.active_checkout a where a.user_id<>me and a.seen_at<=clock_timestamp()-interval '5 minutes' for update skip locked);
end $$;
revoke all on function private.checkout_presence(text,uuid) from public,anon;
grant execute on function private.checkout_presence(text,uuid) to authenticated;
create or replace function public.checkout_presence(p_step text,p_page uuid) returns void language sql security invoker set search_path='' as $$select private.checkout_presence(p_step,p_page);$$;
revoke all on function public.checkout_presence(text,uuid) from public,anon;
grant execute on function public.checkout_presence(text,uuid) to authenticated;

-- unpaid：已下單、還沒收款也還沒回報付款、還沒逾期的自助訂單（含待開 8591 賣場、待報價的海外單）。
create or replace function private.admin_active_checkout() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not private.is_store_admin() then raise insufficient_privilege;end if;
 return jsonb_build_object(
  'members',coalesce((select jsonb_agg(jsonb_build_object('user_id',a.user_id,'name',c.line_name,'step',a.step,'seconds',greatest(0,floor(extract(epoch from clock_timestamp()-a.seen_at)))::int) order by a.seen_at desc,a.user_id)
   from private.active_checkout a join public.customer_accounts c on c.user_id=a.user_id where a.seen_at>clock_timestamp()-interval '5 minutes'),'[]'::jsonb),
  'unpaid',(select count(*) from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
   where o.status in('pending_review','awaiting_payment') and o.received_amount_twd=0 and not (s.value ? 'payment_report')
   and coalesce((s.value->>'active')::boolean,false) and private.checkout_report_until(s.value)>now()));
end $$;
revoke all on function private.admin_active_checkout() from public,anon;
grant execute on function private.admin_active_checkout() to authenticated;
create or replace function public.admin_active_checkout() returns jsonb language sql stable security invoker set search_path='' as $$select private.admin_active_checkout();$$;
revoke all on function public.admin_active_checkout() from public,anon;
grant execute on function public.admin_active_checkout() to authenticated;

-- 同名的排程重跑只會更新，不會變兩個。
do $cron$begin
 if to_regprocedure('cron.schedule(text,text,text)') is not null then
  execute $c$select cron.schedule('wj-active-checkout-cleanup','*/15 * * * *','delete from private.active_checkout where seen_at<=now()-interval ''5 minutes''')$c$;
 end if;
end $cron$;
commit;
