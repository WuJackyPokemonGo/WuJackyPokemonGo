-- 會員中心 P1：永久內部會員編號、內部帳號分類、Jacky 本人專用權限
-- （2026-12-17 草稿，尚未在測試或正式環境執行；需 Jacky 授權。回復：member-numbers-rollback.sql）
--
-- 這個 repo 是公開的：本檔不含任何真實 UID 或 Email。套用分三步，第 2 步由 Jacky 在 SQL Editor 自己填：
--   1. 執行本檔（建立物件；這時還不會配號）。
--   2. 登記 Jacky 本人與測試帳號（檔尾「第 2 步範本」，把 <<...>> 換成真實值，不要存回 GitHub）。
--   3. select private.member_numbers_backfill();  依註冊時間替既有正式會員補號，之後新註冊自動配號。
--
-- 規則
-- - 編號 M000001 起，超過 999999 自動加長（M1000000）。只發給網站註冊的正式會員（customer_accounts）。
-- - 管理員（admin_profiles）、測試帳號（internal_accounts）、註冊前已登記的測試 Email 都不配號。
-- - 編號跟 user_id 綁定：改 Email 不影響；會員刪除後編號保留為「已作廢」，永不重用；不保證無跳號。
-- - 多人同時註冊：序號（sequence）保證不重複；同一人同時只會有一個有效號碼（部分唯一索引）。
-- - 補號順序：註冊時間（auth.users.created_at；沒有就用 customer_accounts.created_at）→ 同時間依 user_id（固定、可重現）。
-- - 只有 Jacky 本人（store_owner 且仍是管理員）能讀：表都在 private schema、收回 anon／authenticated 權限，
--   只經 private.owner_members 讀寫；另一位管理員、會員、訪客呼叫都會被資料庫拒絕（不是只靠前端隱藏）。
-- - 不改 admin_members、self_checkout、storefront 任何回傳內容；不改訂單與會員的關聯；與 8591 會員編號無關。
begin;

-- Jacky 本人（一列）。只能在 SQL Editor 寫入（沒有任何 RPC 可以改它）。
create table if not exists private.store_owner(
 singleton boolean primary key default true check(singleton),
 user_id uuid not null unique references auth.users(id),
 set_at timestamptz not null default now());
revoke all on table private.store_owner from public,anon,authenticated;
create or replace function private.is_store_owner() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and private.is_store_admin() and exists(select 1 from private.store_owner o where o.user_id=auth.uid())$$;
revoke all on function private.is_store_owner() from public,anon,authenticated;

-- 測試帳號：必須同時給完整 UID 與完整 Email（和 auth.users 目前的 Email 相符）才標記，不用「含 test」判斷。
create table if not exists private.internal_accounts(
 user_id uuid primary key references auth.users(id) on delete cascade,
 kind text not null default 'test' check(kind='test'),
 email_at_mark text not null check(length(email_at_mark) between 3 and 254),
 note text check(note is null or length(note)<=200),
 marked_by uuid,
 marked_at timestamptz not null default now());
