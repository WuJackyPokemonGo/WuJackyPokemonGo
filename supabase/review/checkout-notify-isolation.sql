-- 通知失敗不得卡住取消、下單、付款回報：第 2 版（第十階段 V3 P0-2，2026-12-19 草稿）。
-- 尚未在測試或正式環境執行；只在本機 PGlite 假資料驗證過（tests/checkout-notify-isolation.test.mjs）。正式套用需 Jacky 另外批准。
--
-- 第 1 版（#204，12/17）的問題與這版的修法：
--   1. payment-grace.sql 等「讀函式內容再字串替換」的修補檔，碰到外殼找不到錨點而整檔失敗
--      → 新增 private.checkout_isolation_unwrap()：修補檔開頭先拆外殼（換回原函式），結尾再 private.checkout_isolation_wrap()。
--        payment-grace.sql 已加上這兩段（函式不存在時跳過，所以沒套本檔也能照跑）。
--        overseas-orders.sql、p8591-region.sql 是已上正式的 migration，檔案不改；要重跑時照下面「之後要重跑修補檔」手動拆、包。
--   2. 之後有人用 create or replace 蓋掉外殼（重跑 F 檔、重貼 canonical 的函式）時，第 1 版看到 *_unsafe 已存在就跳過，隔離默默消失
--      → 不再用「名稱存在」判斷。外殼內容帶固定標記「checkout-notify-isolation:v2 wrapper」，wrap() 逐一檢查：
--        有標記＋有 *_unsafe ＝ 正常；沒標記 ＝ 名稱上是新的真實函式 → 刪掉過時的 *_unsafe、把新的改名、重建外殼。
--   3. 第 1 版不知道有沒有生效 → private.checkout_isolation_status() 列出每個函式的狀態；
--      private.checkout_isolation_assert() 有任何必要函式不是 ok 就報錯，套用後與每日檢查都可以跑。
--   4. 逾時取消整輪失敗時只回 0，看不出是「沒有要取消」還是「失敗」
--      → 改回 -1，並在 checkout_failures 記下失敗當下仍逾時未取消的訂單數（last_context.overdue_active），資料庫也會留 warning。
--
--   5.（12/26）逾時取消改成每筆各自處理：一筆失敗只跳過那一筆，其他照常取消；取消前先鎖住並重讀訂單，
--      已回報付款或還沒到期就跳過。有失敗時寫進 checkout_failures，並且每天最多發一則系統提醒（只有筆數，沒有客人資料）。
--
-- 不變的部分：
--   - 外殼只攔「通知、提醒」與「逾時取消整輪」的錯誤。下單、付款回報、取消等核心動作本身出錯，照樣報錯、整筆回滾，不會當成功。
--   - 外殼內的錯誤只回滾外殼那一層（子交易），外面已完成的下單、回報照常成立。
--   - 不複製任何函式內容：外殼呼叫原函式，原函式只改名，所以正式庫和 repo 有差異也會原樣保留。
--     例外是逾時取消（第 5 點）：在原函式插入兩段，找不到插入位置就整份中止、什麼都不改；退回檔會拿掉這兩段。
--   - 權限：外殼沿用原函式的執行權限（逐一複製），*_unsafe 只留擁有者，客人、匿名、service_role 都不能直接呼叫。
--   - 防重複：取消仍是 for update skip locked＋active=false；庫存保留是即時算的（checkout_held），不會重複加回；通知 dedupe_key 唯一。
--
-- 套用順序（正式）：放在所有會修改這些函式內容的檔案之後。之後才補的修補檔，開頭結尾都會自己拆、包。
--   1) self-checkout.sql 及既有修補（payment-grace、overseas-orders、p8591-region、F 檔……）
--   2) 本檔（可重跑）
--   3) select private.checkout_isolation_assert();   -- 沒報錯才算完成；本檔結尾也會跑一次
-- 之後要重跑會讀函式內容再替換的修補檔（overseas-orders、p8591-region 或新的修補）：
--   select private.checkout_isolation_unwrap();  →  執行修補檔  →  select private.checkout_isolation_wrap(); select private.checkout_isolation_assert();
--   忘了拆就重跑：修補檔會因找不到錨點整檔失敗、什麼都不改（安全），照上面步驟再跑一次即可。
--   有人用 create or replace 直接蓋掉外殼：assert 會報出哪個函式 unwrapped，重跑本檔即修好。
-- F 檔（checkout-safety-f1-f3-f4-f5.sql，6992640）：它用 create or replace 重建 checkout_notify_cancelled、checkout_followup_reminders，
--   所以「本檔 → F 檔」之後一定要再跑本檔（或 wrap＋assert）。建議 F 檔結尾加這一行（有隔離就重包並檢查，沒有就跳過）：
--   do $$begin if to_regprocedure('private.checkout_isolation_wrap()') is not null then perform private.checkout_isolation_wrap();perform private.checkout_isolation_assert();end if;end$$;
--   本機 PGlite 驗證：tests/checkout-notify-isolation-f-order.test.mjs（Dot V3 的 8 種順序＋通知故障）。
-- 回復：checkout-notify-isolation-rollback.sql（換回原函式、刪掉輔助函式，保留 checkout_failures 紀錄）。
begin;
set local lock_timeout='5s';

