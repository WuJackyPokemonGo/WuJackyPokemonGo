import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {fakeDocument,fakeTimers,fakeStorage} from './fake-dom.mjs';
import {nextStep,deadlineText,mainAmount,reconcile,actionKind,actionQueue,waitText,remindAt,LATE_HOURS,todoCount} from '../order-focus.mjs';
import {createAlerts,createReminders,createSound,pollDiff,newsText,POLL_MS} from '../order-alerts.mjs';
import {waitReminderText} from '../supabase/review/order-wait-reminders-worker.mjs';
const H=3600e3,NOW=Date.parse('2026-12-22T06:00:00Z'),iso=h=>new Date(NOW-h*H).toISOString();
const base={id:'o1',code:'WJ-1222-TEST',status:'pending_review',total:350,received:0,refunded:0,payment_method:'bank',created_at:iso(5),contact:{line_name:'測試客人',line_id:'test_line',email:'t@example.invalid'}};
const p8591={member:'654321',subtotal:350,fee:23,payable:373,fee_percent:6,min_fee:6,due_at:iso(-7)};

test('每種訂單的下一步',()=>{
 const step=(x,o)=>nextStep({...base,...x},{now:NOW,...o});
 assert.equal(step({payment_reported:true},{report:{amount:350}}),'客人說付了，請對帳。');
 assert.equal(step({payment_reported:true},{report:{amount:345}}),'客人說付了，但金額不同，請先對帳。');
 assert.equal(step({}),'等客人付款，現在不用處理。');
 assert.match(step({payment_method:'p8591',p8591}),/請開 8591 台灣區專屬賣場/);
 assert.match(step({payment_method:'p8591',p8591:{...p8591,region:'hk',due_at:iso(1)}}),/已超過 12 小時.*香港區/);
 assert.match(step({payment_method:'p8591',p8591:{...p8591,store_until:iso(-3)}}),/等客人在 8591 付款/);
 assert.match(step({payment_method:'payme',overseas:{due_at:iso(-3)}}),/聯繫客人報價/);
 assert.equal(step({payment_method:'payme',overseas:{contacted_at:iso(1)}}),'已聯繫，等客人付港幣。');
 assert.equal(step({status:'arrived_for_check',received:350}),'已收款，請把商品交給客人。');
 assert.match(step({status:'awaiting_payment',received:300}),/只收到 NT\$ 300，還差 NT\$ 50/);
 assert.match(step({pay_closed:true}),/期限已過/);
 for(const [x,t] of [[{status:'completed'},/已完成/],[{status:'cancelled'},/已取消/],[{status:'refunded'},/已退款/],[{status:'refund_pending'},/退款處理中/],[{status:'cancelled',auto_cancelled:true},/自動取消/]])assert.match(step(x),t);
});
test('最大的金額：8591 未開賣場用含手續費的金額，少收用實收，退款不顯示應收',()=>{
 assert.deepEqual(mainAmount(base),{label:'應收金額',value:350,note:''});
 const w=mainAmount({...base,payment_method:'p8591',p8591});assert.equal(w.value,373);assert.equal(w.label,'8591 開賣場金額');assert.match(w.note,/應收 NT\$ 350/);
 const opened=mainAmount({...base,payment_method:'p8591',p8591:{...p8591,store_until:iso(-3)}});assert.equal(opened.value,350);assert.match(opened.note,/373/);
 assert.match(mainAmount({...base,payment_method:'payme',overseas:{}}).note,/參考價/);
 const short=mainAmount({...base,status:'arrived_for_check',received:350},{received:345,gap:5,kind:'fee'});assert.equal(short.value,345);assert.match(short.note,/少收 NT\$ 5/);
 const rf=mainAmount({...base,status:'refunded',received:350,refunded:350});assert.equal(rf.label,'訂單金額');assert.match(rf.note,/已退 NT\$ 350/);
 assert.equal(mainAmount({...base,status:'cancelled'}).note,'沒有要收款');assert.equal(mainAmount({...base,status:'awaiting_payment',received:300}).value,50);
});
test('對帳差額有文字，不只靠顏色',()=>{
 assert.equal(reconcile(base,{amount:350}).text,'金額相符');assert.equal(reconcile(base,{amount:310}).text,'客人少回報 NT$ 40');assert.equal(reconcile(base,{amount:400}).text,'客人多回報 NT$ 50');
 assert.equal(reconcile(base,null),null);assert.equal(reconcile(base,{amount:null}),null);
});
test('現在要處理：只列四種、等最久的在前、超時標記',()=>{
 const o=(id,x)=>({...base,id,code:id,...x});
 const list=[o('等付款',{}),o('回報',{payment_reported:true,reported_at:iso(4)}),o('交付',{status:'arrived_for_check',received:350,reported_at:iso(2)}),o('8591',{payment_method:'p8591',p8591,created_at:iso(13)}),o('已開',{payment_method:'p8591',p8591:{...p8591,store_until:iso(-3)}}),o('海外',{payment_method:'wise',overseas:{},created_at:iso(1)}),o('已聯繫',{payment_method:'wise',overseas:{contacted_at:iso(1)}}),o('完成',{status:'completed'}),o('逾時',{auto_cancelled:true})];
 const q=actionQueue(list,NOW);assert.deepEqual(q.map(r=>r.id),['8591','回報','交付','海外']);assert.deepEqual(q.map(r=>r.late),[true,true,false,false]);
 assert.deepEqual(q.map(r=>r.basis+r.text),['下單後已等 13 小時','回報付款後已等 4 小時','回報付款後已等 2 小時','下單後已等 1 小時']);assert.equal(LATE_HOURS.awaiting_store,12,'對客人承諾 12 小時內');
 assert.equal(actionKind(null),null);assert.equal(waitText(30e3),'剛剛');assert.equal(waitText(59*60e3),'已等 59 分鐘');assert.equal(waitText(50*H),'已等 2 天 2 小時');
 assert.equal(todoCount({reported:1,to_deliver:2,awaiting_store:1,awaiting_contact:1,awaiting:9}),5);
 assert.equal(deadlineText({...base,payment_method:'p8591',p8591:{...p8591,due_at:iso(1)}},NOW).startsWith('原本應在'),true);
});
test('明天早上 10 點用台灣日期，跨 UTC 換日也對',()=>{
 assert.equal(new Date(remindAt('morning',Date.parse('2026-12-22T15:59:00Z'))).toISOString(),'2026-12-23T02:00:00.000Z');
 assert.equal(new Date(remindAt('morning',Date.parse('2026-12-22T16:01:00Z'))).toISOString(),'2026-12-24T02:00:00.000Z');
 assert.equal(remindAt('1h',NOW)-NOW,H);assert.equal(remindAt('3h',NOW)-NOW,3*H);assert.throws(()=>remindAt('x',NOW));
});
const rig=()=>{const t=fakeTimers(NOW),doc=fakeDocument(),storage=fakeStorage(),reminders=createReminders(storage),log={fetch:0,play:0,news:[],due:[]};
 const state={list:{counts:{all:3,reported:1},orders:[{id:'a',state:'reported'}]}};
 const alerts=createAlerts({doc,timers:t,now:t.now,reminders,sound:{play:()=>{log.play++}},fetchList:async()=>{log.fetch++;if(state.fail)throw Error('x');return state.list},onNews:n=>log.news.push(newsText(n)),onDue:d=>{log.due=d.map(r=>r.code)},onCheck:c=>{log.check=c.ok}});return {t,doc,storage,reminders,alerts,log,state}};
