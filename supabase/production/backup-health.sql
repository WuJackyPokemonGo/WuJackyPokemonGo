-- Public, read-only backup health summary for the hourly GitHub health check.
-- Exposes only dates, state and an error code (no paths, sizes, document data or tokens).
create or replace function public.backup_health()returns jsonb language sql stable security definer set search_path=''as $$
 select jsonb_build_object(
  'enabled',coalesce((select (value->>'backup_enabled')::boolean from public.app_settings where key='jobs'),false),
  'today',(now()at time zone'Asia/Taipei')::date,
  'last_success_day',(select max(day)from private.backup_runs where state='completed'),
  'latest_day',(select max(day)from private.backup_runs),
  'latest_state',(select state from private.backup_runs order by day desc limit 1),
  'latest_error',(select error_code from private.backup_runs order by day desc limit 1));
$$;
revoke all on function public.backup_health()from public;
grant execute on function public.backup_health()to anon,authenticated;
