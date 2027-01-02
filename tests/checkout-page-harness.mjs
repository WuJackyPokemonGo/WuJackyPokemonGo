// 共用測試工具：載入整份 checkout.mjs（真正的 renderOrder 與查詢服務），只把瀏覽器元件、時間和伺服器回應換成假的。
// 不連網、沒有真實資料。
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCheckoutService} from '../checkout-service.mjs';
import {createOrderLock} from '../order-lock.mjs';

export const ID='11111111-1111-4111-8111-111111111111',CODE=ID+'.'+'a'.repeat(64),T0=Date.parse('2026-12-22T04:00:00Z');
export const settle=async()=>{for(let i=0;i<12;i++)await new Promise(r=>setImmediate(r))};

class El{
 constructor(tag='div'){Object.assign(this,{tagName:tag.toUpperCase(),children:[],dataset:{},style:{},hidden:false,disabled:false,value:'',className:'',own:'',on:{},attrs:{}});
  const set=new Set();this.classList={add:(...c)=>c.forEach(x=>set.add(x)),remove:(...c)=>c.forEach(x=>set.delete(x)),toggle:(c,v)=>v?set.add(c):set.delete(c),contains:c=>set.has(c)}}
 get textContent(){return this.own+this.children.map(c=>c.textContent??String(c)).join('\n')}
 set textContent(v){this.own=String(v??'');this.children=[]}
 append(...c){this.children.push(...c)} replaceChildren(...c){this.own='';this.children=c}
 before(){} after(){} remove(){} focus(){} select(){} scrollIntoView(){} click(){} close(){} showModal(){}
 closest(){return null} querySelector(){return new El()}
 // 只支援單一 class（例如 .copy）；其他選擇器一律回空
 querySelectorAll(q){const all=e=>e.children.flatMap(c=>c instanceof El?[c,...all(c)]:[]);return /^\.[\w-]+$/.test(q)?all(this).filter(e=>e.className.split(' ').includes(q.slice(1))):[]}
 setAttribute(k,v){this.attrs[k]=v} removeAttribute(k){delete this.attrs[k]}
 addEventListener(k,f){(this.on[k]??=[]).push(f)}
 getContext(){return {drawImage(){}}} toBlob(done){done(new Blob([new Uint8Array(proofBytes)],{type:'image/jpeg'}))}
}
const bus=()=>{const on={};return {addEventListener:(k,f)=>(on[k]??=[]).push(f),fire:(k,e={})=>(on[k]??[]).forEach(f=>f(e))}};

// 和 member-service.mjs 的規則相同：換人或登出就不再用記憶體裡的登入，要憑證會說登入已失效；同一個人回來就接著用。
function memberStub(login){const mine={user:{id:'A',email:'buyer@example.test'}},gone=()=>Object.assign(Error('session_expired'),{code:'session_expired'});let session=mine;
 const check=()=>{session=login.now==='A'?mine:null;return session?.user.id??null},token=async()=>{const had=session;check();if(had&&!session)throw gone();return session&&'member-token'};
 return {get session(){return session},check,token,get storedUser(){return login.now},profile:async()=>{if(!await token())throw gone();return {user_id:'A',email:'buyer@example.test',line_name:'甲會員',line_id:'line-a'}}}}