revoke all on table private.internal_accounts from public,anon,authenticated;
-- 註冊前先登記的測試 Email（完整、小寫）：用這個 Email 註冊時不配號。
create table if not exists private.internal_account_emails(
 email text primary key check(email=lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+$'),
 note text check(note is null or length(note)<=200),
 added_by uuid,
 added_at timestamptz not null default now());
revoke all on table private.internal_account_emails from public,anon,authenticated;

-- 帳號分類：admin（admin_profiles）＞ test（internal_accounts 或已登記 Email）＞ customer。
create or replace function private.member_kind(p_user uuid) returns text language sql stable security definer set search_path='' as $$
 select case when exists(select 1 from public.admin_profiles a where a.user_id=p_user) then 'admin'
  when exists(select 1 from private.internal_accounts i where i.user_id=p_user)
   or exists(select 1 from auth.users u join private.internal_account_emails e on e.email=lower(btrim(u.email)) where u.id=p_user) then 'test'
  else 'customer' end$$;
revoke all on function private.member_kind(uuid) from public,anon,authenticated;

-- 會員編號
create sequence if not exists private.member_no_seq as bigint minvalue 1;
revoke all on sequence private.member_no_seq from public,anon,authenticated;
create table if not exists private.member_numbers(
 member_no bigint primary key check(member_no>0),
 user_id uuid references auth.users(id) on delete set null,
 assigned_at timestamptz not null default now(),
 retired_at timestamptz,
 retired_reason text check(retired_reason is null or retired_reason in('deleted','internal')),
 check((retired_at is null)=(retired_reason is null)));
-- 一個帳號同時只有一個有效號碼；作廢的號碼保留原本的 user_id 當紀錄（會員刪除時才變 null）。
create unique index if not exists member_numbers_active on private.member_numbers(user_id) where retired_at is null;
revoke all on table private.member_numbers from public,anon,authenticated;
create table if not exists private.member_number_state(
 singleton boolean primary key default true check(singleton),
 backfilled_at timestamptz,
 backfilled_count integer);
revoke all on table private.member_number_state from public,anon,authenticated;
insert into private.member_number_state(singleton) values(true) on conflict do nothing;

create or replace function private.member_code(p_no bigint) returns text language sql immutable set search_path='' as $$
 select case when p_no is null then null else 'M'||lpad(p_no::text,greatest(6,length(p_no::text)),'0') end$$;
revoke all on function private.member_code(bigint) from public,anon,authenticated;

-- 編號永久不變：不能改號、不能把號碼轉給別人、不能刪除。會員被刪除（user_id 變 null）時自動標「已作廢」。
create or replace function private.member_numbers_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'member numbers are permanent';end if;
 if new.member_no<>old.member_no then raise exception 'member number cannot change';end if;
 if new.user_id is not null and old.user_id is distinct from new.user_id then raise exception 'member number cannot move to another account';end if;
 if old.user_id is not null and new.user_id is null and new.retired_at is null then new.retired_at:=now();new.retired_reason:='deleted';end if;
 if old.retired_at is not null and new.retired_at is null then raise exception 'retired member number cannot be reused';end if;
 return new;
end$$;
revoke all on function private.member_numbers_guard() from public,anon,authenticated;
drop trigger if exists member_numbers_guard on private.member_numbers;
create trigger member_numbers_guard before update or delete on private.member_numbers for each row execute function private.member_numbers_guard();

-- 配號：已有有效號碼就回傳；不是正式會員回傳 null；補號完成前不配（避免新註冊插隊拿到比老會員小的號）。
create or replace function private.member_number_assign(p_user uuid) returns bigint language plpgsql security definer set search_path='' as $$
declare n bigint;
begin
 select member_no into n from private.member_numbers where user_id=p_user and retired_at is null;
 if found then return n;end if;
 if (select backfilled_at from private.member_number_state) is null then return null;end if;
 if not exists(select 1 from public.customer_accounts where user_id=p_user) or private.member_kind(p_user)<>'customer' then return null;end if;
 -- 以前因為標成測試而作廢的人：舊號留著作廢，給新號
 insert into private.member_numbers(member_no,user_id) values(nextval('private.member_no_seq'),p_user)
 on conflict(user_id) where retired_at is null do nothing returning member_no into n;
 if n is null then select member_no into n from private.member_numbers where user_id=p_user and retired_at is null;end if;
 return n;
end$$;
revoke all on function private.member_number_assign(uuid) from public,anon,authenticated;

-- 新會員註冊時自動配號。配號失敗不可以擋註冊（只留 warning，之後用 owner_members('assign_missing') 補）。
create or replace function private.member_number_on_signup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 begin perform private.member_number_assign(new.user_id);
 exception when others then raise warning 'member number not assigned for %: %',new.user_id,sqlerrm;end;
 return new;
end$$;
revoke all on function private.member_number_on_signup() from public,anon,authenticated;
drop trigger if exists member_number_on_signup on public.customer_accounts;
create trigger member_number_on_signup after insert on public.customer_accounts for each row execute function private.member_number_on_signup();

-- 第 3 步：依註冊時間替既有正式會員補號（只能跑一次；之後新註冊由 trigger 配號）。
create or replace function private.member_numbers_backfill() returns integer language plpgsql security definer set search_path='' as $$
declare done timestamptz;n integer;
begin
 select backfilled_at into done from private.member_number_state for update;
 if done is not null then raise exception 'member numbers already backfilled at %',done;end if;
 -- 補號期間擋住新註冊（新註冊會等這筆交易結束），確保順序固定。
 lock table public.customer_accounts in share row exclusive mode;
 with todo as (
  select a.user_id,row_number() over(order by coalesce(u.created_at,a.created_at),a.user_id) rn
  from public.customer_accounts a left join auth.users u on u.id=a.user_id
  where private.member_kind(a.user_id)='customer' and not exists(select 1 from private.member_numbers m where m.user_id=a.user_id and m.retired_at is null))
 insert into private.member_numbers(member_no,user_id)
 select (select coalesce(max(member_no),0) from private.member_numbers)+rn,user_id from todo order by rn;
 get diagnostics n=row_count;
 perform setval('private.member_no_seq',greatest((select coalesce(max(member_no),0) from private.member_numbers),1),exists(select 1 from private.member_numbers));
 update private.member_number_state set backfilled_at=now(),backfilled_count=n;
 return n;
end$$;
revoke all on function private.member_numbers_backfill() from public,anon,authenticated;

-- 標記／取消測試帳號（Jacky 本人用；SQL Editor 也可直接呼叫 private.mark_test_account）。
create or replace function private.mark_test_account(p_user uuid,p_email text,p_note text,p_actor uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare cur text;
begin
 select lower(btrim(email)) into cur from auth.users where id=p_user;
 if cur is null then raise no_data_found using message='Account not found';end if;
 if cur is distinct from lower(btrim(coalesce(p_email,''))) then raise check_violation using message='UID and email do not match';end if;
 if exists(select 1 from public.admin_profiles where user_id=p_user) then raise check_violation using message='Admins are already internal';end if;
 insert into private.internal_accounts(user_id,email_at_mark,note,marked_by) values(p_user,cur,nullif(btrim(coalesce(p_note,'')),''),p_actor)
 on conflict(user_id) do update set note=excluded.note;
 -- 已經有號碼的作廢（不重用）
 update private.member_numbers set retired_at=now(),retired_reason='internal' where user_id=p_user and retired_at is null;
 insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(p_actor,'customer_account',p_user::text,'member_marked_test','Owner marked account as test');
 return jsonb_build_object('user_id',p_user,'kind','test');
end$$;
revoke all on function private.mark_test_account(uuid,text,text,uuid) from public,anon,authenticated;

-- 只有 Jacky 本人能呼叫。回傳的內容不經過 admin_members，另一位管理員拿不到。
create or replace function private.owner_members(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;uid uuid;
begin
 if not private.is_store_owner() then raise insufficient_privilege;end if;
 if p_action='numbers' then
  -- 每位會員一列：編號、分類。前端用 user_id 合併到 admin_members 的清單。
  select coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'member_no',m.member_no,'code',private.member_code(m.member_no),'kind',private.member_kind(a.user_id)) order by m.member_no nulls last,a.created_at),'[]')
  into r from public.customer_accounts a left join private.member_numbers m on m.user_id=a.user_id and m.retired_at is null;
  return jsonb_build_object('rows',r,'backfilled_at',(select backfilled_at from private.member_number_state));
 end if;
 if p_action='internal' then
  return jsonb_build_object(
   'admins',(select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'email',x.email,'created_at',x.created_at,'is_owner',exists(select 1 from private.store_owner o where o.user_id=p.user_id)) order by x.created_at),'[]')
    from public.admin_profiles p left join auth.users x on x.id=p.user_id),
   'tests',(select coalesce(jsonb_agg(jsonb_build_object('user_id',i.user_id,'email',x.email,'email_at_mark',i.email_at_mark,'note',i.note,'marked_at',i.marked_at) order by i.marked_at),'[]')
    from private.internal_accounts i left join auth.users x on x.id=i.user_id),
   'test_emails',(select coalesce(jsonb_agg(jsonb_build_object('email',e.email,'note',e.note,'added_at',e.added_at) order by e.added_at),'[]') from private.internal_account_emails e),
   -- 內部帳號曾有的「已收款以上」自助訂單：不自動排除營收，列出來給 Jacky 逐筆確認。
   'paid_orders',(select coalesce(jsonb_agg(jsonb_build_object('order_id',o.id,'code',s.value->>'code','user_id',s.value->>'user_id','kind',private.member_kind((s.value->>'user_id')::uuid),'status',o.status,'created_at',o.created_at,
     'amount',greatest(0,o.public_subtotal_twd+coalesce(o.private_adjustments_twd,0)-coalesce(o.refund_amount_twd,0))) order by o.created_at desc),'[]')
    from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
    where s.value->>'user_id' ~ '^[0-9a-f-]{36}$' and private.member_kind((s.value->>'user_id')::uuid)<>'customer'
     and o.status in('paid_awaiting_purchase','ordered_from_supplier','arrived_for_check','completed')));
 end if;
 if p_action='mark_test' then
  return private.mark_test_account((p_payload->>'user_id')::uuid,p_payload->>'email',p_payload->>'note',auth.uid());
 end if;
 if p_action='unmark_test' then
  uid:=(p_payload->>'user_id')::uuid;
  delete from private.internal_accounts where user_id=uid;
  if not found then raise no_data_found using message='Not a test account';end if;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'customer_account',uid::text,'member_unmarked_test','Owner unmarked test account');
  return jsonb_build_object('user_id',uid,'kind',private.member_kind(uid),'member_no',private.member_number_assign(uid));
 end if;
 if p_action='add_test_email' then
  insert into private.internal_account_emails(email,note,added_by) values(lower(btrim(p_payload->>'email')),nullif(btrim(coalesce(p_payload->>'note','')),''),auth.uid()) on conflict(email) do nothing;
  return jsonb_build_object('ok',true);
 end if;
 if p_action='assign_missing' then
  -- 補發 trigger 失敗而漏掉的號碼（依註冊時間）。補號前不能用。
  if (select backfilled_at from private.member_number_state) is null then raise check_violation using message='Run member_numbers_backfill first';end if;
  select coalesce(jsonb_agg(private.member_number_assign(a.user_id) order by a.created_at,a.user_id),'[]') into r
  from public.customer_accounts a where not exists(select 1 from private.member_numbers m where m.user_id=a.user_id and m.retired_at is null) and private.member_kind(a.user_id)='customer';
  return jsonb_build_object('assigned',(select count(*) from jsonb_array_elements(r) x where x<>'null'::jsonb));
 end if;
 raise invalid_parameter_value using message='Unknown owner action';
end$$;
revoke all on function private.owner_members(text,jsonb) from public,anon;
grant execute on function private.owner_members(text,jsonb) to authenticated;
create or replace function public.owner_members(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.owner_members(p_action,p_payload);$$;
revoke all on function public.owner_members(text,jsonb) from public,anon;
grant execute on function public.owner_members(text,jsonb) to authenticated;

commit;

-- ════════ 第 2 步範本（Jacky 在 SQL Editor 填真實值後執行；不要存回 GitHub）════════
-- insert into private.store_owner(user_id) values('<<Jacky 的 UID>>');
-- select private.mark_test_account('<<測試帳號 1 的 UID>>','<<測試帳號 1 的完整 Email>>','測試帳號 1',null);
-- select private.mark_test_account('<<測試帳號 2 的 UID>>','<<測試帳號 2 的完整 Email>>','測試帳號 2',null);
-- 核對（只讀）：select user_id,private.member_kind(user_id) from public.customer_accounts where private.member_kind(user_id)<>'customer';
-- ════════ 第 3 步 ════════
-- select private.member_numbers_backfill();
