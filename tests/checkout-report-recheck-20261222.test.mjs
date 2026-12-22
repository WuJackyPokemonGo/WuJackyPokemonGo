// 付款回報結果不確定、前景自動重查失敗：載入整份 checkout.mjs（真正的 renderOrder 與查詢服務），
// 做法見 checkout-page-harness.mjs。不連網、沒有真實資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCheckoutService} from '../checkout-service.mjs';
import {createCheckoutHandler} from '../supabase/functions/self-checkout/worker.mjs';

import {ID,CODE,settle,page} from './checkout-page-harness.mjs';

for(const [lang,method] of [['zh','bank'],['en','linepay'],['zh','cardless'],['en','cardless2']])test(`${method} ${lang}: report saved but the answer is lost → rechecked and shown as reported`,async()=>{
 const p=await page({method,lang});await p.fill();p.server.report='lost';p.server.held=[];
 p.send();await settle();p.server.held.shift()();await settle();
 // 重查還沒回來（慢回應）：付款資訊與表單都不在畫面上
 assert.equal(p.lookups(),1);assert(!p.gate.hidden&&!p.account&&!p.form&&p.retry.hidden);
 p.server.held.shift()();await settle();
 assert(p.gate.hidden&&p.reported&&!p.account&&!p.form);
 assert.equal(p.$('reportStatus').hidden,true);assert.equal(p.reports().length,1);
});

for(const mode of ['unreadable','503'])test(`report answer ${mode} is also uncertain`,async()=>{
 const p=await page();await p.fill();p.server.report=mode;p.send();await settle();
 assert.equal(p.lookups(),1);assert(p.reported&&!p.account&&!p.form);
});

test('report not received → form returns with the same details, and resending sends the same report',async()=>{
 const p=await page();await p.fill();const before=p.values();
 p.server.report='dropped';p.send();await settle();p.time.now+=5*60000;p.win.fire('focus');await settle();
 assert(p.account&&p.form&&p.gate.hidden);assert.equal(p.values(),before);
 assert.match(p.$('reportStatus').textContent,/目前還沒有收到.*請勿重複付款/);
 p.server.report='ok';p.send();await settle();
 assert(p.reported&&!p.form);const [a,b]=p.reports();assert.deepEqual(b.payload,a.payload);
});

test('report uncertain and recheck fails → stays covered until a check succeeds',async()=>{
 const p=await page();await p.fill();p.server.report='lost';p.server.lookup='down';p.send();await settle();
 assert(!p.gate.hidden&&!p.account&&!p.form&&!p.retry.hidden);assert.match(p.gate.textContent+p.gate.children[0].textContent,/已付款請勿重複付款/);
 p.retry.onclick();await settle();assert(!p.gate.hidden&&!p.account);
 p.server.lookup='ok';p.retry.onclick();await settle();assert(p.gate.hidden&&p.reported&&!p.form);
});

test('clear refusals stay on the form; "already reported" is rechecked',async()=>{
 for(const code of ['report_time_future','check_order','proof_required','rate_limited']){
  const p=await page();await p.fill();p.server.report=code;p.send();await settle();
  assert.equal(p.lookups(),0,code);assert(p.gate.hidden&&p.form,code);assert.equal(p.$('reportStatus').hidden,false,code);
 }
 const p=await page();await p.fill();p.server.report='conflict';p.server.reported=true;p.send();await settle();
 assert.equal(p.lookups(),1);assert(p.reported&&!p.form);
});

for(const mode of ['ok','lost','dropped','report_time_future'])test(`coming back while a report is being sent (${mode}) never stays on "checking"`,async()=>{
 const p=await page();await p.fill();p.server.report=mode;p.server.held=[];p.send();await settle();
 p.show('hidden');p.show('visible');assert(!p.gate.hidden&&!p.account);
 while(p.server.held.length){p.server.held.shift()();await settle()}
 assert(p.gate.hidden);assert.equal(p.reported,mode==='ok'||mode==='lost');assert.equal(p.form,!p.reported);
});

test('report finishes in the background → covered, then checked on return',async()=>{
 const p=await page();await p.fill();p.server.report='lost';p.server.held=[];p.send();await settle();
 p.show('hidden');p.server.held.shift()();await settle();assert(!p.gate.hidden&&!p.account);assert.equal(p.lookups(),0);
 p.server.held=null;p.show('visible');await settle();assert(p.gate.hidden&&p.reported);
});

test('foreground: one failed recheck does not interrupt, two in a row cover the payment details',async()=>{
 const p=await page();p.server.lookup='down';
 await p.pass(62);assert.equal(p.lookups(),1);assert(p.account&&p.gate.hidden,'a single blip');
 p.server.lookup='ok';await p.pass(16);assert.equal(p.lookups(),2);assert(p.account&&p.gate.hidden);
 p.server.lookup='down';await p.pass(62);assert(p.account,'the count restarts after a success');
 p.server.reported=true;await p.pass(16);assert(!p.account&&!p.form&&!p.gate.hidden&&!p.retry.hidden);
 p.server.lookup='ok';p.win.fire('online');await settle();assert(p.gate.hidden&&p.reported);
});

