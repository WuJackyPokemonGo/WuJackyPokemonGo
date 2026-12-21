import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {CLOCK_METHODS,payInfoMode,taipeiShort} from '../checkout-service.mjs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const source=read('checkout.mjs');
const block=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
function setup(method,lang){
 const events={}, requests=[], nodes={result:{before(){}},message:{}};
 const page={visibilityState:'visible',addEventListener:(k,v)=>events[k]=v};
 const order={id:'fake',payment_method:method,status:'pending_review',total:100,received:0};
 const ctx={document:page,window:page,CLOCK_METHODS,payInfoMode,taipeiShort,preview:false,current:order,code:'demo',busy:false,phaseRefresh:0,
  $:k=>nodes[k],n:()=>({setAttribute(){},append(){}}),tr:(zh,en)=>lang==='zh'?zh:en,
  renderTimer(){},service:{lookup:()=>new Promise((resolve,reject)=>requests.push({resolve,reject}))}};
 runInNewContext(block('let revision=','function watchPhase(')+block('function resumeOrder','const methodName=')+
  'function renderOrder(o){current=o;revision++;setCheck(null)};this.retryCheck=retry;this.info=notice;',ctx);
 return {events,requests,nodes,ctx,order,page};
}
const tick=()=>new Promise(r=>setImmediate(r));
for(const method of ['bank','linepay','cardless','cardless2'])for(const lang of ['zh','en']){
 test(method+' '+lang+' resume, failure, retry and stale responses',async()=>{
  const {events,requests,nodes,ctx,order,page}=setup(method,lang);
  events.visibilitychange();events.focus();events.pageshow({persisted:true});
  assert.equal(requests.length,1);assert(nodes.result.hidden&&nodes.message.hidden);
  requests[0].reject(Error('offline'));await tick();
  assert(nodes.result.hidden&&!ctx.retryCheck.hidden);
  assert.match(ctx.info.textContent,lang==='zh'?/請勿重複付款/:/Do not pay again/);
  await Promise.resolve().then(()=>{ctx.retryCheck.onclick()});
  requests[1].resolve({...order});await tick();assert(!nodes.result.hidden);
  events.focus();page.visibilityState='hidden';events.visibilitychange();
  page.visibilityState='visible';events.visibilitychange();
  requests[3].resolve({...order,payment_reported:true});await tick();
  requests[2].resolve({...order});await tick();
  assert.equal(payInfoMode(ctx.current),'reported');assert(!nodes.result.hidden);
 });
}
for(const path of ['checkout.html','checkout-review.html','guide.html'])test(path+' bundle terms',()=>{
 const html=read(path);
 assert.doesNotMatch(html,/每件\s*=\s*1 個俱樂部|each item = 1 Pokémon Trainer Club/i);
 assert.match(html,/每套交付的帳號數以商品明細為準/);
 assert.match(html,/number of accounts per bundle/);
});
test('persisted pageshow alone blocks payment until fresh lookup succeeds',async()=>{
 const {events,requests,nodes,ctx,order}=setup('bank','zh');
 events.pageshow({persisted:false});
 assert.equal(requests.length,0);
 events.pageshow({persisted:true});
 assert.equal(requests.length,1);
 assert(nodes.result.hidden&&nodes.message.hidden);
 requests[0].resolve({...order,payment_reported:true});
 await tick();
 assert.equal(payInfoMode(ctx.current),'reported');
 assert(!nodes.result.hidden);
});

for(const lang of ['zh','en'])for(const valid of [true,false]){
 test(lang+' failed lookup shows neutral guidance and only a valid original deadline '+valid,async()=>{
  const {events,requests,nodes,ctx,order}=setup('bank',lang);
  order.hold_until=valid?'2026-12-21T16:05:00Z':'invalid';
  order.report_until='2026-12-21T17:05:00Z';
  events.focus();
  requests[0].reject(Error('offline'));await tick();
  const msg=ctx.info.textContent;
  assert.match(msg,lang==='zh'?/已付款請勿重複付款.*尚未付款請先重新查詢/:/Already paid.*Do not pay again.*If unpaid, retry/);
  assert(nodes.result.hidden&&nodes.message.hidden&&!ctx.retryCheck.hidden);
  assert.doesNotMatch(msg,/01:05|NaN|invalid/);
  if(valid)assert.match(msg,lang==='zh'?/12\/22 00:05.*不會延長/:/12\/22 00:05.*does not extend/);
  else assert.doesNotMatch(msg,/原付款期限|Original payment deadline/);
 });
}
