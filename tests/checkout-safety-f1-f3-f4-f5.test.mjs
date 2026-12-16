// 交易安全 F1／F3／F4／F5（supabase/review/checkout-safety-f1-f3-f4-f5.sql，草稿）：只在本機 PGlite 執行，不連任何 Supabase。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {discordText} from '../supabase/functions/store-maintenance/worker.mjs';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const fixture=await read('tests/checkout-fixture.sql'),sql=await read('supabase/review/self-checkout.sql');
const patch=await read('supabase/review/checkout-safety-f1-f3-f4-f5.sql'),rollback=await read('supabase/review/checkout-safety-f1-f3-f4-f5-rollback.sql');
const ADMIN='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',MEMBER='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const FNS=['self_checkout(text,jsonb,text)','checkout_expire_due()','admin_checkout(text,jsonb)'];
const defs=async db=>{const out={};for(const f of FNS)out[f]=(await db.query(`select pg_get_functiondef('private.${f}'::regprocedure) d`)).rows[0].d;return out};

async function setup(){
 const db=new PGlite();await db.exec(fixture);await db.exec(sql);
 const query=async(s,args=[])=>(await db.query(s,args)).rows;
 const as=async uid=>db.exec(`select set_config('request.jwt.claim.sub','${uid}',false)`);
 const api=async(action,payload={})=>{if(action==='report'&&payload.report&&!('proofs' in payload.report)){const path=payload.id+'/'+crypto.randomUUID()+'.jpg';await query("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);payload={...payload,report:{...payload.report,proofs:[path]}}}
  return (await query('select private.self_checkout($1,$2::jsonb,$3) data',[action,JSON.stringify(payload),'a'.repeat(64)]))[0].data};
 const admin=async(action,payload={})=>(await query('select private.admin_checkout($1,$2::jsonb) data',[action,JSON.stringify(payload)]))[0].data;
 const follow=async(action,payload={})=>(await query('select private.admin_checkout_followup($1,$2::jsonb) data',[action,JSON.stringify(payload)]))[0].data;
 const pid='44444444-4444-4444-8444-444444444444';await query("insert into products(id,sku,name_zh) values($1,'P','測試商品')",[pid]);await query('insert into inventory_balances values($1,50,now())',[pid]);await query('insert into inventory_valuations values($1,10)',[pid]);
 const order=(over={})=>({request_id:crypto.randomUUID(),line_id:'line-x',line_name:'買家',email:`g${Math.random().toString(36).slice(2,8)}@example.com`,fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:'2026-12-01',items:[{id:pid,qty:1,expected_price:80}],...over});
 await as(ADMIN);let s=await admin('settings');
 await admin('save_settings',{version:s.version,config:{...s.config,enabled:true,allow_guest_checkout:true,discord_notify:true,max_unpaid_per_buyer:5,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,bank:{bank_name:'測試銀行',bank_code:'004',bank_account:'0000012345',account_name:'測試'},p8591:{enabled:true,fee_percent:6,min_fee:6},overseas:{enabled:true}}}});
 const meta=async id=>(await query('select value v from app_settings where key=$1',['checkout_order:'+id]))[0].v;
 const setMeta=(id,obj)=>query('update app_settings set value=value||$2::jsonb where key=$1',['checkout_order:'+id,JSON.stringify(obj)]);
 const outbox=async prefix=>query('select dedupe_key,payload from private.notification_outbox where dedupe_key like $1 order by id',[prefix+'%']);
 const expire=async()=>(await query('select private.checkout_expire_due() n'))[0].n;
 // 讓一筆轉帳單過期：付款期限移到 3 小時前（含 60 分鐘回報寬限也過了）。
 const lapse=async o=>{const hold=new Date(Date.now()-3*3600e3).toISOString();await setMeta(o.request_id,{hold_until:hold});await query("update orders set created_at=now()-interval '4 hours' where id=$1",[o.request_id]);return hold};
 return {db,query,as,api,admin,follow,order,meta,setMeta,outbox,expire,lapse};
}

test('修補檔：套用、重跑不改；回復後與原版完全相同',async()=>{
 const db=new PGlite();await db.exec(fixture);await db.exec(sql);const before=await defs(db);
 await db.exec(patch);const after=await defs(db);
 assert.notEqual(after['self_checkout(text,jsonb,text)'],before['self_checkout(text,jsonb,text)']);assert.notEqual(after['checkout_expire_due()'],before['checkout_expire_due()']);
 assert.equal(after['admin_checkout(text,jsonb)'],before['admin_checkout(text,jsonb)'],'admin_checkout 本體不動');
 await db.exec(patch);assert.deepEqual(await defs(db),after,'重跑不重複替換');
 await db.exec(rollback);assert.deepEqual(await defs(db),before,'回復後與原版相同');
 assert.equal((await db.query("select count(*)::int n from pg_proc where proname in('admin_checkout_followup','checkout_timeout_count','checkout_notify_cancelled','checkout_followup_reminders')")).rows[0].n,0);
 await db.exec(rollback);assert.deepEqual(await defs(db),before,'回復可重跑');
});

test('修補檔：找不到錨點就中止，什麼都不改',async()=>{
 const db=new PGlite();await db.exec(fixture);await db.exec(sql);
 const src=(await db.query("select pg_get_functiondef('private.checkout_expire_due()'::regprocedure) d")).rows[0].d;
 await db.exec(src.replace('perform private.checkout_8591_reminders();','perform  private.checkout_8591_reminders();'));
 const before=await defs(db);
 await assert.rejects(db.exec(patch),/anchor 3 not found/);await db.exec('rollback');
 assert.deepEqual(await defs(db),before);
 assert.equal((await db.query("select count(*)::int n from pg_proc where proname='admin_checkout_followup'")).rows[0].n,0,'整個交易回滾，新函式也沒建立');
});

test('F1 排除計次：只限自動取消、付款須在期限內、原因必填、重複操作不重寫、可撤銷、一般會員不能用',async t=>{
 const x=await setup();await x.db.exec(patch);
 const email='late@example.com';
 const a=x.order({email}),b=x.order({email});await x.api('create',a);await x.api('create',b);
 const holdA=await x.lapse(a);await x.lapse(b);
 assert.equal(await x.expire(),2);
 await t.test('2 筆自動取消 → 同 Email 被擋',async()=>{await assert.rejects(x.api('create',x.order({email})),/Too many expired unpaid orders/)});
 await t.test('一般會員與未登入都不能操作',async()=>{
  await x.as(MEMBER);await assert.rejects(x.follow('exclude_timeout',{id:a.request_id,reason:'已核對',paid_at:holdA}),/permission|privilege/i);
  await x.as('');await assert.rejects(x.follow('timeout_status',{id:a.request_id}),/permission|privilege/i);
  await x.as(ADMIN);
  await x.db.exec('set role anon');await assert.rejects(x.db.query('select public.admin_checkout_followup($1,$2::jsonb)',['timeout_status',JSON.stringify({id:a.request_id})]),/permission/i);await x.db.exec('reset role');
 });
 await t.test('付款時間晚於期限、早於下單、或沒給原因 → 拒絕',async()=>{
  await assert.rejects(x.follow('exclude_timeout',{id:a.request_id,reason:'已核對',paid_at:new Date(Date.parse(holdA)+60e3).toISOString()}),/within the payment deadline/);
  await assert.rejects(x.follow('exclude_timeout',{id:a.request_id,reason:'已核對',paid_at:new Date(Date.now()-10*3600e3).toISOString()}),/within the payment deadline/);
  await assert.rejects(x.follow('exclude_timeout',{id:a.request_id,reason:'已核對',paid_at:'不是時間'}),/within the payment deadline/);
  await assert.rejects(x.follow('exclude_timeout',{id:a.request_id,reason:' ',paid_at:holdA}),/reason is required/);
 });
 await t.test('非自動取消的訂單不能排除',async()=>{const c=x.order();await x.api('create',c);await assert.rejects(x.follow('exclude_timeout',{id:c.request_id,reason:'測試',paid_at:new Date().toISOString()}),/Only automatically cancelled/)});
 await t.test('排除 1 筆：保留原取消紀錄、記錄操作人與原因；重新計算後可再下單',async()=>{
  const r=await x.follow('exclude_timeout',{id:a.request_id,reason:'LINE 截圖核對：期限內已付清',paid_at:holdA});
  assert.equal(r.changed,true);assert.equal(r.excluded.by,ADMIN);assert.equal(r.excluded.reason,'LINE 截圖核對：期限內已付清');
  const m=await x.meta(a.request_id);assert.equal(m.auto_cancelled,true,'原取消紀錄保留');
  const o=(await x.query('select status,cancellation_reason from orders where id=$1',[a.request_id]))[0];assert.equal(o.status,'cancelled');assert.equal(o.cancellation_reason,'逾時未付款自動取消');
  assert.equal((await x.follow('timeout_status',{id:a.request_id})).buyer_count_30d,1);
  const audit=await x.query("select actor_user_id,reason from audit_logs where entity_id=$1 and action='checkout_timeout_excluded'",[a.request_id]);assert.equal(audit.length,1);assert.equal(audit[0].actor_user_id,ADMIN);
  const ok=await x.api('create',x.order({email}));assert.equal(ok.status,'pending_review');
 });
 await t.test('重複按：不改內容、不多寫紀錄',async()=>{
  const r=await x.follow('exclude_timeout',{id:a.request_id,reason:'再按一次',paid_at:holdA});assert.equal(r.changed,false);assert.equal(r.excluded.reason,'LINE 截圖核對：期限內已付清');
  assert.equal((await x.query("select count(*)::int n from audit_logs where entity_id=$1 and action='checkout_timeout_excluded'",[a.request_id]))[0].n,1);
 });
 await t.test('撤銷排除：恢復計次、保留歷史、留紀錄',async()=>{
  const r=await x.follow('restore_timeout',{id:a.request_id,reason:'誤按'});assert.equal(r.changed,true);
  const m=await x.meta(a.request_id);assert.equal(m.timeout_excluded,undefined);assert.equal(m.timeout_exclusion_history.length,1);assert.equal(m.timeout_exclusion_history[0].restore_reason,'誤按');
  assert.equal((await x.follow('timeout_status',{id:a.request_id})).buyer_count_30d,2);
  assert.equal((await x.follow('restore_timeout',{id:a.request_id,reason:'再按'})).changed,false);
 });
 await t.test('會員 user_id 相同但換 Email：仍以會員計次',async()=>{
  await x.setMeta(b.request_id,{user_id:MEMBER});
  assert.equal((await x.query('select private.checkout_timeout_count($1,$2) n',['other@example.com',MEMBER]))[0].n,1);
  assert.equal((await x.query('select private.checkout_timeout_count($1,$2) n',['',null]))[0].n,0,'空 Email 不會配到全部');
 });
});

test('F3 自動取消通知：每筆一次、區分付款方式與原因、沒開通知就不寫；不含 Email',async()=>{
 const x=await setup();await x.db.exec(patch);
 const a=x.order({email:'secret-buyer@example.com'});await x.api('create',a);await x.lapse(a);
 const p=x.order({payment_method:'p8591',p8591_member:'555'});await x.api('create',p);await x.admin('open_store',{id:p.request_id});await x.setMeta(p.request_id,{hold_until:new Date(Date.now()-3600e3).toISOString()});
 const v=x.order({payment_method:'payme'});await x.api('create',v);await x.admin('contacted',{id:v.request_id});await x.setMeta(v.request_id,{hold_until:new Date(Date.now()-3600e3).toISOString()});
 await x.expire();// 下單、查單時也會順便執行自動取消，所以只看最後結果
 assert.equal((await x.query("select count(*)::int n from orders where status='cancelled'"))[0].n,3);
 const rows=await x.outbox('checkout_auto_cancelled:');assert.equal(rows.length,3);
 const by=Object.fromEntries(rows.map(r=>[r.payload.method,r.payload]));
 assert.equal(by.bank.reason,'unreported');assert.equal(by.p8591.reason,'p8591_unpaid');assert.equal(by.payme.reason,'overseas_unpaid');
 assert.ok(!JSON.stringify(rows).includes('secret-buyer'),'不含 Email');
 await x.expire();assert.equal((await x.outbox('checkout_auto_cancelled:')).length,3,'重跑不重複');
 // 沒開 discord_notify：取消照常，但不寫通知。
 await x.query(`update app_settings set value=value||'{"discord_notify":false}' where key='self_checkout'`);
 const c=x.order();await x.api('create',c);await x.lapse(c);await x.expire();assert.equal((await x.query("select status from orders where id=$1",[c.request_id]))[0].status,'cancelled');assert.equal((await x.outbox('checkout_auto_cancelled:')).length,3);
 // 投遞失敗：佇列列保留未送達（delivered_at 為空），由既有 maintenance 依 attempts／next_attempt_at 重試。
 const first=(await x.query("select delivered_at,attempts from private.notification_outbox where dedupe_key like 'checkout_auto_cancelled:%' limit 1"))[0];assert.equal(first.delivered_at,null);assert.equal(first.attempts,0);
});

test('F4 截止前提醒：8591 已開賣場／海外已聯繫、未收款、剩 3 小時內才提醒一次；已回報或已過期不提醒',async()=>{
 const x=await setup();await x.db.exec(patch);
 const soon=new Date(Date.now()+2*3600e3).toISOString(),far=new Date(Date.now()+5*3600e3).toISOString();
 const p=x.order({payment_method:'p8591',p8591_member:'555'});await x.api('create',p);await x.admin('open_store',{id:p.request_id});await x.setMeta(p.request_id,{hold_until:far});
 const v=x.order({payment_method:'wise'});await x.api('create',v);await x.admin('contacted',{id:v.request_id});await x.setMeta(v.request_id,{hold_until:soon});
 const w=x.order({payment_method:'p8591',p8591_member:'556'});await x.api('create',w);// 尚未開賣場：由既有 12 小時提醒處理
 await x.expire();
 let rows=await x.outbox('checkout_deadline_soon:');assert.equal(rows.length,1);assert.equal(rows[0].payload.method,'wise');assert.ok(rows[0].payload.minutes_left<=120&&rows[0].payload.minutes_left>=118);
 await x.setMeta(p.request_id,{hold_until:soon});await x.expire();await x.expire();
 rows=await x.outbox('checkout_deadline_soon:');assert.equal(rows.length,2,'8591 進入 3 小時內才提醒，且各一次');
 assert.equal(rows.filter(r=>r.payload.method==='p8591').length,1);
});

test('F5 回報後未核對：12 小時一次、20 小時再一次；確認收款後停止',async()=>{
 const x=await setup();await x.db.exec(patch);
 const a=x.order(),b=x.order();await x.api('create',a);await x.api('create',b);
 const report={amount:80,last_five:'12345',paid_at:new Date().toISOString()};
 await x.api('report',{id:a.request_id,report});await x.api('report',{id:b.request_id,report});
 const ago=h=>new Date(Date.now()-h*3600e3).toISOString();
 await x.setMeta(a.request_id,{reported_at:ago(11)});await x.setMeta(b.request_id,{reported_at:ago(11)});await x.expire();
 assert.equal((await x.outbox('checkout_report_waiting:')).length,0,'11 小時不提醒');
 await x.setMeta(a.request_id,{reported_at:ago(12.5)});await x.expire();await x.expire();
 let rows=await x.outbox('checkout_report_waiting:');assert.equal(rows.length,1);assert.equal(rows[0].payload.stage,12);
 await x.setMeta(a.request_id,{reported_at:ago(20.5)});await x.expire();await x.expire();
 rows=await x.outbox('checkout_report_waiting:');assert.equal(rows.length,2);assert.equal(rows[1].payload.stage,20);
 // b 在 12 小時前就被確認收款：不再提醒。
 // 本機 fixture 沒有收款表：直接模擬「確認收款」後的狀態（已收款、待交付）。
 await x.query("update orders set received_amount_twd=80,status='arrived_for_check' where id=$1",[b.request_id]);
 await x.setMeta(b.request_id,{reported_at:ago(25)});await x.expire();
 assert.equal((await x.outbox('checkout_report_waiting:'+b.request_id)).length,0);
 assert.equal((await x.query("select count(*)::int n from orders where id=$1 and status='cancelled'",[a.request_id]))[0].n,0,'已回報的不會因為提醒被取消');
});

test('Discord 文字：新通知類型有中文說明、只用公開單號，不出現 Email',()=>{
 const c=discordText({type:'checkout_auto_cancelled',code:'WJ-ABC',method:'p8591',p8591_region:'hk',reason:'p8591_unpaid',total:500,line_name:'小明',at:'2026/12/16 10:00'});
 assert.match(c,/自動取消 WJ-ABC/);assert.match(c,/8591 香港區/);assert.match(c,/保留期限內未收款/);assert.match(c,/NT\$ 500/);
 assert.match(discordText({type:'checkout_auto_cancelled',code:'X',method:'bank',reason:'unreported'}),/未在期限內回報付款/);
 const d=discordText({type:'checkout_deadline_soon',code:'WJ-D',method:'wise',line_name:'A',minutes_left:90,until:'2026/12/16 12:00'});assert.match(d,/截止前提醒 WJ-D/);assert.match(d,/90 分鐘/);
 const r=discordText({type:'checkout_report_waiting',code:'WJ-R',method:'bank',line_name:'B',hours:20,stage:20});assert.match(r,/已回報 20 小時/);assert.match(r,/接近 24 小時/);
 assert.match(discordText({type:'checkout_report_waiting',code:'WJ-R',method:'bank',hours:12,stage:12}),/已回報 12 小時/);
});

test('後台：排除計次的時間輸入以台灣時間換算；函式未套用時整段不顯示',async()=>{
 const {taipeiInput,taipeiInputToIso}=await import('../checkout-admin-ui.mjs');
 assert.equal(taipeiInput('2026-12-16T02:05:00Z'),'2026-12-16 10:05');
 assert.equal(taipeiInputToIso('2026-12-16 10:05'),'2026-12-16T02:05:00.000Z');
 assert.equal(taipeiInputToIso('2026-12-16T10:05'),'2026-12-16T02:05:00.000Z');
 for(const bad of ['', '2026/12/16 10:05','明天','2026-12-16'])assert.equal(taipeiInputToIso(bad),null,bad);
 const ui=await read('checkout-admin-ui.mjs');
 assert.match(ui,/renderTimeoutExclusion\(order,s,body,version\)/);
 assert.match(ui,/rpc\('admin_checkout_followup','timeout_status'[\s\S]{0,80}if\(missing\(e\)\)return/);
 assert.match(ui,/訂單仍維持「已取消」/,'提醒排除計次不等於恢復訂單');
});

test('F4 截止前提醒（補測）：已回報的單、已過期的單都不提醒',async()=>{
 const x=await setup();await x.db.exec(patch);
 const soon=new Date(Date.now()+2*3600e3).toISOString(),past=new Date(Date.now()-10*60e3).toISOString();
 // 海外單已聯繫、剩 2 小時，但買家已回報付款：不提醒。
 const r=x.order({payment_method:'wise'});await x.api('create',r);await x.admin('contacted',{id:r.request_id});
 await x.setMeta(r.request_id,{hold_until:soon,payment_report:{amount:80},reported_at:new Date().toISOString()});
 // 8591 已開賣場、截止時間已過 10 分鐘：不提醒（會被自動取消）。
 const e=x.order({payment_method:'p8591',p8591_member:'777'});await x.api('create',e);await x.admin('open_store',{id:e.request_id});
 await x.setMeta(e.request_id,{hold_until:past});
 await x.expire();await x.expire();
 assert.equal((await x.outbox('checkout_deadline_soon:')).length,0);
 assert.equal((await x.query("select status from orders where id=$1",[e.request_id]))[0].status,'cancelled');
 assert.equal((await x.query("select status from orders where id=$1",[r.request_id]))[0].status==='cancelled',false,'已回報的不會被取消');
});
