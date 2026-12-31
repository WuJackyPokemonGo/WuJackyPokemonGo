-- REVIEW ONLY. No production changes have been applied.
-- Apply once, in a transaction, after owner review. Existing orders/app_settings
-- carry the new data, so existing full backups and restore retain it.
begin;
insert into public.app_settings(key,value) values('self_checkout',jsonb_build_object(
 'enabled',false,
 -- Taiwan payment methods. Details are filled in by the owner in the admin; never in this file.
 'payment_methods',jsonb_build_object(
  'bank',jsonb_build_object('bank_name','','bank_code','','bank_account','','account_name',''),
  'cardless',jsonb_build_object('bank_name','','bank_code','','bank_account','','account_name',''),
  -- A second cardless-deposit bank, shown as its own button so the owner knows which account to check.
  'cardless2',jsonb_build_object('bank_name','','bank_code','','bank_account','','account_name',''),
  -- 8591: no account details; the owner opens a private listing on 8591 for each order.
  -- 8591 fee (paid by the buyer): fee_percent of the listing price, at least min_fee NT$.
  'p8591',jsonb_build_object('enabled',false,'fee_percent',6,'min_fee',6),
  -- LINE Pay is collected by a friend. Editable in the admin; these are the owner's starting values.
  'linepay',jsonb_build_object('linepay_id','pkft4567','linepay_name','威')),
 'hold_minutes',60,'report_grace_minutes',60,'report_hold_hours',24,'max_units',20,'max_unpaid_per_buyer',1,
 'allow_guest_checkout',false,'allow_buyer_cancel_unpaid',false,'discord_notify',false,
 'terms_version','2026-12-01',
 'terms_zh','1. 預計交貨時間：1–2 天，實際依供應狀況，急單請先詢問。
2. 未超過交貨時間不得取消，下單前請先確認。
3. 交貨後有問題請聯繫我們，我們會盡快確認處理。
4. 轉帳、無卡存款、LINE Pay：下單後 1 小時內付清（以實際入帳時間為準），2 小時內回報付款；滿 2 小時仍未回報，訂單會自動取消並釋出庫存，已回報的訂單保留到人工核對完成（8591 訂單依專屬賣場規則：開立後保留 24 小時）。
5. 已回報的訂單會保留到本店確認收款或取消訂單。
6. 每單最多 20 件。
7. 自助下單僅限台灣付款方式，其他地區請先聯繫。',
 'terms_en','1. Estimated delivery: 1–2 days, depending on supply. For urgent orders, please ask us first.
2. Orders cannot be cancelled until the estimated delivery time has passed. Please double-check your order before placing it.
3. If anything is wrong after delivery, contact us and we will check and resolve it as soon as possible.
4. Bank transfer, cardless deposit and LINE Pay: pay in full within 1 hour of ordering (the time the money arrives counts) and report the payment within 2 hours. Orders not reported within 2 hours are cancelled automatically and the stock is released; reported orders are held until we check them (8591 orders follow the dedicated-listing rule: held for 24 hours after the listing is opened).
5. Reported orders stay held until we confirm payment or cancel the order.
6. Up to 20 items per order.
7. Self-service checkout accepts Taiwan payment methods only. If you are paying from outside Taiwan, please contact us first.',
 'turnstile_site_key','')) on conflict(key) do nothing;

-- Public order code WJ-MMDD-XXXX (Taiwan date + 4 random characters without 0/O/1/I).
-- Random, so it reveals nothing about order volume. Internal UUID and order_number stay.
alter table public.orders add column if not exists public_code text;
create unique index if not exists orders_public_code_key on public.orders(upper(public_code));
create function private.checkout_new_code() returns text language plpgsql volatile set search_path='' as $$
declare alphabet constant text:='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';b bytea:=uuid_send(gen_random_uuid());code text:='';
begin
 -- Bytes 0-3 of a v4 UUID are fully random; 256 is a multiple of 32, so the mapping is unbiased.
 for i in 0..3 loop code:=code||substr(alphabet,(get_byte(b,i)&31)+1,1);end loop;
 return 'WJ-'||to_char(now() at time zone 'Asia/Taipei','MMDD')||'-'||code;
end $$;
revoke all on function private.checkout_new_code() from public,anon,authenticated;

-- Rate-limit counters live outside app_settings so they never reach backups or exports.
create table if not exists private.checkout_rate(bucket text primary key,count integer not null,updated_at timestamptz not null default now());
revoke all on table private.checkout_rate from public,anon,authenticated;

-- 8591 listing price, as the official 8591 fee calculator gives it (Jacky checked it there):
-- P = max(S + min_fee, floor(S / (1 - r))); fee = P - S. No rounding and no search for a
-- smallest P. Integer arithmetic in basis points (6% = 600), identical on the page and here.
create function private.checkout_8591_amounts(p_subtotal bigint,p_fee_percent numeric,p_min_fee bigint) returns jsonb language plpgsql immutable set search_path='' as $$
declare bp bigint:=round(p_fee_percent*100);p bigint;
begin
 if p_subtotal<1 or bp<0 or bp>=3000 or p_min_fee<0 then raise invalid_parameter_value using message='Invalid 8591 fee';end if;
 p:=greatest(p_subtotal+p_min_fee,(p_subtotal*10000)/(10000-bp));
 return jsonb_build_object('fee_percent',p_fee_percent,'min_fee',p_min_fee,'subtotal',p_subtotal,'fee',p-p_subtotal,'payable',p);
end $$;
revoke all on function private.checkout_8591_amounts(bigint,numeric,bigint) from public,anon,authenticated;

-- 海外幣種（Jacky 12/07）：後台開啟 payment_methods.overseas.enabled 後可直接送單，流程比照 8591（見 supabase/review/overseas-orders.sql）。
create function private.checkout_overseas_methods() returns text[] language sql immutable set search_path='' as $$
 select array['alipay_hk','payme','fps','alipay_cn','wechat','tng','paypal','wise','binance']::text[];
