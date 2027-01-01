// 第十階段 V3 P0-2：通知隔離第 2 版（supabase/review/checkout-notify-isolation.sql）。
// Jacky 12/19 批准：只在本機 PGlite 假資料執行（記憶體內資料庫，不連任何正式或遠端資料庫）。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const [fixture,canon,iso,rollback,grace,overseas,region,unpaidCap,termsEn,termsEn12]=await Promise.all(['tests/checkout-fixture.sql','supabase/review/self-checkout.sql','supabase/review/checkout-notify-isolation.sql','supabase/review/checkout-notify-isolation-rollback.sql','supabase/review/payment-grace.sql','supabase/review/overseas-orders.sql','supabase/review/p8591-region.sql','supabase/review/unpaid-cap-reported.sql','supabase/review/terms-en-limit.sql','supabase/review/terms-en-limit-12000.sql'].map(read));
// overseas-orders、p8591-region 已是正式 migration，檔案不改；要重跑時前後手動拆、包（見本檔與 SQL 檔說明）。
const rerun=async(db,sql)=>{await db.exec('select private.checkout_isolation_unwrap()');await db.exec(sql);await db.exec('select private.checkout_isolation_wrap();select private.checkout_isolation_assert();')};
const WRAPPED=[['checkout_notify','text,uuid'],['checkout_8591_reminders',''],['checkout_expire_due','']];

// payment-grace 套用前的 canonical（同 tests/payment-grace.test.mjs 的退回方式）。
const pairs=src=>[...src.matchAll(/src:=replace\(src,\$(a\d+)\$([\s\S]*?)\$\1\$,\$(b\d+)\$([\s\S]*?)\$\3\$\);/g)];
function beforeGrace(src){let old=src;
 for(const m of pairs(unpaidCap)){assert.equal(old.split(m[4]).length,2);old=old.replace(m[4],m[2])}
 for(const m of pairs(grace)){assert.equal(old.split(m[4]).length,2);old=old.replace(m[4],m[2])}
 const tag='revoke all on function private.checkout_report_until(jsonb) from public,anon,authenticated;\n\n',h=old.indexOf('-- 回報寬限（payment-grace.sql'),he=old.indexOf(tag,h);assert.ok(h>0&&he>h);
 old=old.slice(0,h)+old.slice(he+tag.length);
 // terms-limit-12000.sql 之前：中文 4000、英文 4000。
 old=old.replace("length(coalesce(cfg->>'terms_zh','')) not between 1 and 6000","length(coalesce(cfg->>'terms_zh','')) not between 1 and 4000").replace("length(coalesce(cfg->>'terms_en','')) not between 1 and 12000","length(coalesce(cfg->>'terms_en','')) not between 1 and 4000");
 return old.replace("'hold_minutes',60,'report_grace_minutes',60,'report_hold_hours',24,'max_units',20,'max_unpaid_per_buyer',1,","'hold_minutes',60,'report_hold_hours',24,'max_units',20,'max_unpaid_per_buyer',2,")}

async function fresh(base=canon){const db=new PGlite();await db.exec(fixture);await db.exec(base);return db}
const q=async(db,s,a=[])=>(await db.query(s,a)).rows;
const status=async db=>Object.fromEntries((await q(db,'select fn,state from private.checkout_isolation_status()')).map(r=>[r.fn,r.state]));
const def=async(db,sig)=>(await q(db,`select pg_get_functiondef('private.${sig}'::regprocedure) d`))[0].d;
const exists=async(db,sig)=>(await q(db,`select to_regprocedure($1) r`,['private.'+sig]))[0].r!==null;
const canExec=async(db,role,sig)=>(await q(db,`select has_function_privilege($1,$2,'execute') a`,[role,'private.'+sig]))[0].a;
const body=d=>d.slice(d.indexOf('$function$'));
// 逾時取消會插入「逐筆處理」兩段（12/26）；拿掉這兩段後，其餘內容要和原函式一字不差。
const EACH=/  begin -- checkout-expire-each\n[\s\S]*?continue;end if;\n|  exception when others then\n[\s\S]*?\n  end;\n(?= end loop;)| if failed>0 then [^\n]*\n|failed integer:=0;m jsonb;/g;
const plain=d=>d.replace(EACH,'');

