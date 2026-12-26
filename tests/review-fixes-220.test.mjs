// 舊草稿審查修正：寬限修補整份同進退、F 檔回復檔、訂單提醒文字、待核對提醒只剩一套。本機 PGlite 假資料。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {discordText as main} from '../supabase/functions/store-maintenance/worker.mjs';import {discordText as production} from '../supabase/production/store-maintenance/worker.mjs';
import {waitReminderText} from '../supabase/review/order-wait-reminders-worker.mjs';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const [fixture,canon,iso,grace,F,Fback,wait]=await Promise.all(['tests/checkout-fixture.sql','supabase/review/self-checkout.sql','supabase/review/checkout-notify-isolation.sql','supabase/review/payment-grace.sql','supabase/review/checkout-safety-f1-f3-f4-f5.sql','supabase/review/checkout-safety-f1-f3-f4-f5-rollback.sql','supabase/review/order-wait-reminders.sql'].map(read));
const q=async(db,s,a=[])=>(await db.query(s,a)).rows;
// 模擬 psql（ON_ERROR_STOP）：一句一句送，每句各自提交，第一個錯誤就停。
function statements(sql){const out=[];let cur='',i=0;while(i<sql.length){
  if(sql.startsWith('--',i)){const e=sql.indexOf('\n',i);i=e<0?sql.length:e;continue}
  const d=/^\$[A-Za-z0-9_]*\$/.exec(sql.slice(i,i+40));if(d){const e=sql.indexOf(d[0],i+d[0].length)+d[0].length;cur+=sql.slice(i,e);i=e;continue}
  if(sql[i]==="'"){let e=i+1;for(;;){e=sql.indexOf("'",e);if(sql[e+1]!=="'")break;e+=2}cur+=sql.slice(i,e+1);i=e+1;continue}
  if(sql[i]===';'){if(cur.trim())out.push(cur);cur='';i++;continue}cur+=sql[i++]}
 if(cur.trim())out.push(cur);return out}
