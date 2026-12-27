-- 會員中心 P2：聯絡管道、LINE 對應、客戶名單需要的伺服器端欄位
-- （2026-12-17 草稿，尚未執行；需先套用 member-numbers.sql。回復：member-contacts-rollback.sql）
--
-- - 只有 Jacky 本人可讀寫（owner_roster，檢查方式與 owner_members 相同）；客人、另一位管理員、前台都讀不到。
-- - 不串接 LINE API、不改 LINE 好友名稱、不發訊息。「人工核對」和「正式 LINE 帳號綁定」分開記錄；本輪綁定一律為否。
-- - 不依同名或相似 Email 自動認定同一人：核對狀態只能由 Jacky 手動標記。
-- - 客戶備註（member_admin_notes.note）不在這裡改；後台「產生備註文字」只在前面加一段，不覆蓋原內容（經既有 admin_members('update')）。
-- - 最近登入取 auth.users.last_sign_in_at（Supabase 只在登入時更新，Token 自動更新不會更新它【未在正式確認】）。
begin;
-- 會鎖到會員相關資料表。等不到鎖就整份退回，不讓會員註冊、改資料一起等；請在人少的時候執行，逾時就稍後再試。
set local lock_timeout='5s';

create table if not exists private.member_contacts(
 user_id uuid primary key references public.customer_accounts(user_id) on delete cascade,
 primary_channel text not null default 'unconfirmed' check(primary_channel in('official_line','facebook','instagram','email','p8591','other','unconfirmed')),
 line_original_name text check(line_original_name is null or length(btrim(line_original_name)) between 1 and 100),
 line_custom_name text check(line_custom_name is null or length(btrim(line_custom_name)) between 1 and 100),
 verify_status text not null default 'unverified' check(verify_status in('unverified','manual_verified')),
 verified_at timestamptz,
 verified_by uuid,
 line_bound boolean not null default false check(line_bound=false), -- 正式 LINE 綁定：本輪不做，保留欄位
 updated_at timestamptz not null default now(),
 check((verify_status='manual_verified')=(verified_at is not null)));
revoke all on table private.member_contacts from public,anon,authenticated;
-- 訂單編號只存在 orders.public_code（自助下單時產生，全大寫、不重複），app_settings 的 checkout_order 沒有這個欄位；搜尋時用訂單 ID 關聯。

create or replace function private.owner_roster(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;uid uuid;before jsonb;ch text;
begin
 if not private.is_store_owner() then raise insufficient_privilege;end if;
 if p_action='list' then
  -- 每位會員：最近登入、最近一張單的時間、成交（已收款以上）張數、聯絡管道。金額與次數沿用 admin_members 的定義，這裡不重算。
  select coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'last_sign_in_at',u.last_sign_in_at,'last_order_at',o.last_at,
   'primary_channel',coalesce(c.primary_channel,'unconfirmed'),'line_original_name',c.line_original_name,'line_custom_name',c.line_custom_name,
   'verify_status',coalesce(c.verify_status,'unverified'),'verified_at',c.verified_at,'line_bound',coalesce(c.line_bound,false))),'[]')
  into r from public.customer_accounts a left join auth.users u on u.id=a.user_id left join private.member_contacts c on c.user_id=a.user_id
  left join lateral (select max(x.created_at) last_at from public.orders x join public.app_settings s on s.key='checkout_order:'||x.id::text where s.value->>'user_id'=a.user_id::text) o on true;
  return r;
 end if;
 if p_action='find_order' then
  -- 訂單編號（自助下單代碼）→ 會員 user_id；找不到回 null。完全相符、不分大小寫。
  select s.value->>'user_id' into ch from public.orders x join public.app_settings s on s.key='checkout_order:'||x.id::text where x.public_code=upper(btrim(p_payload->>'code')) limit 1;
  return to_jsonb(ch);
 end if;
 if p_action='save_contact' then
  uid:=(p_payload->>'user_id')::uuid;
  if not exists(select 1 from public.customer_accounts where user_id=uid) then raise no_data_found using message='Member not found';end if;
  select to_jsonb(c) into before from private.member_contacts c where c.user_id=uid;
  insert into private.member_contacts as c(user_id) values(uid) on conflict(user_id) do nothing;
  update private.member_contacts set
   primary_channel=case when p_payload ? 'primary_channel' then p_payload->>'primary_channel' else primary_channel end,
   line_original_name=case when p_payload ? 'line_original_name' then nullif(btrim(coalesce(p_payload->>'line_original_name','')),'') else line_original_name end,
   line_custom_name=case when p_payload ? 'line_custom_name' then nullif(btrim(coalesce(p_payload->>'line_custom_name','')),'') else line_custom_name end,
   -- 只有明確給 verified=true 才標「已人工核對」；給 false 取消。沒給就不動。
   verify_status=case when p_payload ? 'verified' then case when (p_payload->>'verified')::boolean then 'manual_verified' else 'unverified' end else verify_status end,
   verified_at=case when p_payload ? 'verified' then case when (p_payload->>'verified')::boolean then now() else null end else verified_at end,
   verified_by=case when p_payload ? 'verified' then case when (p_payload->>'verified')::boolean then auth.uid() else null end else verified_by end,
   updated_at=now()
  where user_id=uid;
  -- 紀錄寫在 Jacky 專用的 private.owner_audit（member-numbers.sql 建立）；不寫 public.audit_logs，另一位管理員與後台備份都讀不到。
  insert into private.owner_audit(actor,user_id,action,reason,before_data,after_data)
  select auth.uid(),uid,'member_contact_saved','Owner updated contact channel',before,to_jsonb(c) from private.member_contacts c where c.user_id=uid;
  select to_jsonb(c) into r from private.member_contacts c where c.user_id=uid;
  return r;
 end if;
 raise invalid_parameter_value using message='Unknown roster action';
end$$;
revoke all on function private.owner_roster(text,jsonb) from public,anon;
grant execute on function private.owner_roster(text,jsonb) to authenticated;
create or replace function public.owner_roster(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.owner_roster(p_action,p_payload);$$;
revoke all on function public.owner_roster(text,jsonb) from public,anon;
grant execute on function public.owner_roster(text,jsonb) to authenticated;

commit;