// 會員登入狀態可以換人：p.signAs('B')、p.signAs(null)、p.signAs('A')。
// catalog:false 商品目錄讀不到；storage:false 瀏覽器封鎖網站資料（'session' 只封鎖 sessionStorage）；shop 購物車有一件商品、還沒下單（p.place() 送出）；wanted:false 會員開頁時不指定訂單；held 開頁時先扣住訂單回應；configHeld 開頁時先扣住設定（放行後呼叫 p.ready()）；guest:false 不開放訪客；failConfig 設定讀不到。
let proofBytes=1;
export async function page({method='bank',lang='zh',member=false,order:patch=null,catalog=true,storage=true,wanted=member,held=null,shop=false,guest=true,failConfig=false,configHeld=null,pending=null,session=null,proofBytes:bytes=1}={}){
 proofBytes=bytes;
 const login={now:member?'A':null};
 const nodes={},$=id=>nodes[id]??=new El();
 $('result').hidden=true;$('memberBar').hidden=true;/* 和 checkout.html 一開始的狀態相同 */
 const field=(form,names)=>{form.elements={};for(const k of names)form[k]=form.elements[k]=new El('input')};
 field($('paymentForm'),['amount','last_five','paid_date','paid_hour','paid_minute']);
 field($('orderForm'),['line_name','line_id','email','fb_name','note','accepted_terms','p8591_member']);
 const doc=Object.assign(bus(),{body:new El('body'),head:new El('head'),documentElement:new El('html'),visibilityState:'visible',getElementById:$,createElement:t=>new El(t),createTextNode:t=>String(t),querySelector:()=>new El(),querySelectorAll:()=>[]});
 const win=Object.assign(bus(),{scrollTo(){}}),time={now:T0},ticks=[],made=[];
 const create=doc.createElement;doc.createElement=t=>{const e=create(t);made.push(e);return e};
 const FakeDate=class extends Date{constructor(...a){a.length?super(...a):super(time.now)}static now(){return time.now}};
 const server={reported:false,calls:[],lookup:'ok',report:'ok',create:'ok',cancel:'ok',held,configHeld};
 const goods={id:'22222222-2222-4222-8222-222222222222',name:'測試商品',name_en:'Test item',sku:'T-1',price:100,status:'available',stock_quantity:5};
 const order=()=>({id:ID,code:'TEST',payment_method:method,payment_reported:server.reported,received:0,total:100,status:server.cancelled?'cancelled':'pending_review',created_at:new Date(T0-6e5).toISOString(),payment:{bank_account:'ACCOUNT-000',bank_name:'Demo',linepay_id:'ACCOUNT-000'},hold_until:new Date(T0+3e6).toISOString(),report_until:new Date(T0+66e5).toISOString(),items:[],...patch});
 const reply=(status,body)=>new Response(typeof body==='string'?body:JSON.stringify(body),{status});
 const fetcher=async(_,{body,signal})=>{
  const req=JSON.parse(typeof body==='string'?body:body.get('request'));
  if(req.action==='config'){if(server.configHeld)await new Promise(r=>server.configHeld.push(r));if(failConfig||server.config==='down')throw TypeError('network');return reply(200,{data:{enabled:true,allow_guest_checkout:guest,payment_methods:['bank','linepay','cardless','cardless2',...(shop?[method==='p8591_hk'?'p8591':method].filter(m=>!['bank','linepay','cardless','cardless2'].includes(m)):[])],...(shop?{terms_version:'t',max_units:20,turnstile_site_key:'k'}:{}),terms_zh:'測試',terms_en:'Test',allow_buyer_cancel_unpaid:true,...server.config}})}
  // server.terms：後台目前的條款版本；設了就和正式伺服器一樣，版本不同的訂單一律拒絕。
  server.calls.push(req);const mode=req.action==='create'&&server.terms&&req.payload.terms_version!==server.terms?'terms_changed':server[req.action];
  if(req.action==='report'&&['ok','lost','unreadable','503'].includes(mode))server.reported=true;
  if(req.action==='create')server.placed=req.payload.request_id;if(req.action==='cancel'&&mode==='ok')server.cancelled=true;
  const data=order();if(server.placed)data.id=server.placed;if(server.held)await new Promise(r=>server.held.push(r));
  if(mode==='hang')await new Promise((_,no)=>signal.addEventListener('abort',()=>no(signal.reason)));
  if(['lost','dropped','down'].includes(mode))throw TypeError('network');
  if(mode==='unreadable')return reply(200,'<html>');
  if(mode==='503')return reply(503,{error:'unavailable'});
  if(mode!=='ok')return reply(400,{error:mode});
  return reply(200,{data});
 };
 const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
 const stubs={'./checkout-service.mjs':{createCheckoutService:o=>createCheckoutService({...o,fetcher})},'./storefront-service.mjs':{loadCurrentCatalog:async()=>{if(!catalog)throw Error('catalog');return shop?[goods]:[]}},
  './storefront-locale.mjs':{getLocale:()=>lang,setLocale(){}},'./contact.mjs':{applyContactLink(){}},'./member-service.mjs':{createMemberService:()=>member?memberStub(login):{session:null,check:()=>null,get storedUser(){return login.now},token:async()=>null}},
  './order-lock.mjs':{createOrderLock:o=>createOrderLock({...o,wait:async()=>{},every:()=>1,stop(){}})},
  './form-errors.mjs':{showFieldErrors:(f,errors)=>errors.length>0,watchFieldErrors(){}}};
 const mods=[];let source=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');
 for(const m of [...source.matchAll(/^import (\{[^}]+\}) from '([^']+)';$/gm)]){mods.push({...await import(new URL('.'+m[2],import.meta.url)),...stubs[m[2]]});source=source.replace(m[0],`const ${m[1]}=__mods[${mods.length-1}];`)}
 assert.doesNotMatch(source,/^import /m);
 if(storage!==true)source=source.replace(storage==='session'?/\bsessionStorage\b/g:/\blocalStorage\b/g,"(()=>{throw new DOMException('blocked','SecurityError')})()");
 const local=mem();if(shop)local.setItem('wj_live_inquiry_cart_v1',JSON.stringify([{id:goods.id,qty:1}]));
 let verified=null;win.turnstile={render:(_,o)=>{verified=o.callback;verified('t');return 'w'},reset(){setImmediate(()=>verified?.('t'))}};// 重設後會自己再驗證一次，和正式元件相同
 const tab=session||mem();if(pending)tab.setItem('wj_checkout_pending_v1',JSON.stringify(pending));// 重新整理前留下、結果還沒確認的訂單
 const globals={__mods:mods,document:doc,window:win,location:{search:wanted?'?order='+ID:'',href:'https://local.test/checkout.html'},localStorage:local,sessionStorage:tab,history:{state:null,replaceState(){}},Date:FakeDate,setInterval:f=>ticks.push(f),setTimeout:()=>0,
  Option:class extends El{},FormData:class{constructor(f){this.f=f}*[Symbol.iterator](){for(const [k,e] of Object.entries(this.f.elements))yield [k,e.value]}},
  createImageBitmap:async()=>({width:10,height:10}),confirm:()=>true,navigator:{},URL:Object.assign(class extends URL{},{createObjectURL:()=>'blob:x',revokeObjectURL(){}}),
  btoa:s=>Buffer.from(s,'binary').toString('base64'),atob:s=>Buffer.from(s,'base64').toString('binary'),Blob};
 new Function(...Object.keys(globals),source.replace(/^export /gm,''))(...Object.values(globals));
 await settle();
 if(shop){made.find(e=>/turnstile/.test(e.src))?.onload();await settle()}
 else if(!member){$('lookupCode').value=CODE;$('lookupForm').onsubmit({preventDefault(){}});await settle()}
 const gate=made.find(e=>e.id==='orderCheck'),retry=gate.children[1];
 const p={$,server,made,gate,retry,win,doc,time,session:tab,
  ready:async()=>{await settle();made.find(e=>/turnstile/.test(e.src))?.onload();await settle()},
  signAs:id=>{login.now=id;win.fire('storage',{key:null})},
  speak:v=>{$('language').value=v;$('language').onchange()},
  show:v=>{doc.visibilityState=v;doc.fire('visibilitychange');if(v==='visible')win.fire('focus')},
  // 畫面上看得到收款帳號或回報表單
  get account(){return !$('result').hidden&&$('payInfo').textContent.includes('ACCOUNT-000')},
  get form(){return !$('result').hidden&&!$('paymentForm').hidden},
  get reported(){return !$('result').hidden&&/人工核對|manual review/.test($('payInfo').textContent)},
  async fill(){const f=$('paymentForm');f.amount.value='100';if(method==='bank')f.last_five.value='12345';await $('proofInput').onchange({target:{files:[{type:'image/png',name:'a.png'}],value:''}})},
  // 下單：選付款方式、勾條款、在確認視窗按確定；還沒等結果。
  async place(){const card=made.find(e=>e.type==='radio'&&e.value===method);card.checked=true;card.onchange();const f=$('orderForm');f.accepted_terms.checked=true;f.p8591_member.value='1234567';if(!member){f.line_name.value='訪客';f.email.value='g@example.test'}f.onsubmit({preventDefault(){}});await settle();$('emailOk').onclick();await settle()},
  send:()=>$('paymentForm').onsubmit({preventDefault(){}}),
  values:()=>['amount','last_five','paid_date','paid_hour','paid_minute'].map(k=>$('paymentForm')[k].value).join()+'|'+$('proofList').children.length,
  lookups:()=>server.calls.filter(c=>c.action==='lookup').length-1,reports:()=>server.calls.filter(c=>c.action==='report'),
  async pass(seconds){for(let i=0;i<seconds;i++){time.now+=1000;ticks[0]();if(i%5===4)await settle()}await settle()}};
 if(!patch&&!shop)assert(p.account&&p.form&&gate.hidden,'starts on the payment step');
 return p;
}