const step=async(db,sql)=>{for(const s of statements(sql))await db.query(s)};
// 所有函式的內容、擁有者和執行權限。沒設過權限（null）和「擁有者＋PUBLIC」是同一件事，用展開後的結果比對。
const functions=async db=>Object.fromEntries((await q(db,`select p.oid::regprocedure::text f,pg_get_functiondef(p.oid) d,(select string_agg(a.grantee::regrole::text||':'||a.privilege_type,',' order by 1) from (select case when grantee=0 then 'postgres'::regrole::oid else grantee end grantee,privilege_type||case when grantee=0 then '(public)' else '' end privilege_type from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner)))) a) acl
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','private') and p.prokind='f'`)).map(r=>[r.f,r.d+'\n'+r.acl]));
const ok=async db=>(await q(db,"select count(*)::int n from private.checkout_isolation_status() where state='ok'"))[0].n;
async function make(steps){const db=new PGlite();await db.exec(fixture);await db.exec(canon);for(const s of steps)await db.exec(s);return db}
test('付款寬限修補：逐句執行、中途失敗，通知保護仍完整，函式和設定都沒變',async()=>{
 const db=await make([F,iso]);assert.equal(await ok(db),5);
 // 讓其中一段找不到要替換的文字
 await db.exec("create or replace function private.checkout_snapshot(p_order uuid) returns jsonb language sql stable security definer set search_path='' as $$select '{}'::jsonb$$;".replace('p_order',(await q(db,"select proargnames[1] n from pg_proc where proname='checkout_snapshot'"))[0].n));
 const before=await functions(db),cfg=await q(db,"select value from app_settings where key='self_checkout'");
 await assert.rejects(step(db,grace),/anchor 3 not found/);await db.exec('rollback');
 assert.equal(await ok(db),5,'五個保護都還在');await q(db,'select private.checkout_isolation_assert()');
 assert.deepEqual(await functions(db),before);assert.deepEqual(await q(db,"select value from app_settings where key='self_checkout'"),cfg);
});
test('付款寬限修補：逐句執行成功時照常生效',async()=>{const db=await make([F,iso]),before=await functions(db);await step(db,grace);assert.equal(await ok(db),5);assert.deepEqual(await functions(db),before,'canonical 已含寬限，重跑不改')});
for(const [name,base] of [['沒有通知隔離',[]],['有通知隔離',[iso]]])test('F 檔回復：'+name+'，函式內容、權限和套用前完全相同，可重跑，沒套過也不改',async()=>{
 const db=await make(base),before=await functions(db);
 await step(db,Fback);assert.deepEqual(await functions(db),before,'沒套用過：不改');
 await step(db,F);assert.notDeepEqual(await functions(db),before);assert.ok((await functions(db))['admin_checkout_followup(text,jsonb)']);
 const oid=crypto.randomUUID();await q(db,"insert into app_settings(key,value) values($1,'{\"active\":false,\"timeout_excluded\":{\"reason\":\"測試\"}}')",['checkout_order:'+oid]);
 await step(db,Fback);assert.deepEqual(await functions(db),before);if(base.length)await q(db,'select private.checkout_isolation_assert()');
 assert.ok((await q(db,'select value from app_settings where key=$1',['checkout_order:'+oid]))[0].value.timeout_excluded,'訂單上的紀錄保留');
 await step(db,Fback);assert.deepEqual(await functions(db),before,'重跑');
 await step(db,F);await step(db,Fback);assert.deepEqual(await functions(db),before,'再套一次、再回復');
});
test('F 檔回復：要換回的文字被別人改過就中止，什麼都不改',async()=>{
 const db=await make([iso,F]);await db.exec("do $x$ begin execute replace(pg_get_functiondef('private.checkout_expire_due_unsafe()'::regprocedure),'perform private.checkout_followup_reminders();','perform  private.checkout_followup_reminders();');end $x$");
 const before=await functions(db);await assert.rejects(step(db,Fback),/rollback: text 3 not found/);await db.exec('rollback');assert.deepEqual(await functions(db),before);assert.equal(await ok(db),5);
});
const base={code:'WJ-1226-AB2C',line_name:'買家',method:'bank',p8591_region:'tw'};
const EVENTS=[
 [{...base,type:'checkout_auto_cancelled',reason:'unreported',total:80,at:'2026/12/26 10:00'},/^Wu Jacky 訂單已自動取消 WJ-1226-AB2C\n原因：期限內沒有收到付款回報\n金額 NT\$ 80｜轉帳／匯款｜買家/],
 [{...base,type:'checkout_auto_cancelled',method:'p8591',p8591_region:'hk',reason:'p8591_unpaid',total:80,at:'x'},/8591 賣場保留期限內未付款\n.*8591 香港區/],
 [{...base,type:'checkout_auto_cancelled',method:'tng',reason:'overseas_unpaid',total:80,at:'x'},/海外單報價後保留期限內未付款\n.*令吉 TNG/],
 [{...base,type:'checkout_deadline_soon',method:'p8591',minutes_left:95,until:'2026/12/26 12:00'},/^Wu Jacky 訂單即將到期提醒 WJ-1226-AB2C\n買家｜8591 台灣區｜剩 95 分鐘\n保留到 2026\/12\/26 12:00/],
 [{type:'checkout_report_waiting',code:base.code,hours:5},/^Wu Jacky 付款待核對提醒 WJ-1226-AB2C\n客人回報付款已 5 小時/],
 [{type:'checkout_delivery_waiting',code:base.code,hours:13},/^Wu Jacky 待交付提醒 WJ-1226-AB2C\n收款後已 13 小時/]];
