// 打開訂單讀到的新狀態，較早送出、晚到的整批清單不能把標籤退回舊說法。
// 用真的 operations-ui 和 checkout-admin-ui（真的 loadOrders、orderInfo），只有資料庫是假的。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fakeDocument,fakeStorage} from './fake-dom.mjs';
import {initOperationsUI} from '../operations-ui.mjs';
import {initCheckoutAdminUI} from '../checkout-admin-ui.mjs';
const html=await readFile(new URL('../cloud-admin.html',import.meta.url),'utf8'),settle=async()=>{for(let i=0;i<30;i++)await new Promise(r=>setImmediate(r))};
const v1={id:'o1',order_number:101,channel:'website',status:'awaiting_payment',customer_alias:'測試',public_subtotal_twd:350,received_amount_twd:0,refund_amount_twd:0,created_at:'2026-12-27T00:00:00Z',updated_at:'v1',order_items:[]};
const other={...v1,id:'o2',order_number:202};
// 整批清單停在路上，由測試決定何時回、回什麼；單筆和自助訂單快照照 now 立刻回。
async function setup(run){const doc=fakeDocument([...new Set([...html.matchAll(/\bid="([\w-]+)"/g)].map(m=>m[1]))]),old={},g={document:doc,window:{localStorage:fakeStorage()},MutationObserver:class{observe(){}},Option:class{constructor(){return doc.createElement('option')}}};
 for(const k in g){old[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{value:g[k],configurable:true,writable:true})}
 try{const lists=[],now={row:v1,reported:false,hold:null};
  const snap=()=>({id:'o1',code:'WJ-1227-DEMO',status:now.row.status,total:350,received:now.row.received_amount_twd,refunded:0,payment_method:'bank',payment_reported:now.reported,created_at:v1.created_at});
  const table=t=>{let one=false;const q=new Proxy({},{get:(_,k)=>k==='then'?(ok,no)=>t==='orders'&&!one?new Promise(r=>lists.push({ok:data=>r({data}),fail:()=>r({error:{message:'503'}})})).then(ok,no):ok({data:t==='orders'?{...now.row}:one?null:[]}):()=>{if(/ingle$/.test(k))one=true;return q}});return q};
  const client={from:table,rpc:async(fn,a)=>{if(fn!=='admin_checkout')return {data:[]};const s=snap();if(now.hold)await now.hold;return {data:a.p_action==='detail'?{snapshot:s}:{counts:{all:1},orders:[s]}}},storage:{from:()=>({})}};
  let ui;const run2=f=>f(),ops=initOperationsUI({client,journal:fakeStorage(),run:run2,notify(){},getProducts:()=>[],refreshProducts:async()=>{},orderInfo:o=>ui.orderInfo(o),findCode:c=>ui.findCode(c),extendOrder:(...a)=>ui.extendOrder(...a)});
  ui=initCheckoutAdminUI({client,run:run2,notify(){},openOrder(){},orderRows:ops.orderRows});ui.onOrders=()=>ops.renderOrders();for(const id of ['orderSearch','orderStatusFilter'])doc.getElementById(id).value='';
  await run({now,ops,ui,text:()=>doc.getElementById('orderList').textContent,load:async()=>{doc.getElementById('reloadOrders').onclick().catch(()=>{});await settle();return lists.at(-1)},open:async()=>{ops.openOrder('o1').catch(()=>{});await settle()}});
 }finally{for(const k in g){if(old[k])Object.defineProperty(globalThis,k,old[k]);else delete globalThis[k]}}}
const states=[['付款待確認',{status:'awaiting_payment'},true,/付款待確認/],['待交付',{status:'arrived_for_check',received_amount_twd:350},false,/已付款・待交付/]];
for(const [name,patch,reported,shown] of states){const v2={...v1,...patch,updated_at:'v2'};
 const opened=async({load,open,now},first=[v1])=>{(await load()).ok(first);await settle();const a=await load();Object.assign(now,{row:v2,reported});await open();return a};
 test(`${name}：打開訂單後，較早送出的整批清單晚到，標籤不退回；其他訂單照樣更新`,()=>setup(async c=>{const a=await opened(c);assert.match(c.text(),shown);a.ok([v1,other]);await settle();assert.match(c.text(),shown);assert.match(c.text(),/#202/)}));
 test(`${name}：清單裡沒有、由單筆補進來的訂單也一樣`,()=>setup(async c=>{const a=await opened(c,[other]);assert.match(c.text(),shown);a.ok([other]);await settle();assert.match(c.text(),shown)}));
 test(`${name}：快照還在路上時舊清單先到，快照回來仍配得上這一列`,()=>setup(async c=>{(await c.load()).ok([v1]);await settle();const a=await c.load();let go;Object.assign(c.now,{row:v2,reported,hold:new Promise(r=>{go=r})});await c.open();a.ok([v1]);await settle();c.now.hold=null;go();await settle();assert.match(c.text(),shown)}));
 test(`${name}：真的有新清單時換新，舊標籤不留；內容和版本都沒變也要重新確認`,()=>setup(async c=>{const a=await opened(c);a.ok([v1]);await settle();const b=await c.load();b.ok([v2]);await settle();assert.doesNotMatch(c.text(),shown,'舊標籤活過了新清單');assert.match(c.text(),/WJ-1227-DEMO/,'編號留著');
  await c.ui.findCode('WJ-1227-DEMO');c.ops.renderOrders();assert.match(c.text(),shown,'重新讀到後照樣顯示');const d=await c.load();d.ok([{...v1,status:'cancelled',updated_at:'v3'}]);await settle();assert.match(c.text(),/已取消/);assert.doesNotMatch(c.text(),shown)}));
 test(`${name}：較晚的清單失敗時標籤留著，較早的再到也不退回`,()=>setup(async c=>{const a=await opened(c),b=await c.load();b.fail();await settle();assert.match(c.text(),shown);a.ok([v1]);await settle();assert.match(c.text(),shown)}));
}
test('較早送出、晚到的自助訂單快照，不能蓋掉保留下來的新標籤',()=>setup(async c=>{(await c.load()).ok([v1]);await settle();const a=await c.load();let go;c.now.hold=new Promise(r=>{go=r});const late=c.ui.findCode('WJ-1227-DEMO');await settle();Object.assign(c.now,{row:{...v1,updated_at:'v2'},reported:true,hold:null});await c.open();a.ok([v1]);await settle();go();await late;c.ops.renderOrders();assert.match(c.text(),/付款待確認/)}));
test('單筆列被保留之後，再讀到更新的狀態說法照樣換上',()=>setup(async c=>{(await c.load()).ok([v1]);await settle();const a=await c.load();c.now.row={...v1,updated_at:'v2'};await c.open();assert.match(c.text(),/待付款/);a.ok([v1]);await settle();c.now.reported=true;await c.ui.findCode('WJ-1227-DEMO');c.ops.renderOrders();assert.match(c.text(),/付款待確認/)}));