$$;
revoke all on function private.checkout_overseas_methods() from public,anon,authenticated;
create function private.checkout_is_overseas(p_method text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(p_method=any(private.checkout_overseas_methods()),false);
$$;
revoke all on function private.checkout_is_overseas(text) from public,anon,authenticated;
-- Which Taiwan payment methods have complete details. Others are listed but never self-service.
-- 戶名 is optional for bank (2026-12-03) and for both cardless banks (2026-12-08, Jacky).
create function private.checkout_methods(p_cfg jsonb) returns text[] language sql immutable set search_path='' as $$
 select array_remove(array[
  case when length(btrim(coalesce(p_cfg#>>'{payment_methods,bank,bank_name}',''))) between 1 and 100 and coalesce(p_cfg#>>'{payment_methods,bank,bank_code}','')~'^[0-9]{3}$' and coalesce(p_cfg#>>'{payment_methods,bank,bank_account}','')~'^[0-9]{5,20}$' and length(btrim(coalesce(p_cfg#>>'{payment_methods,bank,account_name}','')))<=100 then 'bank' end,
  case when length(btrim(coalesce(p_cfg#>>'{payment_methods,cardless,bank_name}',''))) between 1 and 100 and coalesce(p_cfg#>>'{payment_methods,cardless,bank_code}','')~'^[0-9]{3}$' and coalesce(p_cfg#>>'{payment_methods,cardless,bank_account}','')~'^[0-9]{5,20}$' and length(btrim(coalesce(p_cfg#>>'{payment_methods,cardless,account_name}','')))<=100 then 'cardless' end,
  case when length(btrim(coalesce(p_cfg#>>'{payment_methods,cardless2,bank_name}',''))) between 1 and 100 and coalesce(p_cfg#>>'{payment_methods,cardless2,bank_code}','')~'^[0-9]{3}$' and coalesce(p_cfg#>>'{payment_methods,cardless2,bank_account}','')~'^[0-9]{5,20}$' and length(btrim(coalesce(p_cfg#>>'{payment_methods,cardless2,account_name}','')))<=100 then 'cardless2' end,
  case when coalesce(p_cfg#>>'{payment_methods,p8591,enabled}','')='true' then 'p8591' end,
  case when coalesce(p_cfg#>>'{payment_methods,linepay,linepay_id}','')~'^[A-Za-z0-9._-]{1,50}$' and length(btrim(coalesce(p_cfg#>>'{payment_methods,linepay,linepay_name}',''))) between 1 and 50 then 'linepay' end
 ],null)||case when coalesce(p_cfg#>>'{payment_methods,overseas,enabled}','')='true' then private.checkout_overseas_methods() else '{}'::text[] end;
$$;
revoke all on function private.checkout_methods(jsonb) from public,anon,authenticated;
create index if not exists checkout_metadata_prefix on public.app_settings(key text_pattern_ops);


-- ===================== Members (batch 2) =====================
-- Supabase Auth keeps the password hash; nothing here ever stores or returns a password.
create table if not exists public.customer_accounts(
 user_id uuid primary key references auth.users(id) on delete cascade,
 line_id text check(length(btrim(line_id)) between 1 and 100),
 line_name text not null check(length(btrim(line_name)) between 1 and 100),
 email text not null check(length(email) between 6 and 254),
 fb_name text check(fb_name is null or length(fb_name)<=100),
 -- Set by the owner's temporary-password reset; only the server can clear it.
 must_change_password boolean not null default false,
 -- 停權（member-suspend.sql）：Edge Function 記錄並封鎖登入；self_checkout 也會擋。
 suspended_at timestamptz,
 suspended_reason text check(suspended_reason is null or length(suspended_reason)<=200),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now());
alter table public.customer_accounts enable row level security;
-- Supabase grants new public tables to anon/authenticated by default: take that back and
-- allow members to read their own row and edit only the three contact fields.
revoke all on table public.customer_accounts from public,anon,authenticated;
grant select on table public.customer_accounts to authenticated;
grant update(line_id,line_name,fb_name) on table public.customer_accounts to authenticated;
drop policy if exists customer_accounts_own_read on public.customer_accounts;
create policy customer_accounts_own_read on public.customer_accounts for select to authenticated using (user_id=auth.uid() or private.is_store_admin());
drop policy if exists customer_accounts_own_update on public.customer_accounts;
create policy customer_accounts_own_update on public.customer_accounts for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
create function private.customer_accounts_touch() returns trigger language plpgsql set search_path='' as $$begin new.updated_at:=now();return new;end$$;
create trigger customer_accounts_touch before update on public.customer_accounts for each row execute function private.customer_accounts_touch();
-- 後台備註名／備註（member-admin-edit.sql，Jacky 12/11）：客人看不到（private schema，只經 admin_members 讀寫）。
create table if not exists private.member_admin_notes(
 user_id uuid primary key references public.customer_accounts(user_id) on delete cascade,
 nickname text check(nickname is null or length(btrim(nickname)) between 1 and 50),
 note text check(note is null or length(note)<=500),
 updated_at timestamptz not null default now());
revoke all on table private.member_admin_notes from public,anon,authenticated;
-- 客人自己改資料的提醒（member-profile-changes.sql，Jacky 12/11）：客人在會員中心改 LINE 名稱／LINE ID／FB 時記一筆，
-- 後台名單顯示「改名／改資料」標籤，Jacky 按「知道了」（member_admin_notes.changes_seen_at）才消失；紀錄永久保留。客人讀不到。
create table if not exists private.member_profile_changes(
 id bigint generated always as identity primary key,
 user_id uuid not null references public.customer_accounts(user_id) on delete cascade,
 changed_at timestamptz not null default now(),
 before_data jsonb not null,
 after_data jsonb not null);
create index if not exists member_profile_changes_user on private.member_profile_changes(user_id,changed_at);
revoke all on table private.member_profile_changes from public,anon,authenticated;
alter table private.member_admin_notes add column if not exists changes_seen_at timestamptz;
-- 只記客人本人改的（後台改的已記在 audit_logs member_admin_edit）。
create or replace function private.member_profile_track() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is distinct from new.user_id then return new;end if;
 if (old.line_name,old.line_id,old.fb_name) is not distinct from (new.line_name,new.line_id,new.fb_name) then return new;end if;
 insert into private.member_profile_changes(user_id,before_data,after_data) values(new.user_id,
  jsonb_build_object('line_name',old.line_name,'line_id',old.line_id,'fb_name',old.fb_name),
  jsonb_build_object('line_name',new.line_name,'line_id',new.line_id,'fb_name',new.fb_name));
 return new;
end $$;
revoke all on function private.member_profile_track() from public,anon,authenticated;
drop trigger if exists member_profile_track on public.customer_accounts;
create trigger member_profile_track after update of line_name,line_id,fb_name on public.customer_accounts for each row execute function private.member_profile_track();

-- The store signup form marks its users with wj_member=true; other accounts (for example an
-- admin created in the dashboard) are left alone. Missing member fields abort the signup.
create function private.create_customer_account() returns trigger language plpgsql security definer set search_path='' as $$
declare m jsonb:=coalesce(new.raw_user_meta_data,'{}');
begin
 if coalesce(m->>'wj_member','')<>'true' then return new;end if;
 if length(btrim(coalesce(m->>'line_id','')))>100 or length(btrim(coalesce(m->>'line_name',''))) not between 1 and 100
  or length(btrim(coalesce(m->>'fb_name','')))>100 or coalesce(new.email,'')='' then
  raise check_violation using message='LINE name and email are required';end if;
 insert into public.customer_accounts(user_id,line_id,line_name,email,fb_name)
 values(new.id,nullif(btrim(coalesce(m->>'line_id','')),''),btrim(m->>'line_name'),lower(btrim(new.email)),nullif(btrim(coalesce(m->>'fb_name','')),''));
 return new;
end $$;
revoke all on function private.create_customer_account() from public,anon,authenticated;
create trigger create_customer_account after insert on auth.users for each row execute function private.create_customer_account();

-- Owner tools behind the admin check. Temporary passwords are set by the members Edge Function
-- (Auth admin API); the database only records that a change is required, never the password.
create function private.admin_members(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid;r jsonb;
begin
 if auth.uid() is null or not private.is_store_admin() then raise insufficient_privilege;end if;
 if p_action='list' then
  select coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'line_id',a.line_id,'line_name',a.line_name,'email',a.email,'fb_name',a.fb_name,
   'must_change_password',a.must_change_password,'suspended_at',a.suspended_at,'suspended_reason',a.suspended_reason,
   'is_admin',exists(select 1 from public.admin_profiles p where p.user_id=a.user_id),'created_at',a.created_at,
   'admin_nickname',n.nickname,'admin_note',n.note,
   'unseen_changes',(select coalesce(jsonb_agg(jsonb_build_object('at',c.changed_at,'before',c.before_data,'after',c.after_data) order by c.changed_at),'[]') from private.member_profile_changes c where c.user_id=a.user_id and c.changed_at>coalesce(n.changes_seen_at,'-infinity')),
   'orders',(select count(*) from public.app_settings s where s.key like 'checkout_order:%' and s.value->>'user_id'=a.user_id::text),
   'paid_orders',coalesce(st.n,0),'paid_total',coalesce(st.total,0),'last_paid_at',st.last_at) order by a.created_at desc),'[]')
  into r from public.customer_accounts a
  -- 會員消費統計（member-stats.sql，Jacky 12/10）：已收款以上才算，金額＝小計＋調整－退款（同客人名單）。
  left join lateral (select count(*) n,sum(greatest(0,o.public_subtotal_twd+coalesce(o.private_adjustments_twd,0)-coalesce(o.refund_amount_twd,0))) total,max(o.created_at) last_at
   from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
   where s.value->>'user_id'=a.user_id::text and o.status in('paid_awaiting_purchase','ordered_from_supplier','arrived_for_check','completed')) st on true
  -- 後台備註名／備註（member-admin-edit.sql，Jacky 12/11）：只有後台看得到，搜尋也找得到。
  left join private.member_admin_notes n on n.user_id=a.user_id
  where coalesce(p_payload->>'q','')='' or a.email ilike '%'||(p_payload->>'q')||'%' or a.line_id ilike '%'||(p_payload->>'q')||'%' or a.line_name ilike '%'||(p_payload->>'q')||'%'
   or a.fb_name ilike '%'||(p_payload->>'q')||'%' or n.nickname ilike '%'||(p_payload->>'q')||'%' or n.note ilike '%'||(p_payload->>'q')||'%';
  return r;
 end if;
 if p_action='admins' then
  select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'email',x.email,'created_at',x.created_at) order by x.created_at),'[]')
  into r from public.admin_profiles p left join auth.users x on x.id=p.user_id;
  return r;
 end if;
 uid:=(p_payload->>'user_id')::uuid;
 if p_action='orders' then
  select coalesce(jsonb_agg(private.checkout_snapshot(o.id) order by o.created_at desc),'[]') into r
  from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text where s.value->>'user_id'=uid::text;
  return r;
 end if;
 -- 客人改資料紀錄（member-profile-changes.sql，Jacky 12/11）：'history' 列出客人自己改的＋後台改的；'seen' 是「知道了」。
 if p_action='history' then
  select coalesce(jsonb_agg(h order by h->>'at' desc),'[]') into r from (
   select jsonb_build_object('at',c.changed_at,'by','member','before',c.before_data,'after',c.after_data) h from private.member_profile_changes c where c.user_id=uid
   union all
   select jsonb_build_object('at',l.created_at,'by','owner','before',l.before_data,'after',l.after_data) from public.audit_logs l
   where l.entity_type='customer_account' and l.entity_id=uid::text and l.action='member_admin_edit') x;
  return r;
 end if;
 if p_action='seen' then
  insert into private.member_admin_notes as m(user_id,changes_seen_at) values(uid,now()) on conflict(user_id) do update set changes_seen_at=now();
  return jsonb_build_object('ok',true);
 end if;
 -- 後台編輯會員（member-admin-edit.sql，Jacky 12/11）：改客人的 LINE 名稱／LINE ID／FB，以及只有後台看得到的備註名／備註。
 -- 只改 payload 有給的欄位；Email 是登入帳號，不在這裡改。前後資料寫進 audit_logs。舊訂單的聯絡資料不動。
 if p_action='update' then
  select jsonb_build_object('line_name',a.line_name,'line_id',a.line_id,'fb_name',a.fb_name,'admin_nickname',n.nickname,'admin_note',n.note) into r
  from public.customer_accounts a left join private.member_admin_notes n on n.user_id=a.user_id where a.user_id=uid;
  if r is null then raise no_data_found using message='Member not found';end if;
  update public.customer_accounts set
   line_name=case when p_payload ? 'line_name' then btrim(p_payload->>'line_name') else line_name end,
   line_id=case when p_payload ? 'line_id' then nullif(btrim(coalesce(p_payload->>'line_id','')),'') else line_id end,
   fb_name=case when p_payload ? 'fb_name' then nullif(btrim(coalesce(p_payload->>'fb_name','')),'') else fb_name end
  where user_id=uid;
  if p_payload ? 'admin_nickname' or p_payload ? 'admin_note' then
   insert into private.member_admin_notes as m(user_id,nickname,note)
   values(uid,nullif(btrim(coalesce(p_payload->>'admin_nickname','')),''),nullif(btrim(coalesce(p_payload->>'admin_note','')),''))
   on conflict(user_id) do update set
    nickname=case when p_payload ? 'admin_nickname' then excluded.nickname else m.nickname end,
    note=case when p_payload ? 'admin_note' then excluded.note else m.note end,updated_at=now();
  end if;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason,before_data,after_data)
  select auth.uid(),'customer_account',uid::text,'member_admin_edit','Owner edited member profile',r,
   jsonb_build_object('line_name',a.line_name,'line_id',a.line_id,'fb_name',a.fb_name,'admin_nickname',n.nickname,'admin_note',n.note)
  from public.customer_accounts a left join private.member_admin_notes n on n.user_id=a.user_id where a.user_id=uid
  returning after_data into r;
  return r;
 end if;
 raise invalid_parameter_value using message='Unknown member action';
end $$;
revoke all on function private.admin_members(text,jsonb) from public,anon;
grant execute on function private.admin_members(text,jsonb) to authenticated;
create function public.admin_members(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.admin_members(p_action,p_payload);$$;
revoke all on function public.admin_members(text,jsonb) from public,anon;
grant execute on function public.admin_members(text,jsonb) to authenticated;

-- Called only by the members Edge Function (service role) after it has checked who is asking.
-- 'reset': the actor must be a store admin; marks the member so the next sign-in must change it.
-- 'changed': the member has just set a new password through the function; clears the mark.
create function private.member_password_mark(p_action text,p_actor uuid,p_user uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_action='reset' then
  if p_actor is null or not exists(select 1 from public.admin_profiles where user_id=p_actor) then raise insufficient_privilege;end if;
  update public.customer_accounts set must_change_password=true where user_id=p_user;
  if not found then raise no_data_found;end if;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(p_actor,'customer_account',p_user::text,'member_password_reset','Temporary password issued by owner; not stored');
 elsif p_action='changed' then
  if p_actor is distinct from p_user then raise insufficient_privilege;end if;
  update public.customer_accounts set must_change_password=false where user_id=p_user;
  if not found then raise no_data_found;end if;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(p_user,'customer_account',p_user::text,'member_password_changed','Member set a new password');
 else raise invalid_parameter_value;end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function private.member_password_mark(text,uuid,uuid) from public,anon,authenticated;
grant execute on function private.member_password_mark(text,uuid,uuid) to service_role;
create function public.member_password_mark(p_action text,p_actor uuid,p_user uuid) returns jsonb language sql security invoker set search_path='' as $$select private.member_password_mark(p_action,p_actor,p_user);$$;
revoke all on function public.member_password_mark(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.member_password_mark(text,uuid,uuid) to service_role;

-- Called only by the members Edge Function (service role): suspend / unsuspend a member (never an admin).
create or replace function private.member_suspend_mark(p_action text,p_actor uuid,p_user uuid,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_actor is null or not exists(select 1 from public.admin_profiles where user_id=p_actor) then raise insufficient_privilege;end if;
 if exists(select 1 from public.admin_profiles where user_id=p_user) then raise insufficient_privilege using message='Store admins cannot be suspended';end if;
 if p_action='suspend' then
  update public.customer_accounts set suspended_at=now(),suspended_reason=nullif(left(btrim(coalesce(p_reason,'')),200),'') where user_id=p_user;
  if not found then raise no_data_found;end if;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(p_actor,'customer_account',p_user::text,'member_suspended',nullif(left(btrim(coalesce(p_reason,'')),200),''));
 elsif p_action='unsuspend' then
  update public.customer_accounts set suspended_at=null,suspended_reason=null where user_id=p_user;
  if not found then raise no_data_found;end if;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(p_actor,'customer_account',p_user::text,'member_unsuspended','Suspension lifted by owner');
 else raise invalid_parameter_value;end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function private.member_suspend_mark(text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function private.member_suspend_mark(text,uuid,uuid,text) to service_role;
create or replace function public.member_suspend_mark(p_action text,p_actor uuid,p_user uuid,p_reason text) returns jsonb language sql security invoker set search_path='' as $$select private.member_suspend_mark(p_action,p_actor,p_user,p_reason);$$;
revoke all on function public.member_suspend_mark(text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.member_suspend_mark(text,uuid,uuid,text) to service_role;

-- ===================== Payment proofs and notifications (batch 3) =====================
-- Private bucket: only the checkout Edge Function (service role) uploads; only store admins read,
-- through short-lived signed URLs. Buyers cannot list or read files, not even their own.
insert into storage.buckets(id,name,public) values('payment-proofs','payment-proofs',false) on conflict(id) do update set public=false;
do $$begin
 if exists(select 1 from information_schema.columns where table_schema='storage' and table_name='buckets' and column_name='file_size_limit') then
  update storage.buckets set file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'] where id='payment-proofs';
 end if;
end$$;
drop policy if exists payment_proofs_admin_read on storage.objects;
create policy payment_proofs_admin_read on storage.objects for select to authenticated using (bucket_id='payment-proofs' and private.is_store_admin());

-- Discord notice for the owner (delivered by store-maintenance with the vault webhook). Contains no
-- email, lookup code, account numbers or screenshots. Failure to deliver never affects the order.
create function private.checkout_notify(p_type text,p_order uuid) returns void language plpgsql security definer set search_path='' as $$
declare o public.orders;m jsonb;units integer;
begin
 if not coalesce((select (value->>'discord_notify')::boolean from public.app_settings where key='self_checkout'),false) then return;end if;
 select * into o from public.orders where id=p_order;select value into m from public.app_settings where key='checkout_order:'||p_order::text;
 select coalesce(sum(quantity),0) into units from public.order_items where order_id=p_order;
 insert into private.notification_outbox(dedupe_key,payload) values(p_type||':'||p_order::text,jsonb_build_object('type',p_type,'code',o.public_code,
  'amount',case when p_type='checkout_payment_report' then (m#>>'{payment_report,amount}')::int else o.public_subtotal_twd end,
  'total',o.public_subtotal_twd,'method',m->>'payment_method','units',units,'line_name',m#>>'{contact,line_name}','p8591_member',m#>>'{p8591,member}','p8591_region',coalesce(m#>>'{p8591,region}','tw'),
  'p8591_subtotal',(m#>>'{p8591,subtotal}')::bigint,'p8591_fee',(m#>>'{p8591,fee}')::bigint,'p8591_payable',(m#>>'{p8591,payable}')::bigint,'p8591_min_fee',(m#>>'{p8591,min_fee}')::bigint,'p8591_fee_percent',(m#>>'{p8591,fee_percent}')::numeric,
  'at',to_char(now() at time zone 'Asia/Taipei','YYYY/MM/DD HH24:MI'))) on conflict(dedupe_key) do nothing;
end $$;
revoke all on function private.checkout_notify(text,uuid) from public,anon,authenticated;

-- 回報寬限（payment-grace.sql，Jacky 12/11）：付款期限（hold_until）過後，沒回報的訂單再保留 report_grace_minutes 分鐘，
-- 這段時間不能再付款、但已付清的仍可回報；已回報的訂單保留到 Jacky 核對完。分鐘數下單時記在訂單上，之後改設定不影響舊單。
create or replace function private.checkout_report_until(p_meta jsonb) returns timestamptz language sql stable set search_path='' as $$
 select (p_meta->>'hold_until')::timestamptz+make_interval(mins=>coalesce((p_meta->>'report_grace_minutes')::int,0));
$$;
revoke all on function private.checkout_report_until(jsonb) from public,anon,authenticated;

create function private.checkout_held(p_product uuid,p_except uuid default null) returns bigint
language sql stable security definer set search_path='' as $$
 select coalesce(sum(i.quantity),0) from public.order_items i
 join public.orders o on o.id=i.order_id
 join public.app_settings s on s.key='checkout_order:'||o.id::text
 where i.product_id=p_product and (p_except is null or o.id<>p_except)
 and coalesce((s.value->>'active')::boolean,false)
 and o.status not in('cancelled','completed','refunded')
 -- 已回報付款的保留到 Jacky 核對完；沒回報的保留到付款期限＋回報寬限（payment-grace.sql）。
 and (o.received_amount_twd>0 or s.value ? 'payment_report' or private.checkout_report_until(s.value)>now());
$$;
revoke all on function private.checkout_held(uuid,uuid) from public,anon,authenticated;

-- 8591 orders still waiting for their listing are never cancelled automatically. After 12 hours
-- the owner gets a Discord reminder, then at most one more per further 12 hours: the dedupe key
-- carries the 12-hour window number, so repeated runs inside a window add nothing.
-- Only the public code, LINE name and hours waited are sent.
create function private.checkout_8591_reminders() returns integer language plpgsql security definer set search_path='' as $$
declare n integer:=0;r record;
begin
 if not coalesce((select (value->>'discord_notify')::boolean from public.app_settings where key='self_checkout'),false) then return 0;end if;
 for r in select o.id,o.public_code,s.value#>>'{contact,line_name}' line_name,floor(extract(epoch from now()-o.created_at)/3600)::int hours
  from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
  where s.value->>'payment_method'='p8591' and s.value#>>'{p8591,opened_at}' is null and coalesce((s.value->>'active')::boolean,false)
  and o.status in('pending_review','awaiting_payment') and o.received_amount_twd=0 and o.created_at<=now()-interval '12 hours' loop
  insert into private.notification_outbox(dedupe_key,payload) values('checkout_8591_waiting:'||r.id::text||':'||(r.hours/12)::text,
   jsonb_build_object('type','checkout_8591_waiting','code',r.public_code,'line_name',r.line_name,'hours',r.hours)) on conflict(dedupe_key) do nothing;
  if found then n:=n+1;end if;
 end loop;
 for r in select o.id,o.public_code,s.value#>>'{contact,line_name}' line_name,s.value->>'payment_method' method,floor(extract(epoch from now()-o.created_at)/3600)::int hours
  from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
  where private.checkout_is_overseas(s.value->>'payment_method') and s.value#>>'{overseas,contacted_at}' is null and coalesce((s.value->>'active')::boolean,false)
  and o.status in('pending_review','awaiting_payment') and o.received_amount_twd=0 and o.created_at<=now()-interval '12 hours' loop
  insert into private.notification_outbox(dedupe_key,payload) values('checkout_contact_waiting:'||r.id::text||':'||(r.hours/12)::text,
   jsonb_build_object('type','checkout_contact_waiting','code',r.public_code,'line_name',r.line_name,'method',r.method,'hours',r.hours)) on conflict(dedupe_key) do nothing;
  if found then n:=n+1;end if;
 end loop;return n;
end $$;
revoke all on function private.checkout_8591_reminders() from public,anon,authenticated;

-- Terms say unpaid orders are cancelled after the hold: make it real, not just a display state.
-- Runs from a schedule (pg_cron, test project first) and opportunistically on create/lookup.
-- 改了下面的取消條件（where 到 order by 之間）後，要重跑 discounts.sql：折扣判斷「逾期待取消」用的是同一段條件。
create function private.checkout_expire_due() returns integer language plpgsql security definer set search_path='' as $$
declare n integer:=0;r record;
begin
 for r in select o.id from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
  where o.status in('pending_review','awaiting_payment') and o.received_amount_twd=0 and not (s.value ? 'payment_report')
  and coalesce((s.value->>'active')::boolean,false) and private.checkout_report_until(s.value)<=now()
  order by o.id for update of o skip locked loop
  update public.orders set status='cancelled',cancelled_at=now(),cancellation_reason='逾時未付款自動取消',updated_at=clock_timestamp() where id=r.id;
  update public.app_settings set value=value||'{"active":false,"auto_cancelled":true}'::jsonb,updated_at=now() where key='checkout_order:'||r.id::text;
  insert into public.audit_logs(entity_type,entity_id,action,reason) values('order',r.id::text,'checkout_auto_cancelled','Unpaid hold expired; stock released');
  n:=n+1;
 end loop;
 perform private.checkout_8591_reminders();
 return n;
end $$;
revoke all on function private.checkout_expire_due() from public,anon,authenticated;
grant execute on function private.checkout_expire_due() to service_role;

create function private.checkout_snapshot(p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',o.id,'code',o.public_code,'status',o.status,
 'total',o.public_subtotal_twd,'received',o.received_amount_twd,'refunded',o.refund_amount_twd,
 'hold_until',nullif(s.value->>'hold_until','infinity'),'created_at',o.created_at,
 'p8591',case when s.value->>'payment_method'='p8591' then (s.value->'p8591')||jsonb_build_object('due_at',o.created_at+interval '12 hours') end,
 'expired',o.received_amount_twd=0 and o.status not in('completed','cancelled','refunded') and not (s.value ? 'payment_report') and private.checkout_report_until(s.value)<=now(),
 -- 付款期限已過、還在回報寬限內（payment-grace.sql）：請勿再付款，已在期限內付清的仍可回報。
 'pay_closed',o.received_amount_twd=0 and o.status in('pending_review','awaiting_payment') and not (s.value ? 'payment_report') and (s.value->>'hold_until')::timestamptz<=now() and private.checkout_report_until(s.value)>now(),
 'report_until',case when coalesce((s.value->>'report_grace_minutes')::int,0)>0 then private.checkout_report_until(s.value) end,
 'auto_cancelled',coalesce((s.value->>'auto_cancelled')::boolean,false),
 'payment_reported',s.value ? 'payment_report','reported_at',s.value->>'reported_at',
 'payment_method',s.value->>'payment_method','payment',s.value->'payment',
 'overseas',case when private.checkout_is_overseas(s.value->>'payment_method') then coalesce(s.value->'overseas','{}'::jsonb)||jsonb_build_object('due_at',o.created_at+interval '12 hours') end,
 'contact',s.value->'contact','terms',s.value->'terms','terms_accepted_at',s.value->>'terms_accepted_at',
 'items',(select jsonb_agg(jsonb_build_object('name',i.product_name_snapshot,'quantity',i.quantity,'unit_price',i.sale_unit_price_twd) order by i.id) from public.order_items i where i.order_id=o.id))
 from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text where o.id=p_id;
$$;
revoke all on function private.checkout_snapshot(uuid) from public,anon,authenticated;

-- Protect reservations from every existing stock deduction route, including manual adjustments.
create function private.checkout_balance_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.quantity_on_hand<private.checkout_held(new.product_id) then
  raise check_violation using message='Stock is reserved by checkout orders';
 end if;return new;
end $$;
revoke all on function private.checkout_balance_guard() from public,anon,authenticated;
create trigger checkout_balance_guard before update of quantity_on_hand on public.inventory_balances for each row execute function private.checkout_balance_guard();

-- Checkout line/price snapshots cannot be rewritten through the older draft editor.
create function private.checkout_item_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if current_setting('wj.restoring',true)='true' and private.is_store_admin() then return coalesce(new,old);end if;
 if exists(select 1 from public.app_settings where key='checkout_order:'||old.order_id::text or key='checkout_order:'||new.order_id::text) then
  if tg_op<>'UPDATE' then raise check_violation using message='Checkout items are immutable';end if;
  if (new.order_id,new.product_id,new.quantity,new.sale_unit_price_twd,new.product_name_snapshot,new.is_inquiry_price)
   is distinct from (old.order_id,old.product_id,old.quantity,old.sale_unit_price_twd,old.product_name_snapshot,old.is_inquiry_price) then
   raise check_violation using message='Checkout items are immutable';end if;
 end if;return coalesce(new,old);
end $$;
revoke all on function private.checkout_item_guard() from public,anon,authenticated;
create trigger checkout_item_guard before insert or update or delete on public.order_items for each row execute function private.checkout_item_guard();

create function private.checkout_order_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare i record;stock integer;
begin
 if not exists(select 1 from public.app_settings where key='checkout_order:'||old.id::text) then return new;end if;
 if (new.public_subtotal_twd,new.private_adjustments_twd,new.customer_alias,new.customer_contact_private,new.customer_note,new.channel)
 is distinct from (old.public_subtotal_twd,case when coalesce(current_setting('wj.checkout_settle',true),'')='on' and new.private_adjustments_twd between -old.public_subtotal_twd and 0 then new.private_adjustments_twd else old.private_adjustments_twd end,old.customer_alias,old.customer_contact_private,old.customer_note,old.channel) then
  raise check_violation using message='Checkout buyer and price snapshots are immutable';end if;
 -- Late/partial payments must reacquire stock atomically; never silently overbook.
 if new.received_amount_twd>old.received_amount_twd and new.status not in('completed','cancelled','refunded') then
  for i in select product_id,sum(quantity) qty from public.order_items where order_id=new.id group by product_id order by product_id loop
   select quantity_on_hand into stock from public.inventory_balances where product_id=i.product_id for update;
   if stock is null or stock-private.checkout_held(i.product_id,new.id)<i.qty then raise check_violation using message='Stock unavailable; resolve received payment manually';end if;
  end loop;
 end if;return new;
end $$;
revoke all on function private.checkout_order_guard() from public,anon,authenticated;
create trigger checkout_order_guard before update on public.orders for each row execute function private.checkout_order_guard();

create function private.self_checkout(p_action text,p_payload jsonb,p_secret text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare cfg jsonb;meta jsonb;ord public.orders;pid uuid;oid uuid;item jsonb;p public.products;
 subtotal bigint:=0;qty integer;stock integer;units integer:=0;hashed text;fingerprint text;request_uuid uuid;
 pending_count integer;until_at timestamptz;new_hold timestamptz; bank jsonb;
 member uuid;account public.customer_accounts;
begin
 if p_action='throttle' then
  if coalesce(p_payload->>'fingerprint','')!~'^[a-f0-9]{64}$' then raise invalid_parameter_value;end if;
  perform pg_advisory_xact_lock(68427143);
  delete from private.checkout_rate where updated_at<now()-interval '2 minutes';
  for hashed in select unnest(array['global',p_payload->>'fingerprint']) loop
   hashed:=hashed||':'||to_char(now(),'YYYYMMDDHH24MI');
   insert into private.checkout_rate(bucket,count) values(hashed,1)
   on conflict(bucket) do update set count=checkout_rate.count+1,updated_at=now()
   returning count into pending_count;
   if pending_count>(case when hashed like 'global:%' then 600 else 120 end) then raise sqlstate 'PT429' using message='Rate limit';end if;
  end loop;return 'true'::jsonb;
 end if;
 member:=nullif(p_payload->>'member_user_id','')::uuid;
 if member is not null then
  select * into account from public.customer_accounts where user_id=member;
  if not found then raise sqlstate 'PT403' using message='Member account not found';end if;
  if account.must_change_password and p_action not in('config','throttle') then raise sqlstate 'PT428' using message='Change your temporary password first';end if;
  if account.suspended_at is not null and p_action not in('config','throttle') then raise sqlstate 'PT403' using message='Account suspended';end if;
  -- 伺服器端鎖定（member-contact-lock.sql，Jacky 12/06）：會員下單的聯絡資料一律用會員帳號，不採用網頁送來的。
  if p_action='create' then p_payload:=p_payload||jsonb_build_object('line_id',coalesce(account.line_id,''),'line_name',account.line_name,'email',account.email,'fb_name',coalesce(account.fb_name,''));end if;
 end if;
 if p_action='my_orders' then
  if member is null then raise sqlstate 'PT401' using message='Sign in to see your orders';end if;
  perform private.checkout_expire_due();
  return coalesce((select jsonb_agg(private.checkout_snapshot(o.id) order by o.created_at desc) from public.orders o
   join public.app_settings s on s.key='checkout_order:'||o.id::text where s.value->>'user_id'=member::text),'[]'::jsonb);
 end if;
 if p_action='config' then
  select value into cfg from public.app_settings where key='self_checkout';
  return jsonb_build_object('enabled',coalesce((cfg->>'enabled')::boolean,false),'terms_version',cfg->>'terms_version','terms_zh',cfg->>'terms_zh','terms_en',cfg->>'terms_en','turnstile_site_key',cfg->>'turnstile_site_key',
   'hold_minutes',(cfg->>'hold_minutes')::int,'report_grace_minutes',coalesce((cfg->>'report_grace_minutes')::int,0),'report_hold_hours',(cfg->>'report_hold_hours')::int,'max_units',(cfg->>'max_units')::int,
   'allow_guest_checkout',coalesce((cfg->>'allow_guest_checkout')::boolean,false),'allow_buyer_cancel_unpaid',coalesce((cfg->>'allow_buyer_cancel_unpaid')::boolean,false),
   'payment_methods',to_jsonb(private.checkout_methods(cfg)),
   'cardless_banks',(select jsonb_object_agg(m,btrim(cfg#>>array['payment_methods',m,'bank_name'])) from unnest(private.checkout_methods(cfg)) m where m in('cardless','cardless2')),
   'p8591',case when 'p8591'=any(private.checkout_methods(cfg)) then jsonb_build_object('fee_percent',coalesce((cfg#>>'{payment_methods,p8591,fee_percent}')::numeric,6),'min_fee',coalesce((cfg#>>'{payment_methods,p8591,min_fee}')::bigint,6)) end,
   'linepay',case when 'linepay'=any(private.checkout_methods(cfg)) then jsonb_build_object('linepay_id',cfg#>>'{payment_methods,linepay,linepay_id}','linepay_name',btrim(cfg#>>'{payment_methods,linepay,linepay_name}')) end);
 end if;
 if (p_action='create' or member is null) and (p_secret is null or p_secret!~'^[a-f0-9]{64}$') then raise invalid_parameter_value using message='Invalid lookup secret';end if;
 if p_secret is not null and p_secret!~'^[a-f0-9]{64}$' then raise invalid_parameter_value using message='Invalid lookup secret';end if;
 hashed:=case when p_secret is null then null else encode(sha256(convert_to(p_secret,'UTF8')),'hex') end;
 if p_action='create' then
  request_uuid:=(p_payload->>'request_id')::uuid;
  if request_uuid is null then raise invalid_parameter_value;end if;
  -- Request UUID is also the order UUID: replay requires both the same secret and payload.
  perform pg_advisory_xact_lock(hashtextextended(request_uuid::text,41));
  select value into meta from public.app_settings where key='checkout_order:'||request_uuid::text;
  -- The edge adds the caller fingerprint; it is not part of what the buyer submitted.
  fingerprint:=encode(sha256(convert_to((p_payload-'client_fingerprint'-'member_user_id')::text,'UTF8')),'hex');
  if found then
   if meta->>'secret_hash'<>hashed or meta->>'payload_hash'<>fingerprint or coalesce(meta->>'user_id','')<>coalesce(member::text,'') then raise unique_violation using message='Request key conflict';end if;
   return private.checkout_snapshot(request_uuid);
  end if;
  select value into cfg from public.app_settings where key='self_checkout' for share;
  if not coalesce((cfg->>'enabled')::boolean,false) then raise sqlstate 'PT503' using message='Checkout is closed';end if;
  -- Members arrive in batch 2; until then only the guest path exists and it is off by default.
  if member is null and not coalesce((cfg->>'allow_guest_checkout')::boolean,false) then raise sqlstate 'PT401' using message='Sign in to place an order';end if;
  perform private.checkout_expire_due();
  if p_payload->>'terms_version' is distinct from cfg->>'terms_version' or p_payload->'accepted_terms' is distinct from 'true'::jsonb then raise sqlstate 'PT412' using message='Review the current terms';end if;
  if length(btrim(coalesce(p_payload->>'line_id','')))>100
   or length(btrim(coalesce(p_payload->>'line_name',''))) not between 1 and 100
   or length(btrim(coalesce(p_payload->>'email',''))) not between 6 and 254
   or btrim(coalesce(p_payload->>'email',''))!~'^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
   or length(btrim(coalesce(p_payload->>'fb_name','')))>100
   or length(coalesce(p_payload->>'note',''))>2000 then raise check_violation using message='Invalid buyer details';end if;
  -- Only Taiwan methods with complete details can be used; overseas methods are contact-only.
  if not coalesce(p_payload->>'payment_method','')=any(private.checkout_methods(cfg)) then raise sqlstate 'PT422' using message='Payment method not available for self checkout';end if;
  if p_payload->>'payment_method'='p8591' and coalesce(p_payload->>'p8591_member','')!~'^[0-9]{1,12}$' then raise sqlstate 'PT423' using message='8591 member number must be digits';end if;
  if p_payload->>'payment_method'='p8591' and coalesce(nullif(p_payload->>'p8591_region',''),'tw') not in('tw','hk') then raise sqlstate 'PT423' using message='8591 region must be tw or hk';end if;
  if jsonb_typeof(p_payload->'items') is distinct from 'array' then raise check_violation using message='Invalid items';end if;
  if jsonb_array_length(p_payload->'items') not between 1 and 20 then raise check_violation using message='Invalid items';end if;
  -- Same-contact limit is serialized, in addition to edge-side CAPTCHA and IP rate limits.
  perform pg_advisory_xact_lock(hashtextextended(lower(btrim(p_payload->>'email')),42));
  -- Unpaid orders a buyer may hold at once (same email, or same caller fingerprint from the edge).
  -- 已回報付款、還沒核對的也算（unpaid-cap-reported.sql）：不然回報一筆假付款就能一直占著庫存再下單。
  select count(*) into pending_count from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
   where o.status in('pending_review','awaiting_payment') and o.received_amount_twd=0 and coalesce((s.value->>'active')::boolean,false)
   and (s.value ? 'payment_report' or private.checkout_report_until(s.value)>now())
   and (lower(s.value#>>'{contact,email}')=lower(btrim(p_payload->>'email')) or (p_payload->>'client_fingerprint' is not null and s.value->>'fingerprint'=p_payload->>'client_fingerprint')
    or (member is not null and s.value->>'user_id'=member::text));
  if pending_count>=coalesce((cfg->>'max_unpaid_per_buyer')::int,2) then raise sqlstate 'PT429' using message='Too many unpaid orders';end if;
  -- 30 天內 2 筆逾時未付款被自動取消（payment-grace.sql，Jacky 12/11）：要先透過 LINE 聯繫，不能再自助下單。
  if (select count(*) from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
   where coalesce((s.value->>'auto_cancelled')::boolean,false) and o.created_at>now()-interval '30 days'
   and (lower(s.value#>>'{contact,email}')=lower(btrim(p_payload->>'email')) or (member is not null and s.value->>'user_id'=member::text)))>=2
   then raise sqlstate 'PT429' using message='Too many expired unpaid orders';end if;
  -- Compare product IDs as UUIDs, not raw text: upper/lower case spellings of one UUID are the same product.
  if exists(select 1 from jsonb_array_elements(p_payload->'items') x where jsonb_typeof(x) is distinct from 'object' or coalesce(x->>'id','')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then raise check_violation using message='Invalid items';end if;
  if (select count(*) from jsonb_array_elements(p_payload->'items'))<>(select count(distinct (x->>'id')::uuid) from jsonb_array_elements(p_payload->'items') x) then raise check_violation using message='Duplicate product';end if;
  -- Lock balances in stable UUID order. All deductions and report renewals use these same row locks.
  for item in select x from jsonb_array_elements(p_payload->'items') x order by (x->>'id')::uuid loop
   pid:=(item->>'id')::uuid;qty:=(item->>'qty')::integer;
   if qty is null or qty not between 1 and 99 or item->>'qty' !~ '^[0-9]+$' then raise check_violation using message='Invalid quantity';end if;
   select * into p from public.products where id=pid for share;
   if not found or not p.is_live or p.publication_status<>'published' or p.supply_status not in('available','low_stock') or p.price_is_inquiry or p.public_price_twd is null or p.public_price_twd<=0 then raise check_violation using message='Product unavailable for checkout';end if;
   if (item->>'expected_price')::integer is distinct from p.public_price_twd then raise sqlstate 'PT409' using message='Price changed; refresh the cart';end if;
   select quantity_on_hand into stock from public.inventory_balances where product_id=pid for update;
   if stock is null or stock-private.checkout_held(pid)<qty then raise check_violation using message='Insufficient available stock';end if;
   subtotal:=subtotal+qty::bigint*p.public_price_twd;units:=units+qty;
  end loop;
  if subtotal>2147483647 or units>(cfg->>'max_units')::int then raise check_violation using message='Order exceeds limit';end if;
  -- Random public code; retry inside this transaction on the rare collision.
  for attempt in 1..10 loop
   begin
    insert into public.orders(id,channel,status,customer_alias,customer_contact_private,customer_note,public_subtotal_twd,public_code)
    values(request_uuid,'website','pending_review',btrim(p_payload->>'line_name'),
     'LINE ID: '||coalesce(nullif(btrim(p_payload->>'line_id'),''),'（未填）')||'｜LINE 名稱: '||btrim(p_payload->>'line_name')||'｜Email: '||btrim(p_payload->>'email')||coalesce('｜FB: '||nullif(btrim(p_payload->>'fb_name'),''),''),
     coalesce(p_payload->>'note',''),subtotal,private.checkout_new_code()) returning * into ord;
    exit;
   exception when unique_violation then
    if attempt=10 then raise;end if;
   end;
  end loop;
  for item in select * from jsonb_array_elements(p_payload->'items') loop
   select * into p from public.products where id=(item->>'id')::uuid;
   insert into public.order_items(order_id,product_id,product_name_snapshot,quantity,sale_unit_price_twd,unit_cost_snapshot_twd,is_inquiry_price)
   values(request_uuid,p.id,p.name_zh,(item->>'qty')::integer,p.public_price_twd,(select round(unit_cost_twd,2) from public.inventory_valuations where product_id=p.id),false);
  end loop;
  -- Payment details of the chosen method only, snapshotted so later admin edits do not change this order.
  bank:=cfg#>array['payment_methods',p_payload->>'payment_method'];
  -- 8591: the owner opens a private listing within 12 hours; until then the stock stays held and
  -- the order is never auto-cancelled. Opening it starts a 24-hour hold (admin_checkout open_store).
  until_at:=case when p_payload->>'payment_method'='p8591' or private.checkout_is_overseas(p_payload->>'payment_method') then 'infinity'::timestamptz else now()+make_interval(mins=>(cfg->>'hold_minutes')::int) end;
  insert into public.app_settings(key,value) values('checkout_order:'||request_uuid::text,jsonb_build_object('active',true,'secret_hash',hashed,'payload_hash',fingerprint,'hold_until',until_at,
   'payment_method',p_payload->>'payment_method','payment',bank,
   'contact',jsonb_build_object('line_id',nullif(btrim(coalesce(p_payload->>'line_id','')),''),'line_name',btrim(p_payload->>'line_name'),'email',btrim(p_payload->>'email'),'fb_name',nullif(btrim(coalesce(p_payload->>'fb_name','')),'')),
   'terms',cfg->>'terms_version','terms_accepted_at',clock_timestamp(),'fingerprint',p_payload->>'client_fingerprint','user_id',member,
   'report_hold_hours',(cfg->>'report_hold_hours')::int,
   'report_grace_minutes',case when p_payload->>'payment_method'='p8591' or private.checkout_is_overseas(p_payload->>'payment_method') then 0 else coalesce((cfg->>'report_grace_minutes')::int,0) end,
   -- The fee rate and amounts are fixed on the order; later setting changes do not touch it.
   'overseas',case when private.checkout_is_overseas(p_payload->>'payment_method') then jsonb_build_object('contacted_at',null,'contact_until',null) end,
   'p8591',case when p_payload->>'payment_method'='p8591' then jsonb_build_object('member',p_payload->>'p8591_member','region',coalesce(nullif(p_payload->>'p8591_region',''),'tw'),'opened_at',null,'store_until',null)
    ||private.checkout_8591_amounts(subtotal,coalesce((cfg#>>'{payment_methods,p8591,fee_percent}')::numeric,6),coalesce((cfg#>>'{payment_methods,p8591,min_fee}')::bigint,6)) end));
  insert into public.audit_logs(entity_type,entity_id,action,reason) values('order',request_uuid::text,'checkout_created','Buyer placed a self checkout order');
  delete from private.notification_outbox where dedupe_key like 'new_order:'||request_uuid::text||':%' and delivered_at is null;
  perform private.checkout_notify('checkout_order',request_uuid);
  return private.checkout_snapshot(request_uuid);
 end if;
 oid:=(p_payload->>'id')::uuid;
 perform private.checkout_expire_due();
 select * into ord from public.orders where id=oid for update;
 select value into meta from public.app_settings where key='checkout_order:'||oid::text;
 if ord.id is null or meta is null or not (coalesce(meta->>'secret_hash'=hashed,false) or (member is not null and coalesce(meta->>'user_id'=member::text,false))) then raise sqlstate 'PT404' using message='Order not found';end if;
 if p_action='lookup' then return private.checkout_snapshot(oid);end if;
 if p_action='report' then
  if meta ? 'payment_report' then
   if (meta->'payment_report')-'proofs'-'delete_after' is distinct from (p_payload->'report')-'proofs' then raise unique_violation using message='Report already submitted; contact seller for corrections';end if;
   return private.checkout_snapshot(oid);
  end if;
  if meta->>'payment_method'='p8591' then raise sqlstate 'PT434' using message='8591 orders are paid on 8591; no report needed';end if;
  if private.checkout_is_overseas(meta->>'payment_method') then raise sqlstate 'PT434' using message='Overseas orders are confirmed by the seller; no report needed';end if;
  if ord.status not in('pending_review','awaiting_payment') or private.checkout_report_until(meta)<=clock_timestamp() then raise check_violation using message='Order expired or closed; contact seller before payment';end if;
  -- Renewal must not race a new order that started after this hold expired: take the same
  -- inventory row locks as create (UUID order), then re-check expiry with the wall clock
  -- (now() is fixed at transaction start) and re-check that the stock is still free.
  for pid in select distinct i.product_id from public.order_items i where i.order_id=oid order by 1 loop
   perform 1 from public.inventory_balances where product_id=pid for update;
  end loop;
  if private.checkout_report_until(meta)<=clock_timestamp() then raise check_violation using message='Order expired or closed; contact seller before payment';end if;
  for pid,qty in select i.product_id,sum(i.quantity)::integer from public.order_items i where i.order_id=oid group by i.product_id order by 1 loop
   select quantity_on_hand into stock from public.inventory_balances where product_id=pid;
   if stock is null or stock-private.checkout_held(pid,oid)<qty then raise check_violation using message='Order expired or closed; contact seller before payment';end if;
  end loop;
  if jsonb_typeof(p_payload->'report') is distinct from 'object'
   or coalesce(p_payload->'report'->>'amount','')!~'^[1-9][0-9]{0,9}$'
   or (p_payload->'report'->>'amount')::bigint>2147483647
   or (p_payload->'report'->>'paid_at')::timestamptz is null
   -- Bank transfer needs the last five digits; others are optional.
   or (meta->>'payment_method'='bank' and coalesce(p_payload->'report'->>'last_five','')!~'^[0-9]{5}$')
   or (meta->>'payment_method'<>'bank' and coalesce(p_payload->'report'->>'last_five','')!~'^([0-9]{5})?$')
   or length(coalesce(p_payload->'report'->>'order_ref',''))>40 then raise check_violation using message='Invalid transfer report';end if;
  if jsonb_typeof(p_payload->'report'->'proofs') is distinct from 'array' or jsonb_array_length(p_payload->'report'->'proofs') not between 1 and 3
   or exists(select 1 from jsonb_array_elements_text(p_payload->'report'->'proofs') x where x!~('^'||oid::text||'/[0-9a-f-]{36}\.(jpg|png|webp)$')
    or not exists(select 1 from storage.objects so where so.bucket_id='payment-proofs' and so.name=x)) then raise sqlstate 'PT433' using message='Attach 1 to 3 payment screenshots';end if;
  if (p_payload->'report'->>'paid_at')::timestamptz>now()+interval '5 minutes' then raise sqlstate 'PT431' using message='Transfer time is in the future';end if;
  if (p_payload->'report'->>'paid_at')::timestamptz<ord.created_at-interval '5 minutes' then raise sqlstate 'PT432' using message='Transfer time is before the order';end if;
  new_hold:=greatest((meta->>'hold_until')::timestamptz,now()+make_interval(hours=>(meta->>'report_hold_hours')::int));
  -- delete_after is reserved for a future retention rule; nothing is deleted automatically yet.
  update public.app_settings set value=value||jsonb_build_object('payment_report',(p_payload->'report')||'{"delete_after":null}'::jsonb,'reported_at',now(),'hold_until',new_hold),updated_at=now() where key='checkout_order:'||oid::text;
  insert into public.audit_logs(entity_type,entity_id,action,reason) values('order',oid::text,'checkout_payment_reported','Buyer report only; payment has not been verified');
  perform private.checkout_notify('checkout_payment_report',oid);
 elsif p_action='cancel' then
  if ord.status='cancelled' then return private.checkout_snapshot(oid);end if;
  select value into cfg from public.app_settings where key='self_checkout';
  if not coalesce((cfg->>'allow_buyer_cancel_unpaid')::boolean,false) then raise check_violation using message='Contact seller to cancel';end if;
  if ord.received_amount_twd>0 or meta ? 'payment_report' or ord.status not in('pending_review','awaiting_payment') then raise check_violation using message='Contact seller to cancel after payment or payment report';end if;
  update public.orders set status='cancelled',cancelled_at=now(),cancellation_reason='Buyer cancelled before payment',updated_at=clock_timestamp() where id=oid;
  insert into public.audit_logs(entity_type,entity_id,action,reason) values('order',oid::text,'checkout_cancelled','Buyer cancelled before payment');
 else raise invalid_parameter_value using message='Unknown checkout action';end if;
 return private.checkout_snapshot(oid);
end $$;
revoke all on function private.self_checkout(text,jsonb,text) from public,anon,authenticated;
grant usage on schema private to service_role;
grant execute on function private.self_checkout(text,jsonb,text) to service_role;
create function public.self_checkout(p_action text,p_payload jsonb,p_secret text) returns jsonb language sql security invoker set search_path='' as $$select private.self_checkout(p_action,p_payload,p_secret);$$;
revoke all on function public.self_checkout(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.self_checkout(text,jsonb,text) to service_role;

-- Suspicious payment report checks for the owner. Warnings only: nothing is blocked or changed.
-- paid_before_order: the reported payment time is over 10 minutes before the order existed (an old receipt reused; 10 minutes allows for phone clocks).
-- same_image: a screenshot file identical (storage eTag) to one on another order. same_details: last five, amount and time (±2 min) match another order.
create function private.checkout_payment_checks(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 with rep as(select o.public_code,o.created_at,o.public_subtotal_twd total,s.value->'payment_report' r,(s.value->>'reported_at')::timestamptz reported_at,
   (s.value#>>'{payment_report,amount}')::int amount,(s.value#>>'{payment_report,paid_at}')::timestamptz paid_at,nullif(s.value#>>'{payment_report,last_five}','') last_five
  from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text where o.id=p_id and s.value ? 'payment_report'),
 others as(select o.public_code code,s.value->'payment_report' r from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text where o.id<>p_id and s.value ? 'payment_report'),
 tags as(select distinct so.metadata->>'eTag' tag from rep cross join jsonb_array_elements_text(rep.r->'proofs') x join storage.objects so on so.bucket_id='payment-proofs' and so.name=x.value where so.metadata->>'eTag' is not null)
 select coalesce(jsonb_agg(c order by n),'[]'::jsonb) from(
  select 1 n,jsonb_build_object('code','paid_before_order','message','付款時間早於下單時間，可能是舊明細') c from rep where paid_at<date_trunc('minute',created_at)-interval '10 minutes'
  union all select 2,jsonb_build_object('code','paid_after_report','message','付款時間晚於回報時間，請核對') from rep where paid_at>reported_at+interval '5 minutes'
  union all select 3,jsonb_build_object('code','amount_mismatch','message',format('回報金額 NT$%s 與訂單總額 NT$%s 不同',amount,total)) from rep where amount is distinct from total
  union all select 4,jsonb_build_object('code','same_image','message','同一張截圖也用在其他訂單','orders',jsonb_agg(distinct o.code)) from others o
   where exists(select 1 from jsonb_array_elements_text(o.r->'proofs') x join storage.objects so on so.bucket_id='payment-proofs' and so.name=x.value where so.metadata->>'eTag' in(select tag from tags)) having count(*)>0
  union all select 5,jsonb_build_object('code','same_details','message','末五碼、金額、付款時間和其他訂單相同','orders',jsonb_agg(distinct o.code)) from rep join others o
   on rep.last_five is not null and o.r->>'last_five'=rep.last_five and (o.r->>'amount')::int=rep.amount and abs(extract(epoch from (o.r->>'paid_at')::timestamptz-rep.paid_at))<=120 having count(*)>0
 ) z;
$$;
revoke all on function private.checkout_payment_checks(uuid) from public,anon,authenticated;

create function private.admin_checkout(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg jsonb;s public.app_settings;ord public.orders;i record;cost numeric;got bigint;gap bigint;kind text;expr text;
begin
 if auth.uid() is null or not private.is_store_admin() then raise insufficient_privilege;end if;
 if p_action in('settings','save_settings') then
  select * into s from public.app_settings where key='self_checkout' for update;
  if p_action='settings' then return jsonb_build_object('config',s.value,'version',s.updated_at);end if;
  if (p_payload->>'version')::timestamptz is distinct from s.updated_at then raise sqlstate 'PT409' using message='Settings changed';end if;
  cfg:=p_payload->'config';
  if jsonb_typeof(cfg) is distinct from 'object' or jsonb_typeof(cfg->'enabled') is distinct from 'boolean' or (cfg->>'hold_minutes')::int not between 10 and 1440 or (cfg->>'report_hold_hours')::int not between 1 and 72 or (cfg->>'max_units')::int not between 1 and 99
   or nullif(cfg->>'hold_minutes','') is null or nullif(cfg->>'report_hold_hours','') is null or nullif(cfg->>'max_units','') is null
   or length(coalesce(cfg->>'terms_version','')) not between 1 and 80 or length(coalesce(cfg->>'terms_zh','')) not between 1 and 6000 or length(coalesce(cfg->>'terms_en','')) not between 1 and 12000
   or jsonb_typeof(cfg->'payment_methods') is distinct from 'object'
   or coalesce((cfg->>'max_unpaid_per_buyer')::int,0) not between 1 and 20
   or coalesce(cfg->>'report_grace_minutes','0')!~'^[0-9]{1,4}$' or ('0'||regexp_replace(coalesce(cfg->>'report_grace_minutes','0'),'[^0-9]','','g'))::numeric>1440
   or jsonb_typeof(cfg#>'{payment_methods,p8591,fee_percent}') is distinct from 'number'
   or (cfg#>>'{payment_methods,p8591,fee_percent}')::numeric<0 or (cfg#>>'{payment_methods,p8591,fee_percent}')::numeric>=30
   or (cfg#>>'{payment_methods,p8591,fee_percent}')::numeric*100<>trunc((cfg#>>'{payment_methods,p8591,fee_percent}')::numeric*100)
   or jsonb_typeof(cfg#>'{payment_methods,p8591,min_fee}') is distinct from 'number'
   or coalesce(cfg#>>'{payment_methods,p8591,min_fee}','')!~'^[0-9]{1,4}$' or (cfg#>>'{payment_methods,p8591,min_fee}')::int>1000
   or jsonb_typeof(cfg->'allow_guest_checkout') is distinct from 'boolean' or jsonb_typeof(cfg->'allow_buyer_cancel_unpaid') is distinct from 'boolean' or jsonb_typeof(cfg->'discord_notify') is distinct from 'boolean' then raise check_violation using message='Invalid checkout settings';end if;
  if (cfg->>'enabled')::boolean and (cardinality(private.checkout_methods(cfg))=0 or length(coalesce(cfg->>'turnstile_site_key','')) not between 10 and 100) then raise check_violation using message='Complete at least one payment method and CAPTCHA settings first';end if;
  update public.app_settings set value=cfg,updated_by=auth.uid(),updated_at=clock_timestamp() where key='self_checkout' returning * into s;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'app_setting','self_checkout','checkout_settings_saved','Owner reviewed checkout settings');
  return jsonb_build_object('config',s.value,'version',s.updated_at);
 end if;
 -- Owner list: filter by state and search by WJ code (any case), LINE name, LINE ID or email.
 if p_action='list' then
  perform private.checkout_expire_due();
  return (with rows as(
   select o.id,o.created_at,o.status,o.received_amount_twd,coalesce(o.cancellation_reason,'') reason,st.value meta,private.checkout_snapshot(o.id) snap
   from public.orders o join public.app_settings st on st.key='checkout_order:'||o.id::text),
  tagged as(select *,case when coalesce((meta->>'auto_cancelled')::boolean,false) then 'auto_cancelled'
    when status in('pending_review','awaiting_payment') and received_amount_twd=0 and private.checkout_is_overseas(meta->>'payment_method') and meta#>>'{overseas,contacted_at}' is null then 'awaiting_contact'
    when status in('pending_review','awaiting_payment') and received_amount_twd=0 and private.checkout_is_overseas(meta->>'payment_method') then 'contacted'
    when status in('pending_review','awaiting_payment') and received_amount_twd=0 and meta->>'payment_method'='p8591' and meta#>>'{p8591,opened_at}' is null then 'awaiting_store'
    when status in('pending_review','awaiting_payment') and received_amount_twd=0 and meta->>'payment_method'='p8591' then 'store_open'
    when status in('pending_review','awaiting_payment') and received_amount_twd=0 and meta ? 'payment_report' then 'reported'
    when status in('pending_review','awaiting_payment') and received_amount_twd=0 then 'awaiting'
    when status='arrived_for_check' then 'to_deliver' when status='completed' then 'completed'
    when status in('cancelled','refunded','refund_pending') then 'closed' else 'other' end state from rows)
  select jsonb_build_object(
   'counts',jsonb_build_object('awaiting_contact',count(*) filter(where state='awaiting_contact'),'contacted',count(*) filter(where state='contacted'),'awaiting_store',count(*) filter(where state='awaiting_store'),'store_open',count(*) filter(where state='store_open'),'awaiting',count(*) filter(where state='awaiting'),'reported',count(*) filter(where state='reported'),'auto_cancelled',count(*) filter(where state='auto_cancelled'),
    'to_deliver',count(*) filter(where state='to_deliver'),'completed',count(*) filter(where state='completed'),'closed',count(*) filter(where state='closed'),'all',count(*)),
   'orders',coalesce((select jsonb_agg(t.snap||jsonb_build_object('state',t.state,'report',t.meta->'payment_report','user_id',t.meta->>'user_id','checks',private.checkout_payment_checks(t.id),'settlement',t.meta->'settlement') order by t.created_at desc)
    from (select * from tagged x where (coalesce(p_payload->>'state','all')='all' or x.state=p_payload->>'state')
     and (coalesce(p_payload->>'q','')='' or upper(x.snap->>'code')=upper(btrim(p_payload->>'q')) or x.snap#>>'{contact,line_name}' ilike '%'||btrim(p_payload->>'q')||'%'
      or x.snap#>>'{contact,line_id}' ilike '%'||btrim(p_payload->>'q')||'%' or x.snap#>>'{contact,email}' ilike '%'||btrim(p_payload->>'q')||'%'
      or x.meta#>>'{p8591,member}'=regexp_replace(btrim(p_payload->>'q'),'^[Nn][Oo]\.?\s*',''))
     order by x.created_at desc limit 200) t),'[]'::jsonb))
  from tagged);
 end if;
 select * into ord from public.orders where id=(p_payload->>'id')::uuid for update;
 select * into s from public.app_settings where key='checkout_order:'||ord.id::text;
 if ord.id is null or s.key is null then raise no_data_found;end if;
 if p_action='detail' then return jsonb_build_object('snapshot',private.checkout_snapshot(ord.id),'report',s.value->'payment_report','reported_at',s.value->>'reported_at','user_id',s.value->>'user_id','checks',private.checkout_payment_checks(ord.id),'settlement',s.value->'settlement');end if;
 -- 海外單：Jacky 聯繫客人報價後按「已聯繫」，開始保留 24 小時（同一個時間點）。
 if p_action='contacted' then
  if not private.checkout_is_overseas(s.value->>'payment_method') then raise check_violation using message='Not an overseas order';end if;
  if s.value#>>'{overseas,contacted_at}' is not null then return private.checkout_snapshot(ord.id);end if;
  if ord.status not in('pending_review','awaiting_payment') or not coalesce((s.value->>'active')::boolean,false) then raise check_violation using message='Order is closed';end if;
  update public.app_settings set value=value||jsonb_build_object('overseas',jsonb_build_object('contacted_at',c.t,'contact_until',c.t+interval '24 hours'),'hold_until',c.t+interval '24 hours'),updated_at=now()
   from (select clock_timestamp() t) c where key=s.key;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'order',ord.id::text,'checkout_overseas_contacted','Owner contacted the overseas buyer; 24-hour hold started');
  return private.checkout_snapshot(ord.id);
 end if;
 if p_action='open_store' then
  if s.value->>'payment_method' is distinct from 'p8591' then raise check_violation using message='Not an 8591 order';end if;
  if s.value#>>'{p8591,opened_at}' is not null then return private.checkout_snapshot(ord.id);end if;
  if ord.status not in('pending_review','awaiting_payment') or not coalesce((s.value->>'active')::boolean,false) then raise check_violation using message='Order is closed';end if;
  -- One clock reading so the listing deadline and the stock hold end at exactly the same instant.
  update public.app_settings set value=jsonb_set(value,'{p8591}',(value->'p8591')||jsonb_build_object('opened_at',c.t,'store_until',c.t+interval '24 hours'))
   ||jsonb_build_object('hold_until',c.t+interval '24 hours'),updated_at=now() from (select clock_timestamp() t) c where key=s.key;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'order',ord.id::text,'checkout_8591_store_opened','Owner opened the 8591 listing; 24-hour hold started');
  return private.checkout_snapshot(ord.id);
 end if;
 -- One-click owner actions. Costs are optional: the shop does not track them, and an unknown cost stays null
 -- (reports then show the profit as unknown instead of inventing it).
 if p_action in('confirm_payment','complete','cancel') then
  if p_action='confirm_payment' and ord.status='arrived_for_check' or p_action='complete' and ord.status='completed' or p_action='cancel' and ord.status='cancelled' then return private.checkout_snapshot(ord.id);end if;
  if ord.updated_at is distinct from (p_payload->>'version')::timestamptz then raise sqlstate 'PT409' using message='Order changed';end if;
 end if;
 if p_action='confirm_payment' then
  -- Records the full order total as received now, then marks the order ready for delivery.
  if coalesce((s.value->>'auto_cancelled')::boolean,false) or ord.status not in('pending_review','awaiting_payment','paid_awaiting_purchase') or ord.refund_amount_twd<>0 then raise check_violation using message='Order is closed';end if;
  if ord.received_amount_twd=0 then
   if ord.status='pending_review' then update public.orders set status='awaiting_payment',updated_at=clock_timestamp() where id=ord.id;end if;
   -- 實收金額：預設＝訂單總額。少收的差額記手續費（fee_twd，收款照記總額）或折讓（private_adjustments_twd，收款記實收），不留尚待收款。
   got:=coalesce(nullif(p_payload->>'received','')::bigint,ord.public_subtotal_twd);gap:=ord.public_subtotal_twd-got;
   kind:=case when gap>0 then coalesce(nullif(p_payload->>'diff_kind',''),'fee') end;expr:=nullif(btrim(coalesce(p_payload->>'expr','')),'');
   if got<1 or gap<0 or kind not in('fee','discount') or expr!~'^[0-9+ -]{1,40}$' then raise check_violation using message='Received amount must be between 1 and the order total';end if;
   if kind='fee' then update public.orders set fee_twd=fee_twd+gap,updated_at=clock_timestamp() where id=ord.id;end if;
   if kind='discount' then
    perform set_config('wj.checkout_settle','on',true);
    update public.orders set private_adjustments_twd=private_adjustments_twd-gap,updated_at=clock_timestamp() where id=ord.id;
    perform set_config('wj.checkout_settle','',true);
   end if;
   insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private,reason)
   values(ord.id,'receipt',case when kind='discount' then got else ord.public_subtotal_twd end,clock_timestamp(),left(concat_ws(' ','自助下單',ord.public_code,s.value->>'payment_method',nullif(s.value#>>'{payment_report,last_five}',''),
    case when gap>0 then format('實收 %s%s（%s %s）',coalesce(expr||'=',''),got,case kind when 'fee' then '手續費' else '折讓' end,gap) end),500),
    case when gap>0 then format('後台確認收款：實收 NT$%s，%s NT$%s',got,case kind when 'fee' then '手續費' else '折讓' end,gap) else '後台一鍵確認收款（訂單全額）' end);
   update public.app_settings set value=value||jsonb_build_object('settlement',jsonb_build_object('received',got,'gap',gap,'kind',kind,'expr',expr,'at',clock_timestamp())),updated_at=now() where key=s.key;
   perform private.sync_order_money(ord.id);
   select * into ord from public.orders where id=ord.id;
  end if;
  if ord.received_amount_twd<>ord.public_subtotal_twd+ord.private_adjustments_twd then raise check_violation using message='Received amount differs from the order total';end if;
  update public.orders set status='arrived_for_check',updated_at=clock_timestamp() where id=ord.id;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'order',ord.id::text,'checkout_payment_confirmed','Owner confirmed the full payment; ready for delivery');
  return private.checkout_snapshot(ord.id);
 end if;
 if p_action='complete' then
  perform private.admin_complete_order_and_deduct_stock(ord.id,gen_random_uuid());
  return private.checkout_snapshot(ord.id);
 end if;
 if p_action='cancel' then
  if ord.status not in('pending_review','awaiting_payment') or ord.received_amount_twd<>0 then raise check_violation using message='Paid orders need the refund workflow';end if;
  if length(btrim(coalesce(p_payload->>'reason',''))) not between 2 and 500 then raise check_violation using message='A cancellation reason is required';end if;
  update public.orders set status='cancelled',cancelled_at=clock_timestamp(),cancellation_reason=btrim(p_payload->>'reason'),updated_at=clock_timestamp() where id=ord.id;
  update public.app_settings set value=value||'{"active":false}'::jsonb,updated_at=now() where key=s.key;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'order',ord.id::text,'checkout_cancelled_by_owner',btrim(p_payload->>'reason'));
  return private.checkout_snapshot(ord.id);
 end if;
 if p_action<>'ready' then raise invalid_parameter_value;end if;
 if ord.status='arrived_for_check' then return private.checkout_snapshot(ord.id);end if;
 if ord.updated_at is distinct from (p_payload->>'version')::timestamptz then raise sqlstate 'PT409' using message='Order changed';end if;
 if ord.status in('cancelled','completed','refunded','refund_pending') or ord.received_amount_twd<>ord.public_subtotal_twd+ord.private_adjustments_twd or ord.refund_amount_twd<>0 then raise check_violation using message='Confirm full actual payment first';end if;
 -- Costs are optional; an unknown cost stays null and is never invented as zero.
 for i in select * from public.order_items where order_id=ord.id order by product_id loop
  cost:=coalesce((p_payload->'costs'->>i.id::text)::numeric,i.unit_cost_snapshot_twd);
  if cost<0 or cost>9999999999.99 or cost<>round(cost,2) then raise check_violation using message='Confirm all actual unit costs';end if;
  update public.order_items set unit_cost_snapshot_twd=cost where id=i.id;
 end loop;
 update public.orders set status='arrived_for_check',updated_at=clock_timestamp() where id=ord.id;
 insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'order',ord.id::text,'checkout_ready','Actual payment and costs verified; ready for manual delivery');
 return private.checkout_snapshot(ord.id);
end $$;
revoke all on function private.admin_checkout(text,jsonb) from public,anon;
grant execute on function private.admin_checkout(text,jsonb) to authenticated;
create function public.admin_checkout(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.admin_checkout(p_action,p_payload);$$;
revoke all on function public.admin_checkout(text,jsonb) from public,anon;
grant execute on function public.admin_checkout(text,jsonb) to authenticated;

-- Wrap the existing fulfillment implementation without replacing its ledger logic.
alter function private.admin_complete_order_and_deduct_stock(uuid,uuid) rename to complete_order_before_checkout;
-- The shop does not track costs: delivery no longer requires a cost snapshot (unknown costs stay null).
do $patch$
declare def text;fixed text;
begin
 select pg_get_functiondef('private.complete_order_before_checkout(uuid,uuid)'::regprocedure) into def;
 fixed:=regexp_replace(def,'\s+or i\.unit_cost_snapshot_twd is null','');
 if fixed=def then raise exception 'cost check not found in complete_order_before_checkout';end if;
 fixed:=replace(fixed,'unconfirmed price, missing cost snapshot, or unavailable product','unconfirmed price or unavailable product');
 execute fixed;
end $patch$;
create function private.admin_complete_order_and_deduct_stock(p_order_id uuid,p_idempotency_key uuid)
returns table(completed_order_id uuid,resulting_status public.order_status,movements_created integer)
language plpgsql security definer set search_path='' as $$
declare ord public.orders;i record;
begin
 if auth.uid() is null or not private.is_store_admin() then raise insufficient_privilege;end if;
 select * into ord from public.orders where id=p_order_id for update;
 if exists(select 1 from public.app_settings where key='checkout_order:'||p_order_id::text) then
  if ord.received_amount_twd<>ord.public_subtotal_twd+ord.private_adjustments_twd or ord.refund_amount_twd<>0 then raise check_violation using message='Confirm full actual payment first';end if;
  perform 1 from public.inventory_balances where product_id in(select product_id from public.order_items where order_id=p_order_id) order by product_id for update;
  update public.app_settings set value=jsonb_set(value,'{active}','false'),updated_at=now() where key='checkout_order:'||p_order_id::text;
 end if;
 return query select * from private.complete_order_before_checkout(p_order_id,p_idempotency_key);
end $$;
revoke all on function private.admin_complete_order_and_deduct_stock(uuid,uuid) from public,anon;
grant execute on function private.admin_complete_order_and_deduct_stock(uuid,uuid) to authenticated;
-- Existing public SQL wrapper dependencies may stay bound to the renamed OID. Rebind explicitly.
create or replace function public.admin_complete_order_and_deduct_stock(p_order_id uuid,p_idempotency_key uuid)
returns table(completed_order_id uuid,resulting_status public.order_status,movements_created integer)
language sql security invoker set search_path='' as $$select * from private.admin_complete_order_and_deduct_stock(p_order_id,p_idempotency_key);$$;
revoke all on function private.complete_order_before_checkout(uuid,uuid) from public,anon,authenticated;
create or replace function private.storefront_catalog(p_offset integer,p_limit integer)
returns setof jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
 'id',p.id,'sku',p.sku,'name',p.name_zh,'name_en',p.name_en,'aliases',p.aliases,'dex',p.pokedex_number,'dex_numbers',p.pokedex_numbers,
 'description',p.description_public,'price',case when p.price_is_inquiry then null else p.public_price_twd end,
 'status',case when p.supply_status in('available','low_stock')and b.quantity_on_hand=0 then 'sold_out' when p.supply_status in('available','low_stock')and b.quantity_on_hand>0 and(p.supply_status='low_stock'or b.quantity_on_hand<=p.low_stock_threshold)then 'low_stock'else p.supply_status::text end,
 'stock_quantity',case when p.supply_status in('available','low_stock','sold_out')then b.quantity_on_hand end,
 'is_low_stock',coalesce(p.supply_status in('available','low_stock')and b.quantity_on_hand>0 and(p.supply_status='low_stock'or b.quantity_on_hand<=p.low_stock_threshold),false),
 'first_stocked_at',p.first_stocked_at,
 'first_published_at',p.first_published_at,
 'hot_rank',p.hot_rank,
 'tags',coalesce((select jsonb_agg(c.name order by c.sort_order,c.id)from public.category_assignments a join public.product_categories c on c.id=a.category_id where a.product_id=p.id),'[]'::jsonb),
 'images',coalesce((select jsonb_agg(jsonb_build_object('path',i.public_path,'alt',i.alt_text)order by i.sort_order,i.id)from public.product_images i where i.product_id=p.id and i.is_approved and i.public_path is not null),'[]'::jsonb))
 from public.products p
 left join public.inventory_balances raw_balance on raw_balance.product_id=p.id
 left join lateral(
  select greatest(raw_balance.quantity_on_hand-private.checkout_held(p.id),0)::int quantity_on_hand
  where raw_balance.quantity_on_hand is not null
 ) b on true
 where p.is_live and p.publication_status='published'
 order by p.manual_sort_order,p.id limit least(greatest(coalesce(p_limit,100),1),100)offset least(greatest(coalesce(p_offset,0),0),20000);
$$;

commit;