create table if not exists private.checkout_failures(
 key text primary key,              -- 例如 checkout_notify:checkout_order:<訂單 id>、checkout_expire_due
 fn text not null,                  -- 出錯的函式
 first_at timestamptz not null default now(),
 last_at timestamptz not null default now(),
 count integer not null default 1,
 last_error text not null,          -- sqlstate＋訊息，最多 500 字；不寫 payload、Email、截圖
 resolved_at timestamptz            -- 預留給後台標記已處理
);
alter table private.checkout_failures add column if not exists last_context jsonb;
revoke all on table private.checkout_failures from public,anon,authenticated;

-- 第 1 版是四個參數；第 2 版多一個 context。
drop function if exists private.checkout_record_failure(text,text,text,text);
create or replace function private.checkout_record_failure(p_key text,p_fn text,p_state text,p_message text,p_context jsonb default null) returns void
language plpgsql security definer set search_path='' as $$
begin
 insert into private.checkout_failures as f(key,fn,last_error,last_context) values(left(p_key,200),p_fn,left(coalesce(p_state,'')||' '||coalesce(p_message,''),500),p_context)
 on conflict(key) do update set last_at=now(),count=f.count+1,last_error=excluded.last_error,last_context=excluded.last_context,resolved_at=null;
exception when others then
 -- 連錯誤紀錄都寫不進去時，只留資料庫警告，絕不往外丟錯。
 raise warning 'checkout_record_failure failed for %: % %',p_key,sqlstate,sqlerrm;
end $$;
revoke all on function private.checkout_record_failure(text,text,text,text,jsonb) from public,anon,authenticated;

-- 逾時取消失敗時，還有幾筆該取消卻沒取消（不依賴其他修補檔；算不出來就回 null，不會再出錯）。
create or replace function private.checkout_overdue_active() returns integer language plpgsql stable security definer set search_path='' as $$
begin
 return (select count(*) from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
  where o.status in('pending_review','awaiting_payment') and o.received_amount_twd=0 and not (s.value ? 'payment_report')
  and coalesce((s.value->>'active')::boolean,false)
  and (s.value->>'hold_until')::timestamptz+make_interval(mins=>coalesce((s.value->>'report_grace_minutes')::int,0))<=now());
exception when others then return null;
end $$;
revoke all on function private.checkout_overdue_active() from public,anon,authenticated;

-- 這張單現在是不是真的逾時（還在保留、沒回報、回報期限已過）。和 checkout_overdue_active 同一個算法。
create or replace function private.checkout_overdue(m jsonb) returns boolean language sql stable set search_path='' as $$
 select coalesce(not (m ? 'payment_report') and coalesce((m->>'active')::boolean,false)
  and (m->>'hold_until')::timestamptz+make_interval(mins=>coalesce((m->>'report_grace_minutes')::int,0))<=now(),false)
$$;
revoke all on function private.checkout_overdue(jsonb) from public,anon,authenticated;

-- 逾時取消有失敗時的提醒：台灣時間每天最多一則，只寫筆數。舊版通知程式會顯示成一般「系統提醒」。
create or replace function private.checkout_expire_alert(p_failed integer) returns void language plpgsql security definer set search_path='' as $$
declare today text:=to_char(now() at time zone 'Asia/Taipei','YYYY-MM-DD');
begin
 if not coalesce((select (value->>'discord_notify')::boolean from public.app_settings where key='self_checkout'),false) then return;end if;
 insert into private.notification_outbox(dedupe_key,payload) values('checkout_expire_failed:'||today,
  jsonb_build_object('type','checkout_expire_failed','code','AUTO_CANCEL_FAILED','day',today,'count',p_failed)) on conflict(dedupe_key) do nothing;