test('輪詢：間隔至少 2 分鐘、第一次不響、有新訂單或回報才響、標題顯示件數',async()=>{
 assert.ok(POLL_MS>=120e3);const {t,doc,alerts,log,state}=rig();alerts.start();alerts.accept(state.list);assert.equal(doc.title,'(1) 後台');
 await t.advance(119e3);assert.equal(log.fetch,0);await t.advance(POLL_MS);assert.equal(log.fetch,1);assert.equal(log.play,0,'沒有變化不響');
 state.list={counts:{all:4,reported:2},orders:[{id:'a',state:'reported'},{id:'b',state:'reported'}]};await t.advance(POLL_MS);assert.deepEqual(log.news,['1 筆新訂單、1 筆付款回報']);assert.equal(log.play,1);assert.equal(doc.title,'(2) 後台');
 await t.advance(POLL_MS);assert.equal(log.play,1,'同一筆不重複響');
 state.fail=true;await t.advance(POLL_MS);assert.equal(log.check,false);state.fail=false;await t.advance(POLL_MS);assert.equal(log.check,true,'失敗後會再試');
 const n=log.fetch;await t.advance(8*H);assert.equal(log.fetch-n,160,'連續 8 小時 160 次');
 assert.deepEqual(pollDiff(null,{all:9,reported:['z']}),{orders:0,reports:0});
});
test('頁面看不到就不輪詢，回來才補查一次；登出就停、標題還原',async()=>{
 const {t,doc,alerts,log,state}=rig();alerts.start();alerts.accept(state.list);doc.hidden=true;doc.fire('visibilitychange');await t.advance(H);assert.equal(log.fetch,0);
 doc.hidden=false;doc.fire('visibilitychange');await t.advance(1);assert.equal(log.fetch,1);doc.hidden=true;doc.fire('visibilitychange');doc.hidden=false;doc.fire('visibilitychange');await t.advance(60e3);assert.equal(log.fetch,1,'快速切換不會多查');
 alerts.remind('a','WJ-A','1h');alerts.stop();assert.equal(t.size,0,'沒有留下計時器');await t.advance(5*H);assert.equal(log.fetch,1);assert.equal(log.play,0);assert.equal(doc.title,'後台');
 doc.fire('visibilitychange');await t.advance(H);assert.equal(log.fetch,1,'登出後切回分頁也不查');
 const r=rig();r.doc.hidden=true;r.alerts.start();await r.t.advance(H);assert.equal(r.log.fetch,0,'在背景分頁登入也不查');
});
test('登出時還沒回來的查詢不會再響或改標題',async()=>{
 const t=fakeTimers(NOW),doc=fakeDocument();let done;const log=[];const a=createAlerts({doc,timers:t,now:t.now,reminders:createReminders(fakeStorage()),sound:{play:()=>log.push('play')},fetchList:()=>new Promise(r=>{done=r}),onNews:()=>log.push('news')});
 a.start();a.accept({counts:{all:1,reported:0},orders:[]});await t.advance(POLL_MS);a.stop();done({counts:{all:5,reported:5},orders:[]});await t.advance(1);assert.deepEqual(log,[]);assert.equal(doc.title,'後台');assert.equal(t.size,0);
 // 登出又馬上登入：舊的回應也不能用
 a.start();a.accept({counts:{all:1,reported:0},orders:[]});await t.advance(POLL_MS);const old=done;a.stop();a.start();a.accept({counts:{all:1,reported:0},orders:[]});old({counts:{all:5,reported:5},orders:[]});await t.advance(1);assert.deepEqual(log,[]);assert.equal(doc.title,'後台');
});
test('提醒到點只響一次，按知道了就消失；重開後台會補顯示；只存編號和時間',async()=>{
 const {t,doc,alerts,log,storage,reminders}=rig();alerts.start();const at=alerts.remind('a','WJ-A','1h');assert.equal(at,NOW+H);assert.deepEqual(JSON.parse(storage.v.wj_admin_reminders),{a:{code:'WJ-A',at}});
 await t.advance(H-1000);assert.deepEqual(log.due,[]);await t.advance(2000);assert.deepEqual(log.due,['WJ-A']);assert.equal(log.play,1);await t.advance(H);doc.fire('visibilitychange');assert.equal(log.play,1,'切回分頁不重響');
 alerts.stop();alerts.start();assert.deepEqual(log.due,['WJ-A'],'重新登入會補顯示');alerts.dismiss('a');assert.deepEqual(log.due,[]);assert.equal(reminders.get('a'),null);
 alerts.remind('b','WJ-B','3h');await t.advance(3*H+1);assert.deepEqual(log.due,['WJ-B'],'超過 1 小時的提醒也會到');
 const broken=createReminders({getItem:()=>'{壞掉',setItem(){throw Error('full')}});assert.equal(broken.get('a'),null);assert.equal(broken.set('a','x',1),false);
});
test('聲音：預設關，瀏覽器沒准許就說清楚',async()=>{
 class Ctx{state='suspended';currentTime=0;async resume(){if(Ctx.allow)this.state='running'}createOscillator(){return {frequency:{},connect(){},start(){Ctx.n++},stop(){}}}createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}}}}Ctx.n=0;
 const s=createSound({storage:fakeStorage(),AudioCtx:Ctx});assert.equal(s.state,'off');assert.equal(s.play(),false);await s.set(true);assert.equal(s.state,'blocked');assert.equal(s.play(),false);Ctx.allow=true;await s.unlock();assert.equal(s.state,'on');assert.ok(s.play());assert.ok(Ctx.n>0);await s.set(false);assert.equal(s.state,'off');assert.equal(createSound({storage:fakeStorage()}).state,'unsupported');
});
// 用真正的 extendOrder 畫出訂單詳情，檢查順序和按鈕。
async function render(snapshot,{report=null,checks=[],settlement=null,user_id=null,received=0,rpc=null,openOrder=()=>{},act=null}={}){
 const doc=fakeDocument(['workspace','ordersWorkspace','settingsWorkspace','customersWorkspace','orderDetailDialog']);const old={};const g={document:doc,window:{localStorage:fakeStorage()},MutationObserver:class{observe(){}},Option:class{constructor(){return doc.createElement('option')}}};
 for(const k in g){old[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{value:g[k],configurable:true,writable:true})}
 try{const {initCheckoutAdminUI}=await import('../checkout-admin-ui.mjs');const calls=[],said=[],q=new Proxy({},{get:(_,k)=>k==='then'?r=>r({data:[]}):()=>q});
  const client={rpc:async(fn,a)=>{const own=rpc?.(fn,a);if(own)return own;if(fn==='admin_checkout_timing')return {data:{timing:{applies:true,payment:'late',report:'in_time',pay_until:iso(2),verified_paid_at:iso(1),verified_precision:'second'},rules:{hold_minutes:60},terms:null}};calls.push([a.p_action,a.p_payload]);return {data:{snapshot,report,reported_at:iso(1),checks,settlement,user_id}}},from:()=>q,storage:{from:()=>({createSignedUrl:async p=>({data:{signedUrl:'signed:'+p}})})}};
  const ui=initCheckoutAdminUI({client,run:f=>f(),notify:t=>said.push(t),openOrder});const body=doc.createElement('div'),actions=doc.createElement('div');body.append(Object.assign(doc.createElement('p'),{textContent:'狀態：原始欄位'}));
  for(const t of ['編輯資料／品項','變更處理狀態','記錄一筆收款']){const b=doc.createElement('button');b.textContent=t;actions.append(b)}
  await ui.extendOrder({id:'o1',status:snapshot.status,updated_at:'v1',customer_note:'',order_items:[{product_id:'p',product_name_snapshot:'甲',quantity:3,sale_unit_price_twd:100},{product_id:'q',product_name_snapshot:'乙',quantity:1,sale_unit_price_twd:50}]},body,actions);await act?.(body,said);return {body,calls,said}
 }finally{for(const k in g){if(old[k])Object.defineProperty(globalThis,k,old[k]);else delete globalThis[k]}}}
