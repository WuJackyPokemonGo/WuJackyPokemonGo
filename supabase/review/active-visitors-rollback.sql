-- 退回 active-visitors.sql（草稿，尚未執行）。統計函式改回原本的寫法，原有的統計數字不動。可重跑。
-- 記錄本來就只有最近 5 分鐘，一起刪除。退回後後台不顯示「正在逛」。
begin;
set local lock_timeout='5s';
do $patch$
declare f constant text:='private.track_store_event(text,uuid,uuid,uuid,text)';
 add constant text:=$b$
 perform private.touch_active_visitor(secret,p_session,headers->>'user-agent');$b$;
 src text;
begin
 if to_regprocedure(f) is null then raise exception 'active-visitors rollback: % not found',f;end if;
 src:=pg_get_functiondef(f::regprocedure);
 if position('touch_active_visitor' in src)=0 then return;end if;
 if (length(src)-length(replace(src,add,'')))/length(add)<>1 or position('touch_active_visitor' in replace(src,add,''))>0 then raise exception 'active-visitors rollback: text not found exactly once in %',f;end if;
 execute replace(src,add,'');
end $patch$;
do $cron$begin
 if to_regclass('cron.job') is not null then
  execute $c$select cron.unschedule(jobid) from cron.job where jobname='wj-active-visitors-cleanup'$c$;
 end if;
end $cron$;
drop function if exists public.admin_active_visitors();
drop function if exists private.admin_active_visitors();
drop function if exists private.touch_active_visitor(text,uuid,text);
drop table if exists private.active_visitors;
commit;