exception when others then
 raise warning 'checkout_expire_alert failed: % %',sqlstate,sqlerrm;
end $$;
revoke all on function private.checkout_expire_alert(integer) from public,anon,authenticated;

-- 要包的函式。required=false 的是 F 檔才有的函式，存在才包。on_fail 是外殼攔到錯誤時的回傳值。
create or replace function private.checkout_isolation_targets() returns table(fn text,args text,ret text,on_fail text,required boolean)
language sql immutable set search_path='' as $$
 values ('checkout_notify','text,uuid','void',null,true),
        ('checkout_8591_reminders','','integer','0',true),
        ('checkout_notify_cancelled','uuid','void',null,false),
        ('checkout_followup_reminders','','integer','0',false),
        ('checkout_expire_due','','integer','-1',true)
$$;
revoke all on function private.checkout_isolation_targets() from public,anon,authenticated;

create or replace function private.checkout_isolation_is_wrapper(p regprocedure) returns boolean language sql stable set search_path='' as $$
 select p is not null and position('checkout-notify-isolation:v2 wrapper' in coalesce((select prosrc from pg_catalog.pg_proc where oid=p),''))>0
$$;
revoke all on function private.checkout_isolation_is_wrapper(regprocedure) from public,anon,authenticated;

-- 把 a 的執行權限照抄到 b。proacl 是 null 代表預設（PUBLIC 可執行），照樣保留。
create or replace function private.checkout_isolation_copy_acl(a regprocedure,b regprocedure) returns void language plpgsql set search_path='' as $$
declare g record;acl aclitem[];
begin
 select proacl into acl from pg_catalog.pg_proc where oid=a;
 execute format('revoke all on function %s from public',b);
 if acl is null then execute format('grant execute on function %s to public',b);return;end if;
 for g in select distinct e.grantee from pg_catalog.aclexplode(acl) e where e.privilege_type='EXECUTE' loop
  if g.grantee=0 then execute format('grant execute on function %s to public',b);
  else execute format('grant execute on function %s to %I',b,(select rolname from pg_catalog.pg_roles where oid=g.grantee));end if;
 end loop;
end $$;
revoke all on function private.checkout_isolation_copy_acl(regprocedure,regprocedure) from public,anon,authenticated;

-- *_unsafe 只留擁有者能呼叫。
create or replace function private.checkout_isolation_lock(p regprocedure) returns void language plpgsql set search_path='' as $$
declare g record;
begin
 execute format('revoke all on function %s from public',p);
 for g in select distinct e.grantee from pg_catalog.pg_proc f,pg_catalog.aclexplode(f.proacl) e where f.oid=p and e.privilege_type='EXECUTE' and e.grantee<>0 and e.grantee<>f.proowner loop
  execute format('revoke all on function %s from %I',p,(select rolname from pg_catalog.pg_roles where oid=g.grantee));
 end loop;
end $$;
revoke all on function private.checkout_isolation_lock(regprocedure) from public,anon,authenticated;

drop function if exists private.checkout_isolation_make_wrapper(text,text,text,text);
-- 外殼的參數名稱照原函式（p_impl）：之後有人 create or replace 同名函式時，參數名稱不同 Postgres 會拒絕，所以要一致。
create or replace function private.checkout_isolation_make_wrapper(t_fn text,t_args text,t_ret text,t_on_fail text,p_impl regprocedure) returns void language plpgsql set search_path='' as $mk$
declare params text:='';callargs text:='';keyparts text:='';i integer:=0;a text;ctx text:='null';names text[];nm text;
begin
 select proargnames into names from pg_catalog.pg_proc where oid=p_impl;
 if t_args<>'' then
  foreach a in array string_to_array(t_args,',') loop
   i:=i+1;nm:=coalesce(nullif(names[i],''),'p'||i);
   params:=params||case when i>1 then ',' else '' end||quote_ident(nm)||' '||a;
   callargs:=callargs||case when i>1 then ',' else '' end||quote_ident(nm);
   keyparts:=keyparts||','||quote_ident(nm)||'::text';
  end loop;
 end if;
 if t_fn='checkout_expire_due' then ctx:=$c$jsonb_build_object('overdue_active',private.checkout_overdue_active())$c$;end if;
 execute format($w$create function private.%1$I(%2$s) returns %3$s language plpgsql security definer set search_path='' as $b$
begin
 -- checkout-notify-isolation:v2 wrapper（由 private.checkout_isolation_wrap() 產生，勿手改）
 %4$s
exception when others then
 perform private.checkout_record_failure(concat_ws(':',%5$L%6$s),%5$L,sqlstate,sqlerrm,%7$s);%9$s
 raise warning 'checkout-notify-isolation: %% failed: %% %%',%5$L,sqlstate,sqlerrm;
 %8$s
end $b$$w$,
  t_fn,params,t_ret,
  case when t_ret='void' then format('perform private.%I(%s);',t_fn||'_unsafe',callargs) else format('return private.%I(%s);',t_fn||'_unsafe',callargs) end,
  t_fn,keyparts,ctx,
  case when t_ret='void' then 'return;' else 'return '||t_on_fail||';' end,
  case when t_fn='checkout_expire_due' then ' perform private.checkout_expire_alert(private.checkout_overdue_active());' else '' end);
