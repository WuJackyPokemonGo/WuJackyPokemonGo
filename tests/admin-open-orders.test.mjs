// 「現在要處理」不能漏單：退款中、部分收款、手動訂單、超過 200 筆。清單用真正的審查版 SQL（PGlite，假資料）。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {createOpenOrders,serverCounts,actionCounts} from '../open-orders.mjs';import {actionQueue,todoCount,nextStep,waitStart} from '../order-focus.mjs';import {todayCards,todayQueue,initTodayUI} from '../today-ui.mjs';
import {actionView} from '../checkout-admin-ui.mjs';import {fakeDocument} from './fake-dom.mjs';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8'),uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
async function shop(){const db=new PGlite();await db.exec(await read('tests/checkout-fixture.sql'));await db.exec(await read('supabase/review/self-checkout.sql'));
 await db.exec("select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false);alter table orders disable trigger all;alter table orders add column if not exists received_at timestamptz");
 const q=async(s,a=[])=>(await db.query(s,a)).rows,calls=[],state={};
 const add=async(n,status,received,age,{self=true,meta={},note=''}={})=>{await q("insert into orders(id,status,customer_alias,customer_note,public_subtotal_twd,received_amount_twd,public_code,created_at) values($1,$2,$3,$4,350,$5,$6,now()-$7*interval '1 hour')",[uid(n),status,'客'+n,note,received,self?'WJ-'+n:null,age]);
  if(self)await q('insert into app_settings(key,value) values($1,$2)',['checkout_order:'+uid(n),JSON.stringify({payment_method:'bank',contact:{line_name:'客'+n},hold_until:'infinity',...meta})])};
 const rpc=async(action,payload)=>{calls.push(payload.state);return (await q('select private.admin_checkout($1,$2::jsonb) d',[action,JSON.stringify(payload)]))[0].d};
 // PostgREST 的同一個篩選條件，用 SQL 重做
 const client={from:t=>{let f;const b={select:()=>b,or:x=>{f=x;return b},order:()=>b,range:async(a,z)=>{if(state.fail)return {error:Error('x')};assert.equal(t,'orders');assert.equal(f,'status.in.(paid_awaiting_purchase,ordered_from_supplier,arrived_for_check,refund_pending),and(status.in.(pending_review,awaiting_payment),received_amount_twd.gt.0)');
   return {data:JSON.parse(JSON.stringify(await q("select * from orders where status in('paid_awaiting_purchase','ordered_from_supplier','arrived_for_check','refund_pending') or (status in('pending_review','awaiting_payment') and received_amount_twd>0) order by created_at desc,id offset $1 limit $2",[a,z-a+1])))}}};return b}};
 return {db,q,add,calls,state,open:createOpenOrders({client,rpc})}}
const REPORT={payment_report:{amount:310,paid_at:new Date().toISOString()},reported_at:new Date().toISOString()};
const same=(d,msg)=>assert.equal(actionQueue(d.orders).length+d.missing.action,todoCount(d.counts),msg);
test('退款中、部分收款、收齊未交付、手動待交付都列進去；標題、總覽、清單件數一致；完成後消失',async()=>{
 const s=await shop();await s.add(1,'refund_pending',350,3);await s.add(2,'awaiting_payment',300,4);await s.add(3,'paid_awaiting_purchase',350,5);await s.add(4,'arrived_for_check',350,6,{self:false,note:'手動備註'});await s.add(5,'pending_review',0,7,{meta:REPORT});await s.add(6,'pending_review',0,1);await s.add(7,'arrived_for_check',350,2);await s.add(8,'refund_pending',350,9,{self:false});await s.add(9,'pending_review',0,1,{self:false});
 const d=await s.open.load(),by=Object.fromEntries(actionQueue(d.orders).map(r=>[r.code,r]));
 assert.deepEqual(Object.fromEntries(Object.entries(by).map(([k,r])=>[k,r.kind])),{'WJ-1':'refund','WJ-2':'money','WJ-3':'money','#4':'to_deliver','WJ-5':'reported','WJ-7':'to_deliver','#8':'refund'});
 same(d);assert.equal(todoCount(d.counts),7);assert.deepEqual(d.missing,{action:0,waiting:0});assert.deepEqual(s.calls,['all'],'沒有缺就不多抓');
 assert.equal(by['#4'].order.manual,true);assert.equal(by['#4'].order.customer_note,'手動備註');assert.equal(by['WJ-7'].order.manual,undefined);assert.equal(by['WJ-1'].label,'退款待處理');assert.equal(by['WJ-1'].basis,'訂單最後更新後');
 assert.match(nextStep(by['WJ-2'].order),/只收到 NT\$ 300，還差 NT\$ 50/);assert.match(nextStep(by['WJ-3'].order),/款項已收齊/);
 const cards=Object.fromEntries(todayCards(null,d).map(c=>[c.key,c.value]));assert.deepEqual([cards.reported,cards.to_deliver,cards.money,cards.refund],[1,2,2,2]);
 assert.deepEqual(todayQueue(d).filter(o=>!o.needsAction).map(o=>o.code),['WJ-6'],'等客人付款只剩真的在等的');
 const p=await s.open.poll();assert.equal(todoCount(p.counts),7,'輪詢的標題件數相同');assert.equal(s.calls.at(-1),'reported');
 await s.q("update orders set status='refunded' where id=any($1)",[[uid(1),uid(8)]]);const after=await s.open.load();assert.equal(actionQueue(after.orders).some(r=>r.kind==='refund'),false);assert.equal(todoCount(after.counts),5);same(after);
 assert.ok(!todayCards(null,after).some(c=>c.key==='refund'),'沒有退款就不多一張卡');await s.db.close()});
