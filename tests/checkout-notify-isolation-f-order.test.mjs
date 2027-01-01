// 第十階段 V3：Dot V3 複驗的 8 種套用順序，用 F 檔實檔（tests/fixtures 固定副本，6992640）重跑，並注入通知故障。
// 只在本機 PGlite 記憶體假資料執行；不連任何遠端或正式資料庫。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const [fixture,canon,iso,grace,unpaidCap,termsEn,termsEn12,F]=await Promise.all(['tests/checkout-fixture.sql','supabase/review/self-checkout.sql','supabase/review/checkout-notify-isolation.sql','supabase/review/payment-grace.sql','supabase/review/unpaid-cap-reported.sql','supabase/review/terms-en-limit.sql','supabase/review/terms-en-limit-12000.sql','tests/fixtures/checkout-safety-f-6992640.sql'].map(read));
// Keep the original F fixture as a negative control. Test the actual migration.
const Fc=await read('supabase/review/checkout-safety-f1-f3-f4-f5.sql');
const pairs=src=>[...src.matchAll(/src:=replace\(src,\$(a\d+)\$([\s\S]*?)\$\1\$,\$(b\d+)\$([\s\S]*?)\$\3\$\);/g)];
function beforeGrace(src){let old=src;
 for(const m of pairs(unpaidCap)){old=old.replace(m[4],m[2])}
 for(const m of pairs(grace)){old=old.replace(m[4],m[2])}
 const tag='revoke all on function private.checkout_report_until(jsonb) from public,anon,authenticated;\n\n',h=old.indexOf('-- 回報寬限（payment-grace.sql'),he=old.indexOf(tag,h);old=old.slice(0,h)+old.slice(he+tag.length);
 // terms-limit-12000.sql 之前：中文 4000、英文 4000。
 old=old.replace("length(coalesce(cfg->>'terms_zh','')) not between 1 and 6000","length(coalesce(cfg->>'terms_zh','')) not between 1 and 4000").replace("length(coalesce(cfg->>'terms_en','')) not between 1 and 12000","length(coalesce(cfg->>'terms_en','')) not between 1 and 4000");
 return old.replace("'hold_minutes',60,'report_grace_minutes',60,'report_hold_hours',24,'max_units',20,'max_unpaid_per_buyer',1,","'hold_minutes',60,'report_hold_hours',24,'max_units',20,'max_unpaid_per_buyer',2,")}