end $mk$;
revoke all on function private.checkout_isolation_make_wrapper(text,text,text,text,regprocedure) from public,anon,authenticated;

-- 每個函式現在的狀態：ok／absent（F 檔函式不存在）／unwrapped（名稱上是真實函式，沒有外殼）／
-- missing_wrapper（只剩 *_unsafe）／broken（有外殼卻沒有 *_unsafe，呼叫會失敗）。
create or replace function private.checkout_isolation_status() returns table(fn text,required boolean,state text,stale_unsafe boolean)
language plpgsql stable set search_path='' as $$
declare t record;cur regprocedure;uns regprocedure;
begin
 for t in select * from private.checkout_isolation_targets() loop
  cur:=to_regprocedure(format('private.%I(%s)',t.fn,t.args));uns:=to_regprocedure(format('private.%I(%s)',t.fn||'_unsafe',t.args));
  fn:=t.fn;required:=t.required;stale_unsafe:=false;
  if cur is null and uns is null then state:='absent';
  elsif cur is null then state:='missing_wrapper';
  elsif private.checkout_isolation_is_wrapper(cur) then state:=case when uns is null then 'broken' else 'ok' end;
  else state:='unwrapped';stale_unsafe:=uns is not null;end if;
  return next;
 end loop;
end $$;
revoke all on function private.checkout_isolation_status() from public,anon,authenticated;

create or replace function private.checkout_isolation_assert() returns void language plpgsql stable set search_path='' as $$
declare bad text;
begin
 select string_agg(s.fn||'='||s.state,', ') into bad from private.checkout_isolation_status() s
  where (s.required and s.state<>'ok') or (not s.required and s.state not in('ok','absent'));
 if bad is not null then raise exception 'checkout-notify-isolation not in effect: %',bad;end if;
end $$;
revoke all on function private.checkout_isolation_assert() from public,anon,authenticated;

-- 包上外殼（可重跑；會修好被蓋掉的外殼）。回傳每個函式做了什麼。
create or replace function private.checkout_isolation_wrap() returns jsonb language plpgsql set search_path='' as $$
declare t record;cur regprocedure;uns regprocedure;done jsonb:='{}';act text;
begin
 for t in select * from private.checkout_isolation_targets() loop
  cur:=to_regprocedure(format('private.%I(%s)',t.fn,t.args));uns:=to_regprocedure(format('private.%I(%s)',t.fn||'_unsafe',t.args));
  if cur is null and uns is null then
   if t.required then raise exception 'checkout-notify-isolation: private.%(%) not found',t.fn,t.args;end if;act:='absent';
  elsif cur is null then
   -- 外殼被刪、原函式還在：補回外殼，權限從原函式目前的設定抄（原函式之前被鎖成只有擁有者，所以預設只給擁有者），之後由 assert 檢查。
   perform private.checkout_isolation_make_wrapper(t.fn,t.args,t.ret,t.on_fail,uns);
   cur:=to_regprocedure(format('private.%I(%s)',t.fn,t.args));
   execute format('revoke all on function %s from public',cur);
   if t.fn='checkout_expire_due' then execute format('grant execute on function %s to service_role',cur);end if;
   act:='rewrapped';
  elsif private.checkout_isolation_is_wrapper(cur) then
   if uns is null then raise exception 'checkout-notify-isolation: private.%(%) is a wrapper but %_unsafe is missing',t.fn,t.args,t.fn;end if;
   act:='ok';
  else
   -- 名稱上是真實函式（第一次套用，或外殼被 create or replace 蓋掉）。舊的 *_unsafe 已過時，換成這個。
   if uns is not null then execute format('drop function %s',uns);act:='replaced_stale';else act:='wrapped';end if;
   execute format('alter function %s rename to %I',cur,t.fn||'_unsafe');
   uns:=to_regprocedure(format('private.%I(%s)',t.fn||'_unsafe',t.args));
   perform private.checkout_isolation_make_wrapper(t.fn,t.args,t.ret,t.on_fail,uns);
   cur:=to_regprocedure(format('private.%I(%s)',t.fn,t.args));
   perform private.checkout_isolation_copy_acl(uns,cur);
   perform private.checkout_isolation_lock(uns);
  end if;
  done:=done||jsonb_build_object(t.fn,act);
 end loop;
 return done;
