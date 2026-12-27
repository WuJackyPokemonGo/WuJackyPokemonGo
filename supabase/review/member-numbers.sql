-- 會員中心 P1：A／T／M 三軌永久編號、內部身分分類、Jacky 本人專用權限
-- （2026-12-17 第九階段改版草稿，取代原本只有 M 的設計；尚未在本機、測試或正式環境執行，需 Jacky 授權。回復：member-numbers-rollback.sql）
--
-- 這個 repo 是公開的：本檔不含任何真實 UID 或 Email。套用分三步，第 2 步由 Jacky 在 SQL Editor 自己填：
--   1. 執行本檔（建立物件；這時還不會配號）。
--   2. 登記 Jacky 本人與兩個測試帳號（檔尾「第 2 步範本」，把 <<...>> 換成真實值，不要存回 GitHub）。
--   3. select private.member_numbers_backfill();  依 A→T→M 補號，之後新帳號自動配號。
--
-- 編號制度（Jacky 第九階段批准）
-- - A＝管理員、T＝測試帳號、M＝正式會員。三種各自獨立流水號，都從 000001 開始，超過 999999 自動加長。
--   例：A000001 Jacky、A000002 第二位管理員、T000001 test、T000002 test2、M000001 第一位正式會員。
-- - 管理員與測試帳號不占 M 的流水號。補號與列表的預設順序：A → T → M。
-- - 編號跟 user_id 綁定：改 Email 不影響。號碼永久唯一、不重用；允許合理跳號。
-- - 同時註冊：每軌一個 sequence（nextval 不會重複）＋「同一帳號同時只有一個有效號碼」的唯一索引＋同一帳號配號時的 advisory lock。
-- - 只發給已註冊的帳號：管理員（admin 分類）、測試帳號與正式會員（網站註冊，customer_accounts）。
--   未註冊的歷史客戶不建立會員、不配號，保留原 CRM 身分。
--
-- 內部身分分類與實際管理權限分開
-- - 分類存在 private.member_identity（admin／test），沒有一列就是正式會員（customer）。
-- - 管理權限仍只看 public.admin_profiles（本檔不新增、不刪除、不修改任何管理員權限）。
-- - 新增管理員時（admin_profiles 新增一列）自動記為 admin 分類；移除或暫停管理員權限時，分類「不會」自動變成正式客戶。
--   要改分類只能由 Jacky 本人明確操作（owner_members 'set_kind'），並留紀錄。
-- - 測試帳號仍必須「完整 UID＋完整 Email」相符才標記，不用「含 test」或前綴判斷。
--
-- 換分類（誤分類、正式會員改內部帳號、內部帳號改正式會員）
-- - 舊號碼標成「已作廢（reclassified）」，保留原本的 user_id 當歷史紀錄；依新分類發新的一軌號碼。
--   例：M000005 被改成測試帳號 → M000005 作廢（不重用），另發 T000003；之後改回正式會員 → T000003 作廢，另發新的 M 號。
-- - 訂單、會員資料、聯絡紀錄都用 user_id 關聯，不用編號，所以換號不會斷掉歷史資料；owner_members 'numbers' 會一併回傳舊號。
--
-- 權限：只有 Jacky 本人（store_owner 且仍是管理員）能讀寫。操作紀錄寫在 private.owner_audit（不寫 public.audit_logs，避免經後台備份／匯出外流）。表都在 private schema、收回 anon／authenticated 權限，
--   只經 private.owner_members；另一位管理員、測試帳號、會員、訪客呼叫都會被資料庫拒絕（不是只靠前端隱藏）。
-- - 不改 admin_members、self_checkout、storefront 任何回傳內容；不改訂單與會員的關聯；與 8591 會員編號無關。
begin;
-- 會鎖到會員相關資料表。等不到鎖就整份退回，不讓會員註冊、改資料一起等；請在人少的時候執行，逾時就稍後再試。
set local lock_timeout='5s';

-- Jacky 本人（一列）。只能在 SQL Editor 寫入（沒有任何 RPC 可以改它）。
create table if not exists private.store_owner(
 singleton boolean primary key default true check(singleton),
 user_id uuid not null unique references auth.users(id),
 set_at timestamptz not null default now());