const names=b=>b.children.map(c=>c.className||c.tagName),btns=n=>n?n.querySelectorAll('button').map(b=>b.textContent):[];
test('版面順序：重點、對帳、商品、其他動作、提醒、更多資料、底部主要動作',async()=>{
 const {body}=await render({...base,payment_reported:true},{report:{amount:310,paid_at:iso(1),last_five:'12345',proofs:['x.jpg']},checks:[{message:'金額不同'}]});
 assert.deepEqual(names(body),['order-focus','reconcile','payment-timing timing-late','line-items','other-actions','remind-box','order-more','owner-actions']);
 const focus=body.children[0].textContent;for(const t of ['付款待確認','客人說付了，但金額不同','應收金額','NT$ 350','測試客人','test_line'])assert.ok(focus.includes(t),t);
 const rec=body.querySelector('.reconcile');assert.match(rec.textContent,/客人少回報 NT\$ 40/);assert.ok(rec.querySelector('.reconcile-diff').has('is-off'));assert.equal(rec.querySelector('.last-five').textContent,'帳號末五碼12345');assert.equal(rec.querySelectorAll('img').length,1);
 assert.deepEqual(btns(body.querySelector('.owner-actions')),['⚠ 1 項可疑，先看原因','✅ 確認收款 NT$ 350'],'可疑提醒在確認收款上方');
 assert.ok(btns(body.querySelector('.other-actions')).includes('✖ 取消訂單'),'取消和確認收款分開');
 assert.match(body.querySelector('.line-items').textContent,/商品 2 種・共 4 件/);assert.ok(body.querySelector('.line-qty').has('is-many'));
 const more=body.querySelector('.order-more');assert.ok(!more.open);for(const t of ['t@example.invalid','否（訪客）','狀態：原始欄位','記錄一筆收款'])assert.ok(more.textContent.includes(t)&&!focus.includes(t),t);assert.ok(!more.textContent.includes('編輯資料／品項'));
 assert.match(body.querySelector('.remind-box').textContent,/後台開著才會響/);
});
test('8591：開賣場是主要動作，位數異常不收合；海外同樣',async()=>{
 const {body}=await render({...base,payment_method:'p8591',p8591:{...p8591,member:'12345'}});assert.equal(names(body)[1],'digits-warning');assert.deepEqual(btns(body.querySelector('.owner-actions')),['🏪 已開專屬賣場']);assert.deepEqual(btns(body.querySelector('.other-actions')),['✅ 確認收款 NT$ 350','✖ 取消訂單']);
 const o=await render({...base,payment_method:'payme',overseas:{due_at:iso(-3)}});assert.match(btns(o.body.querySelector('.owner-actions'))[0],/已聯繫/);
 const done=await render({...base,payment_method:'p8591',p8591:{...p8591,store_until:iso(-3)}});assert.deepEqual(btns(done.body.querySelector('.owner-actions')),['✅ 確認收款 NT$ 350']);assert.ok(btns(done.body.querySelector('.other-actions')).includes('再次複製 LINE 訊息'));
});
test('已結束的訂單沒有動作和提醒；待交付只有交付；退款中可打開工具',async()=>{
 for(const x of [{status:'completed',received:350},{status:'cancelled'},{status:'cancelled',auto_cancelled:true},{status:'refunded',received:350,refunded:350}]){const {body}=await render({...base,...x});assert.deepEqual(names(body),['order-focus','payment-timing timing-late','line-items','order-more'],JSON.stringify(x))}
 assert.deepEqual(btns((await render({...base,status:'arrived_for_check',received:350})).body.querySelector('.owner-actions')),['📦 完成交付並扣庫存']);
 assert.deepEqual(btns((await render({...base,status:'refund_pending',received:350})).body.querySelector('.owner-actions')),['打開退款工具']);
});
test('後台接線：登入才開始檢查，登出就停；兩份後台 HTML 都有新樣式',async()=>{
 const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8'),admin=await read('cloud-admin.mjs'),ui=await read('checkout-admin-ui.mjs');
 assert.match(admin,/checkoutUI\.startAlerts\(\);try\{operationsUI\.showView\('today'\)/);assert.match(admin,/'SIGNED_OUT'\)\{clearPrivateUI\(\)/);assert.match(ui,/clear\(\)\{epoch\+\+;alerts\.stop\(\)/);
 for(const f of ['cloud-admin.html','admin.html'])assert.match(await read(f),/\.owner-actions\{position:sticky;bottom:/);
});
test('草稿 SQL：3／12 小時門檻、一天一則、夜間不送、不含個資、可關閉、一般身分不能執行',async()=>{
 const sql=await readFile(new URL('../supabase/review/order-wait-reminders.sql',import.meta.url),'utf8');const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create schema private;create table public.orders(id uuid primary key,public_code text,status text,received_amount_twd bigint default 0,received_at timestamptz,updated_at timestamptz default now());
 create table public.app_settings(key text primary key,value jsonb);create table private.notification_outbox(id bigserial primary key,dedupe_key text unique,payload jsonb,delivered_at timestamptz);insert into public.app_settings values('self_checkout','{"discord_notify":true}')`);await db.exec(sql);await db.exec(sql);
 const at=h=>new Date(NOW-h*H).toISOString();let n=0;const add=async(code,status,meta,x={})=>{const id=`00000000-0000-4000-8000-${String(++n).padStart(12,'0')}`;await db.query('insert into public.orders values($1,$2,$3,$4,$5,$6)',[id,code,status,x.received??0,x.received_at??null,at(0)]);await db.query('insert into public.app_settings values($1,$2)',['checkout_order:'+id,JSON.stringify({active:true,contact:{line_name:'不可外流',line_id:'secret'},...meta})])};
 await add('R4','pending_review',{payment_report:{amount:1,last_five:'98765'},reported_at:at(4)});await add('R2','pending_review',{payment_report:{},reported_at:at(2)});await add('NOREPORT','pending_review',{});await add('D13','arrived_for_check',{settlement:{at:at(13)}},{received:350});await add('D5','arrived_for_check',{settlement:{at:at(5)}},{received:350});await add('OLD','arrived_for_check',{},{received:350,received_at:at(20)});await add('DONE','completed',{payment_report:{},reported_at:at(50)},{received:350});
 const run=async t=>(await db.query('select private.checkout_wait_reminders($1) n',[t])).rows[0].n,rows=async()=>(await db.query('select payload from private.notification_outbox order by id')).rows.map(r=>r.payload);
 assert.equal(await run('2026-12-22T14:00:00Z'),0,'台灣 22:00 不送');assert.equal(await run('2026-12-22T01:59:00Z'),0,'台灣 09:59 不送');
 assert.equal(await run(at(0)),3);assert.equal(await run(at(0)),0,'同一天不重複');const p=await rows();assert.deepEqual(p.map(x=>x.code+x.hours).sort(),['D1313','OLD20','R44']);assert.deepEqual([...new Set(p.flatMap(Object.keys))].sort(),['code','hours','type']);assert.doesNotMatch(JSON.stringify(p),/不可外流|secret|98765/);
 assert.equal(await run('2026-12-23T02:00:00Z'),5,'隔天早上 10 點補送');
 await db.exec(`update public.app_settings set value='{"discord_notify":false}' where key='self_checkout'`);assert.equal(await run('2026-12-24T03:00:00Z'),0);
 await db.exec('set role authenticated');await assert.rejects(db.query('select private.checkout_wait_reminders()'),/permission denied/);await db.close();
 assert.match(waitReminderText({type:'checkout_report_waiting',code:'WJ-1',hours:4}),/WJ-1\n客人回報付款已 4 小時/);assert.match(waitReminderText({type:'checkout_delivery_waiting',code:'WJ-1',hours:13}),/待交付/);assert.equal(waitReminderText({type:'x'}),null);
});
// 舊畫面：入帳時間被別的畫面改過、客人剛回報付款。
const wait=()=>new Promise(r=>setTimeout(r,5)),press=async(body,text)=>{body.querySelectorAll('button').find(b=>b.textContent.includes(text)).onclick();await wait()};
test('入帳時間被別的畫面改過：不覆蓋，換成最新內容並說明',async()=>{
 const T=(paid_version,verified_paid_at)=>({paid_version,timing:{applies:true,payment:'on_time',report:'in_time',pay_until:iso(2),verified_paid_at,verified_precision:'second'},rules:{},terms:null});
 for(const text of ['登錄入帳時間','清除']){const sent=[];let reads=0;
  const {body,said}=await render({...base,payment_reported:true},{rpc:(fn,a)=>{if(fn!=='admin_checkout_timing')return;if(a.p_action==='get')return {data:reads++?T(5,'2026-12-22T02:51:06Z'):T(4,'2026-12-22T02:46:56Z')};sent.push(a.p_payload);return {error:{code:'PT409',message:'Payment time changed on another screen'}}},
   act:async body=>press(body.querySelector('.payment-timing'),text)});
  assert.deepEqual(sent.map(p=>p.version),[4],'帶讀到的版本，只送一次');const t=body.querySelector('.payment-timing');assert.match(t.textContent,/10:51:06/);assert.doesNotMatch(t.textContent,/10:46:56/);assert.match(t.querySelector('.timing-note').textContent,/別的畫面改過，這次沒有變更/);assert.match(said.join(),/沒有變更/);assert.doesNotMatch(said.join(),/已登錄|已清除/)}
});
test('入帳時間被擋下後重畫：店主填的日期和秒數還在，最新值寫在上方；送出期間欄位鎖住',async()=>{
 const T=(paid_version,verified_paid_at)=>({paid_version,timing:{applies:true,payment:'on_time',report:'in_time',pay_until:iso(2),verified_paid_at,verified_precision:'second'},rules:{},terms:null});
 for(const text of ['登錄入帳時間','清除'])for(const typed of [true,false]){const sent=[];let reads=0,during=null,box;const fields=()=>[...box.querySelectorAll('input'),...box.querySelectorAll('button')];
  await render({...base,payment_reported:true},{rpc:(fn,a)=>{if(fn!=='admin_checkout_timing')return;if(a.p_action==='get')return {data:reads++?T(5,'2026-12-22T02:51:06Z'):T(4,'2026-12-22T02:46:56Z')};sent.push(a.p_payload);during=fields().map(x=>x.disabled);return {error:{code:'PT409',message:'changed'}}},
   act:async body=>{box=body.querySelector('.payment-timing');const [day,sec]=box.querySelectorAll('input');if(typed){day.value='2026-12-22T10:33';sec.value='21'}await press(box,text)}});
  assert.equal(during.length,4);assert.ok(during.every(x=>x===true),'送出期間鎖住');assert.ok(fields().every(x=>!x.disabled),'結束後可以再填');
  const [day,sec]=box.querySelectorAll('input');assert.deepEqual([day.value,sec.value],typed?['2026-12-22T10:33','21']:['2026-12-22T10:51','06'],'沒改過的才換成最新值');assert.match(box.textContent,/10:51:06/);assert.equal(/還留在欄位裡/.test(box.textContent),typed)}
 // 其他錯誤：不重畫，填的內容和按鈕都還在
 let box;await render({...base,payment_reported:true},{rpc:(fn,a)=>fn!=='admin_checkout_timing'?undefined:a.p_action==='get'?{data:T(4,'2026-12-22T02:46:56Z')}:{error:{code:'23514',message:'x'}},act:async body=>{box=body.querySelector('.payment-timing');box.querySelectorAll('input')[0].value='2026-12-22T10:33';await press(box,'登錄入帳時間')}});
 assert.equal(box.querySelectorAll('input')[0].value,'2026-12-22T10:33');assert.ok(!box.querySelectorAll('input')[0].disabled);
});
test('開著訂單時客人才回報付款：按取消會先停下來看回報',async()=>{
 const old={prompt:globalThis.prompt};globalThis.prompt=()=>'客人不要了';
 try{for(const late of [false,true]){let reads=0;const writes=[],opened=[];
   const {said}=await render({...base,payment_reported:false,reported_at:null},{openOrder:async(...a)=>{opened.push(a)},rpc:(fn,a)=>{if(fn!=='admin_checkout')return;if(a.p_action==='detail')return {data:{snapshot:++reads>(late?2:1)?{...base,payment_reported:true,reported_at:iso(0)}:{...base,payment_reported:false,reported_at:null}}};writes.push(a.p_action);return {error:{code:'PT409',message:'Order changed'}}},act:body=>press(body,'取消訂單')});
   assert.deepEqual(writes,late?['cancel']:[],late?'剛好同時：資料庫擋下':'先重讀，看到新回報就不送');assert.deepEqual(opened,[['o1',{fresh:true}]]);assert.match(said.join(),/剛剛回報付款了，所以這張單還沒有取消/)}
  const writes=[];await render({...base,payment_reported:false,reported_at:null},{rpc:(fn,a)=>{if(fn==='admin_checkout'&&a.p_action==='cancel'){writes.push(a.p_payload);return {data:{}}}},act:body=>press(body,'取消訂單')});assert.equal(writes.length,1,'沒有新回報就照常取消');assert.equal(writes[0].version,'v1');
 }finally{Object.assign(globalThis,old)}
});
// 完整訂單清單的狀態：用真正的兩個模組，假的資料庫。
test('完整訂單清單的狀態跟著最新資料：另一台改成待交付、已取消、剛回報，都不會停在「待付款」；WJ 編號留著',async()=>{
 const html=await readFile(new URL('../cloud-admin.html',import.meta.url),'utf8'),doc=fakeDocument([...new Set([...html.matchAll(/\bid="([\w-]+)"/g)].map(m=>m[1]))]),old={},g={document:doc,window:{localStorage:fakeStorage()},MutationObserver:class{observe(){}},Option:class{constructor(){return doc.createElement('option')}}};
 for(const k in g){old[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{value:g[k],configurable:true,writable:true})}
 try{const {initCheckoutAdminUI}=await import('../checkout-admin-ui.mjs'),{initOperationsUI}=await import('../operations-ui.mjs');
  const row={id:'o1',order_number:101,channel:'website',status:'pending_review',customer_alias:'測試',public_subtotal_twd:350,received_amount_twd:0,refund_amount_twd:0,created_at:iso(1),updated_at:'v1',order_items:[]};let reported=false,down=false,slow=null;
  const snap=()=>({id:'o1',code:'WJ-1227-DEMO',status:row.status,total:350,received:row.received_amount_twd,refunded:0,payment_method:'bank',payment_reported:reported,created_at:row.created_at});
  const table=t=>{let one=false;const q=new Proxy({},{get:(_,k)=>k==='then'?r=>r({data:t==='orders'?one?{...row}:[{...row}]:one?null:[]}):()=>{if(/ingle$/.test(k))one=true;return q}});return q};
  const client={from:table,rpc:async(fn,a)=>{if(fn!=='admin_checkout')return {data:[]};if(down)return {error:{message:'down'}};const data={counts:{all:1},orders:[snap()]};if(slow)await slow;return {data:a.p_action==='detail'?{snapshot:data.orders[0]}:data}},storage:{from:()=>({})}};
  let ui;const run=f=>f(),ops=initOperationsUI({client,journal:fakeStorage(),run,notify(){},getProducts:()=>[],refreshProducts:async()=>{},orderInfo:o=>ui.orderInfo(o),findCode:c=>ui.findCode(c),onReload:()=>ui.loadActions().catch(()=>{}),extendOrder:(...a)=>ui.extendOrder(...a)});
  ui=initCheckoutAdminUI({client,run,notify(){},openOrder(){},orderRows:ops.orderRows});ui.onOrders=()=>ops.renderOrders();
  const reload=async()=>{doc.getElementById('reloadOrders').onclick();await wait()},text=()=>doc.getElementById('orderList').textContent;doc.getElementById('orderSearch').value='';doc.getElementById('orderStatusFilter').value='';
  await reload();assert.match(text(),/WJ-1227-DEMO.*待付款/);await ui.findCode('WJ-1227-DEMO');assert.match(text(),/待付款/);
  Object.assign(row,{status:'arrived_for_check',received_amount_twd:350,updated_at:'v2'});down=true;await reload();assert.match(text(),/WJ-1227-DEMO/,'編號留著');assert.match(text(),/已到貨待驗/,'讀不到自助訂單時照清單自己的狀態');assert.doesNotMatch(text(),/待付款/);
  down=false;await reload();assert.match(text(),/已付款・待交付/);
  Object.assign(row,{status:'cancelled',received_amount_twd:0,updated_at:'v3'});doc.getElementById('orderStatusFilter').value='cancelled';await reload();assert.match(text(),/共 1 筆訂單.*已取消/);assert.doesNotMatch(text(),/待付款|待交付/);doc.getElementById('orderStatusFilter').value='';
  // 回報只改附加資料：重新載入時一併重讀
  Object.assign(row,{status:'pending_review',updated_at:'v4'});await reload();assert.match(text(),/待付款/);reported=true;await reload();assert.match(text(),/付款待確認/);
  // 早送晚到的舊清單不能蓋掉
  reported=false;let free;slow=new Promise(r=>{free=r});const late=ui.findCode('WJ-1227-DEMO');slow=null;reported=true;await reload();free();await late;ops.renderOrders();assert.match(text(),/付款待確認/);
  // 清單沒有重新載入：舊回應在路上時打開訂單讀到較新的狀態，晚到的舊回應（送出時還沒回報）不能蓋回「待付款」
  reported=false;row.updated_at='v5';await reload();assert.match(text(),/待付款/);let go;slow=new Promise(r=>{go=r});const old2=ui.findCode('WJ-1227-DEMO');slow=null;await wait();
  reported=true;row.updated_at='v6';await ops.openOrder('o1');await wait();assert.match(text(),/付款待確認/,'打開訂單後的最新狀態');go();await old2;ops.renderOrders();assert.match(text(),/付款待確認/,'晚到的舊回應蓋掉了新狀態');
  // 先送出、但打開訂單那次沒讀到狀態：舊回應帶的是送出當時的版本，對不上就不用
  reported=false;row.updated_at='v7';await reload();slow=new Promise(r=>{go=r});const old3=ui.findCode('WJ-1227-DEMO');slow=null;await wait();reported=true;row.updated_at='v8';down=true;await ops.openOrder('o1').catch(()=>{});down=false;go();await old3;ops.renderOrders();assert.doesNotMatch(text(),/待付款/,'版本要用送出時的');
 }finally{for(const k in g){if(old[k])Object.defineProperty(globalThis,k,old[k]);else delete globalThis[k]}}
});
