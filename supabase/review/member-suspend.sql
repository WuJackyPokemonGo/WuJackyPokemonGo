-- 會員停權（Jacky 12/06）：後台「客人名單 → 網站會員」看得到全部帳號（含管理員），可停權／解除停權。
-- 正式套用：migration member_suspend_20261206。canonical 在 supabase/review/self-checkout.sql。
-- 停權＝members Edge Function 先記在 customer_accounts.suspended_at，再用 Supabase Auth 封鎖登入（ban）。
-- 就算封鎖還沒生效（已登入的人手上的 token 最多 1 小時），self_checkout 也會擋：停權會員不能下單、回報付款或查訂單。
-- 管理員不能被停權（避免把自己鎖在外面）。舊訂單不動。只有 service role（Edge Function）能呼叫 member_suspend_mark。
alter table public.customer_accounts add column if not exists suspended_at timestamptz;
alter table public.customer_accounts add column if not exists suspended_reason text check(suspended_reason is null or length(suspended_reason)<=200);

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

do $patch$
declare src text;
 l text:=$a$'must_change_password',a.must_change_password,'created_at',a.created_at,$a$;
 u text:=$b$ uid:=(p_payload->>'user_id')::uuid;$b$;
 g text:=$c$  if account.must_change_password and p_action not in('config','throttle') then raise sqlstate 'PT428' using message='Change your temporary password first';end if;$c$;
begin
 src:=pg_get_functiondef('private.admin_members(text,jsonb)'::regprocedure);
 if position('suspended_at' in src)=0 then
  if position(l in src)=0 or position(u in src)=0 then raise exception 'admin_members anchors not found';end if;
  src:=replace(src,l,$a$'must_change_password',a.must_change_password,'suspended_at',a.suspended_at,'suspended_reason',a.suspended_reason,
   'is_admin',exists(select 1 from public.admin_profiles p where p.user_id=a.user_id),'created_at',a.created_at,$a$);
  src:=replace(src,u,$b$ if p_action='admins' then
  select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'email',x.email,'created_at',x.created_at) order by x.created_at),'[]')
  into r from public.admin_profiles p left join auth.users x on x.id=p.user_id;
  return r;
 end if;
 uid:=(p_payload->>'user_id')::uuid;$b$);
  execute src;
 end if;
 src:=pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure);
 if position('Account suspended' in src)=0 then
  if position(g in src)=0 then raise exception 'self_checkout anchor not found';end if;
  src:=replace(src,g,g||$c$
  if account.suspended_at is not null and p_action not in('config','throttle') then raise sqlstate 'PT403' using message='Account suspended';end if;$c$);
  execute src;
 end if;
end $patch$;
