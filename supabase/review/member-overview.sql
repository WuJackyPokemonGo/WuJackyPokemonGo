-- 會員中心 P3：客戶總覽（伺服器端彙總）與最近動態（只讀既有紀錄，不新增事件表、不增加寫入）
-- （2026-12-17 草稿，尚未執行；需先套用 member-numbers.sql。回復：member-overview-rollback.sql）
--
-- 統計定義（台北時間；只算正式客戶＝customer_accounts 中 private.member_kind()='customer'，管理員與測試帳號一律排除）
--   正式會員總數    正式客戶人數
--   今日新增會員    註冊時間（auth.users.created_at，沒有就用 customer_accounts.created_at）在台北今天
--   今日登入人數    最後登入時間（auth.users.last_sign_in_at）在台北今天＝今天至少登入一次的人（Supabase 只記最後一次）
--   近 7／30 天活躍  過去 7／30×24 小時內「登入」或「建立自助訂單」或「回報付款」至少一次（只看客人自己的動作）
--   已消費會員      至少 1 張「已收款以上」自助訂單（paid_awaiting_purchase、ordered_from_supplier、arrived_for_check、completed）
--   未消費會員      正式會員總數 − 已消費會員
--   回購會員        已收款以上自助訂單 ≥ 2 張
--   回購率          回購會員 ÷ 已消費會員（沒有已消費會員時為 null）
--   累積消費金額    上述訂單的 小計＋調整－退款（每張最少 0），和 admin_members／會員卡同一個公式
-- 不影響：營運報表、財務、訂單；內部帳號的真實收款仍照舊計入營收（只是不算進會員統計），見 owner_members('internal')。
--
-- 最近動態來源（沒有紀錄的不推算、不補造）
--   註冊             與「今日新增會員」同一個時間（auth.users.created_at，沒有就用 customer_accounts.created_at）
--   最近一次登入     auth.users.last_sign_in_at（每人只有最後一次；沒有登入歷史）
--   建立訂單／回報付款／確認收款／取消／逾時取消   audit_logs（checkout_* 動作）
--   完成交易         orders.completed_at（自助訂單）
--   修改會員資料     member_profile_changes（客人自己改）、audit_logs member_admin_edit（後台改）
-- 不記錄瀏覽、點擊、滑動；不做即時在線人數；不讀 Supabase Logs。
begin;
set local lock_timeout='5s';

-- 動態查詢用：依動作與時間找 audit_logs。正式表很大時建議改在交易外用 create index concurrently【正式筆數未確認】。
create index if not exists audit_logs_entity_action_created on public.audit_logs(entity_type,action,created_at desc);