test('超過 200 筆：舊的未完成訂單會補抓，只抓缺的那幾類；抓不完要寫出還有幾筆',async()=>{
 const s=await shop();await s.add(1,'pending_review',0,1000,{meta:REPORT});await s.add(2,'refund_pending',350,999);await s.add(3,'pending_review',0,998);for(let n=100;n<310;n++)await s.add(n,'completed',350,1);
 const d=await s.open.load();assert.deepEqual(actionQueue(d.orders).map(r=>r.code).sort(),['WJ-1','WJ-2']);assert.ok(d.orders.some(o=>o.code==='WJ-3'));assert.deepEqual(s.calls.sort(),['all','awaiting','closed','reported']);assert.deepEqual(d.missing,{action:0,waiting:0});same(d);
 assert.equal(d.orders.find(o=>o.code==='WJ-2').manual,undefined,'自助單不會被標成手動');
 for(let n=400;n<650;n++)await s.add(n,'pending_review',0,2,{meta:REPORT});const e=await s.open.load();assert.equal(e.missing.action,51);same(e);
 const had=Object.getOwnPropertyDescriptor(globalThis,'document');globalThis.document=fakeDocument();try{assert.equal(actionView(e,()=>{}).at(-1).textContent,'還有 51 筆沒列出，請到「訂單管理」的自助下單訂單查看。');
  const none=actionView({orders:[],missing:{action:2}},()=>{}).map(n=>n.textContent);assert.equal(none.length,1);assert.match(none[0],/還有 2 筆/)}finally{if(had)Object.defineProperty(globalThis,'document',had);else delete globalThis.document}
 await s.db.close()});
test('手動訂單和退款讀取失敗：自助清單照常，並寫明可能不完整；輪詢沿用上次的件數',async()=>{
 const s=await shop();await s.add(1,'refund_pending',350,3);await s.add(4,'arrived_for_check',350,6,{self:false});assert.equal(todoCount((await s.open.load()).counts),2);
 s.state.fail=true;const p=await s.open.poll();assert.equal(p.failed,true);assert.equal(todoCount(p.counts),2);s.open.clear();const d=await s.open.load();assert.equal(d.failed,true);assert.equal(todoCount(d.counts),1,'至少保留清單裡看得到的退款單');same(d);await s.db.close()});
test('等待起點與說明：寫明從哪算起；多收、訂購中也有白話',()=>{
 const o={status:'paid_awaiting_purchase',total:350,received:350,created_at:'2026-12-20T00:00:00Z',received_at:'2026-12-21T00:00:00Z',updated_at:'2026-12-22T00:00:00Z'};
 assert.equal(waitStart(o).basis,'最近收款後');assert.equal(waitStart({...o,received_at:null}).basis,'下單後');assert.equal(waitStart({...o,status:'refund_pending'}).at,Date.parse(o.updated_at));
 assert.match(nextStep({...o,received:400}),/比應收多 NT\$ 50/);assert.match(nextStep({...o,status:'ordered_from_supplier'}),/訂購中/);
 assert.equal(serverCounts({all:5,reported:1,closed:2}).other,2);assert.equal(actionCounts({counts:{all:1},orders:[]},null).money,1);
});
test('客人改了資料：總覽一行，點了到名單；關訂單視窗不重讀；不在輪詢裡',async()=>{
 const doc=fakeDocument(['todayWorkspace']),had=Object.getOwnPropertyDescriptor(globalThis,'document');globalThis.document=doc;
 try{let reads=0,went=0,n=2;const ui=initTodayUI({client:{rpc:async()=>({data:{}})},run:f=>f(),openOrder(){},loadList:async()=>({counts:{},orders:[]}),memberChanges:async()=>{reads++;if(n<0)throw Error('x');return n},showCustomers:()=>went++});const box=doc.getElementById('todayWorkspace'),btn=()=>box.querySelector('.member-changes');
  await ui.load();assert.equal(btn().textContent,'2 位客人改了資料，去看看 →');btn().onclick();assert.equal(went,1);await ui.load({members:false});assert.equal(reads,1);assert.ok(btn(),'沒重讀也不會消失');n=0;await ui.load();assert.equal(btn(),null);n=-1;await ui.load();assert.match(box.textContent,/讀取失敗，請到客人名單查看/);
 }finally{if(had)Object.defineProperty(globalThis,'document',had);else delete globalThis.document}
 assert.doesNotMatch(await read('order-alerts.mjs'),/member/i);assert.match(await read('cloud-admin.mjs'),/todayUI\.load\(\{members:false\}\)/)});
test('切到客人名單時自動讀會員，不會被「上一個動作還在處理中」擋掉',async()=>{const ui=await read('checkout-admin-ui.mjs');assert.match(ui,/if\(!customersWs\.hidden\)loadMembers\(\)\.catch\(/);assert.doesNotMatch(ui,/customersWs\.hidden\)run\(loadMembers\)/)});
