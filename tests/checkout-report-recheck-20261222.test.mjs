// 付款回報結果不確定、前景自動重查失敗：載入整份 checkout.mjs（真正的 renderOrder 與查詢服務），
// 只把瀏覽器元件、時間和伺服器回應換成假的。不連網、沒有真實資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCheckoutService} from '../checkout-service.mjs';
import {createCheckoutHandler} from '../supabase/functions/self-checkout/worker.mjs';

const ID='11111111-1111-4111-8111-111111111111',CODE=ID+'.'+'a'.repeat(64),T0=Date.parse('2026-12-22T04:00:00Z');
const settle=async()=>{for(let i=0;i<12;i++)await new Promise(r=>setImmediate(r))};

class El{
 constructor(tag='div'){Object.assign(this,{tagName:tag.toUpperCase(),children:[],dataset:{},style:{},hidden:false,disabled:false,value:'',className:'',own:'',on:{},attrs:{}});
  const set=new Set();this.classList={add:(...c)=>c.forEach(x=>set.add(x)),remove:(...c)=>c.forEach(x=>set.delete(x)),toggle:(c,v)=>v?set.add(c):set.delete(c),contains:c=>set.has(c)}}
 get textContent(){return this.own+this.children.map(c=>c.textContent??String(c)).join('\n')}
 set textContent(v){this.own=String(v??'');this.children=[]}
 append(...c){this.children.push(...c)} replaceChildren(...c){this.own='';this.children=c}
 before(){} after(){} remove(){} focus(){} select(){} scrollIntoView(){} click(){} close(){} showModal(){}
 closest(){return null} querySelector(){return new El()} querySelectorAll(){return []}
 setAttribute(k,v){this.attrs[k]=v} removeAttribute(k){delete this.attrs[k]}
 addEventListener(k,f){(this.on[k]??=[]).push(f)}
 getContext(){return {drawImage(){}}} toBlob(done){done(new Blob(['x'],{type:'image/jpeg'}))}
}
const bus=()=>{const on={};return {addEventListener:(k,f)=>(on[k]??=[]).push(f),fire:(k,e={})=>(on[k]??[]).forEach(f=>f(e))}};