for(const [name,text] of [['repo 版',main],['正式版',production]])test('提醒文字（'+name+'）：寫明事件和訂單編號，不是「系統提醒」',()=>{
 for(const [p,want] of EVENTS){const t=text(p);assert.match(t,want);assert.doesNotMatch(t,/系統提醒|undefined|NaN/)}
 for(const [p] of EVENTS.slice(4))assert.equal(text(p),waitReminderText(p),'和草稿文字一致');
 assert.doesNotMatch(text({...EVENTS[0][0],line_name:'a\n@everyone 假的一行'}),/\n@everyone/);assert.match(text({...EVENTS[0][0],reason:'其他'}),/原因：保留期限已過/);
});
// 正式表有 received_at（operations 既有欄位），測試用的簡化資料表沒有，這裡補上。
async function shop(steps){
 const db=await make(["alter table public.orders add column if not exists received_at timestamptz",...steps]),pid=crypto.randomUUID();await q(db,"insert into products(id,sku,name_zh) values($1,'T','測試')",[pid]);await q(db,'insert into inventory_balances values($1,90,now())',[pid]);
 await db.exec("select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false)");
 const admin=async(a,p={})=>(await q(db,'select private.admin_checkout($1,$2::jsonb) d',[a,JSON.stringify(p)]))[0].d,api=async(a,p)=>(await q(db,'select private.self_checkout($1,$2::jsonb,$3) d',[a,JSON.stringify(p),'a'.repeat(64)]))[0].d;
 const s=await admin('settings');await admin('save_settings',{version:s.version,config:{...s.config,enabled:true,allow_guest_checkout:true,discord_notify:true,max_unpaid_per_buyer:5,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,bank:{bank_name:'測試',bank_code:'004',bank_account:'0000012345',account_name:'測試'},p8591:{enabled:true,fee_percent:6,min_fee:6}}}});
 const create=async(over={})=>{const r={request_id:crypto.randomUUID(),line_id:'l',line_name:'買家',email:crypto.randomUUID().slice(0,8)+'@example.com',fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:s.config.terms_version,items:[{id:pid,qty:1,expected_price:80}],...over};await api('create',r);return r.request_id};
 const report=async id=>{const path=id+'/'+crypto.randomUUID()+'.jpg';await q(db,"insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);await api('report',{id,report:{amount:80,last_five:'12345',paid_at:new Date().toISOString(),proofs:[path]}})};
 const set=(id,v)=>q(db,"update app_settings set value=value||$2::jsonb where key='checkout_order:'||$1::text",[id,JSON.stringify(v)]);
 const sent=async(type,id)=>q(db,"select dedupe_key,payload from private.notification_outbox where payload->>'type'=$1 and dedupe_key like '%'||$2::text||'%' order by id",[type,id]);
 return {db,admin,create,report,set,sent};
}
for(const [name,steps] of [['先等候提醒、後 F',[wait,F]],['先 F、後等候提醒',[F,wait]],['含通知隔離',[iso,wait,F]]])test('回報後待核對：同一張單一天只提醒一次（'+name+'）',async()=>{
 const {db,create,report,set,sent}=await shop(steps),id=await create();await report(id);await set(id,{reported_at:new Date(Date.now()-21*3600e3).toISOString()});
 const taipei=(await q(db,"select (((now() at time zone 'Asia/Taipei')::date+time '11:00') at time zone 'Asia/Taipei') t"))[0].t;
 const round=async h=>{await q(db,'select private.checkout_expire_due()');await q(db,"select private.checkout_wait_reminders($1::timestamptz+make_interval(hours=>$2))",[taipei,h])};
 // 固定看台灣時間 11 點之後的檢查；reported_at 設在 21 小時前，兩套規則的門檻都過了。
 await set(id,{reported_at:new Date(taipei.getTime()-21*3600e3-Math.max(0,taipei.getTime()-Date.now())).toISOString()});
 for(const h of [0,1,5])await round(h);assert.equal((await sent('checkout_report_waiting',id)).length,1);
 await round(24);assert.equal((await sent('checkout_report_waiting',id)).length,2,'隔天還沒核對才再提醒');
});
test('自動取消、即將到期照常各通知一次，實際寫入的內容都有對應文字',async()=>{
 const {db,create,set,sent,admin}=await shop([wait,F]);
 const late=await create(),store=await create({payment_method:'p8591',p8591_member:'1234567'});await set(late,{hold_until:new Date(Date.now()-3*3600e3).toISOString()});
 await admin('open_store',{id:store});await set(store,{hold_until:new Date(Date.now()+2*3600e3).toISOString()});
 for(let i=0;i<2;i++)await q(db,'select private.checkout_expire_due()');
 for(const [type,id,want] of [['checkout_auto_cancelled',late,/訂單已自動取消 WJ-\d{4}-[A-Z2-9]{4}\n/],['checkout_deadline_soon',store,/即將到期提醒 WJ-\d{4}-[A-Z2-9]{4}\n/]]){const r=await sent(type,id);assert.equal(r.length,1,type);assert.match(production(r[0].payload),want)}
});