create or replace function private.owner_overview(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;tz constant text:='Asia/Taipei';today date:=(now() at time zone 'Asia/Taipei')::date;
 lim int:=least(greatest(coalesce((p_payload->>'limit')::int,50),1),100);
 before timestamptz:=coalesce((p_payload->>'before')::timestamptz,'infinity');
 who uuid:=nullif(p_payload->>'user_id','')::uuid;
 since timestamptz:=coalesce((p_payload->>'since')::timestamptz,'-infinity');
 cur jsonb:=p_payload->'cursor'; -- 上一頁最後一筆 {at,t,u,r}：同一時間點的多筆紀錄不會在換頁時漏掉
 kinds text[]:=coalesce((select array_agg(x) from jsonb_array_elements_text(p_payload->'types') x),array['register','login','order_created','payment_reported','payment_confirmed','cancelled','completed','profile_changed']);
begin
 if not private.is_store_owner() then raise insufficient_privilege;end if;
 if p_action='summary' then
  with c as (select a.user_id,coalesce(u.created_at,a.created_at) joined,u.last_sign_in_at login from public.customer_accounts a left join auth.users u on u.id=a.user_id where private.member_kind(a.user_id)='customer'),
  o as (select (s.value->>'user_id')::uuid user_id,x.id,x.created_at,x.status,greatest(0,x.public_subtotal_twd+coalesce(x.private_adjustments_twd,0)-coalesce(x.refund_amount_twd,0)) amount
   from public.orders x join public.app_settings s on s.key='checkout_order:'||x.id::text where s.value->>'user_id' ~ '^[0-9a-f-]{36}$'),
  paid as (select o.user_id,count(*) n,sum(o.amount) total from o join c using(user_id) where o.status in('paid_awaiting_purchase','ordered_from_supplier','arrived_for_check','completed') group by o.user_id),
  acts as (select o.user_id,o.created_at at_ from o join c using(user_id)
   union all select (s.value->>'user_id')::uuid,(s.value->>'reported_at')::timestamptz from public.app_settings s join c on c.user_id::text=s.value->>'user_id' where s.key like 'checkout_order:%' and s.value ? 'reported_at'
   union all select user_id,login from c where login is not null)
  select jsonb_build_object('as_of',now(),'today',today,
   'members',(select count(*) from c),
   'joined_today',(select count(*) from c where (joined at time zone tz)::date=today),
   'logins_today',(select count(*) from c where login is not null and (login at time zone tz)::date=today),
   'active_7d',(select count(distinct user_id) from acts where at_>now()-interval '7 days'),
   'active_30d',(select count(distinct user_id) from acts where at_>now()-interval '30 days'),
   'bought',(select count(*) from paid),
   'repeat',(select count(*) from paid where n>=2),
   'revenue',(select coalesce(sum(total),0) from paid),
   'internal',(select count(*) from public.customer_accounts a where private.member_kind(a.user_id)<>'customer')) into r;
  return r||jsonb_build_object('unbought',(r->>'members')::int-(r->>'bought')::int,
   'repeat_rate',case when (r->>'bought')::int>0 then round((r->>'repeat')::numeric/(r->>'bought')::numeric,4) end);
 end if;
 if p_action='activity' then
  -- 由新到舊；以 cursor（上一頁最後一筆）往前翻頁；before／since 是日期篩選（台北日期換算後的時間範圍）。預設排除內部帳號（include_internal=true 才列）。
  with ev as (
   select 'register' t,coalesce(u.created_at,a.created_at) at_,a.user_id,null::text ref from public.customer_accounts a left join auth.users u on u.id=a.user_id where 'register'=any(kinds)
   union all select 'login',u.last_sign_in_at,a.user_id,null from public.customer_accounts a join auth.users u on u.id=a.user_id where 'login'=any(kinds) and u.last_sign_in_at is not null
   union all select case l.action when 'checkout_created' then 'order_created' when 'checkout_payment_reported' then 'payment_reported' when 'checkout_payment_confirmed' then 'payment_confirmed' else 'cancelled' end,
     l.created_at,(s.value->>'user_id')::uuid,x.public_code
    from public.audit_logs l join public.app_settings s on s.key='checkout_order:'||l.entity_id left join public.orders x on x.id::text=l.entity_id
    where l.entity_type='order' and l.action in('checkout_created','checkout_payment_reported','checkout_payment_confirmed','checkout_cancelled','checkout_cancelled_by_owner','checkout_auto_cancelled')
     and s.value->>'user_id' ~ '^[0-9a-f-]{36}$'
     and (case l.action when 'checkout_created' then 'order_created' when 'checkout_payment_reported' then 'payment_reported' when 'checkout_payment_confirmed' then 'payment_confirmed' else 'cancelled' end)=any(kinds)
   union all select 'completed',x.completed_at,(s.value->>'user_id')::uuid,x.public_code from public.orders x join public.app_settings s on s.key='checkout_order:'||x.id::text
    where 'completed'=any(kinds) and x.completed_at is not null and s.value->>'user_id' ~ '^[0-9a-f-]{36}$'
   union all select 'profile_changed',c.changed_at,c.user_id,'member' from private.member_profile_changes c where 'profile_changed'=any(kinds)
   union all select 'profile_changed',l.created_at,l.entity_id::uuid,'owner' from public.audit_logs l where 'profile_changed'=any(kinds) and l.entity_type='customer_account' and l.action='member_admin_edit')
  select coalesce(jsonb_agg(jsonb_build_object('type',e.t,'at',e.at_,'user_id',e.user_id,'ref',e.ref,'code',private.member_code(m.prefix,m.member_no),'name',coalesce(n.nickname,a.line_name)) order by e.at_ desc,e.t,e.user_id::text,coalesce(e.ref,'')),'[]') into r
  from (select * from ev where at_<before and at_>=since
         and (cur is null or at_<(cur->>'at')::timestamptz or at_=(cur->>'at')::timestamptz and (t,user_id::text,coalesce(ref,''))>(cur->>'t',cur->>'u',coalesce(cur->>'r',''))) and (who is null or user_id=who)
         and (coalesce((p_payload->>'include_internal')::boolean,false) or private.member_kind(user_id)='customer')
        order by at_ desc,t,user_id::text,coalesce(ref,'') limit lim) e
  left join public.customer_accounts a on a.user_id=e.user_id left join private.member_admin_notes n on n.user_id=e.user_id
  left join private.member_numbers m on m.user_id=e.user_id and m.retired_at is null;
  return jsonb_build_object('rows',r,'next_cursor',case when jsonb_array_length(r)=lim then jsonb_build_object('at',r->(lim-1)->'at','t',r->(lim-1)->'type','u',r->(lim-1)->'user_id','r',r->(lim-1)->'ref') end);
 end if;
 raise invalid_parameter_value using message='Unknown overview action';
end$$;
revoke all on function private.owner_overview(text,jsonb) from public,anon;
grant execute on function private.owner_overview(text,jsonb) to authenticated;
create or replace function public.owner_overview(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.owner_overview(p_action,p_payload);$$;
revoke all on function public.owner_overview(text,jsonb) from public,anon;
grant execute on function public.owner_overview(text,jsonb) to authenticated;

commit;