// 下單、回報、後台：同 payment-grace 測試的假資料流程。
async function store(db,{discord=true}={}){
 const api=async(action,payload={},secret='a'.repeat(64))=>{if(action==='report'&&payload.report&&!('proofs' in payload.report)){const path=payload.id+'/'+crypto.randomUUID()+'.jpg';await q(db,"insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);payload={...payload,report:{...payload.report,proofs:[path]}}}return (await q(db,'select private.self_checkout($1,$2::jsonb,$3) data',[action,JSON.stringify(payload),secret]))[0].data};
 const admin=async(action,payload={})=>(await q(db,'select private.admin_checkout($1,$2::jsonb) data',[action,JSON.stringify(payload)]))[0].data;
 const pid=crypto.randomUUID();await q(db,"insert into products(id,sku,name_zh) values($1,'T1','測試商品')",[pid]);await q(db,'insert into inventory_balances values($1,3,now())',[pid]);await q(db,'insert into inventory_valuations values($1,10)',[pid]);
 await db.exec("select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false)");
 let s=await admin('settings');
 s=await admin('save_settings',{version:s.version,config:{...s.config,enabled:true,allow_guest_checkout:true,discord_notify:discord,max_unpaid_per_buyer:5,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,bank:{bank_name:'測試銀行',bank_code:'004',bank_account:'0000012345',account_name:'測試'}}}});
 const order=(over={})=>({request_id:crypto.randomUUID(),line_id:'line-x',line_name:'買家',email:`n${Math.random().toString(36).slice(2,8)}@example.com`,fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:s.config.terms_version,items:[{id:pid,qty:1,expected_price:80}],...over});
 const held=async()=>Number((await q(db,'select private.checkout_held($1) h',[pid]))[0].h);
 const shift=(oid,expr)=>q(db,`update app_settings set value=value||jsonb_build_object('hold_until',(${expr})::text) where key=$1`,['checkout_order:'+oid]);
 return {api,admin,order,held,shift,pid,report:{amount:80,last_five:'12345',paid_at:new Date().toISOString()}};
}
const breakOutbox=db=>db.exec(`create function private.t_fail_outbox() returns trigger language plpgsql as $$begin raise exception 'outbox down (test)';end$$;
 create trigger t_fail_outbox before insert on private.notification_outbox for each row execute function private.t_fail_outbox();`);
const fixOutbox=db=>db.exec('drop trigger t_fail_outbox on private.notification_outbox;');
const failures=async db=>q(db,'select key,fn,count,last_error,last_context from private.checkout_failures order by key');

test('正常建立：三個必要函式都包好，F 檔函式不存在就標 absent；權限照原函式',async()=>{
 const db=await fresh();
 const before={};for(const [f,a] of WRAPPED)before[f]=await def(db,`${f}(${a})`);
 await db.exec(iso);
 assert.deepEqual(await status(db),{checkout_notify:'ok',checkout_8591_reminders:'ok',checkout_notify_cancelled:'absent',checkout_followup_reminders:'absent',checkout_expire_due:'ok'});
 for(const [f,a] of WRAPPED){
  assert.equal(plain(body(await def(db,`${f}_unsafe(${a})`))),body(before[f]),`${f} 內容原樣保留`);
  assert.match(await def(db,`${f}(${a})`),/checkout-notify-isolation:v2 wrapper/);
  for(const r of ['anon','authenticated','service_role'])assert.equal(await canExec(db,r,`${f}_unsafe(${a})`),false,`${r} 不能直接叫 ${f}_unsafe`);
  for(const r of ['anon','authenticated'])assert.equal(await canExec(db,r,`${f}(${a})`),false,`${r} 不能叫 ${f}`);
 }
 assert.equal(await canExec(db,'service_role','checkout_expire_due()'),true,'排程仍可叫 checkout_expire_due');
 assert.equal(await canExec(db,'service_role','checkout_notify(text,uuid)'),false,'原本沒給 service_role 的仍沒有');
 await assert.doesNotReject(q(db,'select private.checkout_isolation_assert()'));
});

test('重複套用：跑三次結果一樣，函式內容不變',async()=>{
 const db=await fresh();await db.exec(iso);const once={};for(const [f,a] of WRAPPED)once[f]=[await def(db,`${f}(${a})`),await def(db,`${f}_unsafe(${a})`)];
 await db.exec(iso);await db.exec(iso);
 for(const [f,a] of WRAPPED)assert.deepEqual([await def(db,`${f}(${a})`),await def(db,`${f}_unsafe(${a})`)],once[f],f);
 assert.equal((await status(db)).checkout_expire_due,'ok');
});

test('套用順序：舊庫先套隔離、再補 payment-grace 等修補檔，修補照樣成功、隔離仍有效；反過來也一樣',async()=>{
 // 隔離先、修補後（第 1 版在這裡會因找不到錨點整檔失敗）。
 const a=await fresh(beforeGrace(canon));await a.exec(iso);
 assert.doesNotMatch(await def(a,'checkout_expire_due_unsafe()'),/checkout_report_until/,'舊庫還沒有寬限');
 await a.exec(grace);await a.exec(termsEn);await a.exec(termsEn12);await a.exec(unpaidCap);await rerun(a,overseas);await rerun(a,region);
 assert.match(await def(a,'checkout_expire_due_unsafe()'),/checkout_report_until/,'寬限修補落在真正的函式上');
 assert.equal((await status(a)).checkout_expire_due,'ok');await assert.doesNotReject(q(a,'select private.checkout_isolation_assert()'));
 // 修補先、隔離後：兩種順序得到相同的函式內容。
 const b=await fresh(beforeGrace(canon));await b.exec(grace);await b.exec(termsEn);await b.exec(termsEn12);await b.exec(unpaidCap);await b.exec(overseas);await b.exec(region);await b.exec(iso);
 for(const [f,c] of WRAPPED){assert.equal(await def(a,`${f}(${c})`),await def(b,`${f}(${c})`),f);assert.equal(await def(a,`${f}_unsafe(${c})`),await def(b,`${f}_unsafe(${c})`),f+'_unsafe')}
 // 已是最新 canonical 的庫，修補檔重跑（全部跳過）也不會因外殼失敗。
 const c=await fresh();await c.exec(iso);await c.exec(grace);await rerun(c,overseas);await rerun(c,region);assert.equal((await status(c)).checkout_expire_due,'ok');
 // 沒有拆外殼就直接重跑 overseas-orders：找不到錨點而整檔失敗（安全，但要照手冊拆、包）。
 await assert.rejects(c.exec(overseas),/anchor not found/);
});

test('重新套用 self-checkout 的函式、重新套用 F 檔：外殼被蓋掉時 status 抓得到，重跑本檔修好，不再默默跳過',async()=>{
 const db=await fresh();await db.exec(iso);
 // canonical 的 checkout_expire_due 原文用 create or replace 重貼一次（等於重新套用那一段），並做個記號。
 const m=canon.match(/create function private\.checkout_expire_due\(\)[\s\S]*?end \$\$;/);assert.ok(m);
 await db.exec(m[0].replace('create function','create or replace function').replace('declare n integer:=0;r record;','declare n integer:=0;r record; -- reapplied'));
 assert.deepEqual((await q(db,"select state,stale_unsafe from private.checkout_isolation_status() where fn='checkout_expire_due'"))[0],{state:'unwrapped',stale_unsafe:true});
 await assert.rejects(q(db,'select private.checkout_isolation_assert()'),/checkout_expire_due=unwrapped/,'assert 會報出來');
 // 第 1 版的判斷（*_unsafe 存在就跳過）在這裡會什麼都不做；第 2 版重跑會修好。
 await db.exec(iso);
 assert.equal((await status(db)).checkout_expire_due,'ok');
 assert.match(await def(db,'checkout_expire_due_unsafe()'),/-- reapplied/,'新貼的內容成為真正的函式，舊的過時版本被刪掉');
 assert.equal(await canExec(db,'service_role','checkout_expire_due()'),true);
 // F 檔：之後才建立的兩個函式（這裡用最小的替身），重跑本檔就會包上。
 await db.exec(`create or replace function private.checkout_notify_cancelled(p_order uuid) returns void language plpgsql security definer set search_path='' as $$begin insert into private.notification_outbox(dedupe_key,payload) values('checkout_cancelled:'||p_order::text,'{}') on conflict(dedupe_key) do nothing;end$$;
  revoke all on function private.checkout_notify_cancelled(uuid) from public,anon,authenticated;
  create or replace function private.checkout_followup_reminders() returns integer language plpgsql security definer set search_path='' as $$begin return 0;end$$;
  revoke all on function private.checkout_followup_reminders() from public,anon,authenticated;`);
 assert.equal((await status(db)).checkout_notify_cancelled,'unwrapped');
 await assert.rejects(q(db,'select private.checkout_isolation_assert()'),/checkout_notify_cancelled=unwrapped/);
 await db.exec(iso);
 assert.deepEqual(await status(db),{checkout_notify:'ok',checkout_8591_reminders:'ok',checkout_notify_cancelled:'ok',checkout_followup_reminders:'ok',checkout_expire_due:'ok'});
 // F 檔重跑（create or replace 蓋掉外殼）→ 再跑本檔修好。
 await db.exec(`create or replace function private.checkout_notify_cancelled(p_order uuid) returns void language plpgsql security definer set search_path='' as $$begin perform 1; -- F rerun
 end$$;`);
 assert.equal((await status(db)).checkout_notify_cancelled,'unwrapped');
 await db.exec(iso);assert.equal((await status(db)).checkout_notify_cancelled,'ok');assert.match(await def(db,'checkout_notify_cancelled_unsafe(uuid)'),/F rerun/);
 // 整份 self-checkout.sql 不能在已有函式的庫上重跑（create function 會報已存在，整份回滾），有沒有隔離都一樣。
 await assert.rejects(db.exec(canon),/already exists/);
 await db.exec('rollback').catch(()=>{});
 assert.equal((await status(db)).checkout_expire_due,'ok','整份失敗回滾後隔離仍在');
});

test('通知失敗：下單、付款回報照常成立；失敗可追蹤；通知恢復後照常寫入',async()=>{
 const db=await fresh();await db.exec(iso);const s=await store(db);
 await breakOutbox(db);
 const o=s.order();const made=await s.api('create',o);assert.equal(made.status,'pending_review','下單成功');
 assert.equal(await s.held(),1,'庫存照常保留');
 const r=await s.api('report',{id:o.request_id,report:s.report});assert.equal(r.payment_reported,true,'付款回報成功');
 const f=await failures(db);
 assert.deepEqual(f.map(x=>x.key).sort(),[`checkout_notify:checkout_order:${o.request_id}`,`checkout_notify:checkout_payment_report:${o.request_id}`].sort());
 assert.ok(f.every(x=>x.fn==='checkout_notify'&&/outbox down/.test(x.last_error)));
 assert.equal((await q(db,'select count(*)::int n from private.notification_outbox'))[0].n,0,'失敗的通知不留半筆');
 await fixOutbox(db);const o2=s.order();await s.api('create',o2);
 assert.equal((await q(db,"select count(*)::int n from private.notification_outbox where dedupe_key=$1",['checkout_order:'+o2.request_id]))[0].n,1);
});

test('核心交易失敗不會被當成功：庫存不足、重複回報都照樣報錯，也不寫成通知失敗',async()=>{
 const db=await fresh();await db.exec(iso);const s=await store(db);
 await assert.rejects(s.api('create',s.order({items:[{id:s.pid,qty:4,expected_price:80}]})));
 const o=s.order();await s.api('create',o);await s.api('report',{id:o.request_id,report:s.report});
 // 同一份回報重送：伺服器視為同一筆（不重複），不同內容的第二次回報照樣拒絕。
 const path=o.request_id+'/again.jpg';await q(db,"insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);
 await assert.rejects(s.api('report',{id:o.request_id,report:{...s.report,amount:81,proofs:[path]}}),/already submitted/);
 assert.equal((await q(db,"select count(*)::int n from private.notification_outbox where dedupe_key like 'checkout_payment_report:%'"))[0].n,1,'付款回報通知只有一則');
 assert.equal((await failures(db)).length,0,'核心錯誤沒有被吞掉當成通知錯誤');
});

test('單筆取消失敗：只跳過那一筆、不當成已取消、記下失敗；客人照樣能下單；修好後只取消一次、庫存只釋放一次',async()=>{
 const db=await fresh();await db.exec(iso);const s=await store(db);
 const o=s.order();await s.api('create',o);await s.shift(o.request_id,"now()-interval '3 hours'");
 await db.exec(`create function public.t_fail_cancel() returns trigger language plpgsql as $$begin if new.status='cancelled' then raise exception 'cancel blocked (test)';end if;return new;end$$;
  create trigger t_fail_cancel before update on public.orders for each row execute function public.t_fail_cancel();`);
 assert.equal((await q(db,'select private.checkout_expire_due() n'))[0].n,0,'這筆沒有取消');
 assert.equal((await q(db,'select status from orders where id=$1',[o.request_id]))[0].status,'pending_review','沒有被標成已取消');
 assert.equal((await q(db,"select count(*)::int n from audit_logs where action='checkout_auto_cancelled'"))[0].n,0,'沒有半筆取消紀錄');
 const key='checkout_expire_order:'+o.request_id,f=(await failures(db)).find(x=>x.key===key);assert.ok(f);assert.match(f.last_error,/cancel blocked/);
 // 客人照樣能下單（逾時取消失敗不會連帶讓下單失敗）；下單時會再試一次並累加次數。
 await s.api('create',s.order());assert.ok((await failures(db)).find(x=>x.key===key).count>=2);
 // 庫存保留是即時算的：回報期限一過，這筆就不再佔庫存（不必等取消成功），所以取消失敗不會讓庫存一直卡住。
 assert.equal(await s.held(),1,'只剩第二筆新訂單佔 1 件');
 await db.exec('drop trigger t_fail_cancel on public.orders;');
 assert.equal((await q(db,'select private.checkout_expire_due() n'))[0].n,1);
 assert.equal((await q(db,'select status from orders where id=$1',[o.request_id]))[0].status,'cancelled');
 assert.equal(await s.held(),1,'取消不會再多釋放一次');
 assert.equal((await q(db,'select private.checkout_expire_due() n'))[0].n,0,'再跑不會重複取消');
 assert.equal(await s.held(),1,'庫存只釋放一次');
 assert.equal((await q(db,"select count(*)::int n from audit_logs where action='checkout_auto_cancelled'"))[0].n,1);
 assert.equal((await q(db,'select quantity_on_hand q from inventory_balances where product_id=$1',[s.pid]))[0].q,3,'庫存數字本身沒被動到（保留是即時算的）');
});

test('交易回滾：提醒在取消之後失敗，取消照常成立、提醒那一層整層回滾',async()=>{
 const db=await fresh();await db.exec(iso);const s=await store(db);
 const o=s.order();await s.api('create',o);await s.shift(o.request_id,"now()-interval '3 hours'");
 // 讓提醒函式先寫一筆、再出錯：那一筆必須跟著回滾。
 await db.exec(`create or replace function private.checkout_8591_reminders_unsafe() returns integer language plpgsql security definer set search_path='' as $$
  begin insert into private.notification_outbox(dedupe_key,payload) values('partial-reminder','{}');raise exception 'reminder failed (test)';end$$;`);
 assert.equal((await q(db,'select private.checkout_expire_due() n'))[0].n,1,'取消成立');
 assert.equal((await q(db,'select status from orders where id=$1',[o.request_id]))[0].status,'cancelled');
 assert.equal((await q(db,"select count(*)::int n from private.notification_outbox where dedupe_key='partial-reminder'"))[0].n,0,'提醒寫一半的資料回滾');
 assert.ok((await failures(db)).find(x=>x.key==='checkout_8591_reminders'));
 assert.equal((await failures(db)).find(x=>x.key==='checkout_expire_due'),undefined,'外層沒有失敗');
});

test('拆外殼、包回去、回復檔：函式與權限回到原狀；回復檔可重跑',async()=>{
 const db=await fresh();const orig={},acl={};for(const [f,a] of WRAPPED){orig[f]=await def(db,`${f}(${a})`);acl[f]=await canExec(db,'service_role',`${f}(${a})`)}
 await db.exec(iso);await q(db,'select private.checkout_isolation_unwrap()');
 for(const [f,a] of WRAPPED){assert.equal(plain(await def(db,`${f}(${a})`)),orig[f],f);assert.equal(await exists(db,`${f}_unsafe(${a})`),false);assert.equal(await canExec(db,'service_role',`${f}(${a})`),acl[f],f+' 權限')}
 await q(db,'select private.checkout_isolation_wrap()');assert.equal((await status(db)).checkout_notify,'ok');
 await db.exec(rollback);await db.exec(rollback);
 for(const [f,a] of WRAPPED){assert.equal(await def(db,`${f}(${a})`),orig[f],f);assert.equal(await canExec(db,'service_role',`${f}(${a})`),acl[f])}
 assert.equal(await exists(db,'checkout_isolation_wrap()'),false);
 assert.equal((await q(db,"select to_regclass('private.checkout_failures')::text t"))[0].t,'private.checkout_failures','錯誤紀錄保留');
 // 只套過第 1 版的庫：回復檔走第 1 版的做法。
 const v1=await fresh();
 await v1.exec(`create function private.checkout_record_failure(p_key text,p_fn text,p_state text,p_message text) returns void language sql as $$select null$$;`);
 await v1.exec("alter function private.checkout_expire_due() rename to checkout_expire_due_unsafe;create function private.checkout_expire_due() returns integer language sql as $$select private.checkout_expire_due_unsafe()$$;");
 await v1.exec(rollback);assert.equal(await def(v1,'checkout_expire_due()'),orig.checkout_expire_due);assert.equal(await canExec(v1,'service_role','checkout_expire_due()'),true);
});

test('外殼只攔外殼自己的錯：所有外殼都有標記、只呼叫自己的 _unsafe、出錯只記錄',async()=>{
 const db=await fresh();await db.exec(iso);
 for(const [f,a] of WRAPPED){const d=body(await def(db,`${f}(${a})`));
  assert.match(d,new RegExp(`private\\.${f}_unsafe\\(`));assert.match(d,/exception when others then\s+perform private\.checkout_record_failure\(/);
  assert.doesNotMatch(d,/raise exception/);
 }
 assert.match(iso,/^begin;/m);assert.match(iso,/^commit;\s*$/m);
 assert.doesNotMatch(iso,/insert into public\.|update public\.|delete from public\./,'本檔不改任何訂單、設定或商品資料');
});

test('一筆失敗不影響其他筆；每天最多一則系統提醒，內容沒有客人資料；關閉通知就不發',async()=>{
 const db=await fresh();await db.exec(iso);const s=await store(db),list=[s.order(),s.order(),s.order()];
 for(const o of list){await s.api('create',o);await s.shift(o.request_id,"now()-interval '3 hours'")}
 // 下單時會順便跑一次逾時取消，所以先全部放回未取消，再讓中間那筆固定失敗。
 for(const o of list){await q(db,"update orders set status='pending_review',cancelled_at=null,cancellation_reason=null where id=$1",[o.request_id]);await q(db,"update app_settings set value=value||'{\"active\":true}'::jsonb where key=$1",['checkout_order:'+o.request_id])}
 const bad=[...list].map(o=>o.request_id).sort()[1];
 await db.exec(`create function public.t_fail_one() returns trigger language plpgsql as $$begin if new.status='cancelled' and new.id='${bad}' then raise exception 'one bad order (test)';end if;return new;end$$;
  create trigger t_fail_one before update on public.orders for each row execute function public.t_fail_one();`);
 assert.equal((await q(db,'select private.checkout_expire_due() n'))[0].n,2,'另外兩筆照常取消');
 assert.deepEqual((await q(db,"select id::text from orders where status<>'cancelled'")).map(x=>x.id),[bad]);
 await q(db,'select private.checkout_expire_due() n');
 const alerts=await q(db,"select payload from private.notification_outbox where dedupe_key like 'checkout_expire_failed:%'");assert.equal(alerts.length,1,'同一天只有一則');
 assert.deepEqual(Object.keys(alerts[0].payload).sort(),['code','count','day','type']);assert.equal(alerts[0].payload.count,1);
 const {discordText}=await import('../supabase/functions/store-maintenance/worker.mjs');const text=discordText(alerts[0].payload);assert.match(text,/逾時自動取消有 1 筆沒有完成/);assert.doesNotMatch(text,/買家|@example|WJ-/);
 await db.exec("delete from private.notification_outbox;update public.app_settings set value=value||'{\"discord_notify\":false}'::jsonb where key='self_checkout'");
 await q(db,'select private.checkout_expire_due() n');assert.equal((await q(db,'select count(*)::int n from private.notification_outbox'))[0].n,0);
});
test('整輪失敗（例如鎖不到）也會提醒一次，回 -1',async()=>{
 const db=await fresh();await db.exec(iso);await store(db);
 await db.exec("create or replace function private.checkout_expire_due_unsafe() returns integer language plpgsql as $$begin raise exception 'whole run failed (test)';end$$;");
 assert.equal((await q(db,'select private.checkout_expire_due() n'))[0].n,-1);
 assert.equal((await q(db,"select count(*)::int n from private.notification_outbox where dedupe_key like 'checkout_expire_failed:%'"))[0].n,1);
});
