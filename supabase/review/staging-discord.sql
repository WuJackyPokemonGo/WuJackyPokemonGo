-- TEST PROJECT ONLY (wujacky-staging, qhebuuydevjgpjhqeoxm). Never run against production.
-- Production delivers Discord notices through supabase/production/maintenance.sql, which also runs
-- the daily backups and points at the production URL, so it cannot be copied here. This is the
-- notifications-only part, with the same maintenance_work protocol the store-maintenance worker
-- uses, so the real worker and the real wj_discord_webhook Vault secret are what get tested.
-- Nothing is sent until Jacky stores his webhook in Vault and turns discord_enabled on.
create extension if not exists pg_net;
create extension if not exists pg_cron;
grant usage on schema private to service_role;
alter table private.notification_outbox enable row level security;
select vault.create_secret(replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''),'wj_maintenance_token','Test project maintenance endpoint authentication')
 where not exists(select 1 from vault.secrets where name='wj_maintenance_token');
insert into public.app_settings(key,value) values('jobs','{"discord_enabled":false}') on conflict(key) do nothing;

create function private.maintenance_work(p_token text,p_action text,p_payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare expected text;hook text;notifications jsonb;
begin
 select decrypted_secret into expected from vault.decrypted_secrets where name='wj_maintenance_token' limit 1;
 if expected is null or p_token is null or p_token<>expected then raise insufficient_privilege using message='Invalid maintenance authentication';end if;
 if p_action='claim' then
  if coalesce((select (value->>'discord_enabled')::boolean from public.app_settings where key='jobs'),false) then
   select decrypted_secret into hook from vault.decrypted_secrets where name='wj_discord_webhook' limit 1;
   if hook is not null then
    with picked as(select id from private.notification_outbox where delivered_at is null and attempts<3 and next_attempt_at<=now() and coalesce(lease_until,'-infinity')<now() order by id for update skip locked limit 10),
    claimed as(update private.notification_outbox n set lease_until=now()+interval '2 minutes' from picked p where n.id=p.id returning n.*)
    select coalesce(jsonb_agg(jsonb_build_object('id',id::text,'payload',payload)),'[]') into notifications from claimed;
   end if;
  end if;
  return jsonb_build_object('backup',null,'notifications',coalesce(notifications,'[]'),'webhook',hook,'retention_days',30);
 elsif p_action='notification_result' then
  update private.notification_outbox set attempts=attempts+1,last_status=left(p_payload->>'status',40),delivered_at=case when p_payload->>'status'='delivered' then now() else null end,next_attempt_at=now()+interval '30 minutes',lease_until=null where id=(p_payload->>'id')::bigint;
  return jsonb_build_object('saved',true);
 elsif p_action='retention' then
  delete from private.notification_outbox where created_at<now()-interval '30 days';
  return jsonb_build_object('expired_manifests','[]'::jsonb,'keep_media','[]'::jsonb);
 end if;
 raise invalid_parameter_value;
end $$;
create function public.maintenance_work(p_token text,p_action text,p_payload jsonb default '{}') returns jsonb language sql set search_path='' as $$select private.maintenance_work(p_token,p_action,p_payload);$$;
revoke all on function private.maintenance_work(text,text,jsonb),public.maintenance_work(text,text,jsonb) from public,anon,authenticated;
grant execute on function private.maintenance_work(text,text,jsonb),public.maintenance_work(text,text,jsonb) to service_role;

-- Calls the TEST project's store-maintenance only when there is something to deliver.
create function private.kick_notifications() returns bigint language plpgsql security definer set search_path='' as $$
declare token text;request_id bigint;
begin
 perform private.checkout_expire_due();
 if not coalesce((select (value->>'discord_enabled')::boolean from public.app_settings where key='jobs'),false)
  or not exists(select 1 from vault.secrets where name='wj_discord_webhook')
  or not exists(select 1 from private.notification_outbox where delivered_at is null and attempts<3 and next_attempt_at<=now()) then return null;end if;
 select decrypted_secret into token from vault.decrypted_secrets where name='wj_maintenance_token' limit 1;
 select net.http_post(url:='https://qhebuuydevjgpjhqeoxm.supabase.co/functions/v1/store-maintenance',headers:=jsonb_build_object('Content-Type','application/json','x-maintenance-token',token),body:='{}'::jsonb,timeout_milliseconds:=60000) into request_id;
 return request_id;
end $$;
revoke all on function private.kick_notifications() from public,anon,authenticated;
select cron.schedule('wj-staging-notifications','*/5 * * * *',$$select private.kick_notifications()$$);