revoke all on table private.store_owner from public,anon,authenticated;
create or replace function private.is_store_owner() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and private.is_store_admin() and exists(select 1 from private.store_owner o where o.user_id=auth.uid())$$;
revoke all on function private.is_store_owner() from public,anon,authenticated;

-- 內部身分分類：admin／test。沒有一列＝正式會員。與 admin_profiles（實際權限）分開存。
create table if not exists private.member_identity(
 user_id uuid primary key references auth.users(id) on delete cascade,
 kind text not null check(kind in('admin','test')),
 email_at_mark text check(email_at_mark is null or length(email_at_mark) between 3 and 254),  -- 標測試帳號時核對過的完整 Email
 note text check(note is null or length(note)<=200),
 set_by uuid,
 set_at timestamptz not null default now(),
 check(kind<>'test' or email_at_mark is not null));
revoke all on table private.member_identity from public,anon,authenticated;
-- 註冊前先登記的測試 Email（完整、小寫）：用這個 Email 註冊時直接記為測試帳號、配 T 號。
create table if not exists private.internal_account_emails(
 email text primary key check(email=lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+$'),
 note text check(note is null or length(note)<=200),
 added_by uuid,
 added_at timestamptz not null default now());
revoke all on table private.internal_account_emails from public,anon,authenticated;

-- 分類：先看明確記錄（member_identity）；補號前還沒記錄的管理員，以 admin_profiles 暫判為 admin；
-- 已登記的測試 Email 判為 test；其他都是正式會員。補號後每位管理員都會有明確記錄，之後移除權限也不會變成正式會員。
create or replace function private.member_kind(p_user uuid) returns text language sql stable security definer set search_path='' as $$
 select coalesce((select i.kind from private.member_identity i where i.user_id=p_user),
  case when exists(select 1 from public.admin_profiles a where a.user_id=p_user) then 'admin'
   when exists(select 1 from auth.users u join private.internal_account_emails e on e.email=lower(btrim(u.email)) where u.id=p_user) then 'test'
   else 'customer' end)$$;
revoke all on function private.member_kind(uuid) from public,anon,authenticated;
create or replace function private.member_prefix(p_kind text) returns text language sql immutable set search_path='' as $$
 select case p_kind when 'admin' then 'A' when 'test' then 'T' when 'customer' then 'M' end$$;
revoke all on function private.member_prefix(text) from public,anon,authenticated;

-- Jacky 本人專用的操作紀錄（分類變更、標記測試、聯絡管道）。不寫進 public.audit_logs：
-- audit_logs 兩位管理員都讀得到，也會進後台「備份／匯出」，等於把只有 Jacky 能看的資料洩漏給另一位管理員。
create table if not exists private.owner_audit(
 id bigint generated always as identity primary key,
 at timestamptz not null default now(),
 actor uuid,
 user_id uuid,          -- 不設外鍵：帳號刪除後紀錄仍保留
 action text not null check(length(action) between 3 and 60),
 reason text check(reason is null or length(reason)<=500),
 before_data jsonb,
 after_data jsonb);
create index if not exists owner_audit_user on private.owner_audit(user_id,at desc);
revoke all on table private.owner_audit from public,anon,authenticated;

-- 三軌流水號
create sequence if not exists private.member_no_seq_a as bigint minvalue 1;
create sequence if not exists private.member_no_seq_t as bigint minvalue 1;
create sequence if not exists private.member_no_seq_m as bigint minvalue 1;
revoke all on sequence private.member_no_seq_a,private.member_no_seq_t,private.member_no_seq_m from public,anon,authenticated;
create table if not exists private.member_numbers(
 prefix text not null check(prefix in('A','T','M')),
 member_no bigint not null check(member_no>0),
 user_id uuid references auth.users(id) on delete set null,
 assigned_at timestamptz not null default now(),
 retired_at timestamptz,
 retired_reason text check(retired_reason is null or retired_reason in('deleted','reclassified')),
 primary key(prefix,member_no),
 check((retired_at is null)=(retired_reason is null)));
-- 一個帳號同時只有一個有效號碼；作廢的號碼保留原本的 user_id 當紀錄（帳號刪除時才變 null）。
create unique index if not exists member_numbers_active on private.member_numbers(user_id) where retired_at is null;
create index if not exists member_numbers_user on private.member_numbers(user_id);
revoke all on table private.member_numbers from public,anon,authenticated;
create table if not exists private.member_number_state(
 singleton boolean primary key default true check(singleton),
 backfilled_at timestamptz,
 backfilled_count jsonb);
revoke all on table private.member_number_state from public,anon,authenticated;
insert into private.member_number_state(singleton) values(true) on conflict do nothing;

create or replace function private.member_code(p_prefix text,p_no bigint) returns text language sql immutable set search_path='' as $$
 select case when p_prefix is null or p_no is null then null else p_prefix||lpad(p_no::text,greatest(6,length(p_no::text)),'0') end$$;
revoke all on function private.member_code(text,bigint) from public,anon,authenticated;

-- 編號永久不變：不能改號、不能改軌、不能把號碼轉給別人、不能刪除、作廢後不能恢復。
-- 帳號被刪除（user_id 變 null）時自動標「已作廢（deleted）」。
create or replace function private.member_numbers_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'member numbers are permanent';end if;
 if new.member_no<>old.member_no or new.prefix<>old.prefix then raise exception 'member number cannot change';end if;
 if new.user_id is not null and old.user_id is distinct from new.user_id then raise exception 'member number cannot move to another account';end if;
 if old.user_id is not null and new.user_id is null and new.retired_at is null then new.retired_at:=now();new.retired_reason:='deleted';end if;
 if old.retired_at is not null and new.retired_at is null then raise exception 'retired member number cannot be reused';end if;
 return new;
end$$;
revoke all on function private.member_numbers_guard() from public,anon,authenticated;
drop trigger if exists member_numbers_guard on private.member_numbers;
create trigger member_numbers_guard before update or delete on private.member_numbers for each row execute function private.member_numbers_guard();

-- 這個帳號該不該有號碼：管理員分類一定有；測試帳號與正式會員要是網站註冊的帳號（customer_accounts）。
create or replace function private.member_number_eligible(p_user uuid,p_kind text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u where u.id=p_user)
  and (p_kind='admin' or exists(select 1 from public.customer_accounts a where a.user_id=p_user))$$;
revoke all on function private.member_number_eligible(uuid,text) from public,anon,authenticated;

-- 配號／換軌：已有同一軌的有效號碼就回傳；分類變了就把舊號作廢、發新軌號碼。補號完成前不配（避免插隊）。
-- 用 advisory lock 鎖同一個帳號，兩個連線同時替同一人配號也只會發一個。
create or replace function private.member_number_assign(p_user uuid) returns text language plpgsql security definer set search_path='' as $$
declare k text;px text;cur record;has_cur boolean;n bigint;
begin
 if p_user is null or (select backfilled_at from private.member_number_state) is null then return null;end if;
 perform pg_advisory_xact_lock(hashtextextended('member_number:'||p_user::text,0));
 k:=private.member_kind(p_user);px:=private.member_prefix(k);
 select prefix,member_no into cur from private.member_numbers where user_id=p_user and retired_at is null;
 has_cur:=found;
 if has_cur and cur.prefix=px then return private.member_code(cur.prefix,cur.member_no);end if;
 if not private.member_number_eligible(p_user,k) then return null;end if;
 if has_cur then update private.member_numbers set retired_at=now(),retired_reason='reclassified' where user_id=p_user and retired_at is null;end if;
 n:=nextval(case px when 'A' then 'private.member_no_seq_a' when 'T' then 'private.member_no_seq_t' else 'private.member_no_seq_m' end::regclass);
 insert into private.member_numbers(prefix,member_no,user_id) values(px,n,p_user);
 return private.member_code(px,n);
end$$;
revoke all on function private.member_number_assign(uuid) from public,anon,authenticated;

-- 新會員註冊時自動配號。配號失敗不可以擋註冊（只留 warning，之後用 owner_members('assign_missing') 補）。
create or replace function private.member_number_on_signup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 begin
  -- 用已登記的測試 Email 註冊：記為測試帳號
  insert into private.member_identity(user_id,kind,email_at_mark,note)
  select new.user_id,'test',e.email,e.note from auth.users u join private.internal_account_emails e on e.email=lower(btrim(u.email))
  where u.id=new.user_id on conflict(user_id) do nothing;
  perform private.member_number_assign(new.user_id);
 exception when others then raise warning 'member number not assigned for %: %',new.user_id,sqlerrm;end;
 return new;
end$$;
revoke all on function private.member_number_on_signup() from public,anon,authenticated;
drop trigger if exists member_number_on_signup on public.customer_accounts;
create trigger member_number_on_signup after insert on public.customer_accounts for each row execute function private.member_number_on_signup();

-- 新增管理員時記為 admin 分類並配 A 號（只記分類，不碰權限）。移除管理員權限不做任何事。
-- 已經明確分類過的帳號（例如之前是測試帳號）不覆蓋，由 Jacky 決定。失敗不可以擋住新增管理員。
create or replace function private.member_identity_on_admin() returns trigger language plpgsql security definer set search_path='' as $$
begin
 begin
  insert into private.member_identity(user_id,kind,note) values(new.user_id,'admin','新增管理員時自動記錄') on conflict(user_id) do nothing;
  perform private.member_number_assign(new.user_id);
 exception when others then raise warning 'admin identity not recorded for %: %',new.user_id,sqlerrm;end;
 return new;
end$$;
revoke all on function private.member_identity_on_admin() from public,anon,authenticated;
drop trigger if exists member_identity_on_admin on public.admin_profiles;
create trigger member_identity_on_admin after insert on public.admin_profiles for each row execute function private.member_identity_on_admin();

-- 第 3 步：補號（只能跑一次）。先把現有管理員記為 admin 分類，再依 A → T → M 各自從 1 起配號：
--   同一軌內 Jacky 本人排第一（A000001）→ 依註冊時間（auth.users.created_at；沒有就用 customer_accounts.created_at）→ 同時間依 user_id（固定、可重現）。
create or replace function private.member_numbers_backfill() returns jsonb language plpgsql security definer set search_path='' as $$
declare done timestamptz;cnt jsonb:='{}'::jsonb;px text;n integer;
begin
 select backfilled_at into done from private.member_number_state for update;
 if done is not null then raise exception 'member numbers already backfilled at %',done;end if;
 -- 補號期間擋住新註冊與新增管理員（會等這筆交易結束），確保順序固定。
 lock table public.customer_accounts in share row exclusive mode;
 lock table public.admin_profiles in share row exclusive mode;
 insert into private.member_identity(user_id,kind,note) select p.user_id,'admin','補號時記錄的管理員' from public.admin_profiles p
  where exists(select 1 from auth.users u where u.id=p.user_id) on conflict(user_id) do nothing;
 for px in select unnest(array['A','T','M']) loop
  with pool as (
   select u.id user_id,coalesce(u.created_at,a.created_at) joined from auth.users u left join public.customer_accounts a on a.user_id=u.id
   where private.member_prefix(private.member_kind(u.id))=px and private.member_number_eligible(u.id,private.member_kind(u.id))
    and not exists(select 1 from private.member_numbers m where m.user_id=u.id and m.retired_at is null)),
  todo as (select user_id,row_number() over(order by exists(select 1 from private.store_owner o where o.user_id=pool.user_id) desc,joined,user_id) rn from pool)
  insert into private.member_numbers(prefix,member_no,user_id)
  select px,(select coalesce(max(member_no),0) from private.member_numbers where prefix=px)+rn,user_id from todo order by rn;
  get diagnostics n=row_count;cnt:=cnt||jsonb_build_object(px,n);
  perform setval(case px when 'A' then 'private.member_no_seq_a' when 'T' then 'private.member_no_seq_t' else 'private.member_no_seq_m' end::regclass,
   greatest((select coalesce(max(member_no),0) from private.member_numbers where prefix=px),1),exists(select 1 from private.member_numbers where prefix=px));
 end loop;
 update private.member_number_state set backfilled_at=now(),backfilled_count=cnt;
 return cnt;
end$$;
revoke all on function private.member_numbers_backfill() from public,anon,authenticated;

-- 標記測試帳號：完整 UID＋完整 Email 相符才標（SQL Editor 也可直接呼叫）。已有號碼會換成 T 號（舊號作廢）。
create or replace function private.mark_test_account(p_user uuid,p_email text,p_note text,p_actor uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare cur text;
begin
 select lower(btrim(email)) into cur from auth.users where id=p_user;
 if cur is null then raise no_data_found using message='Account not found';end if;
 if cur is distinct from lower(btrim(coalesce(p_email,''))) then raise check_violation using message='UID and email do not match';end if;
 if exists(select 1 from public.admin_profiles where user_id=p_user) then raise check_violation using message='Account still has admin permission; classify it with set_kind instead';end if;
 insert into private.member_identity(user_id,kind,email_at_mark,note,set_by) values(p_user,'test',cur,nullif(btrim(coalesce(p_note,'')),''),p_actor)
 on conflict(user_id) do update set kind='test',email_at_mark=excluded.email_at_mark,note=excluded.note,set_by=excluded.set_by,set_at=now();
 insert into private.owner_audit(actor,user_id,action,reason) values(p_actor,p_user,'member_marked_test','Owner marked account as test');
 return jsonb_build_object('user_id',p_user,'kind','test','code',private.member_number_assign(p_user));
end$$;
revoke all on function private.mark_test_account(uuid,text,text,uuid) from public,anon,authenticated;

-- 改分類（誤分類修正）：admin／customer。只改分類，不碰 admin_profiles 權限。改成 test 請用 mark_test_account（要核對 Email）。
create or replace function private.set_member_kind(p_user uuid,p_kind text,p_reason text,p_actor uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_kind is null or p_kind not in('admin','customer') then raise invalid_parameter_value using message='Use admin or customer; mark tests with mark_test';end if;
 if length(btrim(coalesce(p_reason,''))) not between 2 and 200 then raise check_violation using message='A reason is required';end if;
 if not exists(select 1 from auth.users where id=p_user) then raise no_data_found using message='Account not found';end if;
 if exists(select 1 from private.store_owner where user_id=p_user) and p_kind<>'admin' then raise check_violation using message='The owner stays admin';end if;
 -- 還有管理權限的帳號改成客戶，分類會被 admin_profiles 判回 admin（等於沒改）：先由 Jacky 決定是否移除權限（本檔不碰權限）
 if p_kind='customer' and exists(select 1 from public.admin_profiles where user_id=p_user) then raise check_violation using message='Account still has admin permission';end if;
 if p_kind='admin' then
  insert into private.member_identity(user_id,kind,note,set_by) values(p_user,'admin',btrim(p_reason),p_actor)
  on conflict(user_id) do update set kind='admin',email_at_mark=null,note=excluded.note,set_by=excluded.set_by,set_at=now();
 else
  delete from private.member_identity where user_id=p_user;
  -- 已登記的測試 Email 仍會讓 member_kind 判成 test：改成正式會員時一併移除那筆登記
  delete from private.internal_account_emails e using auth.users u where u.id=p_user and e.email=lower(btrim(u.email));
 end if;
 insert into private.owner_audit(actor,user_id,action,reason) values(p_actor,p_user,'member_kind_set',left('set to '||p_kind||': '||btrim(p_reason),500));
 return jsonb_build_object('user_id',p_user,'kind',private.member_kind(p_user),'code',private.member_number_assign(p_user));
end$$;
revoke all on function private.set_member_kind(uuid,text,text,uuid) from public,anon,authenticated;

-- 只有 Jacky 本人能呼叫。回傳的內容不經過 admin_members，另一位管理員拿不到。
create or replace function private.owner_members(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;uid uuid;
begin
 if not private.is_store_owner() then raise insufficient_privilege;end if;
 if p_action='numbers' then
  -- 每個帳號一列（網站會員＋有分類的內部帳號）：有效編號、分類、舊號（已作廢）。前端用 user_id 合併到 admin_members 的清單。
  select coalesce(jsonb_agg(jsonb_build_object('user_id',x.user_id,'prefix',m.prefix,'member_no',m.member_no,'code',private.member_code(m.prefix,m.member_no),'kind',private.member_kind(x.user_id),
    'is_admin',exists(select 1 from public.admin_profiles p where p.user_id=x.user_id),
    'former',(select coalesce(jsonb_agg(private.member_code(o.prefix,o.member_no) order by o.assigned_at),'[]') from private.member_numbers o where o.user_id=x.user_id and o.retired_at is not null))
   order by case m.prefix when 'A' then 1 when 'T' then 2 when 'M' then 3 else 4 end,m.member_no nulls last,x.user_id),'[]')
  into r from (select user_id from public.customer_accounts union select user_id from private.member_identity) x
  left join private.member_numbers m on m.user_id=x.user_id and m.retired_at is null;
  return jsonb_build_object('rows',r,'backfilled_at',(select backfilled_at from private.member_number_state));
 end if;
 if p_action='internal' then
  return jsonb_build_object(
   -- 分類是管理員的帳號；has_permission＝目前是否真的有管理權限（兩者分開）
   'admins',(select coalesce(jsonb_agg(jsonb_build_object('user_id',i.user_id,'email',x.email,'code',private.member_code(m.prefix,m.member_no),'has_permission',exists(select 1 from public.admin_profiles p where p.user_id=i.user_id),
     'is_owner',exists(select 1 from private.store_owner o where o.user_id=i.user_id)) order by m.member_no nulls last,x.created_at),'[]')
    from (select user_id from private.member_identity where kind='admin' union select user_id from public.admin_profiles) i left join auth.users x on x.id=i.user_id
    left join private.member_numbers m on m.user_id=i.user_id and m.retired_at is null),
   'tests',(select coalesce(jsonb_agg(jsonb_build_object('user_id',i.user_id,'email',x.email,'email_at_mark',i.email_at_mark,'note',i.note,'marked_at',i.set_at,'code',private.member_code(m.prefix,m.member_no)) order by m.member_no nulls last,i.set_at),'[]')
    from private.member_identity i left join auth.users x on x.id=i.user_id left join private.member_numbers m on m.user_id=i.user_id and m.retired_at is null where i.kind='test'),
   'test_emails',(select coalesce(jsonb_agg(jsonb_build_object('email',e.email,'note',e.note,'added_at',e.added_at) order by e.added_at),'[]') from private.internal_account_emails e),
   -- 內部帳號曾有的「已收款以上」自助訂單：M4 決策＝真實交易計入、模擬及測試交易排除；系統不自動判斷，列出來給 Jacky 逐筆確認，不刪任何訂單。
   'paid_orders',(select coalesce(jsonb_agg(jsonb_build_object('order_id',o.id,'code',o.public_code,'user_id',s.value->>'user_id','kind',private.member_kind((s.value->>'user_id')::uuid),'status',o.status,'created_at',o.created_at,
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
  if private.member_kind(uid)<>'test' then raise no_data_found using message='Not a test account';end if;
  return private.set_member_kind(uid,'customer',coalesce(nullif(btrim(p_payload->>'reason'),''),'改回正式客戶'),auth.uid());
 end if;
 if p_action='set_kind' then
  return private.set_member_kind((p_payload->>'user_id')::uuid,p_payload->>'kind',p_payload->>'reason',auth.uid());
 end if;
 if p_action='add_test_email' then
  insert into private.internal_account_emails(email,note,added_by) values(lower(btrim(p_payload->>'email')),nullif(btrim(coalesce(p_payload->>'note','')),''),auth.uid()) on conflict(email) do nothing;
  return jsonb_build_object('ok',true);
 end if;
 if p_action='assign_missing' then
  -- 補發 trigger 失敗而漏掉的號碼（依 A→T→M、再依註冊時間）。補號前不能用。
  if (select backfilled_at from private.member_number_state) is null then raise check_violation using message='Run member_numbers_backfill first';end if;
  select coalesce(jsonb_agg(c),'[]') into r from (
   select private.member_number_assign(x.user_id) c from (select user_id from public.customer_accounts union select user_id from private.member_identity) x
   left join auth.users u on u.id=x.user_id
   where not exists(select 1 from private.member_numbers m where m.user_id=x.user_id and m.retired_at is null)
   order by case private.member_kind(x.user_id) when 'admin' then 1 when 'test' then 2 else 3 end,u.created_at,x.user_id) t;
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
-- select private.mark_test_account('<<test 帳號的 UID>>','<<test 帳號的完整 Email>>','測試帳號 test',null);
-- select private.mark_test_account('<<test2 帳號的 UID>>','<<test2 帳號的完整 Email>>','測試帳號 test2',null);
-- 核對（只讀）：select u.id,private.member_kind(u.id) from auth.users u where private.member_kind(u.id)<>'customer';
-- ════════ 第 3 步 ════════
-- select private.member_numbers_backfill();   -- 回傳 {"A":2,"T":2,"M":…}