test('late answers never replace newer ones on the real page',async()=>{
 const p=await page();p.server.held=[];
 p.win.fire('focus');await settle();const old=p.server.held.shift();
 p.show('hidden');p.server.reported=true;p.show('visible');await settle();
 p.server.held.shift()();await settle();assert(p.reported);
 old();await settle();assert(p.reported&&!p.account&&!p.form&&p.gate.hidden);
});

test('coming back while the order is being cancelled, or is cancelled during a lost report, never stays on "checking"',async()=>{
 for(const action of ['cancel','report']){
  const p=await page();await p.fill();p.server.held=[];p.server.cancel='ok';
  if(action==='cancel'){p.server.cancelled=true;p.$('cancelOrder').onclick()}else{p.server.report='dropped';p.send()}
  await settle();p.show('hidden');p.show('visible');assert(!p.gate.hidden,action);p.server.cancelled=true;
  while(p.server.held.length){p.server.held.shift()();await settle()}
  assert(p.gate.hidden&&!p.account&&!p.form,action);assert.match(p.$('payInfo').textContent,/目前請勿再付款/);
 }
});

test('no answer within 20 seconds counts as a failed check',async t=>{
 const p=await page(),timers=[];t.mock.method(AbortSignal,'timeout',ms=>{const c=new AbortController();timers.push({ms,c});return c.signal});
 p.server.lookup='hang';p.win.fire('focus');await settle();
 assert.equal(timers.at(-1).ms,20000);assert(!p.gate.hidden&&p.retry.hidden&&!p.account);
 timers.at(-1).c.abort(new DOMException('timeout','TimeoutError'));await settle();
 assert(!p.gate.hidden&&!p.retry.hidden&&!p.account);
});

test('an answer that arrives while the page is in the background is dropped; returning checks again',async()=>{
 const p=await page();p.server.held=[];p.win.fire('focus');await settle();p.show('hidden');
 p.server.held.shift()();await settle();assert(!p.gate.hidden&&!p.account);
 p.server.reported=true;p.show('visible');await settle();p.server.held.shift()();await settle();
 assert(p.gate.hidden&&p.reported);
});

test('back online after a failed return check → checked again without pressing anything',async()=>{
 const p=await page();p.server.lookup='down';p.show('hidden');p.show('visible');await settle();assert(!p.gate.hidden&&!p.account);
 p.server.lookup='ok';p.server.reported=true;p.win.fire('online');await settle();assert(p.gate.hidden&&p.reported);
});

test('signed-in member: return check and lost report use the member order, without a lookup code',async()=>{
 const p=await page({member:true});await p.fill();p.win.fire('focus');await settle();assert(p.account&&p.gate.hidden);
 p.server.report='lost';p.send();await settle();assert(p.reported&&!p.form);
 assert.equal(p.reports().length,1);assert.equal(p.lookups(),2);
 for(const c of p.server.calls){assert.equal(c.secret,null);assert.equal(c.payload.id,ID)}
});

test('pressing submit repeatedly sends one report, including while it is being rechecked',async()=>{
 const p=await page();await p.fill();p.server.report='lost';p.server.held=[];
 p.send();p.send();await settle();p.send();assert.equal(p.reports().length,1);
 p.server.held.shift()();await settle();p.send();await settle();assert.equal(p.reports().length,1);
 p.server.held.shift()();await settle();p.send();await settle();assert.equal(p.reports().length,1);assert(p.reported);
});

test('an unreadable answer is never treated as success, and a new order stays available for retry',async()=>{
 const store=new Map(),session={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 const service=createCheckoutService({session,fetcher:async()=>new Response('<html>',{status:200})});
 await assert.rejects(service.report(CODE,{amount:100},[]),{code:'unknown'});
 await assert.rejects(service.create({request_id:ID,items:[]},'captcha'),{code:'unknown'});
 assert.equal(service.pending.payload.request_id,ID);
});

test('server answers: which ones mean "not saved"',async()=>{
 // 前台把 conflict、connection、unknown 當成不確定；伺服器的重複回報就是回 conflict。
 const client={rpc:async(_,{p_action})=>p_action==='report'?{error:{code:'23505'}}:{data:{}},storage:{from:()=>({upload:async()=>({}),remove:async()=>({})})}};
 const handler=createCheckoutHandler({client,origins:'https://local.test'});
 const form=new FormData();form.set('request',JSON.stringify({action:'report',payload:{id:ID,report:{}},secret:'a'.repeat(64)}));form.append('proof',new Blob([new Uint8Array([0xff,0xd8,0xff,0])]),'a.jpg');
 const res=await handler(new Request('https://local.test/',{method:'POST',headers:{origin:'https://local.test'},body:form}));
 assert.equal(res.status,409);assert.equal((await res.json()).error,'conflict');
});

test('short desktop: the cart bar sits at the right and keeps its text size',()=>{
 const css=readFileSync(new URL('../site-refresh.css',import.meta.url),'utf8');
 const rule=css.match(/@media\(min-width:961px\) and \(max-height:650px\)\{\s*body\.shop-page \.cartbar\{([^}]+)\}/)?.[1]??'';
 assert.match(rule,/left:auto/);assert.match(rule,/right:14px/);assert.match(rule,/transform:none/);assert.match(rule,/max-width:calc\(50% - 28px\)/);
 assert.doesNotMatch(rule,/font/);
});
