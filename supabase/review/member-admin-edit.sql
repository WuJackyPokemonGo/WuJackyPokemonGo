-- 後台編輯會員（Jacky 12/11）：客人名單的會員頁可以改客人的 LINE 名稱／LINE ID／FB，
-- 另加只有後台看得到的「備註名」「備註」（有些客人名字是表情符號、沒加 LINE，怕認錯人）。
-- 備註放 private.member_admin_notes，客人讀不到；admin_members('list') 多回 admin_nickname、admin_note，搜尋也找得到。
-- admin_members('update')：只改 payload 有給的欄位，前後資料寫 audit_logs。Email 不改；舊訂單聯絡資料不動。
-- canonical：self-checkout.sql。已套用就跳過（可重跑）。
create table if not exists private.member_admin_notes(
 user_id uuid primary key references public.customer_accounts(user_id) on delete cascade,
 nickname text check(nickname is null or length(btrim(nickname)) between 1 and 50),
 note text check(note is null or length(note)<=500),
 updated_at timestamptz not null default now());
revoke all on table private.member_admin_notes from public,anon,authenticated;

do $patch$
declare src text;
 a1 text:=$a1$   'is_admin',exists(select 1 from public.admin_profiles p where p.user_id=a.user_id),'created_at',a.created_at,
$a1$;
 a2 text:=$a2$   where s.value->>'user_id'=a.user_id::text and o.status in('paid_awaiting_purchase','ordered_from_supplier','arrived_for_check','completed')) st on true
$a2$;
 a3 text:=$a3$or a.line_name ilike '%'||(p_payload->>'q')||'%';$a3$;
 a4 text:=$a4$ raise invalid_parameter_value using message='Unknown member action';$a4$;
begin
 src:=pg_get_functiondef('private.admin_members(text,jsonb)'::regprocedure);
 if position('member_admin_notes' in src)=0 then
  if position(a1 in src)=0 or position(a2 in src)=0 or position(a3 in src)=0 or position(a4 in src)=0 then raise exception 'admin_members anchors not found';end if;
  src:=replace(src,a1,a1||$b1$   'admin_nickname',n.nickname,'admin_note',n.note,
$b1$);
  src:=replace(src,a2,a2||$b2$  -- 後台備註名／備註（member-admin-edit.sql，Jacky 12/11）：只有後台看得到，搜尋也找得到。
  left join private.member_admin_notes n on n.user_id=a.user_id
$b2$);
  src:=replace(src,a3,$b3$or a.line_name ilike '%'||(p_payload->>'q')||'%'
   or a.fb_name ilike '%'||(p_payload->>'q')||'%' or n.nickname ilike '%'||(p_payload->>'q')||'%' or n.note ilike '%'||(p_payload->>'q')||'%';$b3$);
  src:=replace(src,a4,$b4$ -- 後台編輯會員（member-admin-edit.sql，Jacky 12/11）：改客人的 LINE 名稱／LINE ID／FB，以及只有後台看得到的備註名／備註。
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
$b4$||a4);
  execute src;
 end if;
end $patch$;
