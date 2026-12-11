-- 客人自己改資料的提醒（Jacky 12/11）：客人在會員中心改 LINE 名稱／LINE ID／FB，後台要看得到，
-- 不然 Jacky 會以為還是原本的名字。名單卡片顯示「改名／改資料」標籤＋原名，按「知道了」才消失；紀錄永久保留。
-- 需要先套用 member-admin-edit.sql。canonical：self-checkout.sql。已套用就跳過（可重跑）。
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

do $patch$
declare src text;
 a1 text:=$a1$   'admin_nickname',n.nickname,'admin_note',n.note,
$a1$;
 a2 text:=$a2$ -- 後台編輯會員（member-admin-edit.sql，Jacky 12/11）：改客人的$a2$;
begin
 src:=pg_get_functiondef('private.admin_members(text,jsonb)'::regprocedure);
 if position('member_profile_changes' in src)=0 then
  if position(a1 in src)=0 or position(a2 in src)=0 then raise exception 'admin_members anchors not found';end if;
  src:=replace(src,a1,a1||$b1$   'unseen_changes',(select coalesce(jsonb_agg(jsonb_build_object('at',c.changed_at,'before',c.before_data,'after',c.after_data) order by c.changed_at),'[]') from private.member_profile_changes c where c.user_id=a.user_id and c.changed_at>coalesce(n.changes_seen_at,'-infinity')),
$b1$);
  src:=replace(src,a2,$b2$ -- 客人改資料紀錄（member-profile-changes.sql，Jacky 12/11）：'history' 列出客人自己改的＋後台改的；'seen' 是「知道了」。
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
$b2$||a2);
  execute src;
 end if;
end $patch$;
