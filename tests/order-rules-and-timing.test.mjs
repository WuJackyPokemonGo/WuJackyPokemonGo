// 訂單保留下單當時的設定與條款；付款時間判斷只看核實的入帳時間（order-rules-and-timing.sql，假資料）。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {timingView,rulesText,paidInput,secondsOf,isoToTaipeiInput} from '../payment-timing.mjs';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const fixture=await read('tests/checkout-fixture.sql'),base=await read('supabase/review/self-checkout.sql'),sql=await read('supabase/review/order-rules-and-timing.sql'),rollback=await read('supabase/review/order-rules-and-timing-rollback.sql');
const ADMIN='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',pid='66666666-6666-4666-8666-666666666666';
async function setup({patch=true}={}){
 const db=new PGlite();await db.exec(fixture);await db.exec(base);if(patch)await db.exec(sql);
 const q=async(s,a=[])=>(await db.query(s,a)).rows;
 const api=async(action,payload={})=>{if(action==='report'){const path=payload.id+'/'+crypto.randomUUID()+'.jpg';await q("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);payload={...payload,report:{...payload.report,proofs:[path]}}}return (await q('select private.self_checkout($1,$2::jsonb,$3) d',[action,JSON.stringify(payload),'a'.repeat(64)]))[0].d};
 const admin=async(action,p={})=>(await q('select private.admin_checkout($1,$2::jsonb) d',[action,JSON.stringify(p)]))[0].d;
 const call=async(action,p)=>(await q('select private.admin_checkout_timing($1,$2::jsonb) d',[action,JSON.stringify(p)]))[0].d;
 // 沒寫版本就先讀最新的，等於店主剛開啟畫面。舊畫面的情況另外測。
 const timing=async(action,p)=>call(action,action==='set_paid_at'&&!('version' in p)?{...p,version:(await call('get',{id:p.id})).paid_version}:p);
 await q("insert into products(id,sku,name_zh) values($1,'T','時間測試')",[pid]);await q('insert into inventory_balances values($1,90,now())',[pid]);
 await db.exec(`select set_config('request.jwt.claim.sub','${ADMIN}',false)`);
 const save=async over=>{const s=await admin('settings');return admin('save_settings',{version:s.version,config:{...s.config,enabled:true,allow_guest_checkout:true,turnstile_site_key:'test_public_key_12345',max_unpaid_per_buyer:3,payment_methods:{...s.config.payment_methods,bank:{bank_name:'測試',bank_code:'004',bank_account:'0000012345',account_name:'測試'},p8591:{enabled:true,fee_percent:6,min_fee:6}},...over}})};
 await save({});
 const create=async(over={})=>{const v=(await api('config')).terms_version,r={request_id:crypto.randomUUID(),line_id:'l',line_name:'買家',email:`t${crypto.randomUUID().slice(0,8)}@example.com`,fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:v,items:[{id:pid,qty:1,expected_price:80}],...over};await api('create',r);return r.request_id};
 // 把訂單整體往前推 min 分鐘，等於「下單後過了 min 分鐘」。
 const age=async(id,min)=>{await q('update orders set created_at=created_at-make_interval(mins=>$2) where id=$1',[id,min]);
  await q(`update app_settings set value=value||jsonb_build_object('hold_until',((value->>'hold_until')::timestamptz-make_interval(mins=>$2))::text)||case when value#>>'{rules,pay_until}' is not null then jsonb_build_object('rules',(value->'rules')||jsonb_build_object('pay_until',((value#>>'{rules,pay_until}')::timestamptz-make_interval(mins=>$2))::text)) else '{}'::jsonb end where key='checkout_order:'||$1::text`,[id,min])};
 const meta=async id=>(await q("select value v from app_settings where key='checkout_order:'||$1::text",[id]))[0].v;
 const ago=min=>new Date(Date.now()-min*60e3).toISOString();
 const report=(id,paid)=>api('report',{id,report:{amount:80,last_five:'12345',paid_at:paid}});
 return {db,q,api,admin,call,timing,save,create,age,meta,ago,report};
}
test('付款時間判斷（D4）',async t=>{
 const {q,api,timing,create,age,meta,ago,report,db}=await setup();
 await t.test('準時付款、準時回報',async()=>{const id=await create();await age(id,30);await report(id,ago(10));
  const before=(await timing('get',{id})).timing;assert.equal(before.payment,'unknown','只有客人自己填的時間，不判斷');assert.equal(before.report,'in_time');assert.ok(before.claimed_paid_at);
  const r=(await timing('set_paid_at',{id,paid_at:ago(12)})).timing;assert.equal(r.payment,'on_time');assert.equal(r.report,'in_time');assert.equal(timingView(r).title,'準時付款')});
 await t.test('準時付款、付款期限後才回報：不是晚付款',async()=>{const id=await create();await age(id,90);await report(id,ago(45));
  const r=(await timing('set_paid_at',{id,paid_at:ago(45)})).timing;assert.equal(r.payment,'on_time');assert.equal(r.report,'in_grace');assert.match(timingView(r).title,/準時付款，較晚回報/)});
 await t.test('準時付款、沒有在期限內回報（已自動取消）：看得出來，但不改訂單',async()=>{const id=await create();await age(id,130);await q('select private.checkout_expire_due()');
  const r=(await timing('set_paid_at',{id,paid_at:ago(100)})).timing;assert.equal(r.payment,'on_time');assert.equal(r.report,'missed');
  assert.equal((await q('select status,received_amount_twd n from orders where id=$1',[id]))[0].status,'cancelled')});
 await t.test('晚付款：客人填準時，核實後是晚付款；回報不被擋、訂單和庫存不變',async()=>{const id=await create();await age(id,90);const snap=await report(id,ago(45));assert.equal(snap.payment_reported,true);
  const before=(await q('select status,received_amount_twd,refund_amount_twd,updated_at from orders where id=$1',[id]))[0],held=(await q('select private.checkout_held($1) h',[pid]))[0].h;
  const r=(await timing('set_paid_at',{id,paid_at:ago(20)})).timing;assert.equal(r.payment,'late');assert.match(timingView(r).title,/晚付款/);assert.equal(timingView(r).tone,'late');
  assert.deepEqual((await q('select status,received_amount_twd,refund_amount_twd,updated_at from orders where id=$1',[id]))[0],before);assert.equal((await q('select private.checkout_held($1) h',[pid]))[0].h,held)});
 await t.test('沒有付款時間：無法判斷；清除後也回到無法判斷，並留稽核紀錄',async()=>{const id=await create();
  let r=(await timing('get',{id})).timing;assert.equal(r.payment,'unknown');assert.equal(r.report,'waiting');assert.match(timingView(r).title,/無法判斷/);
  await timing('set_paid_at',{id,paid_at:new Date().toISOString()});r=(await timing('set_paid_at',{id,paid_at:null})).timing;assert.equal(r.payment,'unknown');assert.equal((await meta(id)).payment_verified,undefined);
  assert.equal((await q("select count(*)::int n from audit_logs where entity_id=$1 and action='checkout_paid_time_recorded'",[id]))[0].n,2)});
 await t.test('不合理的時間、8591、沒有權限都拒絕',async()=>{const id=await create();
  for(const paid_at of [ago(60),new Date(Date.now()+3600e3).toISOString(),'infinity'])await assert.rejects(timing('set_paid_at',{id,paid_at}),/between the order time and now/);
  await assert.rejects(timing('set_paid_at',{id}),/required/);await assert.rejects(timing('nope',{id}));await assert.rejects(timing(null,{id}));
  const e=await create({payment_method:'p8591',p8591_member:'1234567'});assert.deepEqual((await timing('get',{id:e})).timing,{applies:false});assert.equal(timingView({applies:false}),null);await assert.rejects(timing('set_paid_at',{id:e,paid_at:new Date().toISOString()}),/no site payment deadline/);
  await db.exec("select set_config('request.jwt.claim.sub','',false)");await assert.rejects(timing('get',{id}));
  await db.exec('set role anon');await assert.rejects(q("select public.admin_checkout_timing('get','{}')"),/permission denied/);await db.exec('reset role')});
});
test('訂單保留下單當時的設定與條款（D5）',async t=>{
 const {q,api,timing,save,create,meta,admin}=await setup();let first;
 await t.test('公開設定回傳未付款上限；新訂單記下設定、條款代碼和原本付款期限',async()=>{
  assert.equal((await api('config')).max_unpaid_per_buyer,3);first=await create();const m=await meta(first);
  assert.deepEqual([m.rules.hold_minutes,m.rules.report_grace_minutes,m.rules.max_units,m.rules.max_unpaid_per_buyer],[60,60,20,3]);assert.equal(Date.parse(m.rules.pay_until),Date.parse(m.hold_until));
  const d=await timing('get',{id:first});assert.equal(d.terms.terms_version,'2026-12-01');assert.match(d.terms.terms_zh,/每單最多 20 件/);assert.match(rulesText(d.rules),/付款期限 60 分鐘、回報寬限 60 分鐘、每單上限 20 件、未付款上限 3 筆/)});
 await t.test('之後改設定和條款：舊單不變，新單用新的；版本號沒改但內容改了也分得出來',async()=>{
  const old=await meta(first);await save({hold_minutes:90,report_grace_minutes:0,max_units:5,terms_zh:'1. 新的條文'});assert.deepEqual(await meta(first),old);
  const id=await create(),m=await meta(id);assert.equal(m.rules.hold_minutes,90);assert.equal(m.rules.max_units,5);assert.equal(m.rules.terms_version,old.rules.terms_version);assert.notEqual(m.rules.terms_hash,old.rules.terms_hash);
  assert.equal((await timing('get',{id})).terms.terms_zh,'1. 新的條文');assert.match((await timing('get',{id:first})).terms.terms_zh,/每單最多 20 件/);
  await create();assert.equal((await q("select count(*)::int n from app_settings where key like 'checkout_terms:%'"))[0].n,2,'相同條款只存一次')});
 await t.test('回報後 hold_until 會延後，原本的付款期限仍在',async()=>{const id=await create(),was=(await meta(id)).rules.pay_until;await api('report',{id,report:{amount:80,last_five:'12345',paid_at:new Date().toISOString()}});const m=await meta(id);assert.equal(m.rules.pay_until,was);assert.ok(Date.parse(m.hold_until)>Date.parse(was)+3600e3)});
 await t.test('8591 沒有站內付款期限；客人看得到的訂單資料沒有多出內部紀錄',async()=>{const id=await create({payment_method:'p8591',p8591_member:'1234567'});assert.equal((await meta(id)).rules.pay_until,null);
  const s=(await admin('detail',{id})).snapshot;for(const k of ['rules','payment_verified'])assert.equal(k in s,false)});
 await t.test('條款存檔匿名讀不到',async()=>{await q('set role anon');assert.equal((await q("select * from app_settings where key like 'checkout_terms:%'")).length,0);await q('reset role')});
});
test('舊訂單：不補、不猜；重跑與回復',async t=>{
 const x=await setup({patch:false}),{db,q,api,timing,create,age,meta,ago,report}=x;
 const def=async()=>(await q("select pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure) d"))[0].d,original=await def();
 const open=await create(),reported=await create();await age(reported,30);await report(reported,ago(10));const before=[await meta(open),await meta(reported)];
 await db.exec(sql);const patched=await def();await db.exec(sql);assert.equal(await def(),patched,'重跑不再改');
 await t.test('套用後舊訂單內容完全不變',async()=>assert.deepEqual([await meta(open),await meta(reported)],before));
 await t.test('舊訂單沒有設定紀錄：直接說沒有；已回報的原期限已被延後，就算有入帳時間也無法判斷',async()=>{
  assert.match(rulesText((await timing('get',{id:open})).rules),/沒有紀錄/);
  const r=(await timing('set_paid_at',{id:reported,paid_at:ago(10)})).timing;assert.equal(r.pay_until,null);assert.equal(r.payment,'unknown');assert.equal(r.report,'unknown');assert.match(timingView(r).lines[0],/沒有紀錄/);
  assert.equal((await timing('set_paid_at',{id:open,paid_at:new Date().toISOString()})).timing.payment,'on_time','還沒回報的舊單，期限還是原本那個')});
 await t.test('還原備份時照原樣寫回，不補現在的設定',async()=>{const key='checkout_order:'+crypto.randomUUID();await db.exec('begin');await q("select set_config('wj.restoring','true',true)");await q('insert into app_settings(key,value) values($1,$2::jsonb)',[key,'{"hold_until":"2026-01-01"}']);await db.exec('commit');assert.deepEqual((await q('select value v from app_settings where key=$1',[key]))[0].v,{hold_until:'2026-01-01'})});
 await t.test('補記失敗不會擋下單',async()=>{await db.exec("alter table app_settings add constraint no_terms check(key not like 'checkout_terms:%') not valid");const id=await create();assert.equal((await meta(id)).rules,undefined);await db.exec('alter table app_settings drop constraint no_terms')});
 await t.test('回復後函式和原本一樣，已記的資料保留，仍可下單；可重跑',async()=>{const id=await create(),kept=await meta(id);await db.exec(rollback);assert.equal(await def(),original);await db.exec(rollback);assert.deepEqual(await meta(id),kept);
  assert.equal((await api('config')).max_unpaid_per_buyer,undefined);assert.equal((await meta(await create())).rules,undefined);await assert.rejects(timing('get',{id}),/does not exist/)});
});
test('後台畫面：讀不到資料時顯示無法判斷；時間一律當台灣時間',async()=>{
 for(const bad of [null,undefined,{}])assert.match(timingView(bad).title,/無法判斷/);
 assert.deepEqual(paidInput('2026-12-22T10:30'),{paid_at:'2026-12-22T02:30:00.000Z',precision:'minute'});assert.equal(isoToTaipeiInput('2026-12-22T02:30:00Z'),'2026-12-22T10:30');for(const bad of ['','2026-12-22','x'])assert.equal(paidInput(bad),null);assert.equal(isoToTaipeiInput(null),'');
 assert.match(timingView({applies:true,payment:'unknown',report:'in_time',pay_until:'2026-12-22T02:30:00Z',claimed_paid_at:'2026-12-22T02:00:00Z'}).lines.join('\n'),/未核實，不用來判斷/);
 const ui=await read('checkout-admin-ui.mjs'),fn=ui.slice(ui.indexOf('function renderTiming('),ui.indexOf('// Payment screenshot in a lightbox'));
 assert.match(ui,/timingData=rpc\('admin_checkout_timing','get',\{id:order\.id\}\)\.catch\(\(\)=>null\)/);assert.match(ui,/renderTiming\(order,s,await timingData,version\);if\(version!==epoch\)return/);assert.ok(fn.length>500);assert.doesNotMatch(fn,/'cancel'|'confirm_payment'|refund/,'只登錄時間，不碰訂單');
});
test('入帳秒數：填了就保留；只到分鐘而期限落在同一分鐘，不判準時也不判晚付',async()=>{
 assert.deepEqual(paidInput('2026-12-22T10:30','45'),{paid_at:'2026-12-22T02:30:45.000Z',precision:'second'});assert.deepEqual(paidInput('2026-12-22T10:30','0'),{paid_at:'2026-12-22T02:30:00.000Z',precision:'second'},'0 秒和沒填不同');
 for(const bad of ['60','1a','-1','1.5','123'])assert.equal(paidInput('2026-12-22T10:30',bad),null,bad);
 assert.equal(secondsOf({verified_paid_at:'2026-12-22T02:30:05Z',verified_precision:'second'}),'05');assert.equal(secondsOf({verified_paid_at:'2026-12-22T02:30:00Z',verified_precision:'minute'}),'');assert.equal(secondsOf(null),'');
 const {q,timing,create,meta}=await setup(),id=await create();
 // 固定一筆：下單 10:00:30、付款期限 11:00:30（台灣時間，前一天，避免變成未來時間）
 const day=(await q("select to_char((now() at time zone 'Asia/Taipei')::date-1,'YYYY-MM-DD') d"))[0].d,at=t=>`${day}T${t}+08:00`;
 await q('update orders set created_at=$2 where id=$1',[id,at('10:00:30')]);await q(`update app_settings set value=value||jsonb_build_object('hold_until',$2::text,'rules',(value->'rules')||jsonb_build_object('pay_until',$2::text)) where key='checkout_order:'||$1::text`,[id,at('11:00:30')]);
 const set=async(paid_at,precision)=>(await timing('set_paid_at',{id,paid_at,...(precision?{precision}:{})})).timing;
 const cases=[['10:59:00','minute','on_time'],['11:00:00','minute','unknown'],['11:01:00','minute','late'],['11:00:00',undefined,'unknown'],['11:00:29','second','on_time'],['11:00:31','second','late'],['11:00:30','second','unknown']];
 for(const [t,p,want] of cases){const r=await set(at(t),p);assert.equal(r.payment,want,t+' '+p);assert.equal(r.payment_reason,want==='unknown'?'precision':null);assert.equal(r.verified_precision,p??'minute')}
 let r=await set(at('11:00:45'),'second');assert.equal(Date.parse(r.verified_paid_at),Date.parse(at('11:00:45')),'秒數有存下來');assert.match(timingView(r).title,/晚付款/);assert.match(timingView(r).lines.join('\n'),/付款期限：.*11:00:30[\s\S]*入帳時間：.*11:00:45（你核實後登錄）/);
 r=await set(at('11:00:45'),'minute');assert.equal(r.payment,'unknown');assert.equal((await meta(id)).payment_verified.precision,'minute');assert.equal(Date.parse(r.verified_paid_at),Date.parse(at('11:00:00')),'只到分鐘就不留秒數');
 const v=timingView(r);assert.match(v.title,/無法判斷/);assert.equal(v.tone,'note');assert.match(v.lines.join('\n'),/只到分鐘[\s\S]*分不出先後/);
 // 同一個時間點，只有精度不同也要更新並留紀錄
 const n=async()=>(await q("select count(*)::int n from audit_logs where entity_id=$1 and action='checkout_paid_time_recorded'",[id]))[0].n,n0=await n();
 await set(at('11:00:00'),'second');assert.equal(await n(),n0+1);assert.equal((await set(at('11:00:00'),'second')).payment,'on_time');assert.equal(await n(),n0+1,'內容相同不重複記');
 await assert.rejects(set(at('10:00:29'),'second'),/between the order time and now/);await set(at('10:00:00'),'minute');await assert.rejects(set(at('11:00:00'),'hour'),/precision/);
});
test('兩個舊畫面登錄入帳時間：後送的不能蓋掉或清除新值；重讀後才可以',async()=>{
 const {q,call,create,age,meta,ago}=await setup(),id=await create();await age(id,20);
 const log=async()=>(await q("select count(*)::int n from audit_logs where entity_id=$1 and action='checkout_paid_time_recorded'",[id]))[0].n,at=async()=>Date.parse((await meta(id)).payment_verified?.paid_at),min=v=>Math.floor(Date.parse(v)/60e3)*60e3;
 const seen=(await call('get',{id})).paid_version;assert.equal(seen,0);const a=ago(10),b=ago(5),stale={code:'PT409'};
 const one=await call('set_paid_at',{id,version:seen,paid_at:a});assert.equal(one.paid_version,1);assert.equal((await call('get',{id})).paid_version,1);
 await assert.rejects(call('set_paid_at',{id,version:seen,paid_at:b}),stale);await assert.rejects(call('set_paid_at',{id,version:seen,paid_at:null}),stale);await assert.rejects(call('set_paid_at',{id,paid_at:b}),stale,'沒帶版本也不能寫');
 assert.equal(await at(),min(a));assert.equal(await log(),1);
 assert.equal((await call('set_paid_at',{id,version:seen,paid_at:a})).paid_version,1,'同一內容重送：不再寫，回最新內容');assert.equal(await log(),1);
 const cleared=await call('set_paid_at',{id,version:1,paid_at:null});assert.equal(cleared.paid_version,2);assert.equal((await meta(id)).payment_verified,undefined);
 for(const old of [0,1])await assert.rejects(call('set_paid_at',{id,version:old,paid_at:b}),stale,'清除後又變成空的，更早的畫面仍然算舊');
 assert.equal((await call('set_paid_at',{id,version:2,paid_at:b})).paid_version,3);assert.equal(await at(),min(b));assert.equal(await log(),3);
});