async function page({method='bank',lang='zh',member=false}={}){
 const nodes={},$=id=>nodes[id]??=new El();
 const field=(form,names)=>{form.elements={};for(const k of names)form[k]=form.elements[k]=new El('input')};
 field($('paymentForm'),['amount','last_five','paid_date','paid_hour','paid_minute']);
 field($('orderForm'),['line_name','line_id','email','fb_name','note','accepted_terms','p8591_member']);
 const doc=Object.assign(bus(),{body:new El('body'),head:new El('head'),documentElement:new El('html'),visibilityState:'visible',getElementById:$,createElement:t=>new El(t),createTextNode:t=>String(t),querySelector:()=>new El(),querySelectorAll:()=>[]});
 const win=Object.assign(bus(),{scrollTo(){}}),time={now:T0},ticks=[],made=[];
 const create=doc.createElement;doc.createElement=t=>{const e=create(t);made.push(e);return e};
 const FakeDate=class extends Date{constructor(...a){a.length?super(...a):super(time.now)}static now(){return time.now}};
 const server={reported:false,calls:[],lookup:'ok',report:'ok',held:null};
 const order=()=>({id:ID,code:'TEST',payment_method:method,payment_reported:server.reported,received:0,total:100,status:server.cancelled?'cancelled':'pending_review',created_at:new Date(T0-6e5).toISOString(),payment:{bank_account:'ACCOUNT-000',bank_name:'Demo',linepay_id:'ACCOUNT-000'},hold_until:new Date(T0+3e6).toISOString(),report_until:new Date(T0+66e5).toISOString(),items:[]});
 const reply=(status,body)=>new Response(typeof body==='string'?body:JSON.stringify(body),{status});
 const fetcher=async(_,{body,signal})=>{
  const req=JSON.parse(typeof body==='string'?body:body.get('request'));
  if(req.action==='config')return reply(200,{data:{enabled:true,allow_guest_checkout:true,payment_methods:['bank','linepay','cardless','cardless2'],terms_zh:'測試',terms_en:'Test',allow_buyer_cancel_unpaid:true}});
  server.calls.push(req);const mode=server[req.action];
  if(req.action==='report'&&['ok','lost','unreadable','503'].includes(mode))server.reported=true;
  const data=order();if(server.held)await new Promise(r=>server.held.push(r));
  if(mode==='hang')await new Promise((_,no)=>signal.addEventListener('abort',()=>no(signal.reason)));
  if(['lost','dropped','down'].includes(mode))throw TypeError('network');
  if(mode==='unreadable')return reply(200,'<html>');
  if(mode==='503')return reply(503,{error:'unavailable'});
  if(mode!=='ok')return reply(400,{error:mode});
  return reply(200,{data});
 };
 const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
 const stubs={'./checkout-service.mjs':{createCheckoutService:o=>createCheckoutService({...o,fetcher})},'./storefront-service.mjs':{loadCurrentCatalog:async()=>[]},
  './storefront-locale.mjs':{getLocale:()=>lang,setLocale(){}},'./contact.mjs':{applyContactLink(){}},'./member-service.mjs':{createMemberService:()=>member?{session:{user:{email:'buyer@example.test'}},token:async()=>'member-token',profile:async()=>({email:'buyer@example.test'})}:{session:null,token:async()=>null}},
  './form-errors.mjs':{showFieldErrors:(f,errors)=>errors.length>0,watchFieldErrors(){}}};
 const mods=[];let source=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');
 for(const m of [...source.matchAll(/^import (\{[^}]+\}) from '([^']+)';$/gm)]){mods.push({...await import(new URL('.'+m[2],import.meta.url)),...stubs[m[2]]});source=source.replace(m[0],`const ${m[1]}=__mods[${mods.length-1}];`)}
 assert.doesNotMatch(source,/^import /m);
 const globals={__mods:mods,document:doc,window:win,location:{search:member?'?order='+ID:'',href:'https://local.test/checkout.html'},localStorage:mem(),sessionStorage:mem(),Date:FakeDate,setInterval:f=>ticks.push(f),setTimeout:()=>0,
  Option:class extends El{},FormData:class{constructor(f){this.f=f}*[Symbol.iterator](){for(const [k,e] of Object.entries(this.f.elements))yield [k,e.value]}},
  createImageBitmap:async()=>({width:10,height:10}),confirm:()=>true,navigator:{},URL:Object.assign(class extends URL{},{createObjectURL:()=>'blob:x',revokeObjectURL(){}})};
 new Function(...Object.keys(globals),source.replace(/^export /gm,''))(...Object.values(globals));
 await settle();
 if(!member){$('lookupCode').value=CODE;$('lookupForm').onsubmit({preventDefault(){}});await settle()}
 const gate=made.find(e=>e.id==='orderCheck'),retry=gate.children[1];
 const p={$,server,gate,retry,win,doc,time,
  show:v=>{doc.visibilityState=v;doc.fire('visibilitychange');if(v==='visible')win.fire('focus')},
  // 畫面上看得到收款帳號或回報表單
  get account(){return !$('result').hidden&&$('payInfo').textContent.includes('ACCOUNT-000')},
  get form(){return !$('result').hidden&&!$('paymentForm').hidden},
  get reported(){return !$('result').hidden&&/人工核對|manual review/.test($('payInfo').textContent)},
  async fill(){const f=$('paymentForm');f.amount.value='100';if(method==='bank')f.last_five.value='12345';await $('proofInput').onchange({target:{files:[{type:'image/png',name:'a.png'}],value:''}})},
  send:()=>$('paymentForm').onsubmit({preventDefault(){}}),
  values:()=>['amount','last_five','paid_date','paid_hour','paid_minute'].map(k=>$('paymentForm')[k].value).join()+'|'+$('proofList').children.length,
  lookups:()=>server.calls.filter(c=>c.action==='lookup').length-1,reports:()=>server.calls.filter(c=>c.action==='report'),
  async pass(seconds){for(let i=0;i<seconds;i++){time.now+=1000;ticks[0]();if(i%5===4)await settle()}await settle()}};
 assert(p.account&&p.form&&gate.hidden,'starts on the payment step');
 return p;
}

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
