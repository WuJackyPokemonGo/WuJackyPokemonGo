// 第九階段 A 組 P0-1：通知失敗不得卡住取消、下單、付款回報（supabase/review/checkout-notify-isolation.sql 草稿）。
// 本輪派工禁止執行任何 SQL（含本機），所以這裡只做文字結構檢查，不執行 SQL。行為驗證列為「待授權驗收」。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const draft=read('supabase/review/checkout-notify-isolation.sql'),rollback=read('supabase/review/checkout-notify-isolation-rollback.sql'),canon=read('supabase/review/self-checkout.sql');
const code=s=>s.split('\n').filter(l=>!/^\s*--/.test(l)).join('\n');
const WRAPPED=[['checkout_notify','text,uuid'],['checkout_8591_reminders',''],['checkout_notify_cancelled','uuid'],['checkout_followup_reminders',''],['checkout_expire_due','']];
// 把 canonical 切成「函式名稱 → 內容」。
function functions(sql){const out={};const re=/create (?:or replace )?function (private|public)\.([a-z0-9_]+)\(([^)]*)\)[\s\S]*?\$\$([\s\S]*?)\$\$/g;let m;while((m=re.exec(sql)))out[`${m[1]}.${m[2]}`]=(out[`${m[1]}.${m[2]}`]??'')+m[4];return out}

test('每個外殼：已包過就跳過（可重跑）、改名、出錯只記錄不往外丟錯',()=>{
 const c=code(draft);
 for(const [fn,args] of WRAPPED){
  assert.match(c,new RegExp(`to_regprocedure\\('private\\.${fn}_unsafe\\(${args}\\)'\\) is null`),`${fn} 沒有重跑保護`);
  assert.match(c,new RegExp(`alter function private\\.${fn}\\(${args}\\) rename to ${fn}_unsafe`),`${fn} 沒改名`);
  const body=c.slice(c.indexOf(`create function private.${fn}(`)).split('$b$')[1];
  assert.ok(body,`${fn} 沒有外殼`);
  assert.match(body,new RegExp(`private\\.${fn}_unsafe\\(`),`${fn} 外殼沒呼叫原函式`);
  assert.match(body,/exception when others then\s+perform private\.checkout_record_failure\(/,`${fn} 外殼沒記錄錯誤`);
  assert.doesNotMatch(body,/\braise\b/,`${fn} 外殼不可再丟錯`);
 }
 assert.match(c,/^begin;/m);assert.match(c,/^commit;\s*$/m);
});

test('權限：外殼和原函式都不開放給客人；排程用的 service_role 只能呼叫外殼',()=>{
 const c=code(draft);
 for(const [fn,args] of WRAPPED){
  assert.match(c,new RegExp(`revoke all on function private\\.${fn}\\(${args}\\) from public,anon,authenticated`),fn);
  assert.match(c,new RegExp(`revoke all on function private\\.${fn}_unsafe\\(${args}\\) from public,anon,authenticated`),fn+'_unsafe');
 }
 assert.match(c,/revoke all on function private\.checkout_expire_due_unsafe\(\) from public,anon,authenticated,service_role/);
 assert.match(c,/grant execute on function private\.checkout_expire_due\(\) to service_role/);
 assert.doesNotMatch(c,/grant execute on function private\.[a-z_]+_unsafe/);
 assert.match(c,/revoke all on table private\.checkout_failures from public,anon,authenticated/);
 assert.match(c,/revoke all on function private\.checkout_record_failure\(text,text,text,text\) from public,anon,authenticated/);
});

test('錯誤紀錄：同一個 key 合併計次（不洗版），寫入失敗也不往外丟錯，不存 payload',()=>{
 const c=code(draft),fn=c.slice(c.indexOf('function private.checkout_record_failure'),c.indexOf('$wrap$'));
 assert.match(fn,/on conflict\(key\) do update set last_at=now\(\),count=f\.count\+1/);
 assert.match(fn,/exception when others then\s+raise warning/);
 assert.match(fn,/left\(coalesce\(p_state,''\)\|\|' '\|\|coalesce\(p_message,''\),500\)/);
 assert.doesNotMatch(c.replace(/--[^\n]*/g,''),/payload|email|proof/i,'錯誤紀錄不碰訂單內容');
});

test('canonical 裡所有寫通知佇列的函式都在包覆清單內（不會有漏網的通知讓交易失敗）',()=>{
 const f=functions(canon),wrapped=new Set(WRAPPED.map(([n])=>'private.'+n));
 const writers=Object.entries(f).filter(([,b])=>/insert into private\.notification_outbox/.test(b)).map(([n])=>n);
 assert.ok(writers.length>=2,writers.join(','));
 for(const w of writers)assert.ok(wrapped.has(w),`${w} 寫通知佇列但沒有被包`);
 // checkout_expire_due 被這些地方呼叫：客人下單、我的訂單、付款回報／取消、後台列表 → 都要靠外殼保護。
 const callers=Object.entries(f).filter(([,b])=>/perform private\.checkout_expire_due\(\)/.test(b)).map(([n])=>n).sort();
 assert.deepEqual(callers,['private.admin_checkout','private.self_checkout']);
 // 呼叫端都是用名稱呼叫，不必改。
 assert.doesNotMatch(canon,/_unsafe/);
});

test('取消與釋放本身不變：仍只挑有效、未付款、未回報的訂單並鎖定；庫存保留是即時算的',()=>{
 const f=functions(canon),due=f['private.checkout_expire_due'],held=f['private.checkout_held'];
 assert.match(due,/o\.status in\('pending_review','awaiting_payment'\) and o\.received_amount_twd=0 and not \(s\.value \? 'payment_report'\)/);
 assert.match(due,/for update of o skip locked/);
 assert.match(due,/"active":false,"auto_cancelled":true/);
 assert.match(held,/coalesce\(\(s\.value->>'active'\)::boolean,false\)/);
 assert.doesNotMatch(due,/quantity_on_hand|inventory_movements/,'取消不加減庫存數字，所以不會重複釋放');
 assert.doesNotMatch(code(draft),/create or replace function private\.checkout_(expire_due|notify|8591_reminders)\(/,'不覆寫既有函式內容');
});

test('回復：每個外殼都拆掉並改回原名、恢復權限；可重跑',()=>{
 const c=code(rollback);
 for(const [fn,args] of WRAPPED){
  assert.match(c,new RegExp(`if to_regprocedure\\('private\\.${fn}_unsafe\\(${args}\\)'\\) is not null then\\s+drop function if exists private\\.${fn}\\(${args}\\);\\s+alter function private\\.${fn}_unsafe\\(${args}\\) rename to ${fn};`),fn);
 }
 assert.match(c,/grant execute on function private\.checkout_expire_due\(\) to service_role/);
 assert.doesNotMatch(c,/drop table/,'錯誤紀錄表保留');
});

test('草稿不含真實 UID 或 Email',()=>{
 for(const s of [draft,rollback]){assert.doesNotMatch(s,/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);assert.doesNotMatch(s,/@[a-z0-9-]+\.[a-z]/i)}
});