end $$;
revoke all on function private.checkout_isolation_wrap() from public,anon,authenticated;

-- 拆掉外殼、換回原函式（權限照外殼的抄回去）。給「讀函式內容再替換」的修補檔用，修補完再 wrap()。
create or replace function private.checkout_isolation_unwrap() returns jsonb language plpgsql set search_path='' as $$
declare t record;cur regprocedure;uns regprocedure;done jsonb:='{}';
begin
 for t in select * from private.checkout_isolation_targets() loop
  cur:=to_regprocedure(format('private.%I(%s)',t.fn,t.args));uns:=to_regprocedure(format('private.%I(%s)',t.fn||'_unsafe',t.args));
  if uns is null then continue;end if;
  if cur is not null and not private.checkout_isolation_is_wrapper(cur) then
   -- 名稱上已經是真實函式（外殼被蓋掉）：舊的 *_unsafe 過時，刪掉。
   execute format('drop function %s',uns);done:=done||jsonb_build_object(t.fn,'dropped_stale');continue;
  end if;
  if cur is not null then perform private.checkout_isolation_copy_acl(cur,uns);execute format('drop function %s',cur);end if;
  execute format('alter function %s rename to %I',uns,t.fn);
  done:=done||jsonb_build_object(t.fn,'unwrapped');
 end loop;
 return done;
end $$;
revoke all on function private.checkout_isolation_unwrap() from public,anon,authenticated;

-- 逾時取消逐筆處理。可重跑：已經改過就跳過。退回檔用同樣的文字拿掉，兩邊要一起改。
create or replace function private.checkout_expire_each(p_on boolean) returns text language plpgsql set search_path='' as $fn$
declare target regprocedure:=to_regprocedure('private.checkout_expire_due()');src text;i integer;
 olds text[]:=array[
  'declare n integer:=0;r record;',
  E'  order by o.id for update of o skip locked loop\n',
  E'  n:=n+1;\n end loop;\n'];
 news text[]:=array[
  'declare n integer:=0;r record;failed integer:=0;m jsonb;',
  E'  order by o.id for update of o skip locked loop\n  begin -- checkout-expire-each\n'
  ||E'  -- 等到鎖之後重讀：客人可能剛好回報付款，或期限被延後。設定列被別人鎖住就下一輪再處理。\n'
  ||E'  select value into m from public.app_settings where key=''checkout_order:''||r.id::text for update skip locked;\n'
  ||E'  if not found or not private.checkout_overdue(m) then continue;end if;\n',
  E'  n:=n+1;\n  exception when others then\n   failed:=failed+1;perform private.checkout_record_failure(''checkout_expire_order:''||r.id::text,''checkout_expire_due'',sqlstate,sqlerrm);\n   raise warning ''checkout_expire_due: one order failed: % %'',sqlstate,sqlerrm;\n  end;\n end loop;\n if failed>0 then perform private.checkout_expire_alert(failed);end if;\n'];
begin
 if private.checkout_isolation_is_wrapper(target) then target:=to_regprocedure('private.checkout_expire_due_unsafe()');end if;
 if target is null then return 'absent';end if;
 src:=pg_get_functiondef(target);
 if (position('checkout-expire-each' in src)>0)=p_on then return 'ok';end if;
 for i in 1..3 loop
  if (length(src)-length(replace(src,case when p_on then olds[i] else news[i] end,'')))/length(case when p_on then olds[i] else news[i] end)<>1 then
   raise exception 'checkout-notify-isolation: anchor % not found in checkout_expire_due',i;end if;
  src:=replace(src,case when p_on then olds[i] else news[i] end,case when p_on then news[i] else olds[i] end);
 end loop;
 execute src;return 'patched';
end $fn$;
revoke all on function private.checkout_expire_each(boolean) from public,anon,authenticated;

select private.checkout_expire_each(true);
select private.checkout_isolation_wrap();
select private.checkout_isolation_assert();

commit;
