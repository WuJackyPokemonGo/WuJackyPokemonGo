// 後台清單同時讀好幾次：先送出、晚到的舊回應不能蓋掉新清單。用真的 operations-ui，假的資料庫。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fakeDocument,fakeStorage} from './fake-dom.mjs';
import {initOperationsUI} from '../operations-ui.mjs';
const html=await readFile(new URL('../cloud-admin.html',import.meta.url),'utf8'),settle=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r))};
const base={id:'o1',order_number:101,channel:'website',status:'pending_review',customer_alias:'測試',public_subtotal_twd:350,received_amount_twd:0,refund_amount_twd:0,created_at:'2026-12-27T00:00:00Z',updated_at:'v1',order_items:[]};
// 每次讀取都停在路上，由測試決定誰先回、回什麼。
async function setup(run){const doc=fakeDocument([...new Set([...html.matchAll(/\bid="([\w-]+)"/g)].map(m=>m[1]))]),old={},g={document:doc,window:{localStorage:fakeStorage()},MutationObserver:class{observe(){}},Option:class{constructor(){return doc.createElement('option')}}};
 for(const k in g){old[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{value:g[k],configurable:true,writable:true})}
 try{const reads=[],table=t=>{let one=false;const q=new Proxy({},{get:(_,k)=>k==='then'?(ok,no)=>t==='orders'||t==='purchase_batches'?new Promise(r=>reads.push({t,one,ok:data=>r({data}),fail:()=>r({error:{message:'503'}})})).then(ok,no):ok({data:one?null:[]}):()=>{if(/ingle$/.test(k))one=true;return q}});return q};
  const ui=initOperationsUI({client:{from:table,rpc:async()=>({data:[]}),storage:{from:()=>({})}},journal:fakeStorage(),run:f=>f(),notify(){},getProducts:()=>[],refreshProducts:async()=>{},orderInfo:o=>o.note?{label:o.note}:null});
  for(const id of ['orderSearch','orderStatusFilter'])doc.getElementById(id).value='';
  await run({reads,ui,doc,text:()=>doc.getElementById('orderList').textContent,load:async(button='reloadOrders')=>{const n=reads.length;doc.getElementById(button).onclick().catch(()=>{});await settle();return reads.slice(n)}});
 }finally{for(const k in g){if(old[k])Object.defineProperty(globalThis,k,old[k]);else delete globalThis[k]}}}
const states=[['已取消',{status:'cancelled'},/已取消/],['待交付',{status:'arrived_for_check',received_amount_twd:350},/已到貨待驗/],['已退款',{status:'refunded',received_amount_twd:350,refund_amount_twd:350},/已退款/],['已回報',{note:'付款待確認'},/付款待確認/]];
for(const [name,patch,shown] of states){const fresh={...base,...patch,updated_at:'v2'};
 test(`${name}：A 先送出、B 後送出，B 先到；A 晚到不蓋回`,()=>setup(async({load,text})=>{const [a]=await load(),[b]=await load();b.ok([fresh]);await settle();assert.match(text(),shown);const now=text();a.ok([base]);await settle();assert.equal(text(),now)}));
 test(`${name}：A 失敗、B 成功，和 B 失敗、A 成功，都看得到清單`,()=>setup(async({load,text})=>{let [a]=await load(),[b]=await load();a.fail();b.ok([fresh]);await settle();assert.match(text(),shown);
  [a]=await load();[b]=await load();b.fail();await settle();a.ok([{...fresh,order_number:202}]);await settle();assert.match(text(),/202/,'較晚的失敗，較早的照收')}));
 test(`${name}：打開訂單讀到新狀態後，較早送出的整批清單不蓋回；之後的清單照樣更新`,()=>setup(async({load,text,ui,reads})=>{const [first]=await load();first.ok([base]);await settle();const [a]=await load();ui.openOrder('o1').catch(()=>{});await settle();const one=reads.at(-1);assert.equal(one.one,true);one.ok(fresh);await settle();assert.match(text(),shown);
  a.ok([base,{...base,id:'o2',order_number:102}]);await settle();assert.match(text(),shown);assert.match(text(),/102/,'其他訂單照樣更新');const [c]=await load();c.ok([{...base,order_number:303,updated_at:'v3'}]);await settle();assert.match(text(),/303/)}));
}
test('第一次讀取時 B 失敗、A 後到：不會一直空白；單筆讀取較早送出時不倒退清單',()=>setup(async({load,text,ui,reads})=>{const [a]=await load(),[b]=await load();b.fail();await settle();a.ok([base]);await settle();assert.match(text(),/101/);
 ui.openOrder('o1').catch(()=>{});await settle();const one=reads.at(-1),[c]=await load();c.ok([{...base,status:'cancelled',updated_at:'v2'}]);await settle();one.ok(base);await settle();assert.match(text(),/已取消/)}));
test('進貨清單也一樣：晚到的舊回應不蓋掉新的；較晚的失敗時照收較早的',()=>setup(async({load,doc})=>{const list=()=>doc.getElementById('purchaseList').textContent,p=n=>({id:'p'+n,purchase_number:n,supplier_name:'供應'+n,status:'draft',purchase_items:[],created_at:base.created_at,updated_at:'v'+n});
 let [a]=await load('reloadPurchases'),[b]=await load('reloadPurchases');b.ok([p(2)]);await settle();const now=list();a.ok([]);await settle();assert.equal(list(),now);assert.notEqual(now,'');[a]=await load('reloadPurchases');[b]=await load('reloadPurchases');b.fail();await settle();a.ok([]);await settle();assert.notEqual(list(),now)}));