const q=async(db,s,a=[])=>(await db.query(s,a)).rows;
const status=async db=>Object.fromEntries((await q(db,'select fn,state from private.checkout_isolation_status()')).map(r=>[r.fn,r.state]));
async function run(steps,base=canon){const db=new PGlite();await db.exec(fixture);await db.exec(base);for(const s of steps)await db.exec(s);return db}
// 假資料情境：一筆逾時未回報（應取消）、一筆已回報（應保留），通知佇列故障。
async function scenario(db){
 const admin=async(action,payload={})=>(await q(db,'select private.admin_checkout($1,$2::jsonb) data',[action,JSON.stringify(payload)]))[0].data;
 const api=async(action,payload={})=>{if(action==='report'){const path=payload.id+'/'+crypto.randomUUID()+'.jpg';await q(db,"insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);payload={...payload,report:{...payload.report,proofs:[path]}}}return (await q(db,'select private.self_checkout($1,$2::jsonb,$3) data',[action,JSON.stringify(payload),'a'.repeat(64)]))[0].data};
 const pid=crypto.randomUUID();await q(db,"insert into products(id,sku,name_zh) values($1,'T1','測試商品')",[pid]);await q(db,'insert into inventory_balances values($1,5,now())',[pid]);await q(db,'insert into inventory_valuations values($1,10)',[pid]);
 await db.exec("select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false)");
 let s=await admin('settings');s=await admin('save_settings',{version:s.version,config:{...s.config,enabled:true,allow_guest_checkout:true,discord_notify:true,max_unpaid_per_buyer:5,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,bank:{bank_name:'測試銀行',bank_code:'004',bank_account:'0000012345',account_name:'測試'}}}});
 const order=()=>({request_id:crypto.randomUUID(),line_id:'line-x',line_name:'買家',email:`n${Math.random().toString(36).slice(2,8)}@example.com`,fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:s.config.terms_version,items:[{id:pid,qty:1,expected_price:80}]});
 await db.exec(`create function private.t_fail_outbox() returns trigger language plpgsql as $$begin raise exception 'outbox down (test)';end$$;
  create trigger t_fail_outbox before insert on private.notification_outbox for each row execute function private.t_fail_outbox();`);
 const a=order(),b=order();
 assert.equal((await api('create',a)).status,'pending_review','通知故障時照常下單');
 assert.equal((await api('create',b)).status,'pending_review');
 assert.equal((await api('report',{id:b.request_id,report:{amount:80,last_five:'12345',paid_at:new Date().toISOString()}})).payment_reported,true,'通知故障時照常回報');
 for(const o of [a,b])await q(db,`update app_settings set value=value||jsonb_build_object('hold_until',(now()-interval '3 hours')::text) where key=$1`,['checkout_order:'+o.request_id]);
 const due=(await q(db,'select private.checkout_expire_due() n'))[0].n;
 const st=async o=>(await q(db,'select status from orders where id=$1',[o.request_id]))[0].status;
 return {due,expired:await st(a),reported:await st(b),again:(await q(db,'select private.checkout_expire_due() n'))[0].n};
}
const OK={due:1,expired:'cancelled',reported:'pending_review',again:0};
const ALL_OK={checkout_notify:'ok',checkout_8591_reminders:'ok',checkout_notify_cancelled:'ok',checkout_followup_reminders:'ok',checkout_expire_due:'ok'};
const cases=[
 ['I',[iso]],['I→I',[iso,iso]],['F→I',[F,iso]],['I→F→I',[iso,F,iso]],['寬限先→I',[grace,iso]],
 ['F→I→F→I',[F,iso,F,iso]],
];
const NO_F={...ALL_OK,checkout_notify_cancelled:'absent',checkout_followup_reminders:'absent'};
for(const [name,steps] of cases)test('順序 '+name+'：通知故障時逾時單取消、已回報單保留、外殼完整',async()=>{
 const db=await run(steps);assert.deepEqual(await status(db),steps.includes(F)?ALL_OK:NO_F);await assert.doesNotReject(q(db,'select private.checkout_isolation_assert()'));assert.deepEqual(await scenario(db),OK)});
test('順序 寬限前基準→I→寬限：第 2 版不再卡在 anchor 2；寬限落在真正函式上',async()=>{
 const db=await run([iso,grace,termsEn,termsEn12,unpaidCap],beforeGrace(canon));
 assert.match((await q(db,"select pg_get_functiondef('private.checkout_expire_due_unsafe()'::regprocedure) d"))[0].d,/checkout_report_until/);
 await db.exec(F);await db.exec(iso);assert.deepEqual(await status(db),ALL_OK);assert.deepEqual(await scenario(db),OK)});
test('順序 I→F（F 之後沒再跑隔離）：F 蓋掉外殼時 assert 會報錯；V4 F 在同一交易恢復隔離',async()=>{
 const bare=await run([iso,F]);
 assert.equal((await status(bare)).checkout_notify_cancelled,'unwrapped','F 重建的函式沒有外殼');
 await assert.rejects(q(bare,'select private.checkout_isolation_assert()'),/checkout_notify_cancelled=unwrapped/,'部署檢查一定看得到');
 // 沒有重包時的實際後果：那一筆取消不成、仍待付款，失敗留在 checkout_failures（12/26 起逐筆處理，不再整輪失敗）。
 const r=await scenario(bare);assert.equal(r.due,0);assert.equal(r.expired,'pending_review');assert.equal(r.reported,'pending_review');
 assert.ok((await q(bare,"select count(*)::int n from private.checkout_failures where key like 'checkout_expire_order:%'"))[0].n===1);
 const fixedDb=await run([iso,Fc]);assert.deepEqual(await status(fixedDb),ALL_OK);assert.deepEqual(await scenario(fixedDb),OK);
 const twice=await run([Fc,iso,Fc,iso,Fc]);assert.deepEqual(await status(twice),ALL_OK);assert.deepEqual(await scenario(twice),OK);
 const noIso=await run([Fc]);assert.equal((await q(noIso,"select to_regprocedure('private.checkout_isolation_wrap()') r"))[0].r,null,'沒有隔離時結尾直接跳過');
});
